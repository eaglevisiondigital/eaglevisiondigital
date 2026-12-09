import { randomBytes } from 'node:crypto';

export const hub = '/brand-hub/';
const privateHeaders = {
  'Cache-Control': 'private, no-store, max-age=0',
  'Netlify-CDN-Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

export function reply(body, status, headers = {}) {
  return new Response(body, { status, headers: { ...privateHeaders, ...headers } });
}

export function html(markup, status = 200) {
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

export function redirect(location) {
  return reply(null, 303, { Location: location });
}
