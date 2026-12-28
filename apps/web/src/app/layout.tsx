import { displayBootstrap } from "@/lib/display-bootstrap";
import { publicPath } from "@/lib/base-path";
import { WorkspaceQueries } from "@/components/workspace-queries";
import { MandatoryUpdate } from "@/components/mandatory-update";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./interactions.css";
export const metadata: Metadata = {
  title: {
    default: "UFALME Group — Where Faith, Knowledge, and Creativity Meet",
    template: "%s | UFALME Group",
  },
  description:
    "Advancing Knowledge - Upholding Truth - Transforming Generations. Discover biblical perspectives on education, publishing, media and cultural heritage.",
  manifest: publicPath("/manifest.webmanifest"),
  icons: {
    icon: [
      { url: publicPath("/favicon-32.png?v=ufalme-2"), type: "image/png", sizes: "32x32" },
      { url: publicPath("/icon.svg?v=ufalme-2"), type: "image/svg+xml", sizes: "any" },
    ],
    apple: {
      url: publicPath("/apple-touch-icon.png?v=ufalme-2"),
      type: "image/png",
      sizes: "180x180",
    },
  },
  applicationName: "UFALME Group",
  appleWebApp: { capable: true, title: "UFALME" },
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
        <WorkspaceQueries>{children}</WorkspaceQueries>
        <MandatoryUpdate />
      </body>
    </html>
  );
}
