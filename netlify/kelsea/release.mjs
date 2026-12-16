import { createDecipheriv, createCipheriv, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';

function key() {
  const value = process.env.KELSEA_RELEASE_KEY;
  if (!/^[\w-]{43}$/.test(value ?? '')) throw new Error('Missing workbench release key');
  return Buffer.from(value, 'base64url');
}

export function seal(data) {
  const iv = randomBytes(12);
  const encoder = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([encoder.update(gzipSync(JSON.stringify(data))), encoder.final()]);
  return Buffer.concat([iv, encoder.getAuthTag(), body]);
}

let release;
export async function readRelease() {
  if (release) return release;
  const data = await readFile(new URL('../kelsea/release.enc', import.meta.url));
  const decoder = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
  decoder.setAuthTag(data.subarray(12, 28));
  const body = Buffer.concat([decoder.update(data.subarray(28)), decoder.final()]);
  release = JSON.parse(gunzipSync(body));
  return release;
}
