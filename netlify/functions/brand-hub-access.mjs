import { closeSession, getAccessCode, matchesCode, openSession } from '../brand-hub/access.mjs';
import { html, hub, redirect, reply } from '../brand-hub/http.mjs';
import { renderSignIn } from '../brand-hub/view.mjs';

export const config = {
  path: ['/brand-hub', '/brand-hub/'],
  method: 'POST',
  preferStatic: false,
  rateLimit: {
    windowLimit: 8,
    windowSize: 60,
    aggregateBy: ['domain', 'ip'],
  },
};

export default async function handle(request, context) {
  const { origin, pathname } = new URL(request.url);
  if (pathname !== hub && pathname !== '/brand-hub') return reply(null, 404);
  if (request.method !== 'POST') return reply(null, 405, { Allow: 'POST' });

  if (request.headers.get('origin') !== origin) {
    return html(renderSignIn({ error: 'Open the hub directly and try again.' }), 403);
  }
  if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
    return reply('Unsupported form', 415);
  }
  const body = await request.text();
  if (body.length > 4096) return reply('Form is too large', 413);
  const form = new URLSearchParams(body);
  const action = form.get('action');
  if (action === 'logout') {
    closeSession(context);
    return redirect(hub);
  }
  if (action !== 'unlock') return reply('Unsupported form', 400);

  const code = getAccessCode();
  if (!code) {
    return html(renderSignIn({ error: 'The Brand Hub is closed. Contact David for access.' }), 503);
  }
  const candidate = form.get('code');
  if (!candidate || candidate.length > 1024 || !matchesCode(candidate, code)) {
    return html(renderSignIn({ error: 'The access code does not match. Try again.' }), 401);
  }
  try {
    openSession(context, code);
    return redirect(hub);
  } catch {
    return html(renderSignIn({ error: 'The Brand Hub is temporarily unavailable.' }), 503);
  }
}
