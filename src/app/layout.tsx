import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Zeeder Assist", description: "Capture every lead, however it walks in." };
export const viewport: Viewport = { themeColor: "#060911", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- one root layout, so the font loads on every page */}
        <link href="https://fonts.googleapis.com/css2?family=Bruno+Ace&family=Rajdhani:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
