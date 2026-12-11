import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Inter } from "next/font/google";

import { DemoViewSwitcher } from "@/components/demo/demo-view-switcher";
import { isDemoViewEnabled } from "@/lib/demo/view";

import "./globals.css";

// The Figma file uses Inter exclusively (DESIGN_TOKENS.md §2).
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Stockwise",
    template: "%s · Stockwise",
  },
  description: "Mobile-first inventory management and point-of-sale for a small retail business.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f8fafc",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {children}
        {/*
          Demo View Switcher (Wave 5C). It renders nothing unless
          `NEXT_PUBLIC_DEMO_VIEW=1`, which is set for the Preview environment
          only, so a normal deployment has no demo control and no frame.
        */}
        <DemoViewSwitcher enabled={isDemoViewEnabled()} />
      </body>
    </html>
  );
}
