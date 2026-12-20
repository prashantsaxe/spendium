import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Newsreader } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

/** UI face: a warm, slightly humanist grotesk with good tabular figures. */
const hanken = Hanken_Grotesk({
  variable: "--font-hanken",
  subsets: ["latin"],
});

/** Display face: an optical-size serif for amounts and page titles — the
 * "ledger" voice. Used sparingly; everything else is Hanken. */
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  title: "Spendium",
  description:
    "An agentic finance copilot that learns your spending from every correction.",
};

export const viewport: Viewport = {
  themeColor: "#0d1513",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`dark ${hanken.variable} ${newsreader.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
