import { ClerkProvider } from '@clerk/nextjs';
import type { Metadata } from 'next';
import { Archivo, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { Providers } from './providers';

const archivo = Archivo({
  subsets: ['latin'],
  weight: ['400', '500', '700', '800', '900'],
  variable: '--font-sans',
  display: 'swap',
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Regardless - AI Social Media Content Pipeline',
  description: 'Chat-driven social media content creation for Instagram, Pinterest, and LinkedIn',
  icons: {
    icon: '/icon.svg',
  },
};

const THEME_INIT_SCRIPT = `(function(){try{document.documentElement.removeAttribute('data-theme-preset');var m=localStorage.getItem('regardless-theme')||'system';var d=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={`${archivo.variable} ${jetBrainsMono.variable} font-sans antialiased`}>
        <ClerkProvider
          publishableKey={
            process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
            'pk_test_Y2xlcmsuZXhhbXBsZS5jb20k'
          }
        >
          <Providers>{children}</Providers>
        </ClerkProvider>
      </body>
    </html>
  );
}