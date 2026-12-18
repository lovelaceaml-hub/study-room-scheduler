'use strict';

// The deployed Cloud Functions, called the way Firebase calls them, against an
// in-memory Firestore. Nothing here can reach Google: getFirestore is replaced
// before index.js loads (initializeApp itself makes no requests), and
// FIRESTORE_EMULATOR_HOST points at a closed local port in case anything slips
// through. The PIN is fictional.

process.env.GCLOUD_PROJECT = 'demo-study-rooms';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:1';
process.env.STUDY_ROOM_ADMIN_PIN = '2468';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { mock, beforeEach } = require('node:test');
const firestore = require('firebase-admin/firestore');
const config = require('../lib/config');
const { FakeFirestore } = require('./support/fake-firestore');
const { THURSDAY, SATURDAY, useFixedClock, setClock, local, seedBooking, call, hasCode } = require('./support/fixtures');

const db = new FakeFirestore();
firestore.getFirestore = () => db;
const functions = require('../index.js');

useFixedClock();
beforeEach(() => {
  db.clear();
  process.env.STUDY_ROOM_ADMIN_PIN = '2468';
});

const PIN = '2468';
const MINUTE = 60 * 1000;
const sha256 = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const run = (name, uid, data = {}, address) => functions[name].run(call(uid, data, address));
const signIn = async (uid = 'admin-device') => (await run('adminStartSession', uid, { pin: PIN })).sessionToken;
const sessionOf = token => db.read('adminSessions', sha256(token));

const member = {
  date: SATURDAY, start: '11:00', end: '12:00', resourceType: 'room', purpose: 'other', name: 'Brother Sam Sample', reservedFor: 'Study'
};

// A plain request and response, as the HTTP function gets them.
async function fetchLobby(method = 'GET') {
  const response = { statusCode: 200, headers: {}, body: undefined };
  response.set = (key, value) => { response.headers[key] = value; return response; };
  response.status = code => { response.statusCode = code; return response; };
  response.send = body => { response.body = body; return response; };
  response.json = body => { response.body = body; return response; };
  await functions.publicLobbySchedule({ method, headers: {}, url: '/' }, response);
  return response;
}

// Deploying drops any function not listed here, so a change to this list is a
// change to what is live.
test('the endpoints are exactly these', () => {
  assert.deepEqual(Object.keys(functions).sort(), [
    'adminBookingAction', 'adminEndSession', 'adminNoteAction', 'adminSchedule', 'adminStartSession',
    'memberCancelBooking', 'memberEndBookingEarly', 'memberSchedule', 'memberSubmitBooking', 'publicLobbySchedule'
  ]);
});

test('a mistake in config.js stops the functions from loading', () => {
  const path = require.resolve('../index.js');
  config.SPECIAL_DAYS.push({ date: '2026-10-5', opens: '2026-10-01', services: [] });
  delete require.cache[path];
  assert.throws(() => require(path), /Fix functions\/lib\/config.js: SPECIAL_DAYS 2026-10-5/);
});

// ---------- Members ----------

test('member endpoints refuse signed-out calls', async () => {
  for (const name of ['memberSchedule', 'memberSubmitBooking', 'memberCancelBooking', 'memberEndBookingEarly']) {
    await assert.rejects(run(name, null, { ...member, bookingId: 'a', end: '11:30' }), hasCode('unauthenticated'), name);
  }
  assert.equal(db.all('bookings').length, 0);
});

test('the member schedule has every active reservation, plus only this device\'s others', async () => {
  seedBooking(db, 'theirs', { ownerUid: 'device-b', assignments: { room: 'room-1' } });
  seedBooking(db, 'their-cancel', { ownerUid: 'device-b', status: 'cancelled', start: '12:00', end: '13:00', assignments: { room: 'room-2' } });
  seedBooking(db, 'my-cancel', { ownerUid: 'device-a', status: 'cancelled', start: '13:00', end: '14:00', assignments: { room: 'room-2' } });
  seedBooking(db, 'mine', { ownerUid: 'device-a', start: '16:00', end: '17:00', assignments: { room: 'room-3' } });
  seedBooking(db, 'tuesday', { ownerUid: 'device-a', date: '2026-10-06', assignments: { room: 'room-3' } });
  const view = await run('memberSchedule', 'device-a');
  assert.equal(view.version, 2);
  assert.equal(view.serverTime, Date.now(), 'the server time, so pages can correct a wrong device clock');
  assert.deepEqual(view.days.map(day => day.date), ['2026-10-01', '2026-10-02', SATURDAY, '2026-10-04']);
  assert.deepEqual(view.bookings.map(row => [row.id, row.mine]), [['mine', true], ['theirs', false]]);
  assert.deepEqual(view.mine.map(row => [row.id, row.status]), [['mine', 'approved'], ['my-cancel', 'cancelled']]);
  assert.equal(JSON.stringify(view).includes('device-b'), false);
});

test('a member books, ends early and cancels through the endpoints', async () => {
  const booked = await run('memberSubmitBooking', 'device-a', { ...member, end: '12:30', requestId: 'endpoint-0123456789' });
  assert.deepEqual(booked, { id: 'r-endpoint-0123456789', unit: 'room-1', takeover: false });
  assert.deepEqual(await run('memberSubmitBooking', 'device-a', { ...member, end: '12:30', requestId: 'endpoint-0123456789' }), { ...booked, repeated: true });
  assert.deepEqual(await run('memberEndBookingEarly', 'device-a', { bookingId: booked.id, end: '12:00' }), { end: '12:00' });
  assert.deepEqual(await run('memberCancelBooking', 'device-a', { bookingId: booked.id }), { ok: true });
  assert.equal(db.read('bookings', booked.id).cancelledBy, 'member');
  await assert.rejects(run('memberSubmitBooking', 'device-a', { ...member, name: ' ' }), { code: 'invalid-argument', message: 'Your name is required.' });
  await assert.rejects(run('memberSubmitBooking', 'device-a', { ...member, takeoverUnit: 'wb-1' }), { code: 'invalid-argument', message: 'Choose a valid unit.' });
  await assert.rejects(run('memberSubmitBooking', 'device-a', { ...member, allowTakeover: true }),
    { code: 'invalid-argument', message: 'This page is out of date. Reload the page and try again.' });
});

test('a retry whose first answer was lost gets that answer, even after the start time', async () => {
  setClock(local(SATURDAY, '10:59:30'));
  const first = await run('memberSubmitBooking', 'device-a', { ...member, requestId: 'lost-answer-0123456789' });
  setClock(local(SATURDAY, '11:20:05'));
  assert.deepEqual(await run('memberSubmitBooking', 'device-a', { ...member, requestId: 'lost-answer-0123456789' }), { ...first, repeated: true });
  await assert.rejects(run('memberSubmitBooking', 'device-a', { ...member, requestId: 'a-new-request-0123456789' }),
    { code: 'invalid-argument', message: 'That start time has already passed. Choose a later time.' });
  await assert.rejects(run('memberSubmitBooking', 'device-b', { ...member, start: '16:00', end: '17:00', requestId: 'lost-answer-0123456789' }),
    { code: 'permission-denied', message: 'Reload the page and try again.' }, 'another device cannot reuse the id');
});

test('one device may make any number of reservations, on one day and in a row', async () => {
  const starts = ['11:00', '12:00', '13:00', '16:00', '17:00', '18:00', '21:00', '22:00'];
  for (const start of starts) {
    await run('memberSubmitBooking', 'device-a', { ...member, start, end: `${Number(start.slice(0, 2)) + 1}:00` });
  }
  await run('memberSubmitBooking', 'device-a', { ...member, start: '15:30', end: '16:00' });
  const mine = (await run('memberSchedule', 'device-a')).mine.filter(item => item.date === member.date && item.status === 'approved');
  assert.equal(mine.length, starts.length + 1);
});

// ---------- Moving to lvz.app (HANDOVER in config.js) ----------

const SUNDAY = '2026-10-04';
const handover = changes => Object.assign(config.HANDOVER, changes);
const adminBooking = (sessionToken, data) => run('adminBookingAction', 'admin-device', { sessionToken, ...data });
const adminAdds = (token, date, fields = {}) => adminBooking(token, {
  action: 'add',
  booking: {
    date, start: '16:00', end: '17:00', name: 'Brother Sam Sample', purpose: 'other',
    reservedFor: 'Study', assignments: { room: 'room-4' }, ...fields
  }
});
const adminRestores = (token, bookingId, assignments = { room: 'room-3' }) => adminBooking(token, {
  action: 'restore', bookingId, assignments
});

test('with both settings off, members book every open day and the page is told nothing', async () => {
  for (const date of ['2026-10-01', '2026-10-02', SATURDAY, SUNDAY]) {
    assert.equal((await run('memberSubmitBooking', 'device-a', { ...member, date })).unit, 'room-1', date);
  }
  assert.equal((await run('memberSchedule', 'device-a')).handover, null);
});

test('with a last day, members book through that day and not after it', async () => {
  handover({ lastDay: SATURDAY });
  const refusal = { code: 'invalid-argument', message: 'From Sunday, October 4, book study rooms at lvz.app.' };
  await run('memberSubmitBooking', 'device-a', { ...member, date: '2026-10-02' });
  assert.equal((await run('memberSubmitBooking', 'device-a', member)).unit, 'room-1', 'the last day itself');
  seedBooking(db, 'theirs', { date: SUNDAY, assignments: { room: 'room-2' } });
  const before = db.all('bookings').length;
  const later = { ...member, date: SUNDAY };
  await assert.rejects(run('memberSubmitBooking', 'device-a', later), refusal);
  await assert.rejects(run('memberSubmitBooking', 'device-a', { ...later, resourceType: 'tv' }), refusal, 'TVs and whiteboards too');
  await assert.rejects(run('memberSubmitBooking', 'device-a', { ...later, purpose: 'contact', requestedUnit: 'room-2', takeoverUnit: 'room-2', forceOverride: true }),
    refusal, 'nor with a Force override');
  assert.equal(db.all('bookings').length, before, 'nothing was saved');
  const view = await run('memberSchedule', 'device-a');
  assert.deepEqual(view.handover, { lastDay: SATURDAY, moved: false, name: 'lvz.app', url: 'https://lvz.app/modules/study-rooms' });
  assert.deepEqual(view.days.map(day => day.date), ['2026-10-01', '2026-10-02', SATURDAY, SUNDAY], 'later days stay in view');
});

test('Admin can add and restore through the last day, but cannot add, hold, restore or assign units later', async () => {
  handover({ lastDay: SATURDAY });
  const special = '2026-10-10';
  config.SPECIAL_DAYS.push({ date: special, opens: '2026-10-01', services: [] });
  const token = await signIn();
  const cutoff = { code: 'failed-precondition', message: 'From Sunday, October 4, book study rooms at lvz.app.' };

  for (const date of ['2026-10-02', SATURDAY]) {
    const added = await adminAdds(token, date);
    assert.equal(db.read('bookings', added.id).date, date);
    await adminBooking(token, { action: 'cancel', bookingId: added.id });
    await adminRestores(token, added.id);
    assert.equal(db.read('bookings', added.id).status, 'approved');
  }
  seedBooking(db, 'cancelled', { date: SUNDAY, status: 'cancelled', assignments: { room: 'room-1' } });
  seedBooking(db, 'overridden', { date: SUNDAY, status: 'overridden' });
  seedBooking(db, 'partial', { date: special, needs: { room: true, tv: true }, assignments: { tv: 'tv-1' } });
  db.seed('privateBookingNotes', 'cancelled', { note: 'Existing note' });
  const bookingState = () => ({ bookings: db.all('bookings'), notes: db.all('privateBookingNotes') });
  const before = bookingState();
  await assert.rejects(adminAdds(token, SUNDAY, { note: 'Do not save this' }), cutoff);
  await assert.rejects(adminAdds(token, special, { purpose: 'blocked', assignments: { tv: 'tv-1', whiteboard: 'wb-1' } }), cutoff);
  for (const id of ['cancelled', 'overridden', 'partial']) {
    await assert.rejects(adminRestores(token, id), cutoff);
  }
  assert.deepEqual(bookingState(), before);

  const shortened = await adminBooking(token, { action: 'end-early', bookingId: 'partial', end: '11:30' });
  assert.equal(shortened.end, '11:30');
  assert.equal((await adminBooking(token, { action: 'cancel', bookingId: 'partial' })).ok, true);
  assert.equal(db.read('bookings', 'partial').status, 'cancelled');
  const view = await run('adminSchedule', 'admin-device', { sessionToken: token });
  assert.ok(view.days.some(day => day.date === special), 'Admin can still see the special opening');
});

test('once the last day is over, members are still refused', async () => {
  handover({ lastDay: '2026-09-30' });
  await assert.rejects(run('memberSubmitBooking', 'device-a', { ...member, date: '2026-10-01' }),
    { code: 'invalid-argument', message: 'From Thursday, October 1, book study rooms at lvz.app.' });
});

test('once moved, members cannot book and Admin still follows the last day until it is cleared', async () => {
  seedBooking(db, 'theirs', { assignments: { room: 'room-1' } });
  const lobby = (await fetchLobby()).body;
  const stored = JSON.stringify(db.all('bookings'));
  handover({ lastDay: SATURDAY, moved: true });
  for (const date of ['2026-10-01', SATURDAY, SUNDAY]) {
    await assert.rejects(run('memberSubmitBooking', 'device-a', { ...member, date }),
      { code: 'invalid-argument', message: 'Study room booking has moved to lvz.app. Reserve there instead.' }, date);
  }
  assert.equal(JSON.stringify(db.all('bookings')), stored);
  assert.deepEqual((await fetchLobby()).body, lobby, 'the public feed is exactly the same');
  assert.equal((await run('memberSchedule', 'device-a')).handover.moved, true);
  const token = await signIn();
  const cutoff = { code: 'failed-precondition', message: 'From Sunday, October 4, book study rooms at lvz.app.' };
  await assert.rejects(adminAdds(token, SUNDAY), cutoff);
  seedBooking(db, 'cancelled-later', { date: SUNDAY, status: 'cancelled', assignments: { room: 'room-2' } });
  await assert.rejects(adminRestores(token, 'cancelled-later'), cutoff);

  handover({ lastDay: '' });
  const added = await adminAdds(token, SUNDAY);
  assert.equal(db.read('bookings', added.id).date, SUNDAY);
  assert.equal((await adminRestores(token, 'cancelled-later')).ok, true);
  assert.equal(db.read('bookings', 'cancelled-later').status, 'approved');
  await assert.rejects(run('memberSubmitBooking', 'device-a', { ...member, date: SUNDAY }),
    { code: 'invalid-argument', message: 'Study room booking has moved to lvz.app. Reserve there instead.' });

  handover({ moved: false });
  assert.equal((await run('memberSubmitBooking', 'device-a', { ...member, date: SUNDAY })).unit, 'room-1', 'switched off again, members book as before');
});

test('with either setting on, members still cancel, end early and get a lost answer again', async () => {
  for (const on of [{ lastDay: '2026-10-02', moved: false }, { lastDay: '', moved: true }]) {
    db.clear();
    handover({ lastDay: '', moved: false });
    const request = { ...member, end: '12:30', requestId: 'handover-0123456789' };
    const booked = await run('memberSubmitBooking', 'device-a', request);
    handover(on);
    assert.deepEqual(await run('memberSubmitBooking', 'device-a', request), { ...booked, repeated: true });
    assert.deepEqual(await run('memberEndBookingEarly', 'device-a', { bookingId: booked.id, end: '12:00' }), { end: '12:00' });
    assert.deepEqual(await run('memberCancelBooking', 'device-a', { bookingId: booked.id }), { ok: true });
    assert.equal((await run('memberSchedule', 'device-a')).mine[0].status, 'cancelled');
  }
});

// ---------- Lobby TV ----------

test('the lobby gets public rows only, with CORS and caching', async () => {
  seedBooking(db, 'room', { name: 'Sister Grace Park', assignments: { room: 'room-1' } });
  seedBooking(db, 'hold', { name: 'Private Person', purpose: 'blocked', reservedFor: 'Secret reason', ownerUid: null, assignments: { room: 'room-2' } });
  seedBooking(db, 'gone', { name: 'Cancelled Person', status: 'cancelled', assignments: { room: 'room-3' } });
  seedBooking(db, 'board', { name: 'Board Person', needs: { whiteboard: true }, assignments: { whiteboard: 'wb-1' } });
  const response = await fetchLobby();
  assert.equal(response.statusCode, 200);
  assert.deepEqual(Object.keys(response.body), ['version', 'generatedAt', 'config', 'days', 'bookings']);
  assert.equal(response.body.generatedAt, THURSDAY.toISOString());
  assert.deepEqual(response.body.days.map(day => day.date), ['2026-10-01', '2026-10-02', SATURDAY, '2026-10-04']);
  assert.deepEqual(response.body.bookings, [
    { date: SATURDAY, start: '11:00', end: '12:00', room: 'room-2', name: 'Reserved' },
    { date: SATURDAY, start: '11:00', end: '12:00', room: 'room-1', name: 'S Grace' }
  ]);
  const text = JSON.stringify(response.body);
  for (const secret of ['Secret reason', 'Private Person', 'Cancelled', 'Board Person', 'owner-', 'Park']) assert.equal(text.includes(secret), false, secret);
  assert.equal(response.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(response.headers['Cache-Control'], 'public, max-age=0, s-maxage=60');
  assert.equal(response.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal((await fetchLobby('HEAD')).statusCode, 200);
});

test('the lobby answers OPTIONS with 204 and other methods with 405', async () => {
  const options = await fetchLobby('OPTIONS');
  assert.deepEqual([options.statusCode, options.headers['Access-Control-Allow-Methods']], [204, 'GET, HEAD, OPTIONS']);
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const refused = await fetchLobby(method);
    assert.deepEqual([refused.statusCode, refused.headers.Allow, refused.body], [405, 'GET, HEAD, OPTIONS', ''], method);
  }
});

// ---------- Admin ----------

test('Admin sign-in returns how long the session lasts, and refuses when no PIN is set up', async () => {
  const started = await run('adminStartSession', 'admin-device', { pin: PIN });
  assert.equal(started.expiresInMs, 20 * MINUTE);
  assert.equal(started.expiresAt, THURSDAY.getTime() + 20 * MINUTE);
  await assert.rejects(run('adminStartSession', 'admin-device', { pin: '0000' }), { code: 'permission-denied', message: 'That PIN is not correct.' });
  process.env.STUDY_ROOM_ADMIN_PIN = '';
  await assert.rejects(run('adminStartSession', 'admin-device', { pin: '' }), { code: 'failed-precondition', message: 'Admin is not set up.' });
  await assert.rejects(run('adminSchedule', 'admin-device', { sessionToken: started.sessionToken }), { code: 'failed-precondition', message: 'Admin is not set up.' });
});

const ADMIN_CALLS = [
  ['adminSchedule', {}],
  ['adminEndSession', {}],
  ['adminBookingAction', { action: 'add', booking: { date: SATURDAY, start: '11:00', end: '12:00', name: 'Hold', purpose: 'blocked', assignments: { room: 'room-4' } } }],
  ['adminBookingAction', { action: 'cancel', bookingId: 'target' }],
  ['adminBookingAction', { action: 'restore', bookingId: 'gone', assignments: { room: 'room-3' } }],
  ['adminBookingAction', { action: 'end-early', bookingId: 'target', end: '11:30' }],
  ['adminBookingAction', { action: 'remove-old' }],
  ['adminBookingAction', { action: 'unknown' }],
  ['adminNoteAction', { action: 'read', bookingIds: ['target'] }],
  ['adminNoteAction', { action: 'save', bookingId: 'target', note: 'Changed' }]
];

test('every Admin endpoint and action refuses a call without a valid session', async () => {
  for (const [name, data] of ADMIN_CALLS) {
    db.clear();
    seedBooking(db, 'target', { assignments: { room: 'room-1' } });
    seedBooking(db, 'gone', { status: 'cancelled', assignments: { room: 'room-3' } });
    seedBooking(db, 'old', { date: '2026-01-03' });
    db.seed('privateBookingNotes', 'target', { note: 'Private' });
    const before = JSON.stringify([...db.store]);
    const label = `${name} ${data.action || ''}`;
    await assert.rejects(run(name, null, data), hasCode('unauthenticated'), label);
    await assert.rejects(run(name, 'admin-device', data), { code: 'permission-denied', message: 'Admin is locked.' }, label);
    await assert.rejects(run(name, 'admin-device', { ...data, sessionToken: 'short' }), { code: 'permission-denied', message: 'Admin is locked.' }, label);
    await assert.rejects(run(name, 'admin-device', { ...data, sessionToken: 'x'.repeat(43) }), hasCode('permission-denied'), label);
    const theirs = await signIn('other-device');
    await assert.rejects(run(name, 'admin-device', { ...data, sessionToken: theirs }), hasCode('permission-denied'), `${label}: another device's session`);
    const expired = await signIn();
    mock.timers.tick(20 * MINUTE);
    await assert.rejects(run(name, 'admin-device', { ...data, sessionToken: expired }), hasCode('permission-denied'), `${label}: expired`);
    mock.timers.setTime(THURSDAY.getTime());
    const after = [...db.store].filter(([path]) => !path.startsWith('adminSessions/') && !path.startsWith('adminRateLimits/'));
    const unchanged = JSON.parse(before).filter(([path]) => !path.startsWith('adminSessions/') && !path.startsWith('adminRateLimits/'));
    assert.equal(JSON.stringify(after), JSON.stringify(unchanged), `${label} changed nothing`);
  }
});

test('Admin sees every reservation in any status, with notes, and reading does not extend the session', async () => {
  seedBooking(db, 'live', { assignments: { room: 'room-1' }, createdAt: firestore.Timestamp.fromMillis(1000) });
  seedBooking(db, 'gone', { status: 'cancelled', cancelledBy: 'admin', assignments: { room: 'room-2' } });
  seedBooking(db, 'replaced', { status: 'overridden', assignments: {} });
  db.seed('privateBookingNotes', 'live', { note: 'Keys at the desk' });
  const token = await signIn();
  mock.timers.tick(5 * MINUTE);
  const view = await run('adminSchedule', 'admin-device', { sessionToken: token });
  assert.deepEqual(Object.keys(view), ['serverTime', 'config', 'days', 'bookings']);
  assert.equal(view.serverTime, Date.now());
  assert.deepEqual(view.bookings.map(row => [row.id, row.status, row.note, row.byAdmin, row.restorable]), [
    ['gone', 'cancelled', '', true, true], ['live', 'approved', 'Keys at the desk', false, false], ['replaced', 'overridden', '', false, true]
  ]);
  assert.equal(view.bookings[1].createdAt, 1000);
  for (const row of view.bookings) assert.equal('ownerUid' in row || 'updatedBy' in row, false);
  assert.equal(sessionOf(token).expiresAt.toMillis(), THURSDAY.getTime() + 20 * MINUTE);
});

test('every Admin change keeps Admin unlocked for another 20 minutes and says so', async () => {
  seedBooking(db, 'target', { start: '11:00', end: '13:00', assignments: { room: 'room-1' } });
  seedBooking(db, 'old', { date: '2026-01-03' });
  const token = await signIn();
  const admin = (name, data) => run(name, 'admin-device', { ...data, sessionToken: token });
  const expect = async (name, data, result) => {
    mock.timers.tick(10 * MINUTE);
    assert.deepEqual(await admin(name, data), { ...result, expiresInMs: 20 * MINUTE }, `${name} ${data.action}`);
    assert.equal(sessionOf(token).expiresAt.toMillis(), Date.now() + 20 * MINUTE);
  };
  await expect('adminBookingAction', { action: 'end-early', bookingId: 'target', end: '12:00' }, { end: '12:00' });
  await expect('adminNoteAction', { action: 'save', bookingId: 'target', note: 'Changed' }, { ok: true });
  await expect('adminBookingAction', { action: 'cancel', bookingId: 'target' }, { ok: true });
  await expect('adminBookingAction', { action: 'restore', bookingId: 'target', assignments: { room: 'room-2' } }, { ok: true });
  await expect('adminBookingAction', { action: 'remove-old' }, { removed: 1, more: false });
  mock.timers.tick(10 * MINUTE);
  const added = await admin('adminBookingAction', { action: 'add', booking: { date: SATURDAY, start: '16:00', end: '17:00', name: 'Hold', purpose: 'blocked', assignments: { room: 'room-4' } } });
  assert.deepEqual(Object.keys(added), ['id', 'expiresInMs']);
  assert.deepEqual(await admin('adminNoteAction', { action: 'read', bookingIds: ['target'] }), { notes: { target: 'Changed' } });
  assert.equal(db.read('bookings', 'target').cancelledBy, undefined);

  // Reading for 20 minutes without a change locks Admin.
  mock.timers.tick(19 * MINUTE);
  await admin('adminSchedule', {});
  mock.timers.tick(MINUTE);
  await assert.rejects(admin('adminSchedule', {}), { code: 'permission-denied', message: 'Your Admin session ended. Enter the PIN again.' });
});

test('Admin input errors name the problem', async () => {
  const token = await signIn();
  const admin = data => run('adminBookingAction', 'admin-device', { ...data, sessionToken: token });
  await assert.rejects(admin({ action: 'unknown' }), { code: 'invalid-argument', message: 'Unknown Admin action.' });
  await assert.rejects(admin({ action: 'add', booking: { date: SATURDAY, start: '11:00', end: '12:00', name: '', purpose: 'blocked', assignments: { room: 'room-1' } } }),
    { code: 'invalid-argument', message: 'Name is required.' });
  await assert.rejects(admin({ action: 'cancel', bookingId: 'missing' }), hasCode('not-found'));
  await assert.rejects(run('adminNoteAction', 'admin-device', { action: 'delete', sessionToken: token }), { code: 'invalid-argument', message: 'Unknown note action.' });
  await assert.rejects(run('adminBookingAction', 'admin-device', { sessionToken: token }), { code: 'invalid-argument', message: 'Unknown Admin action.' });
});

test('signing out ends the session', async () => {
  const token = await signIn();
  assert.deepEqual(await run('adminEndSession', 'admin-device', { sessionToken: token }), { ok: true });
  assert.equal(sessionOf(token), undefined);
  await assert.rejects(run('adminSchedule', 'admin-device', { sessionToken: token }), hasCode('permission-denied'));
});
