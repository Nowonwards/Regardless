'use client';

import Image from 'next/image';
import {
  Camera,
  Download,
  Heart,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Play,
  RefreshCw,
  Send,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { AssetGenerationStatus, ReelData, Slide } from '@/types';

interface ReelPreviewCardProps {
  postId: string;
  title: string;
  caption: string;
  posterSlide?: Slide;
  reel?: ReelData;
  reelStatus?: AssetGenerationStatus;
  reelError?: string;
  isPlaying: boolean;
  isMuted: boolean;
  currentTime: number;
  onSetPlaying: (playing: boolean) => void;
  onSetMuted: (muted: boolean) => void;
  onSetCurrentTime: (sec: number) => void;
}

export function ReelPreviewCard({
  postId,
  title,
  caption,
  posterSlide,
  reel,
  reelStatus,
  reelError,
  isPlaying,
  isMuted,
  currentTime,
  onSetPlaying,
  onSetMuted,
  onSetCurrentTime,
}: ReelPreviewCardProps) {
  const videoUrl = reel?.videoUrl;
  const duration = reel?.durationSeconds || 45;

  const handleTogglePlay = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const vid = document.getElementById(`reel-video-${postId}`) as HTMLVideoElement | null;
    if (!vid) return;

    if (vid.paused) {
      vid.muted = false;
      onSetMuted(false);
      vid
        .play()
        .then(() => onSetPlaying(true))
        .catch((err) => {
          console.warn('Autoplay with audio blocked, fallback to muted:', err);
          vid.muted = true;
          onSetMuted(true);
          void vid.play();
          onSetPlaying(true);
        });
    } else {
      vid.pause();
      onSetPlaying(false);
    }
  };

  return (
    <div className="w-full max-w-[320px] mx-auto bg-black text-white rounded-none border border-border overflow-hidden text-left shadow-[4px_4px_0_0_var(--border)] relative">
      <div className="relative w-full aspect-[9/16] bg-[#0A0B10] overflow-hidden flex flex-col justify-between">
        {videoUrl ? (
          <video
            src={videoUrl}
            poster={posterSlide?.imageUrl}
            className="absolute inset-0 w-full h-full object-cover"
            loop
            playsInline
            muted={isMuted}
            autoPlay={false}
            id={`reel-video-${postId}`}
            onTimeUpdate={(e) => onSetCurrentTime(Math.floor(e.currentTarget.currentTime))}
            onClick={() => handleTogglePlay()}
          />
        ) : posterSlide?.imageUrl ? (
          <Image
            src={posterSlide.imageUrl}
            alt={title}
            fill
            sizes="(max-width: 768px) 100vw, 320px"
            className="object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-muted-foreground">
            <Video className="h-10 w-10 text-primary mb-2 animate-pulse" />
            <p className="text-xs font-semibold text-foreground">Instagram Reel</p>
            <p className="text-[11px] text-muted-foreground mt-1">
              {reelStatus === 'failed'
                ? `Render failed: ${reelError || 'Unknown error'}`
                : reelStatus === 'queued'
                  ? 'Queued for background reel rendering...'
                  : 'Rendering 9:16 MP4 reel in background...'}
            </p>
          </div>
        )}

        <div className="relative z-10 flex items-center justify-between p-3.5 bg-gradient-to-b from-black/80 via-black/40 to-transparent">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold tracking-tight">Reels</span>
            <Badge
              variant="outline"
              className="text-[9px] font-mono border-white/30 text-white/90 bg-black/40 px-1.5 py-0"
            >
              {currentTime > 0 ? `${currentTime}s / ${duration}s` : `${duration}s`}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={(e) => {
                e.stopPropagation();
                const vid = document.getElementById(`reel-video-${postId}`) as HTMLVideoElement | null;
                const nextMuted = !isMuted;
                onSetMuted(nextMuted);
                if (vid) vid.muted = nextMuted;
              }}
              className="px-2 py-1 rounded-full bg-black/60 border border-white/25 text-white hover:bg-black/80 transition-colors flex items-center gap-1.5 shadow-lg backdrop-blur-sm"
              title={isMuted ? 'Turn Sound On' : 'Mute Sound'}
            >
              {isMuted ? (
                <>
                  <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                  <span className="text-[9px] font-mono font-bold text-rose-300">MUTED</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
                  <span className="text-[9px] font-mono font-bold text-emerald-300">SOUND ON</span>
                </>
              )}
            </button>
            <Camera className="h-4 w-4 text-white/90" />
          </div>
        </div>

        <div
          onClick={(e) => handleTogglePlay(e)}
          className="absolute inset-0 flex items-center justify-center cursor-pointer z-10"
        >
          {!isPlaying && (
            <div className="w-16 h-16 rounded-full bg-black/70 border border-white/40 flex items-center justify-center shadow-2xl backdrop-blur-md transition-transform hover:scale-110 group">
              <Play className="h-7 w-7 fill-white text-white ml-1 group-hover:scale-105 transition-transform" />
            </div>
          )}
        </div>

        <div className="relative z-10 self-end mr-3 flex flex-col items-center gap-3.5 text-white mb-14">
          <div className="flex flex-col items-center">
            <Heart className="h-5 w-5 stroke-[1.8] drop-shadow" />
            <span className="text-[9px] font-mono mt-0.5 font-medium">1.4k</span>
          </div>
          <div className="flex flex-col items-center">
            <MessageCircle className="h-5 w-5 stroke-[1.8] drop-shadow" />
            <span className="text-[9px] font-mono mt-0.5 font-medium">84</span>
          </div>
          <div className="flex flex-col items-center">
            <Send className="h-5 w-5 stroke-[1.8] drop-shadow" />
            <span className="text-[9px] font-mono mt-0.5 font-medium">210</span>
          </div>
          <MoreHorizontal className="h-5 w-5 drop-shadow" />
          <div className="w-6 h-6 rounded-md border-2 border-white overflow-hidden bg-zinc-800 animate-spin-slow">
            <div className="w-full h-full bg-primary/40 flex items-center justify-center text-[8px] font-bold">
              ♪
            </div>
          </div>
        </div>

        <div className="relative z-10 p-3 bg-gradient-to-t from-black/95 via-black/70 to-transparent space-y-1">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-full bg-primary/20 border border-primary flex items-center justify-center text-[9px] font-bold text-primary">
              RG
            </div>
            <span className="text-xs font-bold">regardless.ai</span>
            <span className="text-[9px] text-white/70 font-mono">• Follow</span>
          </div>

          <p className="text-[11px] leading-snug line-clamp-2 text-white/95 font-medium">
            {caption}
          </p>

          <div className="flex items-center gap-1.5 text-[10px] text-white/85 font-mono pt-0.5">
            <div className="flex items-end gap-0.5 h-3">
              <div
                className={`w-0.5 bg-emerald-400 rounded-full ${isPlaying && !isMuted ? 'animate-bounce' : 'h-1.5'}`}
                style={{ height: isPlaying && !isMuted ? '10px' : '6px' }}
              />
              <div
                className={`w-0.5 bg-emerald-400 rounded-full ${isPlaying && !isMuted ? 'animate-bounce' : 'h-2'}`}
                style={{ height: isPlaying && !isMuted ? '12px' : '8px' }}
              />
              <div
                className={`w-0.5 bg-emerald-400 rounded-full ${isPlaying && !isMuted ? 'animate-bounce' : 'h-1'}`}
                style={{ height: isPlaying && !isMuted ? '8px' : '4px' }}
              />
            </div>
            <span className="truncate">Original audio - regardless.ai • Tech Briefing Beat</span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ReelActionControlsProps {
  postId: string;
  reel?: ReelData;
  reelStatus?: AssetGenerationStatus;
  reelError?: string;
  isRegeneratingReel: boolean;
  isPosterBusy: boolean;
  onRegenerateReel: () => void;
  onRegeneratePoster: () => void;
}

export function ReelActionControls({
  postId,
  reel,
  reelStatus,
  reelError,
  isRegeneratingReel,
  isPosterBusy,
  onRegenerateReel,
  onRegeneratePoster,
}: ReelActionControlsProps) {
  const hasQaWarning = reelStatus === 'ready' && Boolean(reelError);

  return (
    <div className="mt-3 w-full max-w-md flex flex-col gap-2.5">
      {reelStatus && (
        <div
          className={cn(
            'px-3 py-2 border text-xs font-mono flex items-center justify-between gap-2',
            reelStatus === 'failed'
              ? 'border-destructive bg-destructive/10 text-destructive'
              : hasQaWarning
                ? 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : reelStatus === 'ready'
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'border-primary/50 bg-primary/10 text-foreground'
          )}
        >
          <span className="flex items-center gap-1.5">
            {(reelStatus === 'queued' || reelStatus === 'rendering') && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
            )}
            <span>
              Reel status: <strong className="uppercase">{reelStatus}</strong>
              {(reelStatus === 'failed' || hasQaWarning) && reelError ? ` — ${reelError}` : ''}
            </span>
          </span>
        </div>
      )}

      {reel?.qaReport && (
        <div
          className={cn(
            'px-3 py-2 border text-[11px] font-mono space-y-1',
            reel.qaReport.passed
              ? 'border-emerald-500/40 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
              : 'border-destructive bg-destructive/10 text-destructive'
          )}
        >
          <div className="flex items-center justify-between gap-2 font-bold">
            <span>{reel.qaReport.passed ? 'A/V QA PASSED' : 'A/V QA FAILED'}</span>
            <span>
              Δ{reel.qaReport.avDeltaMs}ms ·{' '}
              {reel.qaReport.integratedLufs !== null
                ? `${reel.qaReport.integratedLufs} LUFS`
                : 'LUFS n/a'}{' '}
              · cut err ≤{reel.qaReport.sceneCutMaxErrorFrames}f
            </span>
          </div>
          {!reel.qaReport.passed && reel.qaReport.failures?.length > 0 && (
            <ul className="list-disc list-inside text-[10px] space-y-0.5">
              {reel.qaReport.failures.map((f, idx) => (
                <li key={idx}>{f}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        {reel?.videoUrl && (
          <a href={reel.videoUrl} download={`reel-${postId}.mp4`} className="flex-1">
            <Button
              size="sm"
              className="w-full text-xs gap-1.5 bg-primary text-primary-foreground font-bold rounded-none"
            >
              <Download className="h-3.5 w-3.5" />
              Download Reel (.mp4)
            </Button>
          </a>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={onRegenerateReel}
          disabled={isRegeneratingReel || reelStatus === 'queued' || reelStatus === 'rendering'}
          className="text-xs gap-1.5 flex-1 rounded-none border-border"
        >
          {isRegeneratingReel || reelStatus === 'queued' || reelStatus === 'rendering' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          {reelStatus === 'failed' ? 'Retry Reel' : 'Regenerate Reel'}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={onRegeneratePoster}
          disabled={isPosterBusy}
          className="text-xs gap-1.5 flex-1 rounded-none border-border"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Regenerate Poster
        </Button>
      </div>
    </div>
  );
}
