import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const output = '.public';
const internal = new Set(['netlify', 'netlify.toml', 'node_modules', 'package.json', 'package-lock.json']);
await rm(output, { recursive: true, force: true });
await mkdir(output);
const entries = await readdir('.');
await Promise.all(entries
  .filter((name) => !name.startsWith('.') && !internal.has(name))
  .map((name) => cp(name, join(output, name), { recursive: true })));
