import type {
  CreativeDirection,
  CreativeTheme,
  CreativeVisualMode,
  CreativePalette,
  CreativeTypography,
  CreativeMood,
  CreativeMotif,
  AudioMood,
  SlideLayoutArchetype,
} from '@/lib/creative-direction';

export type {
  CreativeDirection,
  CreativeTheme,
  CreativeVisualMode,
  CreativePalette,
  CreativeTypography,
  CreativeMood,
  CreativeMotif,
  AudioMood,
  SlideLayoutArchetype,
};

export type Platform = 'INSTAGRAM' | 'PINTEREST' | 'LINKEDIN';

export type PostStatus =
  | 'IDEA'
  | 'SELECTED'
  | 'DRAFTED'
  | 'IN_REVISION'
  | 'APPROVED'
  | 'SCHEDULED'
  | 'POSTED'
  | 'FAILED';

export type ConnectionStatus = 'CONNECTED' | 'EXPIRED' | 'DISCONNECTED' | 'PENDING' | 'FAILED';

export interface PlatformConfig {
  name: string;
  color: string;
  lightColor: string;
  icon: string;
  maxSlides?: number;
  formats: PostFormat[];
}

export type PostFormat = 'carousel' | 'single-image' | 'text' | 'video' | 'pin';

export const PLATFORM_CONFIGS: Record<Platform, PlatformConfig> = {
  INSTAGRAM: {
    name: 'Instagram',
    color: 'hsl(var(--instagram))',
    lightColor: 'hsl(var(--instagram-light))',
    icon: 'instagram',
    maxSlides: 10,
    formats: ['carousel', 'single-image', 'video'],
  },
  PINTEREST: {
    name: 'Pinterest',
    color: 'hsl(var(--pinterest))',
    lightColor: 'hsl(var(--pinterest-light))',
    icon: 'pinterest',
    maxSlides: 1,
    formats: ['pin'],
  },
  LINKEDIN: {
    name: 'LinkedIn',
    color: 'hsl(var(--linkedin))',
    lightColor: 'hsl(var(--linkedin-light))',
    icon: 'linkedin',
    maxSlides: 10,
    formats: ['text', 'single-image', 'carousel'],
  },
};

export interface GroundingSource {
  title: string;
  url: string;
  content: string;
  score?: number;
  publishedDate?: string;
}

export type ClaimStatus = 'VERIFIED' | 'UNSUPPORTED' | 'CONTRADICTED';
export type CritiqueVerdict = 'PASS' | 'NEEDS_REVISION' | 'HIGH_RISK';

export interface CritiqueClaim {
  claim: string;
  location: string;
  status: ClaimStatus;
  sourceUrl?: string | null;
  note: string;
}

export interface CritiqueIssue {
  severity: 'high' | 'medium' | 'low';
  category: 'accuracy' | 'relevance' | 'grounding' | 'platform_fit';
  location: string;
  message: string;
  suggestion: string;
}

export interface PostCritique {
  overallScore: number;
  factualAccuracy: number;
  promptRelevance: number;
  sourceGrounding: number;
  platformFit: number;
  verdict: CritiqueVerdict;
  summary: string;
  dimensionReasons?: {
    factualAccuracy?: string;
    promptRelevance?: string;
    sourceGrounding?: string;
    platformFit?: string;
  };
  claims: CritiqueClaim[];
  issues: CritiqueIssue[];
  verifiedSources: GroundingSource[];
  extraVerificationQueries?: string[];
  autoRevised?: boolean;
  incomplete?: boolean;
  incompleteReason?: string;
  lastFixSummary?: string[];
  checkedAt: string;
}

export interface IdeaContent {
  id: string;
  title: string;
  description: string;
  platform: Platform;
  hook: string;
  angle: string;
  keyPoints: string[];
  suggestedFormat: PostFormat;
  hashtags: string[];
  cta?: string;
  targetAudience?: string;
  creativeDirection?: CreativeDirection;
  sources?: GroundingSource[];
  searchQuery?: string;
  sourcePrompt?: string;
  createdAt?: string | Date;
  sessionId?: string | null;
  sessionTitle?: string | null;
  postStatus?: PostStatus | null;
  isPublished?: boolean;
  isScheduled?: boolean;
  hasDraft?: boolean;
}

export type ReelVisualType =
  | 'architecture_diagram'
  | 'terminal'
  | 'stat_card'
  | 'timeline'
  | 'comparison'
  | 'typography'
  | 'bento_grid'
  | 'keynote_hero';

export interface ReelBeat {
  id: string;
  narration: string;
  onscreen_text: string;
  visual_type: ReelVisualType;
  broll_keywords: string[];
  source_url?: string | null;
}

export interface ReelTimelineWord {
  w: string;
  startSec: number;
  endSec: number;
}

export interface ReelTimelineBeat {
  id: string;
  narration: string;
  onscreen_text: string;
  visual_type: ReelVisualType;
  startSec: number;
  endSec: number;
  audioDurationSec: number;
  sceneStartFrame: number;
  sceneDurationFrames: number;
  words: ReelTimelineWord[];
}

export interface ReelTimeline {
  fps: number;
  leadInSec: number;
  tailSec: number;
  totalSec: number;
  totalFrames: number;
  beats: ReelTimelineBeat[];
}

export interface ReelQaReport {
  passed: boolean;
  checkedAt: string;
  videoDurationSec: number;
  audioDurationSec: number;
  avDeltaMs: number;
  maxFreezeSec: number;
  freezeEvents: number;
  silenceCount: number;
  integratedLufs: number | null;
  truePeakDb: number | null;
  sceneCutMaxErrorFrames: number;
  failures: string[];
  rawSummary?: string;
}

export interface ReelScene {
  sceneNumber: number;
  timeRange: string;
  headline: string;
  visualCue: string;
  spokenNarration: string;
  onScreenText: string;
  takeaway: string;
  visualType?: ReelVisualType;
  visualPayload?: Record<string, unknown>;
}

export interface ReelData {
  durationSeconds: number;
  videoUrl?: string;
  localFilePath?: string;
  scenes: ReelScene[];
  beats?: ReelBeat[];
  timeline?: ReelTimeline;
  timelineUrl?: string;
  qaReport?: ReelQaReport;
  scriptOverview?: string;
}

export type AssetGenerationStatus = 'queued' | 'rendering' | 'ready' | 'failed';

export interface AssetState {
  status: AssetGenerationStatus;
  error?: string;
  updatedAt?: string;
}

export interface PostAssetStatus {
  slides?: Record<string, AssetState>;
  reel?: AssetState;
}

export interface PostAnalytics {
  views: number | null;
  impressions: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  clicks: number | null;
  outboundClicks: number | null;
  engagementRate: number | null;
  platformPostId: string | null;
  platformUrl: string | null;
  fetchedAt: string;
  source: 'live' | 'partial' | 'unavailable';
  note?: string;
}

export interface PlatformAnalyticsBreakdown {
  platform: Platform;
  publishedCount: number;
  trackedCount: number;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  clicks: number;
  outboundClicks: number;
}

export interface AnalyticsSummary {
  totalPublished: number;
  trackedPosts: number;
  totals: {
    views: number;
    impressions: number;
    reach: number;
    likes: number;
    comments: number;
    shares: number;
    saves: number;
    clicks: number;
    outboundClicks: number;
  };
  byPlatform: Record<Platform, PlatformAnalyticsBreakdown>;
  lastSyncedAt: string | null;
}

export interface PostContent {
  slides: Slide[];
  caption: string;
  hashtags: string[];
  altTexts: string[];
  format: PostFormat;
  reel?: ReelData;
  creativeDirection?: CreativeDirection;
  assetStatus?: PostAssetStatus;
  sources?: GroundingSource[];
  sourcePrompt?: string;
  critique?: PostCritique;
  destinationUrl?: string;
  boardId?: string;
  boardName?: string;
  affiliateDisclosure?: boolean;
  analytics?: PostAnalytics;
}

export interface PinterestBoard {
  id: string;
  name: string;
  description?: string;
  privacy?: string;
  pinCount?: number;
}

export interface SlideBentoItem {
  label: string;
  value: string;
  detail?: string;
}

export interface Slide {
  id: string;
  type: 'image' | 'text' | 'mixed';
  imageUrl?: string;
  imagePrompt?: string;
  text?: string;
  headline?: string;
  body?: string;
  altText?: string;
  order: number;
  layout?: SlideLayoutArchetype;
  kicker?: string;
  metricValue?: string;
  metricLabel?: string;
  bentoItems?: SlideBentoItem[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

import { JsonValue } from '@prisma/client/runtime/library';

export interface PlatformConnection {
  id: string;
  platform: Platform;
  status: ConnectionStatus;
  composioUserId?: string | null;
  accessToken?: string | null;
  refreshToken?: string | null;
  expiresAt?: Date | null;
  metadata?: JsonValue;
  errorMessage?: string | null;
}

export interface PostWithRelations {
  id: string;
  userId: string;
  ideaId: string | null;
  platform: Platform;
  status: PostStatus;
  title: string;
  content: PostContent;
  scheduledAt: Date | null;
  publishedAt: Date | null;
  errorMessage: string | null;
  currentVersion: number;
  createdAt: Date;
  updatedAt: Date;
  versions: PostVersion[];
  publishAttempts: PublishAttempt[];
  ideaTitle?: string;
}

export interface PostVersion {
  id: string;
  postId: string;
  version: number;
  content: PostContent;
  feedback: string | null;
  createdAt: Date;
}

export interface PublishAttempt {
  id: string;
  postId: string;
  platform: Platform;
  status: 'pending' | 'success' | 'failed';
  response?: Record<string, unknown>;
  error?: string;
  attemptedAt: Date;
  completedAt?: Date;
}

export interface CalendarViewType {
  type: 'day' | '4day' | 'week' | 'month';
  date: Date;
}

export interface KanbanColumn {
  id: PostStatus;
  title: string;
  posts: PostWithRelations[];
}