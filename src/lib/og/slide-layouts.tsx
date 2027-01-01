import React from 'react';
import {
  CreativeDirection,
  DEFAULT_CREATIVE_DIRECTION,
  SlideAspectRatio,
  SlideLayoutArchetype,
  getSlideDimensionsForAspectRatio,
  parseCreativeDirection,
} from '@/lib/creative-direction';
import type { SlideBentoItem } from '@/types';

export interface DynamicSlideCardData {
  headline: string;
  take: string;
  slideNumber: number;
  totalSlides: number;
  handle?: string;
  direction?: Partial<CreativeDirection>;
  aspectRatio?: SlideAspectRatio;
  layout?: SlideLayoutArchetype;
  kicker?: string;
  metricValue?: string;
  metricLabel?: string;
  bentoItems?: SlideBentoItem[];
  backgroundImageUrl?: string;
}

const MAX_HEADLINE_CHARS = 240;
const MAX_TAKE_CHARS = 420;

function clampText(text: string, maxChars: number): string {
  const cleaned = String(text || '');
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars - 1).trimEnd()}…`;
}

function getHeadingFontFamily(direction: CreativeDirection): string {
  const isSerif =
    direction.theme === 'editorial' ||
    direction.typography.style === 'editorial' ||
    direction.typography.headingFont.toLowerCase().includes('georgia') ||
    direction.typography.headingFont.toLowerCase().includes('playfair') ||
    direction.typography.headingFont.toLowerCase().includes('serif');
  return isSerif ? 'Georgia, Inter, serif' : 'Inter, system-ui, -apple-system, sans-serif';
}

function getMonoFontFamily(): string {
  return 'JetBrains Mono, Inter, monospace';
}

function getGradientStops(direction: CreativeDirection): string[] {
  if (direction.gradientStops && direction.gradientStops.length >= 2) {
    return direction.gradientStops;
  }
  return [direction.palette.accent, direction.palette.primaryText];
}

function getHeadlineFontSize(headline: string, width: number, baseScale = 1): number {
  const widthScale = width >= 1400 ? 1.04 : width <= 1000 ? 0.94 : 1;
  const scale = widthScale * baseScale;
  if (headline.length > 110) return Math.round(44 * scale);
  if (headline.length > 85) return Math.round(50 * scale);
  if (headline.length > 55) return Math.round(58 * scale);
  if (headline.length > 32) return Math.round(68 * scale);
  return Math.round(78 * scale);
}

function getTakeFontSize(take: string, width: number): number {
  const scale = width >= 1400 ? 0.94 : 1;
  if (take.length > 260) return Math.round(24 * scale);
  if (take.length > 180) return Math.round(28 * scale);
  return Math.round(31 * scale);
}

function extractInlineMetric(headline: string, take: string): { value: string; label: string } | null {
  const combined = `${headline} ${take}`;
  const match = combined.match(/\b(\d+(?:\.\d+)?(?:x|%|ms|s|M|B|K|\+))\b/);
  if (!match) return null;
  const value = match[1];
  const label = headline
    .replace(value, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 48);
  return { value, label: label || 'Key Benchmark' };
}

function deriveBentoItems(headline: string, take: string): SlideBentoItem[] {
  const clauses = take
    .split(/[.;•\n]+/)
    .map((c) => c.trim())
    .filter((c) => c.length > 6);

  if (clauses.length >= 2) {
    return clauses.slice(0, 4).map((clause, idx) => {
      const colonParts = clause.split(':');
      if (colonParts.length >= 2 && colonParts[0].trim().length <= 24) {
        return {
          label: colonParts[0].trim().slice(0, 22),
          value: colonParts.slice(1).join(':').trim().slice(0, 34),
        };
      }
      const metricMatch = clause.match(/(\d+(?:\.\d+)?(?:x|%|ms|s|M|B|K|\+)?)/);
      const words = clause.split(/\s+/);
      return {
        label: `0${idx + 1} · ${words.slice(0, 2).join(' ')}`.slice(0, 22),
        value: metricMatch ? metricMatch[1] : words.slice(0, 3).join(' '),
        detail: clause.slice(0, 56),
      };
    });
  }

  return [
    { label: '01 · Core Shift', value: headline.split(/\s+/).slice(0, 3).join(' ').slice(0, 24) },
    { label: '02 · Impact', value: take.slice(0, 38) || 'Faster, cleaner execution' },
  ];
}

function renderMotifBadge(direction: CreativeDirection, size = 34): React.ReactElement | null {
  const stops = getGradientStops(direction);
  const accent = direction.palette.accent;
  const motif = direction.motif || 'none';

  if (motif === 'spark') {
    return (
      <svg width={size} height={size} viewBox="0 0 36 36">
        <defs>
          <linearGradient id="sparkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={stops[0]} />
            <stop offset="50%" stopColor={stops[1] || stops[0]} />
            <stop offset="100%" stopColor={stops[2] || stops[1] || stops[0]} />
          </linearGradient>
        </defs>
        <path
          d="M18 2 C19.5 11.5 24.5 16.5 34 18 C24.5 19.5 19.5 24.5 18 34 C16.5 24.5 11.5 19.5 2 18 C11.5 16.5 16.5 11.5 18 2 Z"
          fill="url(#sparkGrad)"
        />
      </svg>
    );
  }

  if (motif === 'terminal_dots') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <div style={{ width: '12px', height: '12px', borderRadius: '9999px', backgroundColor: '#FF5F56' }} />
        <div style={{ width: '12px', height: '12px', borderRadius: '9999px', backgroundColor: '#FFBD2E' }} />
        <div style={{ width: '12px', height: '12px', borderRadius: '9999px', backgroundColor: '#27C93F' }} />
      </div>
    );
  }

  if (motif === 'grid') {
    return (
      <svg width={size} height={size} viewBox="0 0 36 36">
        <rect x="4" y="4" width="11" height="11" rx="2.5" fill={accent} opacity="0.95" />
        <rect x="21" y="4" width="11" height="11" rx="2.5" fill={stops[1] || accent} opacity="0.6" />
        <rect x="4" y="21" width="11" height="11" rx="2.5" fill={stops[1] || accent} opacity="0.45" />
        <rect x="21" y="21" width="11" height="11" rx="2.5" fill={accent} opacity="0.85" />
      </svg>
    );
  }

  if (motif === 'hardware_glow') {
    return (
      <svg width={size} height={size} viewBox="0 0 36 36">
        <circle cx="18" cy="18" r="14" stroke={accent} strokeWidth="2.5" fill="none" opacity="0.85" />
        <circle cx="18" cy="18" r="6" fill={accent} />
      </svg>
    );
  }

  return (
    <div
      style={{
        width: '14px',
        height: '14px',
        borderRadius: '9999px',
        backgroundImage: `linear-gradient(135deg, ${stops[0]}, ${stops[1] || accent})`,
      }}
    />
  );
}

function renderTopChrome(
  data: DynamicSlideCardData,
  direction: CreativeDirection,
  kickerText: string,
  darkOverlay = false
): React.ReactElement {
  const { palette } = direction;
  const mutedColor = darkOverlay ? 'rgba(255,255,255,0.82)' : palette.secondaryText;
  const fgColor = darkOverlay ? '#FFFFFF' : palette.primaryText;
  const pillBg = darkOverlay ? 'rgba(15,23,42,0.52)' : palette.surface;
  const stops = getGradientStops(direction);

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        width: '100%',
        position: 'relative',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
        {renderMotifBadge(direction, 30)}
        <span
          style={{
            color: mutedColor,
            fontSize: '18px',
            fontWeight: 700,
            letterSpacing: '2px',
            textTransform: 'uppercase',
            fontFamily: getMonoFontFamily(),
          }}
        >
          {kickerText}
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pillBg,
          border: `1.5px solid ${stops[0]}`,
          borderRadius: '9999px',
          paddingTop: '8px',
          paddingBottom: '8px',
          paddingLeft: '20px',
          paddingRight: '20px',
        }}
      >
        <span
          style={{
            color: fgColor,
            fontSize: '20px',
            fontWeight: 700,
            fontFamily: getMonoFontFamily(),
          }}
        >
          {data.slideNumber}/{data.totalSlides}
        </span>
      </div>
    </div>
  );
}

function renderFooterChrome(
  data: DynamicSlideCardData,
  direction: CreativeDirection,
  darkOverlay = false
): React.ReactElement {
  const { palette } = direction;
  const stops = getGradientStops(direction);
  const handle = (data.handle || direction.handle || '@regardless.ai').slice(0, 60);
  const brandText = direction.brandInspiration || direction.brandLabel || '';

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        width: '100%',
        position: 'relative',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div
          style={{
            width: '32px',
            height: '4px',
            borderRadius: '9999px',
            backgroundImage: `linear-gradient(90deg, ${stops[0]}, ${stops[1] || palette.accent})`,
          }}
        />
        <span
          style={{
            color: darkOverlay ? 'rgba(255,255,255,0.88)' : palette.secondaryText,
            fontSize: '22px',
            fontWeight: 600,
          }}
        >
          {handle}
        </span>
      </div>
      {brandText ? (
        <span
          style={{
            color: darkOverlay ? 'rgba(255,255,255,0.68)' : palette.secondaryText,
            fontSize: '16px',
            fontWeight: 600,
            letterSpacing: '1.2px',
            textTransform: 'uppercase',
            fontFamily: getMonoFontFamily(),
          }}
        >
          {brandText}
        </span>
      ) : (
        <div style={{ display: 'flex' }} />
      )}
    </div>
  );
}

function renderAmbientAura(
  direction: CreativeDirection,
  width: number,
  height: number,
  intensity: 'strong' | 'soft' = 'soft'
): React.ReactElement {
  const stops = getGradientStops(direction);
  const c1 = stops[0];
  const c2 = stops[1] || stops[0];
  const c3 = stops[2] || stops[0];
  const alpha1 = intensity === 'strong' ? '44' : '24';
  const alpha2 = intensity === 'strong' ? '33' : '1B';

  return (
    <div
      style={{
        display: 'flex',
        position: 'absolute',
        top: 0,
        left: 0,
        width: `${width}px`,
        height: `${height}px`,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: `-${Math.round(height * 0.22)}px`,
          right: `-${Math.round(width * 0.14)}px`,
          width: `${Math.round(width * 0.78)}px`,
          height: `${Math.round(width * 0.78)}px`,
          borderRadius: '9999px',
          backgroundImage: `radial-gradient(circle, ${c1}${alpha1} 0%, ${c2}${alpha2} 42%, transparent 72%)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: `-${Math.round(height * 0.24)}px`,
          left: `-${Math.round(width * 0.18)}px`,
          width: `${Math.round(width * 0.68)}px`,
          height: `${Math.round(width * 0.68)}px`,
          borderRadius: '9999px',
          backgroundImage: `radial-gradient(circle, ${c3}${alpha2} 0%, transparent 68%)`,
        }}
      />
    </div>
  );
}

/**
 * Selects a layout archetype automatically based on CreativeDirection mood, slide position,
 * and content cues when an explicit layout is not already set.
 */
export function chooseSlideLayout(
  data: DynamicSlideCardData,
  direction: CreativeDirection
): SlideLayoutArchetype {
  if (data.layout && data.layout !== 'classic') {
    return data.layout;
  }

  if (data.backgroundImageUrl && direction.visualMode === 'photography') {
    return 'full_bleed_overlay';
  }

  if (data.bentoItems && data.bentoItems.length >= 2) {
    return 'bento_grid';
  }

  if (data.metricValue) {
    return 'metric_spotlight';
  }

  const mood = direction.mood;
  const isFirst = data.slideNumber <= 1;

  if (mood === 'editorial' || direction.theme === 'editorial') {
    return isFirst ? 'editorial_quote' : 'split_visual';
  }

  if (mood === 'calm_story' || direction.visualMode === 'photography') {
    return isFirst ? 'full_bleed_overlay' : 'editorial_quote';
  }

  if (mood === 'advancement' || mood === 'bold_launch') {
    if (isFirst) return 'keynote_hero';
    if (data.slideNumber % 3 === 2) return 'bento_grid';
    if (data.slideNumber % 3 === 0) return 'metric_spotlight';
    return 'split_visual';
  }

  if (mood === 'technical') {
    if (isFirst) return 'keynote_hero';
    if (extractInlineMetric(data.headline, data.take)) return 'metric_spotlight';
    return 'bento_grid';
  }

  if (mood === 'luxury_minimal') {
    return isFirst ? 'keynote_hero' : 'editorial_quote';
  }

  return data.layout || (isFirst ? 'keynote_hero' : 'classic');
}

function renderKeynoteHero(
  data: DynamicSlideCardData,
  direction: CreativeDirection,
  width: number,
  height: number
): React.ReactElement {
  const { palette } = direction;
  const stops = getGradientStops(direction);
  const headline = clampText(data.headline || 'Slide Headline', MAX_HEADLINE_CHARS);
  const take = clampText(data.take || '', MAX_TAKE_CHARS);
  const kicker = (data.kicker || direction.mood || 'LAUNCH').replace(/_/g, ' ').toUpperCase();
  const isWide = width > height;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: palette.background,
        padding: isWide ? '56px 76px' : '64px',
        position: 'relative',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      {renderAmbientAura(direction, width, height, 'strong')}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: `${width}px`,
          height: '8px',
          backgroundImage: `linear-gradient(90deg, ${stops[0]}, ${stops[1] || stops[0]}, ${stops[2] || stops[0]})`,
        }}
      />

      {renderTopChrome(data, direction, kicker)}

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          width: isWide ? '86%' : '94%',
          position: 'relative',
          marginTop: 'auto',
          marginBottom: 'auto',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            alignSelf: 'flex-start',
            borderRadius: '9999px',
            border: `1.5px solid ${stops[0]}66`,
            backgroundColor: `${stops[0]}1C`,
            padding: '10px 22px',
            marginBottom: '34px',
          }}
        >
          <span
            style={{
              color: palette.primaryText,
              fontSize: '18px',
              fontWeight: 700,
              letterSpacing: '1.8px',
              textTransform: 'uppercase',
              fontFamily: getMonoFontFamily(),
            }}
          >
            {direction.brandInspiration || direction.tone}
          </span>
        </div>

        <div
          style={{
            color: palette.primaryText,
            fontFamily: getHeadingFontFamily(direction),
            fontSize: `${getHeadlineFontSize(headline, width, 1.08)}px`,
            fontWeight: 700,
            lineHeight: 1.08,
            letterSpacing: '-1.8px',
            wordBreak: 'break-word',
          }}
        >
          {headline}
        </div>

        <div
          style={{
            width: '120px',
            height: '6px',
            borderRadius: '9999px',
            backgroundImage: `linear-gradient(90deg, ${stops[0]}, ${stops[1] || palette.accent}, ${stops[2] || palette.accent})`,
            marginTop: '36px',
            marginBottom: '30px',
          }}
        />

        {take ? (
          <div
            style={{
              color: palette.secondaryText,
              fontSize: `${getTakeFontSize(take, width)}px`,
              fontWeight: 400,
              lineHeight: 1.48,
              maxWidth: '90%',
              wordBreak: 'break-word',
            }}
          >
            {take}
          </div>
        ) : null}
      </div>

      {renderFooterChrome(data, direction)}
    </div>
  );
}

function renderMetricSpotlight(
  data: DynamicSlideCardData,
  direction: CreativeDirection,
  width: number,
  height: number
): React.ReactElement {
  const { palette } = direction;
  const stops = getGradientStops(direction);
  const extracted = extractInlineMetric(data.headline, data.take);
  const metricValue = (data.metricValue || extracted?.value || '01').slice(0, 14);
  const metricLabel = clampText(data.metricLabel || extracted?.label || 'Key Highlight', 72);
  const headline = clampText(data.headline || 'Why it matters', 180);
  const take = clampText(data.take || '', 280);
  const kicker = (data.kicker || 'BENCHMARK').toUpperCase();
  const isWide = width > height;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: palette.background,
        padding: isWide ? '56px 76px' : '64px',
        position: 'relative',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      {renderAmbientAura(direction, width, height, 'soft')}
      {renderTopChrome(data, direction, kicker)}

      <div
        style={{
          display: 'flex',
          flexDirection: isWide ? 'row' : 'column',
          alignItems: isWide ? 'center' : 'flex-start',
          justifyContent: 'space-between',
          gap: isWide ? '56px' : '36px',
          width: '100%',
          marginTop: 'auto',
          marginBottom: 'auto',
          position: 'relative',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: palette.surface,
            border: `1.5px solid ${stops[0]}55`,
            borderRadius: '32px',
            padding: isWide ? '52px 56px' : '48px 52px',
            width: isWide ? '44%' : '100%',
          }}
        >
          <span
            style={{
              color: stops[0],
              fontSize: `${isWide ? 116 : 128}px`,
              fontWeight: 700,
              lineHeight: 1.0,
              letterSpacing: '-4px',
              fontFamily: getHeadingFontFamily(direction),
            }}
          >
            {metricValue}
          </span>
          <div
            style={{
              width: '100%',
              height: '8px',
              borderRadius: '9999px',
              backgroundColor: `${palette.primaryText}18`,
              marginTop: '28px',
              marginBottom: '20px',
              display: 'flex',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: '78%',
                height: '8px',
                borderRadius: '9999px',
                backgroundImage: `linear-gradient(90deg, ${stops[0]}, ${stops[1] || palette.accent})`,
              }}
            />
          </div>
          <span
            style={{
              color: palette.secondaryText,
              fontSize: '22px',
              fontWeight: 600,
              letterSpacing: '0.6px',
              textTransform: 'uppercase',
              fontFamily: getMonoFontFamily(),
            }}
          >
            {metricLabel}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: isWide ? '52%' : '100%',
            gap: '20px',
          }}
        >
          <div
            style={{
              color: palette.primaryText,
              fontFamily: getHeadingFontFamily(direction),
              fontSize: `${getHeadlineFontSize(headline, width, 0.86)}px`,
              fontWeight: 700,
              lineHeight: 1.15,
              letterSpacing: '-1px',
            }}
          >
            {headline}
          </div>
          {take ? (
            <div
              style={{
                color: palette.secondaryText,
                fontSize: `${getTakeFontSize(take, width)}px`,
                fontWeight: 400,
                lineHeight: 1.5,
              }}
            >
              {take}
            </div>
          ) : null}
        </div>
      </div>

      {renderFooterChrome(data, direction)}
    </div>
  );
}

function renderBentoGrid(
  data: DynamicSlideCardData,
  direction: CreativeDirection,
  width: number,
  height: number
): React.ReactElement {
  const { palette } = direction;
  const stops = getGradientStops(direction);
  const headline = clampText(data.headline || 'Key Highlights', 140);
  const kicker = (data.kicker || 'AT A GLANCE').toUpperCase();
  const items =
    data.bentoItems && data.bentoItems.length >= 2
      ? data.bentoItems.slice(0, 4)
      : deriveBentoItems(data.headline, data.take);
  const isWide = width > height;
  const cardWidth = isWide ? '48.2%' : items.length >= 3 ? '48%' : '100%';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: palette.background,
        padding: isWide ? '52px 72px' : '60px',
        position: 'relative',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      {renderAmbientAura(direction, width, height, 'soft')}
      {renderTopChrome(data, direction, kicker)}

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '32px',
          width: '100%',
          marginTop: 'auto',
          marginBottom: 'auto',
          position: 'relative',
        }}
      >
        <div
          style={{
            color: palette.primaryText,
            fontFamily: getHeadingFontFamily(direction),
            fontSize: `${getHeadlineFontSize(headline, width, 0.85)}px`,
            fontWeight: 700,
            lineHeight: 1.14,
            letterSpacing: '-1px',
          }}
        >
          {headline}
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: '22px',
            width: '100%',
          }}
        >
          {items.map((item, idx) => {
            const tileAccent = stops[idx % stops.length] || palette.accent;
            return (
              <div
                key={`${item.label}-${idx}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  width: cardWidth,
                  minHeight: isWide ? '210px' : items.length >= 3 ? '240px' : '195px',
                  backgroundColor: palette.surface,
                  borderRadius: '26px',
                  border: `1.5px solid ${tileAccent}4D`,
                  padding: '30px 32px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span
                    style={{
                      color: tileAccent,
                      fontSize: '17px',
                      fontWeight: 700,
                      letterSpacing: '1.2px',
                      textTransform: 'uppercase',
                      fontFamily: getMonoFontFamily(),
                    }}
                  >
                    {clampText(item.label, 24)}
                  </span>
                  <div
                    style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '9999px',
                      backgroundColor: tileAccent,
                    }}
                  />
                </div>
                <div
                  style={{
                    color: palette.primaryText,
                    fontSize: item.value.length > 14 ? '34px' : '46px',
                    fontWeight: 700,
                    lineHeight: 1.12,
                    letterSpacing: '-0.8px',
                    marginTop: '16px',
                  }}
                >
                  {clampText(item.value, 42)}
                </div>
                {item.detail ? (
                  <div
                    style={{
                      color: palette.secondaryText,
                      fontSize: '21px',
                      lineHeight: 1.38,
                      marginTop: '12px',
                    }}
                  >
                    {clampText(item.detail, 64)}
                  </div>
                ) : (
                  <div style={{ display: 'flex' }} />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {renderFooterChrome(data, direction)}
    </div>
  );
}

function renderEditorialQuote(
  data: DynamicSlideCardData,
  direction: CreativeDirection,
  width: number,
  height: number
): React.ReactElement {
  const { palette } = direction;
  const stops = getGradientStops(direction);
  const headline = clampText(data.headline || 'Editorial Insight', MAX_HEADLINE_CHARS);
  const take = clampText(data.take || '', MAX_TAKE_CHARS);
  const kicker = (data.kicker || 'NOTE').toUpperCase();
  const isWide = width > height;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: palette.background,
        borderTop: `12px solid ${stops[0]}`,
        padding: isWide ? '52px 76px' : '64px',
        position: 'relative',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      {renderTopChrome(data, direction, kicker)}

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: isWide ? '84%' : '92%',
          marginTop: 'auto',
          marginBottom: 'auto',
          paddingLeft: '36px',
          borderLeft: `5px solid ${stops[0]}`,
        }}
      >
        <div
          style={{
            color: stops[0],
            fontFamily: 'Georgia, Inter, serif',
            fontSize: '120px',
            lineHeight: 0.72,
            marginBottom: '18px',
          }}
        >
          “
        </div>
        <div
          style={{
            color: palette.primaryText,
            fontFamily: getHeadingFontFamily(direction),
            fontSize: `${getHeadlineFontSize(headline, width, 0.96)}px`,
            fontWeight: 700,
            lineHeight: 1.2,
            letterSpacing: '-0.8px',
            wordBreak: 'break-word',
          }}
        >
          {headline}
        </div>
        <div
          style={{
            width: '84px',
            height: '2px',
            backgroundColor: palette.secondaryText,
            opacity: 0.45,
            marginTop: '34px',
            marginBottom: '26px',
          }}
        />
        {take ? (
          <div
            style={{
              color: palette.secondaryText,
              fontSize: `${getTakeFontSize(take, width)}px`,
              lineHeight: 1.56,
              wordBreak: 'break-word',
            }}
          >
            {take}
          </div>
        ) : null}
      </div>

      {renderFooterChrome(data, direction)}
    </div>
  );
}

function renderSplitVisual(
  data: DynamicSlideCardData,
  direction: CreativeDirection,
  width: number,
  height: number
): React.ReactElement {
  const { palette } = direction;
  const stops = getGradientStops(direction);
  const headline = clampText(data.headline || 'Deep Dive', MAX_HEADLINE_CHARS);
  const take = clampText(data.take || '', MAX_TAKE_CHARS);
  const kicker = (data.kicker || 'ANALYSIS').toUpperCase();
  const isWide = width > height;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: isWide ? 'row' : 'column',
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: palette.background,
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: isWide ? '38%' : '100%',
          height: isWide ? '100%' : '36%',
          padding: isWide ? '56px 48px' : '56px 64px',
          backgroundImage: `linear-gradient(145deg, ${stops[0]} 0%, ${stops[1] || palette.accent} 62%, ${stops[2] || palette.surface} 100%)`,
          position: 'relative',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span
            style={{
              color: 'rgba(255,255,255,0.92)',
              fontSize: '18px',
              fontWeight: 700,
              letterSpacing: '2px',
              textTransform: 'uppercase',
              fontFamily: getMonoFontFamily(),
            }}
          >
            {kicker}
          </span>
          <span
            style={{
              color: '#FFFFFF',
              fontSize: '20px',
              fontWeight: 700,
              fontFamily: getMonoFontFamily(),
              backgroundColor: 'rgba(0,0,0,0.22)',
              borderRadius: '9999px',
              padding: '8px 18px',
            }}
          >
            {data.slideNumber}/{data.totalSlides}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <span
            style={{
              color: 'rgba(255,255,255,0.88)',
              fontSize: '84px',
              fontWeight: 700,
              lineHeight: 0.96,
              letterSpacing: '-3px',
              fontFamily: getMonoFontFamily(),
            }}
          >
            0{data.slideNumber}
          </span>
          <span
            style={{
              color: 'rgba(255,255,255,0.86)',
              fontSize: '20px',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '1.5px',
            }}
          >
            {direction.brandInspiration || direction.tone}
          </span>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: isWide ? '62%' : '100%',
          height: isWide ? '100%' : '64%',
          padding: isWide ? '64px 72px' : '56px 64px',
          backgroundColor: palette.background,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            marginTop: 'auto',
            marginBottom: 'auto',
            gap: '28px',
          }}
        >
          <div
            style={{
              color: palette.primaryText,
              fontFamily: getHeadingFontFamily(direction),
              fontSize: `${getHeadlineFontSize(headline, width, 0.92)}px`,
              fontWeight: 700,
              lineHeight: 1.15,
              letterSpacing: '-1px',
            }}
          >
            {headline}
          </div>
          {take ? (
            <div
              style={{
                color: palette.secondaryText,
                fontSize: `${getTakeFontSize(take, width)}px`,
                lineHeight: 1.54,
              }}
            >
              {take}
            </div>
          ) : null}
        </div>
        {renderFooterChrome(data, direction)}
      </div>
    </div>
  );
}

function renderFullBleedOverlay(
  data: DynamicSlideCardData,
  direction: CreativeDirection,
  width: number,
  height: number
): React.ReactElement {
  const stops = getGradientStops(direction);
  const headline = clampText(data.headline || 'Story Feature', MAX_HEADLINE_CHARS);
  const take = clampText(data.take || '', MAX_TAKE_CHARS);
  const kicker = (data.kicker || 'STORY').toUpperCase();
  const isWide = width > height;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: `${width}px`,
        height: `${height}px`,
        position: 'relative',
        overflow: 'hidden',
        padding: isWide ? '52px 72px' : '64px',
        backgroundImage: `linear-gradient(155deg, ${stops[0]} 0%, ${stops[1] || direction.palette.accent} 48%, ${direction.palette.background} 100%)`,
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      {data.backgroundImageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={data.backgroundImageUrl}
          alt=""
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: `${width}px`,
            height: `${height}px`,
            objectFit: 'cover',
          }}
        />
      ) : null}

      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: `${width}px`,
          height: `${height}px`,
          backgroundImage:
            'linear-gradient(180deg, rgba(10,12,18,0.48) 0%, rgba(10,12,18,0.20) 38%, rgba(10,12,18,0.86) 100%)',
        }}
      />

      {renderTopChrome(data, direction, kicker, true)}

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '22px',
          width: isWide ? '84%' : '94%',
          position: 'relative',
          marginTop: 'auto',
          marginBottom: '26px',
        }}
      >
        <div
          style={{
            color: '#FFFFFF',
            fontFamily: getHeadingFontFamily(direction),
            fontSize: `${getHeadlineFontSize(headline, width, 1.02)}px`,
            fontWeight: 700,
            lineHeight: 1.12,
            letterSpacing: '-1.2px',
          }}
        >
          {headline}
        </div>
        {take ? (
          <div
            style={{
              color: 'rgba(248,250,252,0.86)',
              fontSize: `${getTakeFontSize(take, width)}px`,
              lineHeight: 1.46,
            }}
          >
            {take}
          </div>
        ) : null}
      </div>

      {renderFooterChrome(data, direction, true)}
    </div>
  );
}

function renderClassic(
  data: DynamicSlideCardData,
  direction: CreativeDirection,
  width: number,
  height: number
): React.ReactElement {
  const { palette } = direction;
  const stops = getGradientStops(direction);
  const headline = clampText(data.headline || 'Slide Headline', MAX_HEADLINE_CHARS);
  const take = clampText(data.take || '', MAX_TAKE_CHARS);
  const kicker = (data.kicker || direction.theme).toUpperCase();

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: palette.background,
        padding: '64px',
        position: 'relative',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      {renderAmbientAura(direction, width, height, 'soft')}
      {renderTopChrome(data, direction, kicker)}

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: '90%',
          marginTop: 'auto',
          marginBottom: 'auto',
          position: 'relative',
        }}
      >
        <div
          style={{
            color: palette.primaryText,
            fontFamily: getHeadingFontFamily(direction),
            fontSize: `${getHeadlineFontSize(headline, width, 0.96)}px`,
            fontWeight: 700,
            lineHeight: 1.18,
            letterSpacing: '-0.8px',
          }}
        >
          {headline}
        </div>
        <div
          style={{
            width: '76px',
            height: '5px',
            borderRadius: '9999px',
            backgroundImage: `linear-gradient(90deg, ${stops[0]}, ${stops[1] || palette.accent})`,
            marginTop: '30px',
            marginBottom: '26px',
          }}
        />
        <div
          style={{
            color: palette.secondaryText,
            fontSize: `${getTakeFontSize(take, width)}px`,
            lineHeight: 1.5,
          }}
        >
          {take}
        </div>
      </div>

      {renderFooterChrome(data, direction)}
    </div>
  );
}

/**
 * Renders the appropriate Satori-compatible JSX element for a slide card
 * using VisualDNA mood, brand inspiration, and layout archetype.
 */
export function createDynamicSlideElement(data: DynamicSlideCardData): React.ReactElement {
  const { width, height } = getSlideDimensionsForAspectRatio(data.aspectRatio || '4:5');
  const direction = data.direction
    ? parseCreativeDirection(data.direction)
    : DEFAULT_CREATIVE_DIRECTION;
  const resolvedLayout = chooseSlideLayout(data, direction);

  switch (resolvedLayout) {
    case 'keynote_hero':
      return renderKeynoteHero(data, direction, width, height);
    case 'metric_spotlight':
      return renderMetricSpotlight(data, direction, width, height);
    case 'bento_grid':
      return renderBentoGrid(data, direction, width, height);
    case 'editorial_quote':
      return renderEditorialQuote(data, direction, width, height);
    case 'split_visual':
      return renderSplitVisual(data, direction, width, height);
    case 'full_bleed_overlay':
      return renderFullBleedOverlay(data, direction, width, height);
    case 'classic':
    default:
      return renderClassic(data, direction, width, height);
  }
}
