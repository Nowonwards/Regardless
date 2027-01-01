import {
  PLATFORM_SPECS,
  enforcePlatformFormat,
  getAllowedFormatsForPlatform,
  getPlatformSpec,
  isFormatAllowedForPlatform,
} from '@/lib/platform-specs';

describe('Platform specifications and format enforcement', () => {
  it('defines distinct native formats and aspect ratios per platform', () => {
    expect(getAllowedFormatsForPlatform('INSTAGRAM')).toEqual([
      'carousel',
      'single-image',
      'video',
    ]);
    expect(getAllowedFormatsForPlatform('LINKEDIN')).toEqual([
      'text',
      'single-image',
      'carousel',
    ]);
    expect(getAllowedFormatsForPlatform('PINTEREST')).toEqual(['pin']);

    expect(PLATFORM_SPECS.INSTAGRAM.aspectRatio).toBe('4:5');
    expect(PLATFORM_SPECS.LINKEDIN.aspectRatio).toBe('16:9');
    expect(PLATFORM_SPECS.PINTEREST.aspectRatio).toBe('2:3');
  });

  it('clamps invalid formats to native platform formats', () => {
    expect(enforcePlatformFormat('video', 'LINKEDIN')).toBe('text');
    expect(enforcePlatformFormat('reel', 'LINKEDIN')).toBe('text');
    expect(enforcePlatformFormat('carousel', 'PINTEREST')).toBe('pin');
    expect(enforcePlatformFormat('video', 'PINTEREST')).toBe('pin');
    expect(enforcePlatformFormat('text', 'INSTAGRAM')).toBe('single-image');
    expect(enforcePlatformFormat('pin', 'INSTAGRAM')).toBe('single-image');
    expect(enforcePlatformFormat('pin', 'LINKEDIN')).toBe('single-image');
  });

  it('preserves valid native formats and defaults gracefully', () => {
    expect(enforcePlatformFormat('reel', 'INSTAGRAM')).toBe('video');
    expect(enforcePlatformFormat('text', 'LINKEDIN')).toBe('text');
    expect(enforcePlatformFormat('carousel', 'LINKEDIN')).toBe('carousel');
    expect(enforcePlatformFormat(undefined, 'PINTEREST')).toBe('pin');
    expect(enforcePlatformFormat(undefined, 'LINKEDIN')).toBe('text');
    expect(enforcePlatformFormat(undefined, 'INSTAGRAM')).toBe('carousel');

    expect(isFormatAllowedForPlatform('video', 'INSTAGRAM')).toBe(true);
    expect(isFormatAllowedForPlatform('video', 'LINKEDIN')).toBe(false);
    expect(isFormatAllowedForPlatform('carousel', 'PINTEREST')).toBe(false);
    expect(getPlatformSpec('unknown').id).toBe('INSTAGRAM');
  });
});
