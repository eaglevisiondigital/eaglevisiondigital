import { getStore } from '@netlify/blobs';
import { hasAccess } from '../brand-hub/access.mjs';
import { reply } from '../brand-hub/http.mjs';
import { getContent } from '../brand-hub/content.mjs';
import { media, mediaIndex } from './media.mjs';
import { state } from './state.mjs';
import { readRelease } from './release.mjs';

const prefix = '/brand-hub/kelsea/';
const script = 'text/javascript; charset=utf-8';
const routes = new Map([
  ['', 'text/html; charset=utf-8'], ['studio.css', 'text/css; charset=utf-8'],
  ['app.mjs', script], ['uploads.mjs', script], ['earnings.mjs', script], ['copy.mjs', script],
  ['library', 'application/json; charset=utf-8'],
  ['boss-plus-approved.png', 'image/png'], ['eagle-vision-icon.png', 'image/png'],
  ['renew-u-horizontal-corrected-v2.png', 'image/png'],
  ['coach-mike-final.webp', 'image/webp'], ['coach-amy-final.webp', 'image/webp'],
]);

const privacy = {
  'Content-Security-Policy': "default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self' blob:; connect-src 'self'; media-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'",
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

async function resource(path, head) {
  const release = await readRelease();
  const type = routes.get(path);
  let value = release[path || 'index.html'];
  if (!value && type.startsWith('image/')) {
    // Reuse an approved original only when the filename and MIME match exactly.
    const { assets } = await getContent();
    const matches = Object.keys(assets).filter(name => name.endsWith('/' + path));
    const asset = assets['renew-u/' + path] ?? (matches.length === 1 ? assets[matches[0]] : null);
    if (asset?.type === type) value = asset.data;
  }
  if (!value) return reply(null, 404);
  const body = Buffer.from(value, type.startsWith('image/') ? 'base64' : 'utf8');
  return reply(head ? null : body, 200, { ...privacy, 'Content-Type': type, 'Content-Length': String(body.length) });
}

function storage(context) {
  const { context: scope, id } = context.deploy;
  // Only production uses the persistent, site-wide production namespace.
  const name = scope === 'production' ? 'kelsea-production' : 'kelsea-test-' + id;
  return getStore({ name, consistency: 'strong' });
}

export async function workbench(request, context) {
  const { pathname, origin } = new URL(request.url);
  if (!pathname.startsWith(prefix)) return reply(null, 404);
  if (!hasAccess(context)) return reply(null, 401);
  const path = pathname.slice(prefix.length);
  const write = request.method === 'POST';
  const head = request.method === 'HEAD';
  if (write && (request.headers.get('origin') !== origin || request.headers.get('x-kelsea-request') !== '1')) {
    return reply(null, 403);
  }
  if (!write && !head && request.method !== 'GET') return reply(null, 405);
  try {
    if (!write && routes.has(path)) return await resource(path, head);
    let response;
    if (path === 'state') response = await state(request, storage(context));
    else if (path === 'files' && !write) response = Response.json(await mediaIndex(storage(context)));
    else if (path.startsWith('media/')) response = await media(request, storage(context), path);
    else return reply(null, 404);
    return reply(head ? null : response.body, response.status, {
      'Cross-Origin-Resource-Policy': 'same-origin', ...Object.fromEntries(response.headers),
    });
  } catch (error) {
    console.error('Workbench request failed', context.requestId, error?.name, error?.code);
    return reply(null, 503);
  }
}
