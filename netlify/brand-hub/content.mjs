import { createDecipheriv } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

// The compiled function lives under functions/, beside the bundled brand-hub/ directory.
const payloadPath = new URL('../brand-hub/content.enc', import.meta.url);
let cachedContent;

export function getContentKey() {
  const value = process.env.BRAND_HUB_CONTENT_KEY;
  if (!value || !/^[A-Za-z0-9_-]{43}$/.test(value)) throw new Error('Brand Hub key unavailable');
  const key = Buffer.from(value, 'base64url');
  if (key.length !== 32) throw new Error('Invalid Brand Hub key');
  return key;
}

export async function getContent() {
  if (!cachedContent) {
    cachedContent = readFile(payloadPath).then((payload) => {
      const decipher = createDecipheriv('aes-256-gcm', getContentKey(), payload.subarray(0, 12));
      decipher.setAuthTag(payload.subarray(12, 28));
      const compressed = Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]);
      return JSON.parse(gunzipSync(compressed).toString('utf8'));
    }).catch((error) => {
      cachedContent = undefined;
      throw error;
    });
  }
  return cachedContent;
}
