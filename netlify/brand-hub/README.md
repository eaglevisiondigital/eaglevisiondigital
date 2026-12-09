# Brand Hub

The public site is staged in `.public`. The Brand Hub function serves the access-code page, content and original-format files under `/brand-hub/`. The repository is public. The only content checked into Git is the authenticated encrypted release at `netlify/brand-hub/content.enc`. Keep editable masters and native source assets in private storage.

## Shared access code

Set `BRAND_HUB_ACCESS_CODE` as a secret environment variable with Functions scope in the intended Netlify deploy context. A redeploy of that context applies the new value. An empty or unset value closes the hub. A code change invalidates cookies issued under the previous value.

Entering the correct code creates a 30-day Secure, HttpOnly session scoped to the hub. A signed-out request to a file receives a 401. Netlify's request rate limit applies to the code form endpoint.

## Private content releases

The Deploy Preview uses a secret Functions-scoped `BRAND_HUB_CONTENT_KEY` environment variable. A future production rollout requires the same release key in its Functions context. The key is 32 random bytes encoded as unpadded base64url. Keep it in private secret storage and never use it in a public build or commit.

Update the editable masters and approved original files in the private source directory. The packer expects `setup.md` and a `brands/<slug>/guide.json` with its native files alongside it. The ReVitalized Academy original guide PDF and Markdown are kept intact. Other PDF and Markdown guides are generated from the reviewed section contents. To package a release, load the key into the environment, install Pandoc and XeLaTeX with DejaVu Sans, then run:

```sh
node netlify/brand-hub/pack.mjs /path/to/private-source
npm run build
```

Commit the encrypted release on the review branch. Git retains previous encrypted releases for rollback. The public address remains stable.
