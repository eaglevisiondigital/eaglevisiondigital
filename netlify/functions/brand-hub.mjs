import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  acceptInvite, getSettings, getUser, login, logout, recoverPassword,
  requestPasswordRecovery, verifyRequestOrigin,
} from '@netlify/identity';
import { getContent, getContentKey } from '../brand-hub/content.mjs';
import { renderError, renderGuide, renderHome, renderSignIn } from '../brand-hub/view.mjs';

const hub = '/brand-hub/';
const cookieName = '__Secure-brand_hub';
const maxAge = 60 * 60 * 12;
const privateHeaders = {
  'Cache-Control': 'private, no-store, max-age=0',
  'Netlify-CDN-Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

export const config = {
  path: ['/brand-hub', '/brand-hub/*'],
  preferStatic: false,
};

function reply(body, status, headers = {}) {
  return new Response(body, { status, headers: { ...privateHeaders, ...headers } });
}

function html(markup, status = 200) {
  const nonce = randomBytes(18).toString('base64');
  return reply(markup.replaceAll('{{NONCE}}', nonce), status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': [
      "default-src 'none'", `style-src 'nonce-${nonce}'`, `script-src 'nonce-${nonce}'`,
      "img-src 'self'", "media-src 'self'", "form-action 'self'", "base-uri 'none'",
      "frame-ancestors 'none'",
    ].join('; '),
  });
}

function redirect(location) {
  return reply(null, 303, { Location: location });
}

function sessionSignature(body) {
  const purpose = Buffer.from('brand-hub/session/v1');
  const key = hkdfSync('sha256', getContentKey(), Buffer.alloc(0), purpose, 32);
  return createHmac('sha256', key).update(body).digest();
}

function writeSession(context, user) {
  if (!user.id || !user.updatedAt) throw new Error('Identity did not return an account version');
  const session = Buffer.from(JSON.stringify({
    id: user.id,
    updatedAt: user.updatedAt,
    expires: Math.floor(Date.now() / 1000) + maxAge,
  })).toString('base64url');
  context.cookies.set({
    name: cookieName,
    value: `${session}.${sessionSignature(session).toString('base64url')}`,
    path: '/brand-hub',
    maxAge,
    sameSite: 'lax',
    secure: true,
    httpOnly: true,
  });
}

function readSession(context) {
  const value = context.cookies.get(cookieName);
  if (!value || !/^[\w-]{1,600}\.[\w-]{43}$/.test(value)) return null;
  const [body, digest] = value.split('.');
  const received = Buffer.from(digest, 'base64url');
  const expected = sessionSignature(body);
  if (received.length !== expected.length || !timingSafeEqual(expected, received)) return null;
  const session = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  return session.expires > Math.floor(Date.now() / 1000) ? session : null;
}

function hasHubRole(user) {
  return user?.id && user.createdAt && user.confirmedAt && user.updatedAt &&
    user.roles?.includes('brand-hub');
}

async function authenticate(context) {
  const session = readSession(context);
  if (!session) return false;
  // Require a live Identity record. JWT-only fallback lacks account timestamps.
  const user = await getUser();
  return hasHubRole(user) && user.id === session.id && user.updatedAt === session.updatedAt;
}

async function handleAccountPost(request, context) {
  try {
    verifyRequestOrigin(request);
  } catch {
    return html(renderSignIn({ error: 'Open the hub directly and try again.' }), 403);
  }

  if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
    return reply('Unsupported form', 415);
  }
  const body = await request.text();
  if (body.length > 8192) return reply('Form is too large', 413);
  const form = new URLSearchParams(body);
  const action = form.get('action');

  if (action === 'logout') {
    context.cookies.delete({ name: cookieName, path: '/brand-hub' });
    try {
      await logout();
    } catch {
      // The hub session is cleared even when the provider is unavailable.
    }
    return redirect(hub);
  }
  if (!['login', 'invite', 'reset', 'recovery'].includes(action)) {
    return reply('Unsupported form', 400);
  }

  try {
    if (!(await getSettings()).disableSignup) throw new Error('Identity is not invite-only');
    getContentKey();
  } catch {
    return html(renderSignIn({ error: 'Sign-in is unavailable. Contact David for access.' }), 503);
  }

  const email = form.get('email')?.trim();
  const password = form.get('password');
  const token = form.get('token');
  try {
    if (action === 'reset') {
      if (email) await requestPasswordRecovery(email).catch(() => {});
      return html(renderSignIn({ notice: 'If the email belongs to an account, a reset link will arrive shortly.' }));
    }

    let user;
    if (action === 'login' && email && password) user = await login(email, password);
    if (action === 'invite' && token && password) {
      const invited = await acceptInvite(token, password);
      if (invited.email) user = await login(invited.email, password);
    }
    if (action === 'recovery' && token && password) {
      const recovered = await recoverPassword(token, password);
      if (recovered.email) user = await login(recovered.email, password);
    }
    if (!hasHubRole(user)) {
      await logout();
      return html(renderSignIn({ notice: 'Contact David to confirm Brand Hub access for this account.' }), 403);
    }
    writeSession(context, user);
    return redirect(hub);
  } catch {
    const error = action === 'login' ? 'Sign-in failed. Check your email and password.' :
      'This link could not be used. Open the original email to retry or ask David for a fresh link.';
    return html(renderSignIn({ error }), 401);
  }
}

function sendFile(request, data, type, name) {
  const headers = {
    'Content-Type': type,
    'Content-Disposition': `${type.startsWith('image/') || type.startsWith('video/') ? 'inline' : 'attachment'}; filename="${name}"`,
    'Accept-Ranges': 'bytes',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  };
  const range = request.headers.get('range');
  if (!range) {
    return reply(request.method === 'HEAD' ? null : data, 200, {
      ...headers, 'Content-Length': String(data.length),
    });
  }

  const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
  const start = parts?.[1] ? Number(parts[1]) : Math.max(0, data.length - Number(parts?.[2]));
  const end = parts?.[1] && parts[2] ? Math.min(Number(parts[2]), data.length - 1) : data.length - 1;
  if (!parts || start >= data.length || start > end || !Number.isSafeInteger(start)) {
    return reply(null, 416, { ...headers, 'Content-Range': `bytes */${data.length}` });
  }

  return reply(request.method === 'HEAD' ? null : data.subarray(start, end + 1), 206, {
    ...headers,
    'Content-Range': `bytes ${start}-${end}/${data.length}`,
    'Content-Length': String(end - start + 1),
  });
}

export default async function handle(request, context) {
  const { pathname } = new URL(request.url);
  if (pathname !== '/brand-hub' && !pathname.startsWith(hub)) return reply('Not found', 404);
  if (request.method === 'POST' && (pathname === hub || pathname === '/brand-hub')) {
    return handleAccountPost(request, context);
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return reply(null, 405, { Allow: 'GET, HEAD, POST' });
  }
  if (pathname === '/brand-hub') return redirect(hub);
  const isPage = pathname === hub || /^\/brand-hub\/[a-z0-9-]+\/?$/.test(pathname);

  try {
    if (!(await authenticate(context))) {
      if (!isPage || request.method === 'HEAD') return reply(null, 401);
      return html(renderSignIn(), pathname === hub ? 200 : 401);
    }
    const { brands, assets, handoff, date, edition } = await getContent();
    if (pathname === hub) return html(renderHome({ brands, handoff, date, edition }));
    if (pathname === `${hub}setup.md`) {
      return sendFile(request, Buffer.from(handoff), 'text/markdown; charset=utf-8', 'kelsea-production-handoff-20261209.md');
    }

    const asset = /^\/brand-hub\/([a-z0-9-]+)\/assets\/([a-zA-Z0-9][a-zA-Z0-9._-]*)$/.exec(pathname);
    if (asset) {
      const file = assets[`${asset[1]}/${asset[2]}`];
      return file ? sendFile(request, Buffer.from(file.data, 'base64'), file.type, asset[2]) : reply(null, 404);
    }
    if (isPage) {
      const brand = brands.find(({ slug }) => `${hub}${slug}` === pathname.replace(/\/$/, ''));
      if (brand) return pathname.endsWith('/') ? html(renderGuide(brand)) : redirect(`${pathname}/`);
    }
    return html(renderError('Page not found', 'Choose a brand from the hub index.'), 404);
  } catch {
    if (!isPage || request.method === 'HEAD') return reply(null, 503);
    return html(renderError('Brand Hub unavailable', 'Try again shortly or contact David.'), 503);
  }
}
