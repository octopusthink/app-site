import { DevTools } from "@octopusthink/app-site/components";
import { rootMetadata } from "@octopusthink/app-site/server";
import type { ReactNode } from "react";

import { site } from "@/lib/site";
import "./globals.css";

export const metadata = rootMetadata(site);

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html data-scroll-behavior="smooth" lang="en">
      <body className="flex min-h-screen flex-col">
        {children}
        {/* Only while `npm run dev` runs. */}
        <DevTools />
      </body>
    </html>
  );
}
