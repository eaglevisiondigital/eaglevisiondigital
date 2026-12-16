# Kelsea Hub

The Brand Hub home links to `/brand-hub/kelsea/`. Existing guide requests still use the original function. The workbench shares its 30-day cookie, including sign-out. GET and HEAD pass through the Brand Hub reader. The POST function checks the same signature, the request origin and a custom header before calling the storage handlers.

The build copies no files from `netlify/` into the public directory. Keep manuscript files, compensation terms, source UI modules and portrait originals out of public Git. The authenticated encrypted archive includes the unminified client and the parsed library. Only the explicit resource allowlist can be served, and only after sign-in. The existing guide archive is independent.

## Private content updates

Use a private working directory outside the checkout and supply the 32-byte base64url release key in `KELSEA_RELEASE_KEY` through secure environment injection. Keep it separate from the gate and guide keys. The site needs it only in Functions in the production and deploy-preview contexts. The packer can recover the unminified source of a release with its original key. Treat the unpacked directory as private. Do not commit it.

Run from the repository root with a new, empty target directory.

```sh
node netlify/kelsea/pack.mjs unpack /private/kelsea
node netlify/kelsea/pack.mjs pack /private/kelsea
```

The parser reconstructs all three books and compares them with the source before sealing. The third manuscript is limited to Part 3. Preserve stable book IDs and numbering for edits and video associations. A release must include both approved coach originals and the approved horizontal logo, either in the archive or by exact filename in the protected guide.

## Persistence and verification

Production uses the site-wide `kelsea-production` Netlify Blobs store. Each non-production deploy uses a separate store named for its deployment ID. State uses strong reads and conditional writes. Hours are calculated in hundredths of an hour by local Monday through Sunday week. Each video uses up to 512 MiB in immutable 3 MiB chunks and a conditional current-file pointer. Replacing or removing media clears the previous parts. The next upload on a reel collects abandoned attempts older than a day. Inline playback depends on the device's codecs. H.264 MP4 works across typical phone and desktop browsers.

```sh
npm ci
node --test netlify/kelsea/*-test.mjs
npm run build
```

The browser checks in `netlify/qa` are operator-run acceptance checks for the initial release. They use disposable test entries in the current store. Run only against an unused slot and empty test week. Verify the state and file index match their baselines after cleanup. Do not put a recurring production write test in the build.

The read-only image check in `netlify/qa/image-test.cjs` compares authenticated image bytes with the approved hashes, verifies full-frame rendering on mobile and desktop, and checks anonymous requests before sign-in and after sign-out. Run it against the ready preview containing the release under test.
