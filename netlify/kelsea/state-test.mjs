import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { state } from './state.mjs';

class MemoryStore {
  values = new Map();
  async setJSON(key, data, { onlyIfMatch, onlyIfNew }) {
    assert.ok(onlyIfMatch || onlyIfNew);
    const previous = this.values.get(key);
    if ((onlyIfNew && previous) || (onlyIfMatch && previous?.etag !== onlyIfMatch)) {
      return { modified: false };
    }
    const etag = '"' + createHash('sha256').update(JSON.stringify(data)).digest('hex') + '"';
    this.values.set(key, { data: structuredClone(data), etag });
    return { modified: true, etag };
  }
  async getWithMetadata(key, options) {
    assert.deepEqual(options, { type: 'json', consistency: 'strong' });
    return structuredClone(this.values.get(key) ?? null);
  }
  async get(key, options) { return (await this.getWithMetadata(key, options))?.data ?? null; }
  async list({ prefix }) { return { blobs: [...this.values.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })) }; }
}

const url = 'https://example.test/brand-hub/kelsea/state';
const blank = { recorded: false, edited: false, complete: false, edit: null, revision: null };
const track = { action: 'track', id: 'boss-1', step: 'recorded', value: true, revision: null };
const edit = { action: 'edit', id: 'boss-1', title: 'Title ✨', script: 'Text\n[Cutaway]\nMore text.', revision: null };
const log = { action: 'log', id: randomUUID(), date: '2028-02-29', brand: 'boss', hours: 0.29 };

function client(store = new MemoryStore()) {
  async function send(body, expected = 200, type = 'application/json') {
    const request = new Request(url, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': type },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    const result = await state(request, store);
    assert.equal(result.status, expected);
    const json = await result.json();
    if (expected !== 200) assert.equal(typeof json.error, 'string');
    return json;
  }
  return { send, store };
}

test('reject malformed or oversized updates, unsupported methods and invalid reel edits', async () => {
  const { send, store } = client();
  await send('bad', 400);
  await send('x'.repeat(65537), 413);
  await send(track, 415, 'text/plain');
  assert.equal((await state(new Request(url, { method: 'DELETE' }), store)).status, 405);
  for (const body of [null, [], {}, { action: 'delete' }]) await send(body, 400);
  for (const id of ['boss-0', 'boss-01', 'boss-59', 'renew-57', 'eagle-19', 'constructor', 'boss-1/..', ['boss-1']]) {
    await send({ ...track, id }, 400);
  }
  for (const change of [{ value: 1 }, { step: '__proto__' }, { revision: undefined }, { revision: 'abc' }]) {
    await send({ ...track, ...change }, 400);
  }
  for (const title of [0, '  ', '\nTest', 't'.repeat(301)]) await send({ ...edit, title }, 400);
  for (const script of [null, '\t', '\ud800', 's'.repeat(8001)]) await send({ ...edit, script }, 400);
  assert.equal(store.values.size, 0);
});

test('tracker and script edits survive a second client, then clear without removing unrelated state', async () => {
  const { send, store } = client();
  assert.deepEqual(await send(), { reels: {}, hours: [] });
  const { reel: recorded } = await send(track);
  const { reel: changed } = await send({ ...edit, revision: recorded.revision });
  assert.equal(changed.recorded, true);
  assert.equal(changed.edited, false);
  assert.deepEqual(changed.edit, { title: edit.title, script: edit.script });
  await send({ ...track, step: 'edited', revision: recorded.revision }, 409);
  const { reel: edited } = await send({ ...track, step: 'edited', revision: changed.revision });
  const { reel: complete } = await send({ ...track, step: 'complete', revision: edited.revision });
  assert.ok(complete.recorded && complete.edited && complete.complete);
  const ids = ['boss-58', 'renew-56', 'eagle-18', ...Array.from({ length: 8 }, (_, i) => 'renew-' + (i + 1))];
  await Promise.all(ids.map(id => send({ ...track, id })));
  await send(log);

  const later = client(store).send;
  const snapshot = await later();
  assert.deepEqual(snapshot.reels['boss-1'], complete);
  assert.equal(Object.keys(snapshot.reels).length, ids.length + 1);
  assert.equal(snapshot.hours.length, 1);
  const restored = await later({ action: 'restore', id: edit.id, revision: complete.revision });
  assert.equal(restored.reel.edit, null);
  assert.ok(restored.reel.recorded && restored.reel.edited && restored.reel.complete);
  let current = restored.reel;
  for (const step of ['complete', 'edited', 'recorded']) {
    current = (await later({ ...track, step, value: false, revision: current.revision })).reel;
  }
  assert.deepEqual(current, blank);
  assert.deepEqual(store.values.get('state/reels/boss-1').data, {});
  delete snapshot.reels['boss-1'];
  assert.deepEqual(await later(), snapshot);
});

test('conditional create and update prevent lost reel writes', async () => {
  const store = new MemoryStore();
  let revision = null;
  for (let i = 0; i < 2; i++) {
    const saves = await Promise.all([track, edit].map(body => state(new Request(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, revision }),
    }), store)));
    assert.deepEqual(saves.map(r => r.status).sort(), [200, 409]);
    const { reel } = await saves.find(r => r.ok).json();
    assert.deepEqual((await client(store).send()).reels['boss-1'], reel);
    assert.notEqual(reel.revision, revision);
    revision = reel.revision;
  }
});

test('validate ISO dates, IDs, brand, and decimal time', async () => {
  const { send, store } = client();
  for (const date of ['2026-02-29', '2025-11-31', '2026-1-1', '2026-13-01', '0000-01-01', null]) {
    await send({ ...log, date }, 400);
  }
  for (const hours of [-1, 0, 0.009, 1.001, 24.01, '1']) await send({ ...log, hours }, 400);
  for (const brand of ['__proto__', 'boss-1', ['renew']]) await send({ ...log, brand }, 400);
  await send({ ...log, id: 'test' }, 400);
  await send({ action: 'unlog', id: 'test' }, 400);
  assert.equal(store.values.size, 0);
});

test('concurrent hours writes preserve all entries and enforce 24 hours across brands per day', async () => {
  const { send, store } = client();
  const rows = [log, { ...log, id: randomUUID(), brand: 'eagle', hours: 23.7 },
    { ...log, id: randomUUID(), brand: 'renew', hours: 0.01 }];
  await Promise.all(rows.map(row => send(row)));
  await send({ ...log, id: randomUUID(), hours: 0.01 }, 400);
  await send({ ...log, hours: 1 }, 409);
  const retry = await send(log);
  assert.equal(retry.hours.length, 3);
  const { hours } = await client(store).send();
  assert.deepEqual(hours, rows.map(({ id, date, brand, hours }) => ({ id, date, brand, hours })));
  const another = { ...log, id: randomUUID(), date: '2028-03-01', hours: 24 };
  await send(another);
  await Promise.all([...rows, another].map(({ id }) => send({ action: 'unlog', id })));
  assert.deepEqual(await send({ action: 'unlog', id: log.id }), { hours: [] });
  assert.deepEqual((await send()).hours, []);
  assert.deepEqual(store.values.get('state/hours').data, []);
});
