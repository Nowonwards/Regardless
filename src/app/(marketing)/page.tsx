import React from 'react';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions, getAuthUser } from '@/lib/auth';
import {
  LandingNav,
  HeroSection,
  TickerStrip,
  IdeateSection,
  SlidesSection,
  FeaturesSection,
  PipelineSection,
  LandingFooter,
} from '@/components/landing';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Regardless: turn tech news into carousels',
  description:
    'Turn live tech news into code-rendered carousels, review every slide in one queue, and publish across your social accounts.',
};

/**
 * Public marketing landing page. Redirects authenticated users straight to the chat studio.
 */
export default async function LandingPage() {
  let isAuthenticated = false;
  try {
    const session = await getServerSession(authOptions);
    if (session?.user) {
      isAuthenticated = true;
    }
  } catch (err: any) {
    if (err?.digest === 'DYNAMIC_SERVER_USAGE') {
      throw err;
    }
  }

  if (!isAuthenticated) {
    try {
      const user = await getAuthUser();
      if (user) {
        isAuthenticated = true;
      }
    } catch (err: any) {
      if (err?.digest === 'DYNAMIC_SERVER_USAGE') {
        throw err;
      }
    }
  }

  if (isAuthenticated) {
    redirect('/chat');
  }

  const loginHref = '/sign-in';

  return (
    <div className="min-h-[100dvh] bg-background font-sans text-foreground selection:bg-primary selection:text-primary-foreground">
      <LandingNav loginHref={loginHref} />
      <main>
        <HeroSection loginHref={loginHref} />
        <TickerStrip />
        <IdeateSection />
        <SlidesSection />
        <FeaturesSection />
        <PipelineSection />
      </main>
      <LandingFooter loginHref={loginHref} />
    </div>
  );
}
