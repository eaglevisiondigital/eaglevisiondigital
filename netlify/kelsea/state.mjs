import { randomUUID } from 'node:crypto';

const limits = { boss: 58, renew: 56, eagle: 18 };
const steps = ['recorded', 'edited', 'complete'];
const blank = { recorded: false, edited: false, complete: false, edit: null, revision: null };
const prefix = 'state/reels/';
const ledger = 'state/hours';
const read = { type: 'json', consistency: 'strong' };
const fail = (error, status = 400) => Response.json({ error }, { status });
const staleReel = () => fail('This reel changed on another device. Refresh before saving.', 409);
const uuid = id => typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);

function validReel(id) {
  const match = typeof id === 'string' && /^(boss|renew|eagle)-([1-9]\d?)$/.exec(id);
  return match && Number(match[2]) <= limits[match[1]];
}

function validText(text, length) {
  return typeof text === 'string' && text.length <= length && text.trim() && text.isWellFormed()
    && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text);
}

async function save(store, key, before, data) {
  if (before && !before.etag) return false;
  const condition = before ? { onlyIfMatch: before.etag } : { onlyIfNew: true };
  return (await store.setJSON(key, data, condition)).modified;
}

async function getReels(store) {
  const reels = {};
  const { blobs } = await store.list({ prefix });
  // A full book can have dozens of edits. Bound concurrent requests to the store.
  for (let i = 0; i < blobs.length; i += 8) {
    await Promise.all(blobs.slice(i, i + 8).map(async ({ key }) => {
      const id = key.slice(prefix.length);
      if (!validReel(id)) return;
      const reel = await store.get(key, read);
      if (reel?.revision) reels[id] = reel;
    }));
  }
  return reels;
}

async function updateReel(store, { id, revision, action, step, value, title, script }) {
  if (!validReel(id) || (revision !== null && !uuid(revision))) return fail('Invalid reel or revision.');
  if (action === 'track' && (!steps.includes(step) || typeof value !== 'boolean')) {
    return fail('Select a valid production step.');
  }
  if (action === 'edit' && (!validText(title, 300) || /[\r\n]/.test(title) || !validText(script, 8000))) {
    return fail('Enter a title up to 300 characters and a script up to 8,000 characters.');
  }

  const key = prefix + id;
  const before = await store.getWithMetadata(key, read);
  const reel = { ...blank, ...before?.data };
  if (reel.revision !== revision) return staleReel();
  if (action === 'track') reel[step] = value;
  else reel.edit = action === 'edit' ? { title, script } : null;
  const active = reel.edit || steps.some(name => reel[name]);
  reel.revision = active ? randomUUID() : null;
  // A conditional empty write clears user data without a delete racing the next edit.
  if (!await save(store, key, before, active ? reel : {})) return staleReel();
  return Response.json({ reel });
}

function validDate(date) {
  if (typeof date !== 'string' || !/^(?!0000)\d{4}-\d\d-\d\d$/.test(date)) return false;
  const parsed = new Date(date + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

const units = hours => Math.round(hours * 100);

async function updateHours(store, { action, id, date, brand, hours }) {
  if (!uuid(id)) return fail('Invalid hours entry.');
  if (action === 'log') {
    if (!validDate(date)) return fail('Choose a valid date.');
    if (typeof brand !== 'string' || !Object.hasOwn(limits, brand)) return fail('Choose a brand.');
    if (!Number.isFinite(hours) || hours < 0.01 || hours > 24 || units(hours) / 100 !== hours) {
      return fail('Enter 0.01 to 24 hours, with up to two decimal places.');
    }
  }

  // One ledger makes daily limits across brands and unique entry IDs atomic.
  // Reapply the individual operation on a fresh version if another save wins.
  for (let attempt = 0; attempt < 4; attempt++) {
    const before = await store.getWithMetadata(ledger, read);
    const entries = before?.data ?? [];
    const existing = entries.find(item => item.id === id);
    if (action === 'log') {
      if (existing) {
        if (existing.date !== date || existing.brand !== brand || existing.hours !== hours) {
          return fail('This entry already exists. Refresh the log.', 409);
        }
        return Response.json({ hours: entries });
      }
      const daily = entries.reduce((sum, item) => sum + (item.date === date ? units(item.hours) : 0), 0);
      if (daily + units(hours) > 2400) return fail('Daily hours across all brands cannot exceed 24.');
    } else if (!existing) {
      return Response.json({ hours: entries });
    }
    const next = action === 'log'
      ? [...entries, { id, date, brand, hours }]
      : entries.filter(item => item.id !== id);
    if (await save(store, ledger, before, next)) return Response.json({ hours: next });
  }
  return fail('The hours log changed. Refresh and try again.', 409);
}

// Called after the shared session and write-origin checks, with a strong site store.
export async function state(request, store) {
  if (request.method === 'GET') {
    const [reels, hours] = await Promise.all([getReels(store), store.get(ledger, read)]);
    return Response.json({ reels, hours: hours ?? [] });
  }
  if (request.method !== 'POST') return fail('Use GET or POST.', 405);
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return fail('Expected JSON.', 415);
  }
  const text = await request.text();
  if (text.length > 65536) return fail('This update is too large.', 413);
  let body;
  try { body = JSON.parse(text); } catch { return fail('Invalid update.'); }
  if (['track', 'edit', 'restore'].includes(body?.action)) return updateReel(store, body);
  if (['log', 'unlog'].includes(body?.action)) return updateHours(store, body);
  return fail('Unknown update.');
}
