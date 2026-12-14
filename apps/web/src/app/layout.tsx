import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: {
    default: "EDEN NEXUS — Knowledge with purpose",
    template: "%s | EDEN NEXUS",
  },
  description:
    "Educate the Mind. Transform the Soul. Restore the Identity. An education, discipleship and African heritage learning network.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
  applicationName: "EDEN NEXUS",
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#123D30",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
