import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { getContentKey } from './content.mjs';

const cookieName = '__Secure-brand_hub';
const cookiePath = '/brand-hub';
const maxAge = 60 * 60 * 24 * 30;

export function getAccessCode() {
  const code = process.env.BRAND_HUB_ACCESS_CODE;
  return code && code.trim() ? code : null;
}

function digest(value) {
  return createHash('sha256').update(value).digest();
}

export function matchesCode(candidate, code) {
  return timingSafeEqual(digest(candidate), digest(code));
}

function signature(payload, code) {
  return createHmac('sha256', getContentKey())
    .update('brand-hub/shared-access/v1\0')
    .update(digest(code))
    .update(payload)
    .digest();
}

export function openSession(context, code) {
  const expires = Math.floor(Date.now() / 1000) + maxAge;
  const payload = `${expires}.${randomBytes(18).toString('base64url')}`;
  context.cookies.set({
    name: cookieName,
    value: `${payload}.${signature(payload, code).toString('base64url')}`,
    path: cookiePath,
    maxAge,
    sameSite: 'Lax',
    secure: true,
    httpOnly: true,
  });
}

export function closeSession(context) {
  context.cookies.delete({ name: cookieName, path: cookiePath });
}

export function hasAccess(context) {
  const code = getAccessCode();
  if (!code) return false;

  const cookie = context.cookies.get(cookieName);
  const parts = /^(\d{1,13})\.([\w-]{24})\.([\w-]{43})$/.exec(cookie ?? '');
  if (!parts || Number(parts[1]) <= Math.floor(Date.now() / 1000)) return false;

  try {
    const expected = signature(`${parts[1]}.${parts[2]}`, code);
    return timingSafeEqual(expected, Buffer.from(parts[3], 'base64url'));
  } catch {
    return false;
  }
}
