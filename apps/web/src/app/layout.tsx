import { displayBootstrap } from "@/lib/display-bootstrap";
import { publicPath } from "@/lib/base-path";
import { MandatoryUpdate } from "@/components/mandatory-update";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./interactions.css";
export const metadata: Metadata = {
  title: {
    default: "EDEN NEXUS — Knowledge with purpose",
    template: "%s | EDEN NEXUS",
  },
  description:
    "Educate the Mind. Transform the Soul. Restore the Identity. An education, discipleship and African heritage learning network.",
  manifest: publicPath("/manifest.webmanifest"),
  icons: { icon: publicPath("/icon.svg"), apple: publicPath("/icon-192.png") },
  applicationName: "EDEN NEXUS",
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#123D30",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: displayBootstrap }} />
        <link rel="stylesheet" href={publicPath("/scrollbars.css?v=6")} />
      </head>
      <body>
        {children}
        <MandatoryUpdate />
      </body>
    </html>
  );
}
