import { withAppSite } from "@octopusthink/app-site/next";

import { site } from "./src/lib/site";

// Anything in the second argument is added to the shared configuration.
export default withAppSite(site, {});
