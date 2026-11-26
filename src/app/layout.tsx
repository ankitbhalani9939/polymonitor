import type { Metadata } from "next";
import { Space_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const space = Space_Grotesk({ subsets: ["latin"], variable: "--font-space" });
const jbmono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jbmono" });

export const metadata: Metadata = {
  title: "CROSSHAIR · Polymarket 5m Spread Terminal",
  description:
    "Real-time spread monitor and execution desk for Polymarket BTC & ETH 5-minute Up/Down markets. Cross-pair spreads, signal alerts, auto paper/live trading.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${space.variable} ${jbmono.variable} font-sans antialiased`}>
        {children}
      </body>
    </html>
  );
}
