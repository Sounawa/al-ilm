import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Nunito } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import PwaRegister from "@/components/PwaRegister";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const jeuFont = Nunito({
  variable: "--font-jeu",
  subsets: ["latin"],
  weight: ["600", "700", "800", "900"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Al-'Ilm — Le quiz islamique qui explique",
  description:
    "Quiz de culture islamique sunnite Al-'Ilm : plateau circulaire 2D/3D façon Trivial Pursuit, 6 catégories, 2000 questions sourcées et badgées sur 4 niveaux, modes Classique / Équipes / Coopératif, mode Professeur, hot-seat 2-8 joueurs, hors-ligne (PWA).",
  keywords: ["Al-'Ilm", "quiz islamique", "culture islamique", "jeu de société", "sunnite", "famille"],
  authors: [{ name: "Projet Al-'Ilm" }],
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png",
  },
  openGraph: {
    title: "Al-'Ilm — Le quiz islamique qui explique",
    description: "Plateau circulaire 2D/3D façon Trivial Pursuit, 2000 questions expliquées, sourcées et badgées, modes famille et mode Professeur.",
    siteName: "Al-'Ilm",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#9FD9F3",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${jeuFont.variable} antialiased bg-background text-foreground`}
      >
        {children}
        <Toaster />
        <PwaRegister />
      </body>
    </html>
  );
}
