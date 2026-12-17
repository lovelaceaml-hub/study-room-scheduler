// Booking is moving to lvz.app. The server says how far that is (HANDOVER in
// functions/lib/config.js) and refuses what this page no longer offers:
// `state.handover` is null while nothing is switched on, otherwise
// { lastDay, moved, name, url }.

import { escapeHtml as esc, formatDay, nowIn } from '../shared/format.js';

// True once members only see the "We moved" page.
export function isMoved(state) {
  return state.handover?.moved === true;
}

// True while a member can still make a new reservation here for `date`.
export function canReserveOn(state, date) {
  const { handover } = state;
  return !handover || (!handover.moved && !(handover.lastDay && date > handover.lastDay));
}

function dayAfter(date) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}

// The banner above the days while a last day is set, or ''.
export function bannerHtml(state) {
  const { handover, config } = state;
  if (!handover?.lastDay || handover.moved) return '';
  const first = dayAfter(handover.lastDay);
  const when = nowIn(config.timeZone).date < first ? `From ${formatDay(first)}, book` : 'Book';
  return `<a class="handover" href="${esc(handover.url)}" data-key="handover"><span>${esc(when)} study rooms at <b>${esc(handover.name)}</b></span><span class="handover-arrow" aria-hidden="true">›</span></a>`;
}

// What the schedule says on a day that is booked at lvz.app.
export function elsewhereHtml({ handover }) {
  return `Book this day at <a href="${esc(handover.url)}" data-key="elsewhere">${esc(handover.name)}</a>.`;
}

// The whole page once booking has moved. Someone who still has a reservation
// here can open it to cancel it or end it early.
export function movedHtml(state, hasReservation) {
  const { name, url } = state.handover;
  return `<h2>We moved</h2>
    <p>Study rooms, whiteboards and TVs are now booked at ${esc(name)}.</p>
    <a class="primary" href="${esc(url)}" data-key="moved-link">Go to ${esc(name)}</a>
    ${hasReservation ? '<button type="button" class="text-button" data-action="mine" data-key="moved-mine">My reservations here</button>' : ''}`;
}
