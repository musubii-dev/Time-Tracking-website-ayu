import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

const sans = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
});

// DSEG7 Classic (SIL Open Font License) stands in for the design's Digital-7 Mono.
const digital = localFont({
  src: "./fonts/DSEG7Classic-Regular.woff2",
  variable: "--font-digital",
});

export const metadata: Metadata = {
  title: "Purchase Dashboard",
  description: "Purchase orders and staff time tracking",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${digital.variable}`}>
      <body>{children}</body>
    </html>
  );
}
