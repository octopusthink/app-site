import { createLlmsIndex } from "@octopusthink/app-site/server";

import { site } from "@/lib/site";

export const dynamic = "force-static";

export const GET = createLlmsIndex(site);
