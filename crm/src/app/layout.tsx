import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const display = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Drone Éclat • CRM",
  description:
    "Le CRM Drone Éclat : demandes de devis, prospects, devis et chantiers de nettoyage par drone.",
  applicationName: "Drone Éclat",
  appleWebApp: { capable: true, title: "Drone Éclat", statusBarStyle: "black-translucent" },
  metadataBase: new URL(process.env.NEXTAUTH_URL || "https://drone-eclat-production.up.railway.app"),
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr" className={`${sans.variable} ${display.variable} dark`} suppressHydrationWarning>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
