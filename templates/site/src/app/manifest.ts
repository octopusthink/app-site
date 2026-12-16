import { createManifest } from "@octopusthink/app-site/server";

import { site } from "@/lib/site";

export const dynamic = "force-static";

export default createManifest(site);
