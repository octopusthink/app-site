# Deploying

Pushing to `main` deploys the site. GitHub Actions checks it, builds it into `out/`, and uploads that to Cloudflare Workers as static files, which Cloudflare serves for free. Pull requests are checked and built, but never deployed.

To deploy from your own machine instead, run `npx wrangler login`, then `npm run deploy`.

## The workflows

```bash
npx @octopusthink/app-site actions
```

This adds the workflows, or updates them to the version in the installed package. Run it after updating `@octopusthink/app-site`. It works out:

- whether the site is the whole repository, or a folder in a bigger one. In a bigger one, only changes to the site run them
- npm or pnpm, and where the lockfile is
- the Node version, from `.nvmrc` or `.node-version`
- the production URL, from `src/lib/site.ts`
- the branch to deploy: the repository's default one

The actions they use are pinned to a release's exact commit. Updates to those come with the package.

It won't overwrite a workflow you've edited, or one it didn't make, unless you add `--force`. It also stops if a workflow with another name already deploys the site. Add `--replace` to delete that one. It only deletes a workflow that does nothing but check, build and deploy the site, with steps it knows. If there's anything else in it, or it runs for pull requests too, take the site's deploy out of it yourself. `--check` only says whether the workflows are up to date.

If the site is built from files outside its own folder, list them in its `package.json`, so that changing them deploys it too:

```json
"app-site": { "workflowPaths": ["Mic Drop/remote-config.json"] }
```

### On the dates of a release

For a site that [goes by the date](phases.md#going-by-the-date), the deploy workflow also runs five minutes after each phase starts, and again an hour later in case GitHub skips the first. It deploys what's on the default branch. If a check fails, the site stays as it was.

- GitHub can start these runs late. If a launch has to be on time, run the workflow by hand when it's due: Actions → the deploy workflow → Run workflow.
- Run `npx @octopusthink/app-site actions` after changing a date. It also takes out dates that have passed. Until then they're harmless: they'd only deploy the site again a year later.
- In a public repository, GitHub turns off scheduled runs after 60 days without any activity.

### Other steps

For steps the workflows don't have, add to the site's own `build`, `lint` and `typecheck` scripts, which they run.

## Setting up Cloudflare

Once for each site:

1. Add the domain to our Cloudflare account, and wait until it's active. It can't have an `A`, `AAAA` or `CNAME` record for the domain itself, because the first deploy makes one. Leave `MX` and `TXT` records alone.
2. Make an [API token](https://dash.cloudflare.com/profile/api-tokens), or add the domain to the one our other sites use. It needs:
   - Account → Workers Scripts → Edit
   - Zone → Workers Routes → Edit, for the domain
   - Zone → DNS → Edit, for the domain
3. Add two secrets to the GitHub repository. The account ID is on the Workers & Pages page.

   ```bash
   gh secret set CLOUDFLARE_SITES_API_TOKEN
   gh secret set CLOUDFLARE_SITES_ACCOUNT_ID
   ```

4. Push to `main`.
5. Turn on Web Analytics for the domain (Analytics & Logs → Web Analytics). It uses no cookies, and needs nothing in the code.

To try a deploy before the domain is ready, comment out `routes` in `wrangler.jsonc` and set `workers_dev` to `true`. The site is then at `https://<name>.<account>.workers.dev`.

### www

`_redirects` can't match a domain, so `www` needs a Redirect Rule:

1. DNS → Records → add an `AAAA` record with the name `www` and the content `100::`, with the proxy on. The address is a placeholder.
2. Rules → Redirect Rules → Create rule → “Redirect from WWW to root”.

Check it with `curl -sI https://www.example.com/help | grep -iE "^(HTTP|location)"`.

## Redirects

Add them to `public/_redirects`, one to a line: `/old-page /new-page 301`. Use 301 for a page that's moved for good, and 302 for a short link that might change.

- The source is a path on the site. `*` matches anything, and `:splat` is what it matched.
- Cloudflare follows a redirect even if there's a page at its source, so a page can't have the same URL as one, or be covered by one with a `*`.
- The App Store and beta links [are added for you](phases.md#short-links).
- `npm run dev` follows them too.

## Headers

`public/_headers` sets security and cache headers. If the app fetches a file from the site, like a remote configuration, give it a short `Cache-Control`.

## Running code on the server

Everything above is free and has no limits on traffic, so keep a page static if it can be. When a feature needs code to run for each request, like a form or a live number, add a Worker:

```bash
npx @octopusthink/app-site add-worker
```

This adds `worker/index.ts`, which answers requests to `/api/*`, and points `wrangler.jsonc` at it. Everything else is still served as static files, without running it. Call it from a client component with `fetch("/api/…")`, and try it with `npm run preview`.

Cloudflare's free plan allows 100,000 of these requests a day, with 10 ms of CPU time each. Use a Worker rather than a server version of Next.js, which needs more than that.

## Cloudflare's limits

The free plan allows 20,000 files in a deploy, of up to 25 MB each. Each image in `public/images/` makes about 16 files. `npm run build` says how many there are, and stops if one is too big.

## What's checked before a deploy

`npm run lint` runs `app-site check`, which is quick. It finds mistakes in front matter, MDX, redirects and navigation, and broken links in MDX pages, with their line numbers. `npm run build` then checks every link, icon and image on every page it built, so it finds broken ones in TSX pages too. The workflows run both, so a site with a broken link isn't deployed.
