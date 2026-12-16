import { OptimizedImage } from "@octopusthink/app-site/components";

import { site } from "@/lib/site";

/** The app's icon beside its name. Replace this with the app's own logo. */
export const Logo = () => (
  <span className="flex items-center gap-2.5">
    <OptimizedImage
      alt=""
      className="rounded-[22.5%]"
      height={36}
      src="/icon-192.png"
      width={36}
    />
    {site.name}
  </span>
);
