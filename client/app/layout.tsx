import type { Metadata } from "next";
import { IBM_Plex_Sans_Thai_Looped, Trirong } from "next/font/google";
import { Providers } from "@/shared/providers/providers";
import "./globals.css";

// Options are literals on purpose: the vinext build plugin only self-hosts a font it can read statically.
const trirong = Trirong({
  subsets: ["thai", "latin"],
  weight: ["700", "900"],
  variable: "--font-trirong",
});
const plex = IBM_Plex_Sans_Thai_Looped({
  subsets: ["thai", "latin"],
  weight: ["400", "600"],
  variable: "--font-plex",
});

export const metadata: Metadata = {
  title: "แบบทดสอบ MBTI · เลือกบ้านของคุณ",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="th" className={`${trirong.variable} ${plex.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
