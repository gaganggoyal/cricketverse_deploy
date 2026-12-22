import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/inter/index.css'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import Script from 'next/script'
import { PWARegister } from '@/components/ui/PWARegister'
import './globals.css'
import './arena.css'

// Set at build time; the AdSense loader and every AdSlot stay off until then.
const ADSENSE_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT


const APP_URL = 'https://quickcric.online'
const APP_DESC = 'Play cricket with custom XIs, captain each delivery or watch a simulated broadcast with ball-by-ball commentary.'

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: { default: 'QuickCric — Cricket Match Simulator', template: '%s | QuickCric' },
  description: APP_DESC,
  keywords: ['cricket simulator','AI cricket','fantasy cricket','T20 cricket','Virat Kohli','IPL simulator'],
  openGraph: {
    type: 'website', siteName: 'QuickCric', title: 'QuickCric — Cricket Match Simulator',
    description: APP_DESC, images: [{ url: `${APP_URL}/arena/hero.webp`,  }],
  },
  twitter: { card: 'summary_large_image', creator: '@cricketverse', images: [`${APP_URL}/arena/hero.webp`] },
  robots: { index: true, follow: true },
  manifest: '/manifest.json',
  icons: { icon: '/icons/icon-32.png', apple: '/icons/icon-180.png' },
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'QuickCric' },
}
export const viewport: Viewport = {
  themeColor: '#090e19',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

const jsonLd = {
  '@context': 'https://schema.org', '@type': 'WebApplication',
  name: 'QuickCric', url: APP_URL, description: APP_DESC,
  applicationCategory: 'SportsApplication',
  offers: { '@type': 'AggregateOffer', lowPrice: '0', highPrice: '799', priceCurrency: 'INR' },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </head>
      <body>
        <PWARegister />
        {ADSENSE_CLIENT && (
          <Script
            async
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
            crossOrigin="anonymous"
            strategy="afterInteractive"
          />
        )}
        {children}
      </body>
    </html>
  )
}
