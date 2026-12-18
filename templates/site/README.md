# {{name}} website

The website for {{name}}, at [{{domain}}]({{url}}). It's a static Next.js site on Cloudflare, built on [`@octopusthink/app-site`](https://www.npmjs.com/package/@octopusthink/app-site).

```bash
{{pm}} install
{{pm}} run dev        # http://localhost:3000
{{pm}} run preview    # build it, and serve it like Cloudflare does
{{pm}} run lint       # also checks links, redirects and front matter
```

Pages are in `content/`, and the app's details are in `src/lib/site.ts`. Pushing to `{{branch}}` deploys the site.

[AGENTS.md](AGENTS.md) says where everything is. The guides it mentions are for people too.

## Updating the shared parts

```bash
{{updateCommand}} @octopusthink/app-site@latest
npx @octopusthink/app-site actions    # the GitHub Actions workflows
npx @octopusthink/app-site agents     # the instructions in AGENTS.md
```
