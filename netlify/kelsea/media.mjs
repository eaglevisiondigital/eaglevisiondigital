import { randomUUID } from 'node:crypto';

// Keep binary requests and Range responses below the base64-adjusted function cap.
const chunkSize = 3 * 1024 * 1024;
const maxVideo = 512 * 1024 * 1024;
const maxAge = 24 * 60 * 60 * 1000;
const currentPrefix = 'media/current/';
const types = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };
const ok = () => Response.json({ ok: true });
const fail = (error, status = 400) => Response.json({ error }, { status });
const conflict = () => fail('This file changed on another device. Refresh and try again.', 409);
const validId = id => typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
const parts = id => `media/parts/${id}/`;
const count = file => Math.ceil(file.size / chunkSize);

function validSlot(slot) {
  if (slot === 'photo') return true;
  const match = /^(boss|renew|eagle)-([1-9]\d?)$/.exec(slot);
  return match && Number(match[2]) <= { boss: 58, renew: 56, eagle: 18 }[match[1]];
}

async function batches(items, task) {
  for (let i = 0; i < items.length; i += 8) await Promise.all(items.slice(i, i + 8).map(task));
}

export async function mediaIndex(store) {
  const files = {};
  const { blobs } = await store.list({ prefix: currentPrefix });
  await batches(blobs, async ({ key }) => {
    const slot = key.slice(currentPrefix.length);
    if (!validSlot(slot)) return;
    const file = await store.get(key, { type: 'json' });
    if (file?.id) files[slot] = file;
  });
  return files;
}

async function clearParts(store, id) {
  const { blobs } = await store.list({ prefix: parts(id) });
  await batches(blobs, ({ key }) => store.delete(key));
}

// Switch only the small pointer once all parts are present. A failed replacement
// leaves the old file intact. An empty pointer clears a slot without an unsafe
// unconditional delete racing another device's upload.
async function publish(store, slot, before, file) {
  const condition = before ? { onlyIfMatch: before.etag } : { onlyIfNew: true };
  const { modified } = await store.setJSON(currentPrefix + slot, file, condition);
  if (!modified) {
    if (file.id) await clearParts(store, file.id);
    return conflict();
  }
  if (before?.data.id) await clearParts(store, before.data.id);
  return file.id ? Response.json(file) : ok();
}

function matchesFormat(data, type) {
  const b = Buffer.from(data);
  if (type === 'image/jpeg') return b.length >= 8 && b.readUIntBE(0, 3) === 0xffd8ff && b.readUInt16BE(b.length - 2) === 0xffd9;
  if (b.length < 12) return false;
  if (type === 'video/webm') return b.readUInt32BE() === 0x1a45dfa3;
  const box = b.toString('latin1', 4, 8);
  return box === 'ftyp' || (type === 'video/quicktime' && ['moov', 'wide', 'mdat'].includes(box));
}

async function start(store, prefix, { name, size, type, previous }, current) {
  if ((previous ?? null) !== (current?.id ?? null)) return conflict();
  if (!Number.isSafeInteger(size) || size < 12 || size > maxVideo) return fail('Choose a video up to 512 MB.', 413);
  if (typeof name !== 'string' || !name.trim() || name.length > 255 || !name.isWellFormed() ||
      /[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name)) return fail('Rename this file and try again.');
  const ext = /\.(mp4|m4v|mov|webm)$/i.exec(name)?.[1].toLowerCase();
  const mime = types[ext];
  const alias = { m4v: 'video/x-m4v', mov: 'video/mov' }[ext];
  if (!mime || ![undefined, '', 'application/octet-stream', mime, alias].includes(type)) {
    return fail('Choose an MP4, MOV or WebM video.', 415);
  }

  // Reclaim abandoned uploads on the next attempt for this reel.
  const { blobs } = await store.list({ prefix });
  await batches(blobs, async ({ key }) => {
    const old = await store.get(key, { type: 'json' });
    if (!old || old.created > Date.now() - maxAge || old.file.id === current?.id) return;
    await clearParts(store, old.file.id);
    await store.delete(key);
  });

  const id = randomUUID();
  const file = { name, size, type: mime, id };
  await store.setJSON(prefix + id, { file, previous: previous ?? null, created: Date.now() });
  return Response.json({ id, chunkSize });
}

async function uploadPart(request, store, upload, part) {
  const { file } = upload;
  if (!/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) >= count(file)) return fail('Invalid upload part.');
  const data = await request.arrayBuffer();
  if (data.byteLength !== Math.min(chunkSize, file.size - Number(part) * chunkSize)) return fail('Incomplete upload part.');
  if (part === '0' && !matchesFormat(data, file.type)) return fail('This file does not match its video format.', 415);
  // A retry after a lost response must not overwrite a previously accepted part.
  await store.set(parts(file.id) + part, data, { onlyIfNew: true });
  return ok();
}

async function receive(request, store, slot, query) {
  const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const prefix = `media/pending/${slot}/`;
  if (contentType === 'application/octet-stream' && slot !== 'photo') {
    const id = query.get('upload');
    if (!validId(id)) return fail('Invalid upload.');
    const upload = await store.get(prefix + id, { type: 'json' });
    if (!upload || upload.closed || Date.now() - upload.created > maxAge) return fail('Start a new upload.', 410);
    return uploadPart(request, store, upload, query.get('part'));
  }

  const before = await store.getWithMetadata(currentPrefix + slot, { type: 'json' });
  const current = before?.data;
  if (contentType === 'image/jpeg' && slot === 'photo') {
    if ((query.get('previous') || null) !== (current?.id ?? null)) return conflict();
    const data = await request.arrayBuffer();
    if (data.byteLength > chunkSize) return fail('Choose a smaller photo.', 413);
    if (!matchesFormat(data, contentType)) return fail('Choose a JPEG photo.', 415);
    const id = randomUUID();
    await store.set(parts(id) + '0', data);
    return publish(store, slot, before, { id, name: 'profile.jpg', size: data.byteLength, type: contentType });
  }

  if (contentType !== 'application/json') return fail('Unsupported upload format.', 415);
  const text = await request.text();
  if (text.length > 4096) return fail('Invalid upload information.', 413);
  let body;
  try { body = JSON.parse(text); } catch { return fail('Invalid upload information.'); }
  if (body?.action === 'start' && slot !== 'photo') return start(store, prefix, body, current);
  if (!validId(body?.id)) return fail('Invalid file.');
  const { action, id } = body;
  if (action === 'delete') return id === current?.id ? publish(store, slot, before, {}) : conflict();
  if (!['finish', 'cancel'].includes(action) || slot === 'photo') return fail('Invalid upload action.');
  if (current?.id === id) return action === 'finish' ? Response.json(current) : conflict();

  const key = prefix + id;
  const pending = await store.getWithMetadata(key, { type: 'json' });
  if (!pending || pending.data.closed) return fail('This upload is closed.', 409);
  const { file, previous, created } = pending.data;
  if (action === 'finish') {
    if (Date.now() - created > maxAge) return fail('Start a new upload.', 410);
    if ((current?.id ?? null) !== previous) return conflict();
    const { blobs } = await store.list({ prefix: parts(id) });
    // Parts are immutable, length-checked and numbered from zero to count - 1.
    if (blobs.length !== count(file)) return fail('Some parts are missing. Finish uploading first.', 409);
  }
  // Only one finish or cancellation can own this upload.
  const lock = await store.setJSON(key, { ...pending.data, closed: true }, { onlyIfMatch: pending.etag });
  if (!lock.modified) return conflict();
  if (action === 'cancel') await clearParts(store, id);
  const result = action === 'finish' ? await publish(store, slot, before, file) : ok();
  await store.delete(key);
  return result;
}

function disposition(file, download) {
  const fallback = file.name.replace(/[^a-zA-Z0-9 ._-]/g, '_');
  const encoded = encodeURIComponent(file.name).replace(/['()*]/g, ch => '%' + ch.charCodeAt(0).toString(16));
  return `${download ? 'attachment' : 'inline'}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

async function serve(request, store, slot, query) {
  const file = await store.get(currentPrefix + slot, { type: 'json' });
  if (!file?.id || (query.has('id') && query.get('id') !== file.id)) return fail('File not found.', 404);
  const { size, id, type } = file;
  const download = query.get('download') === '1';
  const headers = new Headers({
    'Content-Type': type,
    'Content-Disposition': disposition(file, download),
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; media-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    'Cache-Control': 'private, no-store',
    'ETag': `"${id}"`,
  });
  const range = request.headers.get('range');
  const head = request.method === 'HEAD';
  let start = 0, end = size - 1;
  if (range !== null) {
    const m = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
    const from = Number(m?.[1]), to = Number(m?.[2]);
    if (!m || !Number.isSafeInteger(from) || !Number.isSafeInteger(to) ||
        (!m[1] && !to) || from >= size || (m[1] && m[2] && from > to)) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    }
    start = m[1] ? from : Math.max(0, size - to);
    if (m[1] && m[2]) end = Math.min(end, to);
  } else if (!head && download && size > chunkSize) {
    return fail('Download large videos from the reel in Kelsea Hub.', 413);
  }
  if (!head || range !== null) end = Math.min(end, start + chunkSize - 1);
  const partial = range !== null || end < size - 1;
  if (partial) headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  const init = { status: partial ? 206 : 200, headers };
  if (head) return new Response(null, init);
  const chunks = [];
  for (let i = Math.floor(start / chunkSize); i <= Math.floor(end / chunkSize); i++) {
    const data = await store.get(parts(id) + i, { type: 'arrayBuffer' });
    if (!data) return fail('This file changed. Reload the reel.', 409);
    const offset = i * chunkSize;
    chunks.push(Buffer.from(data).subarray(Math.max(0, start - offset), end + 1 - offset));
  }
  return new Response(Buffer.concat(chunks), init);
}

// Called only after the shared Brand Hub session and write-origin checks.
export async function media(request, store, path) {
  const slot = /^media\/([^/]+)\/?$/.exec(path)?.[1];
  if (!validSlot(slot)) return fail('File not found.', 404);
  const query = new URL(request.url).searchParams;
  if (request.method === 'POST') return receive(request, store, slot, query);
  if (['GET', 'HEAD'].includes(request.method)) return serve(request, store, slot, query);
  return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD, POST' } });
}
