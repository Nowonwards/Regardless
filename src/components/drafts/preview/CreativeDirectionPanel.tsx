'use client';

import { Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  CREATIVE_THEMES,
  CreativeDirection,
  CreativeTheme,
  THEME_PRESETS,
} from '@/lib/creative-direction';
import {
  createDirectionFromBrandProfile,
  getBrandPresetChoices,
} from '@/lib/brand-dna';

const BRAND_PRESET_CHOICES = getBrandPresetChoices();

interface CreativeDirectionPanelProps {
  direction: CreativeDirection;
  onChangeDirection: (updater: (prev: CreativeDirection) => CreativeDirection) => void;
  showPanel: boolean;
  onTogglePanel: () => void;
  isSaving: boolean;
  isBusy: boolean;
  isVideo: boolean;
  onSaveAndRender: () => void;
}

export function CreativeDirectionPanel({
  direction,
  onChangeDirection,
  showPanel,
  onTogglePanel,
  isSaving,
  isBusy,
  isVideo,
  onSaveAndRender,
}: CreativeDirectionPanelProps) {
  const showMoodBadge =
    Boolean(direction.mood) &&
    direction.mood!.replace(/_/g, ' ').trim().toLowerCase() !==
      direction.theme.trim().toLowerCase();

  return (
    <div className="w-full border-2 border-border bg-card p-3.5 text-left space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground mr-0.5">
            Visual Style
          </span>
          {direction.brandInspiration && (
            <Badge variant="secondary" className="text-[10px] font-mono rounded-none border border-border">
              {direction.brandInspiration}
            </Badge>
          )}
          <Badge variant="outline" className="text-[10px] font-mono capitalize rounded-none">
            {direction.theme}
          </Badge>
          {showMoodBadge && (
            <Badge variant="outline" className="text-[10px] font-mono capitalize rounded-none">
              {direction.mood!.replace(/_/g, ' ')}
            </Badge>
          )}
          <Badge variant="outline" className="text-[10px] font-mono capitalize rounded-none">
            {direction.visualMode.replace(/_/g, ' ')}
          </Badge>
          <span className="inline-flex items-center gap-1 ml-0.5" title={`Palette: ${direction.palette.background} / ${direction.palette.accent}`}>
            <span
              className="inline-block w-3.5 h-3.5 border border-border"
              style={{ backgroundColor: direction.palette.background }}
            />
            <span
              className="inline-block w-3.5 h-3.5 border border-border"
              style={{ backgroundColor: direction.palette.accent }}
            />
          </span>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={onTogglePanel}
          className="h-7 px-2.5 text-[10px] font-mono rounded-none border border-border shadow-none shrink-0"
        >
          {showPanel ? 'Done' : 'Customize'}
        </Button>
      </div>

      {showPanel && (
        <div className="space-y-2.5 pt-2 border-t border-border">
          <div>
            <label className="block text-[10px] font-mono uppercase text-muted-foreground mb-1">
              Brand / Mood DNA
            </label>
            <div className="flex flex-wrap gap-1.5">
              {BRAND_PRESET_CHOICES.map((preset) => {
                const isActive = direction.brandInspiration === preset.label;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onChangeDirection((prev) =>
                        createDirectionFromBrandProfile(preset.id, {
                          handle: prev.handle,
                          brandLabel: prev.brandLabel,
                        })
                      )
                    }
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2 py-1 text-[10px] font-mono border border-border',
                      isActive
                        ? 'bg-primary text-primary-foreground font-bold'
                        : 'bg-background text-foreground'
                    )}
                  >
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-full"
                      style={{
                        backgroundImage: `linear-gradient(135deg, ${preset.gradientStops[0]}, ${
                          preset.gradientStops[1] || preset.accent
                        })`,
                      }}
                    />
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-mono uppercase text-muted-foreground mb-1">
              Theme
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CREATIVE_THEMES.map((t: CreativeTheme) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    const preset = THEME_PRESETS[t];
                    onChangeDirection((prev) => ({
                      ...prev,
                      theme: t,
                      palette: { ...preset.palette },
                      typography: { ...preset.typography },
                    }));
                  }}
                  className={cn(
                    'px-2 py-1 text-[11px] font-mono border border-border capitalize',
                    direction.theme === t
                      ? 'bg-primary text-primary-foreground font-bold'
                      : 'bg-background text-foreground'
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {(['background', 'surface', 'primaryText', 'secondaryText', 'accent'] as const).map(
              (key) => (
                <label
                  key={key}
                  className="block text-[9px] font-mono uppercase text-muted-foreground"
                >
                  <span className="block truncate mb-0.5">{key}</span>
                  <input
                    type="text"
                    value={direction.palette[key]}
                    onChange={(e) =>
                      onChangeDirection((prev) => ({
                        ...prev,
                        palette: { ...prev.palette, [key]: e.target.value },
                      }))
                    }
                    className="w-full px-1.5 py-1 text-[10px] font-mono bg-background border border-border"
                  />
                </label>
              )
            )}
          </div>

          <div>
            <label className="block text-[10px] font-mono uppercase text-muted-foreground mb-1">
              Free-text style instruction
            </label>
            <input
              type="text"
              value={direction.userOverrides || ''}
              onChange={(e) =>
                onChangeDirection((prev) => ({
                  ...prev,
                  userOverrides: e.target.value,
                }))
              }
              placeholder="e.g. warm editorial, serif font, accent #C84B31"
              className="w-full px-2 py-1.5 text-xs font-mono bg-background border border-border"
            />
          </div>

          <Button
            size="sm"
            onClick={onSaveAndRender}
            disabled={isSaving || isBusy}
            className="w-full text-xs font-mono font-bold gap-1.5"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Applying Style...
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                {isVideo ? 'Save Style Direction' : 'Save & Re-render Slides'}
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  );
}
