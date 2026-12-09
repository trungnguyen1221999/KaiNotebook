import "./globals.css";
import { CAPTURE_INSTALL_PROMPT } from "@/components/pwa/capture-script";
import { PwaSetup } from "@/components/pwa/pwa-setup";
import { ThemeProvider } from "@/components/theme-provider";
import type { Metadata } from "next";
import { Caveat, Geist, Geist_Mono, Lora, Patrick_Hand } from "next/font/google";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" });
/** Handwriting: the default face for notes and diagram labels. */
const hand = Caveat({ subsets: ["latin"], variable: "--font-hand" });
/** Neat print handwriting, like marker notes. */
const print = Patrick_Hand({ subsets: ["latin"], weight: "400", variable: "--font-print" });
const serif = Lora({ subsets: ["latin"], variable: "--font-serif" });

export const metadata: Metadata = {
  title: "Kai NoteBook",
  description: "AI-powered notebooks for notes, research and ideas.",
  applicationName: "Kai NoteBook",
  appleWebApp: { capable: true, title: "Notebook", statusBarStyle: "default" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${mono.variable} ${hand.variable} ${print.variable} ${serif.variable}`}>
      <body className="antialiased">
        <script dangerouslySetInnerHTML={{ __html: CAPTURE_INSTALL_PROMPT }} />
        <ThemeProvider>
          <PwaSetup />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
