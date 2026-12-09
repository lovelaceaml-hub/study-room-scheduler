// Which times and units are open, worked out from the rules the server sends
// (`config` and each `day`) and the rows on the schedule. The server makes
// the same checks again when a reservation is sent; this only decides what
// to offer. Times inside this module are minutes after midnight.

import { toMinutes, toTime, nowIn, serverNow } from './format.js';

const configTimes = new WeakMap();
const serviceTimes = new WeakMap();

function timesFor(config) {
  let times = configTimes.get(config);
  if (!times) {
    times = { open: toMinutes(config.open), close: toMinutes(config.close) };
    configTimes.set(config, times);
  }
  return times;
}

function servicesFor(day) {
  let services = serviceTimes.get(day);
  if (!services) {
    services = day.services.map(service => ({
      ...service,
      startMinute: toMinutes(service.start),
      endMinute: toMinutes(service.end)
    }));
    serviceTimes.set(day, services);
  }
  return services;
}

export function unitsOf(config, type) {
  return config.resources[type]?.units || [];
}

// { type, unit } for a unit id such as 'wb-4', or null.
export function findUnit(config, id) {
  for (const [type, resource] of Object.entries(config.resources)) {
    const unit = resource.units.find(item => item.id === id);
    if (unit) return { type, unit };
  }
  return null;
}

export function unitName(config, id) {
  return findUnit(config, id)?.unit.name || '';
}

// Every slot start in the day, in minutes.
export function slotStarts(config) {
  const { open, close } = timesFor(config);
  const starts = [];
  for (let time = open; time < close; time += config.slotMinutes) starts.push(time);
  return starts;
}

export function serviceAt(day, minute) {
  return servicesFor(day).find(service => service.startMinute <= minute && minute < service.endMinute) || null;
}

function overlaps(row, start, end) {
  return toMinutes(row.start) < end && start < toMinutes(row.end);
}

// Index occupied booking slots once rather than scanning every booking for
// each cell in a schedule grid.
export function occupancyIndex(rows, slotMinutes, unitsFor = row => [row.unit]) {
  const index = new Map();
  index.slotMinutes = slotMinutes;
  for (const row of rows) {
    const start = toMinutes(row.start);
    const end = toMinutes(row.end);
    if (!row.date || !Number.isFinite(start) || !Number.isFinite(end) || start >= end) continue;
    for (const unitId of unitsFor(row) || []) {
      if (typeof unitId !== 'string' || !unitId) continue;
      let byUnit = index.get(row.date);
      if (!byUnit) index.set(row.date, byUnit = new Map());
      let bySlot = byUnit.get(unitId);
      if (!bySlot) byUnit.set(unitId, bySlot = new Map());
      for (let minute = Math.floor(start / slotMinutes) * slotMinutes; minute < end; minute += slotMinutes) {
        let occupants = bySlot.get(minute);
        if (!occupants) bySlot.set(minute, occupants = []);
        occupants.push(row);
      }
    }
  }
  return index;
}

// The row holding `unitId` at `minute`, if any.
export function occupant(index, date, unitId, minute) {
  const slot = Math.floor(minute / index.slotMinutes) * index.slotMinutes;
  return index.get(date)?.get(unitId)?.get(slot)?.[0] || null;
}

// The first indexed row overlapping a range, except an optional row being
// edited by Admin.
export function overlappingBooking(index, date, unitId, start, end, excludeId = null) {
  const bySlot = index.get(date)?.get(unitId);
  for (let minute = Math.floor(start / index.slotMinutes) * index.slotMinutes; minute < end; minute += index.slotMinutes) {
    const row = bySlot?.get(minute)?.find(item => item.id !== excludeId);
    if (row) return row;
  }
  return null;
}

function holders(rows, date, unitId, start, end) {
  return rows.filter(row => row.date === date && row.unit === unitId && overlaps(row, start, end));
}

function holdersInIndex(index, date, unitId, start, end) {
  const bySlot = index.get(date)?.get(unitId);
  const found = new Set();
  for (let minute = Math.floor(start / index.slotMinutes) * index.slotMinutes; minute < end; minute += index.slotMinutes) {
    for (const row of bySlot?.get(minute) || []) found.add(row);
  }
  return [...found];
}

// On the grid, inside hours, and clear of services.
export function validRange(config, day, start, end) {
  const { open, close } = timesFor(config);
  const slot = config.slotMinutes;
  return Number.isInteger(start) && Number.isInteger(end) && start % slot === 0 && end % slot === 0
    && start >= open && end <= close && start < end
    && !servicesFor(day).some(service => start < service.endMinute && service.startMinute < end);
}

function candidates(config, type, unitId) {
  return unitsOf(config, type).map(unit => unit.id).filter(id => unitId == null || id === unitId);
}

// How `purpose` could get a unit of `type` for the whole range:
// { unit, takeover: false } when one is free, { unit, takeover: true } when it
// would take a lower-priority reservation's unit, or null. A takeover is only
// offered when no unit of that type is free at all, never takes an Admin hold
// or a reservation already under way that cannot be shortened (one that began
// this very minute),
// and takes from the lowest priorities first: a unit held only by Other comes
// before one with a New Member reservation, then fewer reservations, then unit
// order. `unitId` limits the choice to one unit. With `force` (Force override),
// a range nothing else allows may take any member reservation, and a chosen
// unit may be taken even while another is free; the result then has
// `force: true`. Mirrors takeoverTarget in functions/lib/bookings.js.
export function rangeChoice(config, rows, day, type, start, end, purpose, unitId = null, now = serverNow(), force = false, index = null) {
  if (!validRange(config, day, start, end)) return null;
  const rowsFor = id => index ? holdersInIndex(index, day.date, id, start, end) : holders(rows, day.date, id, start, end);
  const isFree = id => rowsFor(id).length === 0;
  const units = candidates(config, type, unitId);
  const free = units.find(isFree);
  if (free) return { unit: free, takeover: false, force: false };
  const otherFree = candidates(config, type, null).some(isFree);
  if (otherFree && !(force && unitId)) return null;
  const option = otherFree ? null : takeoverOption(config, rows, day, type, start, end, purpose, units, now, false, index);
  if (option) return { unit: option.id, takeover: true, force: false };
  if (!force) return null;
  const forced = takeoverOption(config, rows, day, type, start, end, purpose, units, now, true, index);
  return forced ? { unit: forced.id, takeover: true, force: true } : null;
}

function rankOf(config, purpose) {
  const order = Object.keys(config.purposes);
  return order.includes(purpose) ? order.indexOf(purpose) : order.length;
}

function takeoverOption(config, rows, day, type, start, end, purpose, units, now, force, index = null) {
  const canTake = force ? Object.keys(config.purposes) : (config.purposes[purpose]?.canTake || []);
  if (!canTake.length) return null;
  // The grace after a slot begins is only for free units. Mirrors takeoverTarget.
  if (start < earliestStart(config, day.date, now)) return null;
  const clock = nowIn(config.timeZone, now);
  const inUse = row => toMinutes(row.start) >= start
    && (day.date < clock.date || (day.date === clock.date && toMinutes(row.start) <= clock.minutes));
  // The most important reservation on a unit decides how protected it is.
  const protection = taken => Math.min(...taken.map(row => rankOf(config, row.purpose)));
  const options = units
    .map(id => ({
      id,
      taken: index ? holdersInIndex(index, day.date, id, start, end) : holders(rows, day.date, id, start, end)
    }))
    .filter(option => option.taken.length
      && option.taken.every(row => row.purpose !== config.hold && canTake.includes(row.purpose) && !inUse(row)));
  options.sort((a, b) => protection(b.taken) - protection(a.taken)
    || a.taken.length - b.taken.length
    || units.indexOf(a.id) - units.indexOf(b.id));
  return options[0] || null;
}

// What a takeover would do to each reservation on the unit it takes:
// { unit, affected: [{ row, effect, toEnd }] }, or null when the range is not
// a takeover. `effect` is 'shortened' (it began earlier, so it now ends when
// this one starts, `toEnd`), 'moved' (another unit is free for its whole
// time), 'replaced' (none is) or 'released' (none is, but the reservation
// also holds a unit of another type, which it keeps: an Admin reservation
// with a room and a TV keeps the TV), so `rows` must include every kind of
// unit, not only `type`. Reservations on one unit never overlap each other, so
// the order the server places them in cannot change the outcome. Mirrors
// takeOver in functions/lib/actions.js.
export function takeoverEffect(config, rows, day, type, start, end, purpose, unitId = null, now = serverNow(), force = false) {
  const choice = rangeChoice(config, rows, day, type, start, end, purpose, unitId, now, force);
  if (!choice?.takeover) return null;
  const taken = holders(rows, day.date, choice.unit, start, end);
  const pool = rows.filter(row => !taken.includes(row))
    .concat({ date: day.date, unit: choice.unit, start: toTime(start), end: toTime(end) });
  const affected = taken.map(row => {
    if (toMinutes(row.start) < start) {
      pool.push({ ...row, end: toTime(start) });
      return { row, effect: 'shortened', toEnd: toTime(start) };
    }
    return { row, effect: null, toEnd: null };
  });
  for (const item of affected.filter(entry => !entry.effect)) {
    const unit = candidates(config, type, null)
      .find(id => holders(pool, day.date, id, toMinutes(item.row.start), toMinutes(item.row.end)).length === 0);
    const keepsOther = rows.some(row => row.id === item.row.id && row.date === day.date && row.type !== type);
    item.effect = unit ? 'moved' : keepsOther ? 'released' : 'replaced';
  }
  return { unit: choice.unit, affected };
}

// Start times from `earliest` on with at least one possible end. `takeover`
// is true when every end from that start would take a lower-priority
// reservation, and `force` when every end would need a Force override.
export function startChoices(config, rows, day, type, purpose, unitId = null, earliest = 0, force = false) {
  const choices = [];
  const index = occupancyIndex(rows, config.slotMinutes);
  for (const start of slotStarts(config)) {
    if (start < earliest || serviceAt(day, start)) continue;
    const ends = endChoices(config, rows, day, type, start, purpose, unitId, force, index);
    if (ends.length) choices.push({ start, takeover: ends.every(end => end.takeover), force: ends.every(end => end.force) });
  }
  return choices;
}

export function endChoices(config, rows, day, type, start, purpose, unitId = null, force = false, index = null) {
  const choices = [];
  index ||= occupancyIndex(rows, config.slotMinutes);
  for (let end = start + config.slotMinutes; end <= timesFor(config).close; end += config.slotMinutes) {
    const choice = rangeChoice(config, rows, day, type, start, end, purpose, unitId, undefined, force, index);
    if (choice) choices.push({ end, ...choice });
  }
  return choices;
}

// The first start that has not passed. A time that has already begun cannot
// be reserved: on `date` itself that is the current time rounded up to the
// grid (11:30 at 11:10, 11:00 at exactly 11:00); on any later day, 0. Mirrors
// hasPassed in functions/lib/schedule.js.
export function earliestStart(config, date, now = serverNow()) {
  const clock = nowIn(config.timeZone, now);
  if (date !== clock.date) return date < clock.date ? Infinity : 0;
  return Math.ceil(clock.minutes / config.slotMinutes) * config.slotMinutes;
}

// How long after a free slot begins it can still be reserved. Mirrors
// START_GRACE_MINUTES in functions/lib/schedule.js.
export const START_GRACE_MINUTES = 20;

// The first start that can still be reserved in a free unit: a slot stays
// open until START_GRACE_MINUTES after it begins (at 10:14 the 10:00 slot,
// at 10:20 the 10:30 slot); on any later day, 0. Mirrors startClosed in
// functions/lib/schedule.js. Takeovers go by earliestStart instead.
export function earliestBookableStart(config, date, now = serverNow()) {
  const clock = nowIn(config.timeZone, now);
  if (date !== clock.date) return date < clock.date ? Infinity : 0;
  return Math.max(0, Math.ceil((clock.minutes - START_GRACE_MINUTES + 1) / config.slotMinutes) * config.slotMinutes);
}

// True once a reservation ending at `end` on `date` is over.
export function hasEnded(config, date, end, now = serverNow()) {
  const clock = nowIn(config.timeZone, now);
  return date < clock.date || (date === clock.date && toMinutes(end) <= clock.minutes);
}

// Every time a reservation could end at instead, as 'HH:MM': after its first
// slot and before its current end.
export function earlierEnds(config, start, end) {
  const ends = [];
  for (let time = toMinutes(start) + config.slotMinutes; time < toMinutes(end); time += config.slotMinutes) ends.push(toTime(time));
  return ends;
}

// The ends End early can choose now: after the first slot, before the current
// end, and not already passed. Mirrors earlyEnds in functions/lib/schedule.js.
export function earlyEndChoices(config, date, start, end, now = serverNow()) {
  const earliest = earliestStart(config, date, now);
  return earlierEnds(config, start, end).filter(time => toMinutes(time) >= earliest);
}
