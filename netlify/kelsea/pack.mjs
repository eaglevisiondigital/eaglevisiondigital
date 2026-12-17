// Keep the client's UI (including private compensation terms) and master copy
// outside this public repository. KELSEA_RELEASE_KEY is unrelated to login.
import { readFile, writeFile, mkdir, realpath } from 'node:fs/promises';
import { join, resolve, relative } from 'node:path';
import { readRelease, seal } from './release.mjs';
import { parse, bookText } from './parse.mjs';

const [operation, directory] = process.argv.slice(2);
if (!directory || !['pack', 'unpack'].includes(operation)) throw Error('Use pack|unpack /private/source');
const root = resolve(directory);
await mkdir(root, { recursive: true, mode: 0o700 });
if (!relative(process.cwd(), await realpath(root)).startsWith('../')) throw Error('Keep plaintext outside Git');
const pictures = [
  'boss-plus-approved.png', 'eagle-vision-icon.png',
  'renew-u-horizontal-corrected-v2.png', 'coach-mike-final.webp', 'coach-amy-final.webp',
];
const client = ['index.html', 'studio.css', 'app.mjs', 'uploads.mjs', 'earnings.mjs'];
const read = name => readFile(join(root, name), 'utf8');
if (operation === 'pack') {
  const library = parse({boss: await read('boss.md'), renew: await read('renew.md'),
    eagle: await read('eagle.md'), members: await read('members.md')});
  const data = { library: JSON.stringify(library), 'copy.mjs': 'export ' + bookText.toString() };
  for (const name of client) data[name] = await read(name);
  for (const name of pictures) {
    try { data[name] = (await readFile(join(root, name))).toString('base64'); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      console.warn('Checking the original guide at runtime for', name);
    }
  }
  await writeFile(new URL('./release.enc', import.meta.url), seal(data));
} else {
  const data = await readRelease();
  const library = JSON.parse(data.library);
  const save = (name, value) => writeFile(join(root, name), value, { flag: 'wx', mode: 0o600 });
  for (const name of client) await save(name, data[name]);
  for (const name of pictures) if (data[name]) await save(name, Buffer.from(data[name], 'base64'));
  for (const book of library.books) await save(book.id + '.md', bookText(book));
  await save('members.md', library.members);
}
