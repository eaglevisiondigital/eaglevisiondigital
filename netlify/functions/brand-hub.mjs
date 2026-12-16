import { workbench } from '../kelsea/handler.mjs';
import { getContent } from '../brand-hub/content.mjs';
import { hasAccess } from '../brand-hub/access.mjs';
import { html, hub, redirect, reply } from '../brand-hub/http.mjs';
import { renderError, renderGuide, renderHome, renderMockupReview, renderSignIn } from '../brand-hub/view.mjs';

export const config = {
  path: ['/brand-hub', '/brand-hub/*'],
  method: ['GET', 'HEAD'],
  preferStatic: false,
};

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
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return reply(null, 405, { Allow: 'GET, HEAD' });
  }
  if (pathname === '/brand-hub') return redirect(hub);
  const isPage = pathname === hub || /^\/brand-hub\/[a-z0-9-]+\/?$/.test(pathname);

  try {
    if (!hasAccess(context)) {
      if ((!isPage && pathname !== `${hub}kelsea/`) || request.method === 'HEAD') return reply(null, 401);
      return html(renderSignIn(), pathname === hub ? 200 : 401);
    }
    if (pathname === `${hub}kelsea`) return redirect(`${hub}kelsea/`);
    if (pathname.startsWith(`${hub}kelsea/`)) return workbench(request, context);
    const { brands, assets, handoff, date, edition, indexPlaceholder, mockupReview } = await getContent();
    if (pathname === hub) {
      const indexResource = mockupReview && { slug: mockupReview.slug, label: indexPlaceholder };
      return html(renderHome({ brands, handoff, date, edition, indexPlaceholder, indexResource }));
    }
    if (pathname === `${hub}setup.md`) {
      return sendFile(request, Buffer.from(handoff), 'text/markdown; charset=utf-8', 'kelsea-production-handoff-20261209.md');
    }

    const asset = /^\/brand-hub\/([a-z0-9-]+)\/assets\/([a-zA-Z0-9][a-zA-Z0-9._-]*)$/.exec(pathname);
    if (asset) {
      const file = assets[`${asset[1]}/${asset[2]}`];
      return file ? sendFile(request, Buffer.from(file.data, 'base64'), file.type, asset[2]) : reply(null, 404);
    }
    if (isPage) {
      const slug = pathname.slice(hub.length).replace(/\/$/, '');
      if (mockupReview?.slug === slug) {
        return pathname.endsWith('/') ? html(renderMockupReview(mockupReview)) : redirect(`${pathname}/`);
      }
      const brand = brands.find((guide) => guide.slug === slug);
      if (brand) return pathname.endsWith('/') ? html(renderGuide(brand)) : redirect(`${pathname}/`);
    }
    return html(renderError('Page not found', 'Choose a brand from the hub index.'), 404);
  } catch (error) {
    console.error('Brand Hub request failed', {
      requestId: context.requestId,
      name: error?.name,
      code: error?.code,
    });
    if (!isPage || request.method === 'HEAD') return reply(null, 503);
    return html(renderError('Brand Hub unavailable', 'Try again shortly or contact David.'), 503);
  }
}
