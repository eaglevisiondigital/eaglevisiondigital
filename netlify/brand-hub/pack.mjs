import { spawnSync } from 'node:child_process';
import { createCipheriv, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { getContentKey } from './content.mjs';

const brandOrder = [
  'eagle-vision-digital', 'eagle-vision-capital-systems', 'revitalized-academy',
  'the-boss', 'global-propel', 'propel-contractor-suite',
  'dustin-courageous', 'lockliel', 'remnant-nation', 'renew-u',
];

const mediaTypes = {
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/vnd.microsoft.icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.md': 'text/markdown; charset=utf-8',
  '.mov': 'video/quicktime',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webm': 'video/webm',
  '.webp': 'image/webp',
  '.zip': 'application/zip',
};

function assetList(assets = []) {
  return assets.map(({ file, label, note }) => `${label} (${file})${note ? ` — ${note}` : ''}`);
}

function markdownList(items = []) {
  return items.map((item) => `- ${item}`).join('\n');
}

function markdownExtra({ title, paragraphs = [], items, subsections = [], links = [] }) {
  return [
    `## ${title}`, ...paragraphs, markdownList(items),
    ...subsections.flatMap((part) => [
      `### ${part.title}`, ...(part.paragraphs ?? []), markdownList(part.items),
    ]),
    markdownList(links.filter(({ url }) => url?.startsWith('https://'))
      .map(({ url, label }) => `[${label}](<${url}>)`)),
  ].filter(Boolean).join('\n\n');
}

function markdown(brand) {
  const sections = [
    ['brief', 'The brand at a glance', brand.brief],
    ['logo', 'Logo and icons', assetList(brand.logo)],
    ['palette', 'Color palette', brand.palette.map(({ name, hex, note }) =>
      `${name} ${hex ?? ''}${note ? ` — ${note}` : ''}`.trim())],
    ['typography', 'Type and fonts', brand.typography],
    ['rules', 'Usage rules', brand.rules],
    ['campaign', 'Campaign and share assets', assetList(brand.campaign)],
    ['gaps', 'Missing or awaiting approval', brand.gaps],
  ];
  return [
    `# ${brand.name} Brand Guide`,
    `Edition ${brand.edition} · ${brand.date}`,
    brand.tagline,
    brand.website && `[Visit the public website](${brand.website})`,
    ...sections.flatMap(([slot, title, items]) => [
      items.length && `## ${title}\n\n${markdownList(items)}`,
      ...(brand.extra ?? []).filter((entry) => (entry.after ?? 'rules') === slot).map(markdownExtra),
    ]),
  ].filter(Boolean).join('\n\n') + '\n';
}

async function addDocuments(directory, brand) {
  if (brand.status === 'shell') return [];
  const md = join(directory, 'document.md');
  const pdf = join(directory, 'document.pdf');
  if (brand.slug !== 'revitalized-academy') {
    await writeFile(md, markdown(brand));
    const result = spawnSync('pandoc', [
      md, '--pdf-engine=xelatex', '-V', 'geometry:margin=0.8in',
      '-V', 'mainfont=DejaVu Sans', '-o', pdf,
    ], { encoding: 'utf8' });
    if (result.error || result.status !== 0) throw new Error(`PDF generation failed for ${brand.slug}`);
  }
  return ['document.pdf', 'document.md'];
}

async function addAssets(assets, directory, slug, filenames) {
  for (const file of filenames) {
    const type = mediaTypes[extname(file).toLowerCase()];
    if (!type || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(file)) throw new Error(`Unsupported file for ${slug}`);
    const data = await readFile(join(directory, file));
    if (data.byteLength > 4 * 1024 * 1024) throw new Error(`File exceeds the function response cap for ${slug}`);
    assets[`${slug}/${file}`] = { type, data: data.toString('base64') };
  }
}

async function readOptional(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return '';
  }
}

if (!process.argv[2]) throw new Error('Provide the private content directory');
const source = resolve(process.argv[2]);
const sourceRelative = relative(process.cwd(), source);
if (!sourceRelative.startsWith('../')) throw new Error('Keep the private content directory outside Git');

const indexPlaceholder = await readOptional(join(source, 'index-placeholder.txt'));
const reviewSource = await readOptional(join(source, 'mockup-review.json'));
const payload = {
  edition: '1.3',
  date: '2026-12-10',
  handoff: await readFile(join(source, 'setup.md'), 'utf8'),
  indexPlaceholder: indexPlaceholder.trim(),
  brands: [],
  assets: {},
};

for (const slug of brandOrder) {
  const directory = join(source, 'brands', slug);
  const brand = { logo: [], palette: [], typography: [], rules: [], campaign: [], ...JSON.parse(await readFile(join(directory, 'guide.json'), 'utf8')), slug };
  brand.documents = await addDocuments(directory, brand);
  payload.brands.push(brand);

  const filenames = new Set([
    ...brand.logo.map(({ file }) => file), ...brand.campaign.map(({ file }) => file),
    ...brand.documents,
  ]);
  if (brand.thumbnail && !filenames.has(brand.thumbnail)) throw new Error(`Unknown thumbnail for ${slug}`);
  if (brand.status === 'shell' && filenames.size) throw new Error(`Shell contains assets for ${slug}`);

  await addAssets(payload.assets, directory, slug, filenames);
}

if (reviewSource) {
  const review = JSON.parse(reviewSource);
  const { slug, concepts } = review;
  if (typeof slug !== 'string' || !/^[a-z0-9-]+$/.test(slug) || brandOrder.includes(slug)) {
    throw new Error('Invalid mockup review path');
  }
  await addAssets(payload.assets, join(source, 'brands', slug), slug, concepts.map(({ file }) => file));
  payload.mockupReview = review;
}

const nonce = randomBytes(12);
const cipher = createCipheriv('aes-256-gcm', getContentKey(), nonce);
const compressed = gzipSync(JSON.stringify(payload));
const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
await writeFile('netlify/brand-hub/content.enc', Buffer.concat([nonce, cipher.getAuthTag(), encrypted]));
console.log(`Packed ${payload.brands.length} guides and ${Object.keys(payload.assets).length} files.`);
