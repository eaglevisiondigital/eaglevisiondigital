import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { media, mediaIndex } from './media.mjs';

const chunk = 3 * 1024 * 1024;

class MemoryStore {
  values = new Map();
  async set(key, input, { onlyIfMatch, onlyIfNew } = {}) {
    const previous = this.values.get(key);
    if ((onlyIfNew && previous) || (onlyIfMatch && previous?.etag !== onlyIfMatch)) {
      return { modified: false };
    }
    const data = Buffer.from(input);
    const etag = '"' + createHash('sha256').update(data).digest('hex') + '"';
    this.values.set(key, { data, etag });
    return { modified: true, etag };
  }
  async setJSON(key, data, options) {
    return this.set(key, JSON.stringify(data), options);
  }
  async getWithMetadata(key, { type }) {
    const entry = this.values.get(key);
    if (!entry) return null;
    return { data: type === 'json' ? JSON.parse(entry.data) : Uint8Array.from(entry.data).buffer, etag: entry.etag };
  }
  async get(key, options) { return (await this.getWithMetadata(key, options))?.data ?? null; }
  async list({ prefix }) { return { blobs: [...this.values.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })) }; }
  async delete(key) { this.values.delete(key); }
}

function client(store, slot = 'boss-1') {
  const path = 'media/' + slot;
  function request(query = '', options) {
    return media(new Request('https://example.test/brand-hub/kelsea/' + path + query, options), store, path);
  }
  const post = (body, type, query) => request(query, {
    method: 'POST',
    body: type ? body : JSON.stringify(body),
    headers: { 'Content-Type': type ?? 'application/json' },
  });
  const get = (range, query = '', method = 'GET') => request(query, { method, headers: range ? { Range: range } : {} });
  const start = (size, previous = null, name = 'Résumé.mp4', type = 'video/mp4') => post({ action: 'start', name, size, previous, type });
  const part = (id, number, body) => post(body, 'application/octet-stream', '?upload=' + id + '&part=' + number);
  const finish = id => post({ action: 'finish', id });
  const cancel = id => post({ action: 'cancel', id });
  const del = id => post({ action: 'delete', id });
  const upload = async (data, previous = null, name, type) => {
    const init = await start(data.length, previous, name, type);
    assert.equal(init.status, 200);
    const { id, chunkSize } = await init.json();
    assert.equal(chunkSize, chunk);
    for (let i = 0; i < data.length; i += chunk) {
      const res = await part(id, i / chunk, data.subarray(i, i + chunk));
      assert.equal(res.status, 200);
    }
    const res = await finish(id);
    assert.equal(res.status, 200);
    return res.json();
  };
  return { get, post, start, part, finish, cancel, del, upload };
}
function fakeVideo(size) {
  const data = Buffer.alloc(size, 110);
  data.write('ftypisom', 4);
  return data;
}

test('bounded slot ids, MIME types, file sizes and part sequences', async () => {
  const store = new MemoryStore();
  for (const slot of ['', 'boss-0', 'boss-59', 'boss-01', 'renew-57', 'eagle-19', 'photo/assets', 'boss-1/../x', 'constructor']) {
    assert.equal((await client(store, slot).start(120)).status, 404);
  }
  const { start, post, part, finish, cancel } = client(store, 'eagle-18');
  for (const invalid of [0, -1, 12.3, 513 * 1024 * 1024]) assert.equal((await start(invalid)).status, 413);
  for (const invalid of ['../test.mp4', 'a\r.mp4', 'foo\\bar.mp4', '\ud800.mp4']) assert.equal((await start(120, null, invalid)).status, 400);
  for (const invalid of ['file.gif', 'test.html', 'test.webm']) assert.equal((await start(120, null, invalid)).status, 415);
  assert.equal((await post('bad', 'application/json')).status, 400);
  const { id } = await (await start(chunk + 1)).json();
  assert.equal((await part(id, 2, Buffer.alloc(1))).status, 400);
  assert.equal((await part(id, 0, Buffer.alloc(1))).status, 400);
  assert.equal((await part(id, 0, Buffer.alloc(chunk))).status, 415);
  assert.equal((await part(id, 1, Buffer.alloc(1))).status, 200);
  assert.equal((await finish(id)).status, 409);
  assert.equal((await client(store, 'boss-1').finish(id)).status, 409);
  assert.deepEqual(await mediaIndex(store), {});
  assert.equal((await cancel(id)).status, 200);
  assert.equal(store.values.size, 0);
  assert.equal((await part(id, 1, Buffer.alloc(1))).status, 410);
});

test('multichunk video, exact ranges, download, replacement, cleanup', async () => {
  const store = new MemoryStore();
  const c = client(store, 'renew-56');
  const data = fakeVideo(chunk * 2 + 4);
  data.write('hello', chunk - 2);
  data.write('tail', data.length - 4);
  const file = await c.upload(data);
  assert.deepEqual(await mediaIndex(store), { 'renew-56': file });
  const head = await c.get(null, '', 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(Number(head.headers.get('content-length')), data.length);
  assert.equal(await head.text(), '');
  const crossing = await c.get('bytes=' + (chunk - 2) + '-' + (chunk + 2));
  assert.equal(crossing.status, 206);
  assert.equal(await crossing.text(), 'hello');
  const tail = await c.get('bytes=-4');
  assert.equal(await tail.text(), 'tail');
  for (const range of ['bytes=1-0', 'bytes=' + data.length + '-', 'bytes=-', 'bytes=-0', 'bytes=0-2,4-6']) {
    assert.equal((await c.get(range)).status, 416);
  }
  const list = [];
  for (let offset = 0; offset < data.length; offset += chunk) {
    const r = await c.get('bytes=' + offset + '-', '?id=' + file.id + '&download=1');
    assert.equal(r.status, 206);
    assert.match(r.headers.get('content-disposition'), /^attachment;.*R%C3%A9sum%C3%A9\.mp4/);
    list.push(Buffer.from(await r.arrayBuffer()));
  }
  assert.deepEqual(Buffer.concat(list), data);
  assert.equal((await c.get(null, '?download=1')).status, 413);
  assert.equal((await c.start(60)).status, 409);
  const updated = await c.upload(fakeVideo(65), file.id);
  assert.equal((await c.get(null, '?id=' + file.id)).status, 404);
  assert.equal((await c.del(file.id)).status, 409);
  assert.equal((await c.get(null, '?download=1')).status, 200);
  assert.equal((await c.del(updated.id)).status, 200);
  assert.equal((await c.get()).status, 404);
  assert.deepEqual(await mediaIndex(store), {});
  assert.equal(store.values.size, 1);
  assert.equal(await store.get('media/current/renew-56', { type: 'json' }).then(v => Object.keys(v).length), 0);
});

test('parallel completion cannot replace or cancel another upload', async () => {
  const store = new MemoryStore(), c = client(store, 'boss-58');
  const ids = await Promise.all([0, 1].map(async () => {
    const { id } = await (await c.start(100)).json();
    await c.part(id, 0, fakeVideo(100));
    return id;
  }));
  const results = await Promise.all(ids.map(c.finish));
  assert.deepEqual(results.map(x => x.status).sort(), [200, 409]);
  const file = await results.find(x => x.ok).json();
  assert.equal((await c.cancel(file.id)).status, 409);
  assert.equal((await c.finish(file.id)).status, 200);
  assert.equal((await c.get()).status, 200);
  assert.equal((await c.del(file.id)).status, 200);
  assert.deepEqual(await mediaIndex(store), {});
});

test('photo JPEG, replacement, delete, and stale-state rejection', async () => {
  const store = new MemoryStore(), c = client(store, 'photo');
  const data = Buffer.from('ffd8ffe000000000ffd9', 'hex');
  assert.equal((await c.post(Buffer.alloc(10), 'image/jpeg')).status, 415);
  assert.equal((await c.post(Buffer.alloc(chunk + 1), 'image/jpeg')).status, 413);
  const old = await (await c.post(data, 'image/jpeg')).json();
  assert.equal((await c.post(data, 'image/jpeg')).status, 409);
  const file = await (await c.post(data, 'image/jpeg', '?previous=' + old.id)).json();
  assert.deepEqual(await mediaIndex(store), { photo: file });
  assert.equal((await c.get(null, '?id=' + old.id)).status, 404);
  assert.equal((await c.del(file.id)).status, 200);
  assert.equal((await c.get()).status, 404);
  assert.deepEqual(await mediaIndex(store), {});
  assert.equal(store.values.size, 1);
});
