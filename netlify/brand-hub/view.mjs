const hub = '/brand-hub/';
const dateFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'long',
  timeZone: 'UTC',
});

const styles = `
  :root {
    color-scheme: light;
    --ink: #182330;
    --muted: #48586a;
    --line: #d7e0e8;
    --surface: #ffffff;
    --page: #f4f7fa;
    --action: #243e59;
    --focus: #1267a8;
    --measure: 71rem;
    font: 100% / 1.6 system-ui, sans-serif;
    background: var(--page);
    color: var(--ink);
  }
  *, *::before, *::after { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin: 0; }
  h1, h2, h3, p, ul { margin-block: 0; }
  p + p { margin-block-start: .65rem; }
  h1, h2, h3 { line-height: 1.2; }
  h1 { font-size: clamp(2rem, 5vw, 3.5rem); letter-spacing: -.04em; }
  h2 { font-size: clamp(1.35rem, 3.2vw, 1.8rem); letter-spacing: -.025em; }
  h3 { font-size: 1.025rem; }
  a { color: var(--action); text-underline-offset: .2em; }
  button, textarea, input { font: inherit; }
  button, a, input, textarea { -webkit-tap-highlight-color: transparent; }
  :focus-visible { outline: .18rem solid var(--focus); outline-offset: .2rem; }
  img, video { display: block; max-inline-size: 100%; }
  .wrap { width: min(var(--measure), calc(100% - 2.5rem)); margin-inline: auto; }
  .topbar { background: var(--surface); border-bottom: 1px solid var(--line); }
  .topbar .wrap { min-height: 4.5rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
  .home-link { font-weight: 750; text-decoration: none; color: var(--ink); }
  .home-link:hover { text-decoration: underline; }
  .brand-label { display: block; color: var(--muted); font-size: .8rem; font-weight: 580; }
  .skip-link { position: absolute; inset: .5rem auto auto 1rem; transform: translateY(-200%); z-index: 2; }
  .skip-link:focus { transform: none; }
  main.wrap { padding-block: clamp(2rem, 5vw, 4.2rem) 4rem; }
  .page-head { display: grid; gap: .65rem; margin-block-end: clamp(1.55rem, 4vw, 2.65rem); }
  .page-head p { max-width: 65ch; color: var(--muted); }
  .edition { font-size: .85rem; font-weight: 600; color: var(--muted); }
  .tagline { font-size: 1.14rem; }
  .content { display: grid; gap: 1.25rem; }
  .panel { background: var(--surface); border: 1px solid var(--line); border-radius: .8rem; padding: clamp(1.15rem, 3.3vw, 2rem); display: grid; gap: 1rem; }
  .panel p, .panel .rules { max-width: 78ch; }
  .index { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); list-style: none; padding: 0; gap: .7rem; }
  .index-link { height: 100%; min-height: 4.8rem; display: flex; align-items: center; gap: .8rem; padding: .72rem .85rem; border: 1px solid var(--line); border-radius: .65rem; color: var(--ink); text-decoration: none; background: var(--surface); }
  .index-link:hover { background: #edf3f8; border-color: #97abba; }
  .index-details { display: grid; gap: .24rem; overflow-wrap: anywhere; }
  .thumbnail { width: 3.15rem; height: 2.7rem; flex: none; object-fit: contain; background: #f0f3f6; border-radius: .25rem; }
  .status { color: var(--muted); font-size: .8rem; }
  .index-link .arrow { margin-inline-start: auto; color: var(--action); }
  .button { width: fit-content; display: inline-flex; min-height: 2.75rem; align-items: center; justify-content: center; gap: .45rem; padding: .45rem .85rem; border: 1px solid var(--action); border-radius: .45rem; background: var(--action); color: #fff; font-weight: 680; text-decoration: none; line-height: 1.25; cursor: pointer; }
  .button:hover { background: #152c44; border-color: #152c44; }
  .button.secondary { background: var(--surface); border-color: #a7b7c7; color: var(--action); }
  .button.secondary:hover { background: #eaf1f8; border-color: var(--action); }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: .65rem; }
  .setup-source { width: 100%; min-height: 15rem; resize: vertical; border: 1px solid #9caec0; padding: .8rem; border-radius: .45rem; font: .9rem / 1.52 ui-monospace, monospace; background: var(--page); color: var(--ink); }
  .feedback { display: block; min-height: 1.45em; color: var(--muted); font-size: .9rem; }
  .asset-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: .9rem; list-style: none; padding: 0; }
  .asset { display: flex; flex-direction: column; gap: .75rem; min-width: 0; border: 1px solid var(--line); border-radius: .65rem; padding: .85rem; }
  .asset-head { display: grid; gap: .4rem; }
  .asset-notes { font-size: .92rem; color: var(--muted); }
  .asset-preview { height: 10.5rem; width: 100%; object-fit: contain; border-radius: .35rem; background: #edf1f5; }
  .asset-preview.dark { background: #202c38; }
  .asset .button { margin-block-start: auto; }
  .palette { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: .75rem; list-style: none; padding: 0; }
  .color { display: grid; gap: .35rem; align-content: start; border: 1px solid var(--line); border-radius: .65rem; padding: .75rem; }
  .swatch { height: 2.35rem; width: 100%; border: 1px solid var(--line); border-radius: .3rem; }
  .color code { font-size: .9rem; }
  .rules { padding-inline-start: 1.3rem; }
  .rules li + li { margin-block-start: .45rem; }
  .guide-subsection { display: grid; gap: .45rem; }
  .gap { border-inline-start: .25rem solid #987235; }
  .sign-in { max-width: 29rem; margin-block: min(5vw, 3rem); }
  .sign-in .panel { gap: 1.25rem; }
  .sign-in h1 { font-size: clamp(1.85rem, 6vw, 2.65rem); }
  .login-form, .form-fields, .field { display: grid; gap: .75rem; }
  .field { gap: .25rem; }
  .field label { font-weight: 650; }
  .field input { min-height: 2.9rem; padding: .55rem .65rem; border: 1px solid #899bae; border-radius: .45rem; color: var(--ink); background: var(--surface); }
  .login-form .button { width: 100%; }
  .notice { border: 1px solid #bccbd9; border-radius: .45rem; background: #edf3f8; padding: .75rem; }
  .error { border-color: #d9ada9; background: #fff3f1; color: #722b26; }
  .reset { border-block-start: 1px solid var(--line); padding-block-start: .8rem; }
  .reset summary { color: var(--action); cursor: pointer; width: fit-content; }
  .reset .login-form { margin-block-start: .75rem; }
  @media (max-width: 42rem) {
    .index { grid-template-columns: 1fr; }
    .wrap { width: calc(100% - 1.5rem); }
    .topbar .wrap { min-height: 4rem; }
  }
`;

const copyScript = `
  const copyButton = document.querySelector('[data-copy-setup]');
  const setupSource = document.getElementById('setup-source');
  const feedback = document.getElementById('setup-feedback');
  copyButton.hidden = false;
  copyButton.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(setupSource.value);
      feedback.textContent = 'Setup text copied.';
    } catch {
      setupSource.focus();
      setupSource.select();
      feedback.textContent = 'Setup text selected. Use your device’s copy command.';
    }
  });
`;

const signInScript = `
  const fragment = new URLSearchParams(location.hash.slice(1));
  const inviteToken = fragment.get('invite_token');
  const token = inviteToken || fragment.get('recovery_token');
  if (token) {
    const form = document.getElementById('set-password');
    const heading = document.getElementById('sign-in-heading');
    heading.textContent = inviteToken ? 'Accept invitation' : 'Choose a new password';
    document.title = heading.textContent + ' | Brand Hub';
    form.elements.namedItem('action').value = inviteToken ? 'invite' : 'recovery';
    form.elements.namedItem('token').value = token;
    document.getElementById('sign-in').hidden = true;
    document.getElementById('reset-password').hidden = true;
    form.hidden = false;
    form.elements.namedItem('password').focus();
    history.replaceState(null, '', location.pathname + location.search);
  }
`;

function escapeHtml(value = '') {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, (character) => entities[character]);
}

function action(href, label, attributes = '') {
  return `<a class="button secondary" href="${escapeHtml(href)}"${attributes}>${escapeHtml(label)}</a>`;
}

function assetUrl(slug, file) {
  return `${hub}${encodeURIComponent(slug)}/assets/${encodeURIComponent(file)}`;
}

function editionLine(edition, date) {
  const day = new Date(`${date}T00:00:00Z`);
  const label = Number.isNaN(day.valueOf()) ? date : dateFormat.format(day);
  return `<p class="edition">Edition ${escapeHtml(edition)}${date ? ` · <time datetime="${escapeHtml(date)}">${escapeHtml(label)}</time>` : ''}</p>`;
}

function frame(title, content, { signedIn = false, script = '', customStyles = '' } = {}) {
  const signOut = `
    <form method="post" action="${hub}">
      <input type="hidden" name="action" value="logout">
      <button type="submit" class="button secondary">Sign out</button>
    </form>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow, noarchive">
  <title>${escapeHtml(title)}</title>
  <style nonce="{{NONCE}}">${styles}${customStyles}</style>
</head>
<body>
  <a class="button skip-link" href="#main">Skip to content</a>
  <header class="topbar">
    <div class="wrap">
      ${signedIn ? `<a class="home-link" href="${hub}">Brand Hub<span class="brand-label">Eagle Vision Digital</span></a>` : '<span class="home-link">Brand Hub<span class="brand-label">Eagle Vision Digital</span></span>'}
      ${signedIn ? signOut : ''}
    </div>
  </header>
  ${content}
  ${script ? `<script nonce="{{NONCE}}">${script}</script>` : ''}
</body>
</html>`;
}

function paragraphs(items = []) {
  return items.map((item) => `<p>${escapeHtml(item)}</p>`).join('');
}

function list(items = []) {
  if (!items.length) return '';
  return `<ul class="rules">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
}

function panel(title, body, className = '') {
  if (!body) return '';
  return `<section class="panel${className ? ` ${className}` : ''}"><h2>${escapeHtml(title)}</h2>${body}</section>`;
}

function noticeText(value, error = false) {
  return value ? `<p class="notice${error ? ' error' : ''}" role="${error ? 'alert' : 'status'}">${escapeHtml(value)}</p>` : '';
}

function indexItem(brand) {
  const status = { complete: 'Complete', partial: 'Partial', shell: 'Awaiting assets' };
  return `<li>
    <a class="index-link" href="${hub}${encodeURIComponent(brand.slug)}/">
      ${brand.thumbnail ? `<img class="thumbnail" alt="" width="52" height="45" loading="lazy" src="${assetUrl(brand.slug, brand.thumbnail)}">` : ''}
      <span class="index-details"><strong>${escapeHtml(brand.name)}</strong><span class="status">${escapeHtml(status[brand.status] ?? '')}</span></span>
      <span class="arrow" aria-hidden="true">&#8594;</span>
    </a>
  </li>`;
}

export function renderHome({ brands, handoff, edition, date, notice }) {
  const setup = `
    <div class="actions">
      <button class="button" type="button" data-copy-setup hidden>Copy setup text</button>
      ${action(`${hub}setup.md`, 'Download Markdown', ' download')}
    </div>
    <textarea class="setup-source" id="setup-source" aria-label="Kelsea’s production setup text" readonly spellcheck="false">${escapeHtml(handoff)}</textarea>
    <span class="feedback" id="setup-feedback" role="status"></span>`;
  return frame('Brand Hub | Eagle Vision Digital', `<main id="main" class="wrap">
    <div class="page-head"><h1>Brand Hub</h1></div>
    <div class="content">
      ${noticeText(notice)}
      ${panel('Brand index', `<ul class="index">${brands.map(indexItem).join('')}</ul>`)}
      ${panel('How this hub works', `${editionLine(edition, date)}<p>Use the approved files in each brand guide. Gap notices show what’s still awaiting approval or a source file. Ask David for any missing asset before using it.</p>`)}
      ${panel('Kelsea’s production setup', setup)}
    </div>
  </main>`, { signedIn: true, script: copyScript });
}

const imageExtensions = /\.(avif|gif|ico|jpe?g|png|svg|webp)$/i;
const videoExtensions = /\.(mp4|webm)$/i;
const hexFormat = /^#[a-f\d]{6}$/i;

function assetCards(brand, assets = []) {
  if (!assets.length) return '';
  const cards = assets.map((asset) => {
    const { file, label, note, background } = asset;
    const url = assetUrl(brand.slug, file);
    let preview = '';
    if (imageExtensions.test(file)) {
      preview = `<img src="${url}" alt="${escapeHtml(label)}" class="asset-preview${background === 'dark' ? ' dark' : ''}" loading="lazy">`;
    } else if (videoExtensions.test(file)) {
      preview = `<video class="asset-preview dark" controls preload="none" playsinline src="${url}" aria-label="${escapeHtml(label)}"></video>`;
    }
    const format = file.split('.').at(-1).toUpperCase();
    return `<li class="asset">
      ${preview}
      <div class="asset-head"><h3>${escapeHtml(label)}</h3>${note ? `<p class="asset-notes">${escapeHtml(note)}</p>` : ''}</div>
      ${action(url, `Download ${format}`, ` download aria-label="Download ${escapeHtml(label)} (${escapeHtml(format)})"`)}
    </li>`;
  });
  return `<ul class="asset-list">${cards.join('')}</ul>`;
}

function paletteColors(palette = []) {
  const css = new Set();
  if (!palette.length) return { body: '', css: '' };
  const colors = palette.map(({ name, hex, note }) => {
    let swatch = '';
    if (hexFormat.test(hex)) {
      const colorClass = `swatch-${hex.slice(1).toLowerCase()}`;
      css.add(`.${colorClass} { background-color: ${hex}; }`);
      swatch = `<span aria-hidden="true" class="swatch ${colorClass}"></span>`;
    }
    return `<li class="color">${swatch}<h3>${escapeHtml(name)}</h3>${hex ? `<code>${escapeHtml(hex)}</code>` : ''}${note ? `<p class="asset-notes">${escapeHtml(note)}</p>` : ''}</li>`;
  });
  return { body: `<ul class="palette">${colors.join('')}</ul>`, css: [...css].join('\n') };
}

function websiteLink(brand) {
  const url = brand.website;
  if (!url?.startsWith('https://')) return '';
  return `<p class="actions">${action(url, 'Visit public website ↗', ` aria-label="Visit the ${escapeHtml(brand.name)} public website"`)}</p>`;
}

function guideDocuments(brand) {
  const labels = { 'document.pdf': 'Download guide PDF', 'document.md': 'Download editable Markdown' };
  const links = (brand.documents ?? []).map((file) => labels[file] ? action(assetUrl(brand.slug, file), labels[file], ' download') : '').join('');
  return links ? panel('Guide downloads', `<div class="actions">${links}</div>`) : '';
}

function extras(brand, slot) {
  return (brand.extra ?? [])
    .filter((entry) => (entry.after ?? 'rules') === slot)
    .map((entry) => {
      const subsections = (entry.subsections ?? []).map((part) => `
        <div class="guide-subsection">
          <h3>${escapeHtml(part.title)}</h3>
          ${paragraphs(part.paragraphs)}${list(part.items)}
        </div>`).join('');
      return panel(entry.title, paragraphs(entry.paragraphs) + list(entry.items) + subsections);
    })
    .join('');
}

export function renderGuide(brand) {
  const palette = paletteColors(brand.palette);
  const shell = brand.status === 'shell';
  const details = shell ? '' : `
      ${extras(brand, 'brief')}
      ${panel('Logo and icons', assetCards(brand, brand.logo) || '<p>Approved logo files are pending.</p>')}
      ${extras(brand, 'logo')}
      ${panel('Color palette', palette.body || '<p>A written color palette is pending.</p>')}
      ${extras(brand, 'palette')}
      ${panel('Type and fonts', list(brand.typography) || '<p>An approved type standard is pending.</p>')}
      ${extras(brand, 'typography')}
      ${panel('Usage rules', list(brand.rules) || '<p>Written usage rules are pending.</p>')}
      ${extras(brand, 'rules')}
      ${panel('Campaign and share assets', assetCards(brand, brand.campaign))}
      ${extras(brand, 'campaign')}
      ${guideDocuments(brand)}`;

  return frame(`${brand.name} Brand Guide | Brand Hub`, `<main id="main" class="wrap">
    <div class="page-head">
      ${editionLine(brand.edition, brand.date)}
      <h1>${escapeHtml(brand.name)} Brand Guide</h1>
      ${brand.tagline ? `<p class="tagline">${escapeHtml(brand.tagline)}</p>` : ''}
    </div>
    <div class="content">
      ${panel('The brand at a glance', paragraphs(brand.brief) + websiteLink(brand))}
      ${details}
      ${panel('Missing or awaiting approval', list(brand.gaps), 'gap')}
    </div>
  </main>`, { signedIn: true, customStyles: palette.css });
}

function input(id, label, type, attributes) {
  return `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${type}" type="${type}" ${attributes} required></div>`;
}

export function renderSignIn({ error, notice } = {}) {
  return frame('Sign in | Brand Hub', `<main id="main" class="wrap sign-in">
    <div class="panel">
      <h1 id="sign-in-heading">Sign in</h1>
      ${noticeText(error, true)}
      ${noticeText(notice)}
      <form class="login-form" id="sign-in" method="post" action="${hub}">
        <p>Use the email address on your Brand Hub invitation.</p>
        <input type="hidden" name="action" value="login">
        <div class="form-fields">
          ${input('sign-in-email', 'Email address', 'email', 'autocomplete="username" autocapitalize="none"')}
          ${input('sign-in-password', 'Password', 'password', 'autocomplete="current-password"')}
        </div>
        <button type="submit" class="button">Sign in</button>
      </form>
      <form class="login-form" id="set-password" method="post" action="${hub}" hidden>
        <input type="hidden" name="action" value="invite">
        <input type="hidden" name="token">
        ${input('new-password', 'New password', 'password', 'autocomplete="new-password" minlength="8"')}
        <button type="submit" class="button">Save password</button>
      </form>
      <details class="reset" id="reset-password">
        <summary>Reset your password</summary>
        <form class="login-form" method="post" action="${hub}">
          <input type="hidden" name="action" value="reset">
          ${input('reset-email', 'Email address', 'email', 'autocomplete="username" autocapitalize="none"')}
          <button type="submit" class="button secondary">Send reset link</button>
        </form>
      </details>
    </div>
  </main>`, { script: signInScript });
}

export function renderError(title, message = '') {
  return frame(`${title} | Brand Hub`, `<main id="main" class="wrap sign-in">
    <section class="panel"><h1>${escapeHtml(title)}</h1>${message ? `<p>${escapeHtml(message)}</p>` : ''}${action(hub, 'Return to Brand Hub')}</section>
  </main>`);
}
