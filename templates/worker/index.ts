/**
 * The site's API. Only requests to /api/* run this: see `run_worker_first` in
 * wrangler.jsonc. Cloudflare serves everything else from ./out, for free.
 *
 * Cloudflare's free plan allows 100,000 requests to this a day, and 10 ms of
 * CPU time for each.
 *
 * To use a database, a secret or another binding, add it to wrangler.jsonc, then
 * run `npx wrangler types` to get its type.
 */
const worker = {
  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname === "/api/hello" && request.method === "GET") {
      return Response.json({ message: "Hello!" });
    }

    return Response.json({ error: "Not found" }, { status: 404 });
  },
};

export default worker;
