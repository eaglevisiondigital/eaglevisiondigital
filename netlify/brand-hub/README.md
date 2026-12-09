# Brand Hub

The public site is staged in `.public`. The Brand Hub function serves the sign-in page, content and original-format files under `/brand-hub/`. The repository is public. The only content checked into Git is the authenticated encrypted release at `netlify/brand-hub/content.enc`. Keep editable masters and native source assets in private storage.

## Netlify Identity

Enable Identity for the project and set Registration to **Invite only**. The hub accepts only confirmed Identity accounts with the `brand-hub` role. Use Netlify Identity's dashboard to manage role assignment and remove it to revoke access. An account change invalidates its current hub session. A signed-out request to a file receives a 401.

When the owner provisions accounts, set the invite and password recovery templates to point to the gated page using the Identity template token:

- Invitation target `{{ .SiteURL }}/brand-hub/#invite_token={{ .Token }}`
- Password recovery target `{{ .SiteURL }}/brand-hub/#recovery_token={{ .Token }}`

Use each account holder's own address. No signup form is exposed by the hub.

## Private content releases

The Deploy Preview uses a secret Functions-scoped `BRAND_HUB_CONTENT_KEY` environment variable. A future production rollout requires the same release key in its Functions context. The key is 32 random bytes encoded as unpadded base64url. Keep it in private secret storage and never use it in a public build or commit.

Update the editable masters and approved original files in the private source directory. The packer expects `setup.md` and a `brands/<slug>/guide.json` with its native files alongside it. The ReVitalized Academy original guide PDF and Markdown are kept intact. Other PDF and Markdown guides are generated from the reviewed section contents. To package a release, load the key into the environment, install Pandoc and XeLaTeX with DejaVu Sans, then run:

```sh
node netlify/brand-hub/pack.mjs /path/to/private-source
npm run build
```

Commit the encrypted release on the review branch. Git retains previous encrypted releases for rollback. The public address remains stable.
