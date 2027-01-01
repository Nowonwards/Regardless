import { Platform, PostContent, PlatformConnection } from '@/types';
import { buildSlideOgImageUrl } from './og/slide-generator';
import { getAppUrl } from './url';

export interface PublishInput {
  userId: string;
  platform: Platform;
  connection: PlatformConnection;
  content: PostContent;
  scheduledAt?: Date;
}

export interface PublishResult {
  success: boolean;
  platformPostId?: string;
  platformUrl?: string;
  error?: string;
  attemptedAt: Date;
}

export interface PlatformPublisher {
  platform: Platform;
  publish(input: PublishInput): Promise<PublishResult>;
  validateConnection(connection: PlatformConnection): Promise<boolean>;
  refreshConnection(connection: PlatformConnection): Promise<PlatformConnection>;
}

export abstract class BasePublisher implements PlatformPublisher {
  abstract platform: Platform;

  abstract publish(input: PublishInput): Promise<PublishResult>;

  async validateConnection(connection: PlatformConnection): Promise<boolean> {
    if (connection.status !== 'CONNECTED') return false;
    if (connection.expiresAt && new Date(connection.expiresAt) < new Date()) return false;
    return true;
  }

  async refreshConnection(connection: PlatformConnection): Promise<PlatformConnection> {
    return connection;
  }

  protected formatContentForPlatform(content: PostContent): {
    caption: string;
    mediaUrls: string[];
    mediaType: 'image' | 'video' | 'carousel';
    hashtags: string[];
    altText: string;
    link?: string;
    boardId?: string;
    title?: string;
    affiliateDisclosure?: boolean;
  } {
    const appUrl = getAppUrl();
    const totalSlides = content.slides.length;

    const toAbsoluteUrl = (url: string): string => {
      if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
        return url;
      }
      return `${appUrl}${url.startsWith('/') ? '' : '/'}${url}`;
    };

    let mediaUrls: string[];
    let mediaType: 'image' | 'video' | 'carousel';

    if (content.format === 'video' && content.reel?.videoUrl) {
      mediaUrls = [toAbsoluteUrl(content.reel.videoUrl)];
      mediaType = 'video';
    } else {
      mediaUrls = content.slides.map((s, idx) => {
        const url =
          s.imageUrl ||
          buildSlideOgImageUrl({
            headline: s.headline || s.text || `Slide ${idx + 1}`,
            take: s.body || '',
            slideNumber: idx + 1,
            totalSlides,
            handle: '@regardless.ai',
          });
        return toAbsoluteUrl(url);
      });
      mediaType =
        content.format === 'carousel' || totalSlides > 1
          ? 'carousel'
          : content.format === 'video'
            ? 'video'
            : 'image';
    }

    const altTexts = content.slides
      .filter((s) => s.altText || s.text)
      .map((s) => s.altText || s.text || '')
      .join(' | ');

    return {
      caption: content.caption,
      mediaUrls,
      mediaType,
      hashtags: content.hashtags,
      altText: altTexts,
      ...(content.destinationUrl ? { link: content.destinationUrl } : {}),
      ...(content.boardId ? { boardId: content.boardId } : {}),
      ...(content.slides?.[0]?.headline ? { title: content.slides[0].headline } : {}),
      ...(typeof content.affiliateDisclosure === 'boolean'
        ? { affiliateDisclosure: content.affiliateDisclosure }
        : {}),
    };
  }
}

export class InstagramPublisher extends BasePublisher {
  platform = 'INSTAGRAM' as const;

  async publish(input: PublishInput): Promise<PublishResult> {
    const { publishToPlatform } = await import('./composio');
    const formatted = this.formatContentForPlatform(input.content);

    try {
      const result = await publishToPlatform(input.userId, 'INSTAGRAM', formatted);
      return {
        success: true,
        platformPostId: result.postId,
        platformUrl: result.url,
        attemptedAt: new Date(),
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        attemptedAt: new Date(),
      };
    }
  }
}

export class LinkedInPublisher extends BasePublisher {
  platform = 'LINKEDIN' as const;

  async publish(input: PublishInput): Promise<PublishResult> {
    const { publishToPlatform } = await import('./composio');
    const formatted = this.formatContentForPlatform(input.content);

    try {
      const result = await publishToPlatform(input.userId, 'LINKEDIN', formatted);
      return {
        success: true,
        platformPostId: result.postId,
        platformUrl: result.url,
        attemptedAt: new Date(),
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        attemptedAt: new Date(),
      };
    }
  }
}

export class PinterestPublisher extends BasePublisher {
  platform = 'PINTEREST' as const;

  async publish(input: PublishInput): Promise<PublishResult> {
    const { publishToPlatform } = await import('./composio');
    const { extractDefaultBoardFromMetadata } = await import('./pinterest-boards');
    const formatted = this.formatContentForPlatform(input.content);

    if (!formatted.boardId) {
      const { defaultBoardId } = extractDefaultBoardFromMetadata(input.connection?.metadata);
      if (defaultBoardId) {
        formatted.boardId = defaultBoardId;
      }
    }

    try {
      const result = await publishToPlatform(input.userId, 'PINTEREST', formatted);
      return {
        success: true,
        platformPostId: result.postId,
        platformUrl: result.url,
        attemptedAt: new Date(),
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        attemptedAt: new Date(),
      };
    }
  }
}

export function getPublisher(platform: Platform): PlatformPublisher {
  switch (platform) {
    case 'INSTAGRAM':
      return new InstagramPublisher();
    case 'LINKEDIN':
      return new LinkedInPublisher();
    case 'PINTEREST':
      return new PinterestPublisher();
    default:
      throw new Error(`Unknown platform: ${platform}`);
  }
}

export const publishers: Record<Platform, PlatformPublisher> = {
  INSTAGRAM: new InstagramPublisher(),
  LINKEDIN: new LinkedInPublisher(),
  PINTEREST: new PinterestPublisher(),
};