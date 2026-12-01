import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { Header } from "@/components/Header";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "World Pulse — Understand the decisions shaping our world", template: "%s — World Pulse" },
  description: "Track world leaders, political developments and the decisions influencing global affairs."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={GeistSans.className}>
        <Header />
        <main id="main">{children}</main>
        <footer><div className="wrap">
          <span>World Pulse. Neutral, source-linked tracking of public decisions. Headlines link to their original publishers.</span>
          <span>AI summaries are labelled and reviewed by editors.</span>
        </div></footer>
      </body>
    </html>
  );
}
