import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono, Space_Grotesk } from 'next/font/google';

import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space',
  display: 'swap',
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'AeroDrop — Direct P2P File & Video Transfer',
  description:
    'Send videos, photos and files directly from your phone to your laptop over local Wi-Fi. No cloud, no uploads, no size limits. Peer-to-peer WebRTC transfer with instant QR pairing.',
  applicationName: 'AeroDrop',
  keywords: [
    'P2P file transfer',
    'WebRTC',
    'local file share',
    'phone to laptop',
    'send large videos',
    'QR file transfer',
  ],
  authors: [{ name: 'AeroDrop' }],
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#090D16',
  colorScheme: 'dark',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable} ${jetBrainsMono.variable}`}>
      <body className="min-h-screen bg-[#090D16] font-sans text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
