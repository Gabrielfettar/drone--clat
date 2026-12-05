import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import './components.css';
import './v3.css';
import './v4.css';
import './night.css';
import './cine.css';
import './actions.css';
import './mobile.css';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { QuickContact } from '@/components/layout/QuickContact';
import { RevealInit } from '@/components/layout/RevealInit';
import { StickyCta } from '@/components/layout/StickyCta';
import { ActionDialog } from '@/components/actions/ActionDialog';
import { Analytics } from '@/components/layout/Analytics';
import { AttributionInit } from '@/components/layout/AttributionInit';
import { VisitInit } from '@/components/layout/VisitInit';
import { MetaPixel } from '@/components/layout/MetaPixel';
import { ConsentBanner } from '@/components/layout/ConsentBanner';
import { JsonLd } from '@/components/ui/JsonLd';
import { site, absoluteUrl } from '@/config/site';
import { organizationSchema, websiteSchema } from '@/lib/schema';

// Polices servies depuis le dépôt (src/fonts, licence OFL) : le build ne dépend plus de Google Fonts
// et aucun appel n'est fait à un tiers.
const archivo = localFont({ src: '../fonts/archivo-var.woff2', weight: '100 900', variable: '--font-archivo', display: 'swap', declarations: [{ prop: 'font-stretch', value: '62% 125%' }] });
const instrument = localFont({ src: '../fonts/instrument-sans-var.woff2', weight: '400 700', variable: '--font-instrument', display: 'optional' }); // optional : pas de bascule tardive de police (LCP mobile)
const plex = localFont({
  src: [
    { path: '../fonts/ibm-plex-mono-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/ibm-plex-mono-latin-500-normal.woff2', weight: '500', style: 'normal' },
  ],
  variable: '--font-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: 'Drone Éclat · Démoussage et nettoyage de toiture par drone', template: '%s · Drone Éclat' },
  description: site.description,
  applicationName: site.name,
  alternates: { canonical: '/' },
  openGraph: { type: 'website', locale: 'fr_FR', siteName: site.name, url: absoluteUrl('/'), images: [{ url: '/og-default.jpg', width: 1200, height: 630, alt: 'Drone Éclat : un drone nettoie une toiture en tuiles' }] },
  twitter: { card: 'summary_large_image' },
  // Icônes d'onglet (v2) : noms de fichiers versionnés pour forcer Safari à oublier l'ancienne icône.
  icons: {
    icon: [
      { url: '/favicon.ico?v=2', sizes: '48x48' },
      { url: '/icons/site-v2-32.png', type: 'image/png', sizes: '32x32' },
      { url: '/icons/site-v2.svg', type: 'image/svg+xml' },
      { url: '/icons/site-v2-192.png', type: 'image/png', sizes: '192x192' },
    ],
    shortcut: '/favicon.ico?v=2',
    apple: [{ url: '/icons/apple-touch-icon-v2.png', sizes: '180x180' }],
  },
  formatDetection: { telephone: false },
  // Vérification du domaine dans Meta Business (code public, réglé par variable d'environnement).
  ...(process.env.NEXT_PUBLIC_META_DOMAIN_VERIFICATION ? { other: { 'facebook-domain-verification': process.env.NEXT_PUBLIC_META_DOMAIN_VERIFICATION } } : {}),
};

export const viewport: Viewport = { themeColor: '#0A1F37', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${archivo.variable} ${instrument.variable} ${plex.variable}`}>
      <body>
        <a href="#contenu" className="skip-link">Aller au contenu</a>
        <Header />
        <main id="contenu">{children}</main>
        <Footer />
        <QuickContact />
        <StickyCta />
        <ActionDialog />
        <RevealInit />
        <AttributionInit />
        <VisitInit />
        <Analytics />
        <MetaPixel />
        <ConsentBanner />
        <JsonLd data={[organizationSchema(), websiteSchema()]} />
      </body>
    </html>
  );
}
