import type { Metadata } from 'next';
import { Doto, Geist, Geist_Mono } from 'next/font/google';
import { SITE } from '@/lib/site';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });
// Dot-matrix numerals for the clock and counters only.
const doto = Doto({ variable: '--font-doto', subsets: ['latin'] });

export const metadata: Metadata = {
  title: `${SITE.name} · Agent Run Viewer`,
  description: SITE.thesis,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${doto.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
