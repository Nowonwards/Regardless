import { NextRequest } from 'next/server';
import { parseSlideOgImageUrl, renderSlideImageResponse } from '@/lib/og/slide-generator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const parsed = parseSlideOgImageUrl(request.url);
    const headline = (parsed?.headline || 'Slide Headline').slice(0, 240);
    const take = (parsed?.take || '').slice(0, 420);
    const handle = (parsed?.handle || '@regardless.ai').slice(0, 60);

    return await renderSlideImageResponse({
      headline,
      take,
      slideNumber: parsed?.slideNumber || 1,
      totalSlides: parsed?.totalSlides || 1,
      handle,
      direction: parsed?.direction,
      aspectRatio: parsed?.aspectRatio,
      layout: parsed?.layout,
      kicker: parsed?.kicker,
      metricValue: parsed?.metricValue,
      metricLabel: parsed?.metricLabel,
      bentoItems: parsed?.bentoItems,
    });
  } catch (error) {
    console.error('OG Image generation error:', error);
    return new Response('Failed to generate slide image', { status: 500 });
  }
}
