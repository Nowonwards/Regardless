'use client';

import {
  Check,
  Copy,
  Edit3,
  Flame,
  Loader2,
  MessageSquare,
  Sparkles,
  Target,
  TrendingDown,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface CaptionEditorCardProps {
  caption: string;
  hashtags: string[];
  altTexts: string[];
  isEditing: boolean;
  onToggleEditing: () => void;
  editedCaption: string;
  onChangeEditedCaption: (value: string) => void;
  editedHashtags: string;
  onChangeEditedHashtags: (value: string) => void;
  isSaving: boolean;
  onSaveCaption: () => void;
  onCancelEdit: () => void;
  showRegeneratePrompt: boolean;
  onToggleRegeneratePrompt: () => void;
  aiComment: string;
  onChangeAiComment: (value: string) => void;
  isRegenerating: boolean;
  onRegenerateCaption: (commentOverride?: string) => void;
  copiedField: string | null;
  onCopy: (text: string, field: string) => void;
}

const CAPTION_PRESETS = [
  {
    label: 'Punchier & bolder',
    icon: Flame,
    comment: 'Make it punchier, bolder, and more provocative',
  },
  {
    label: 'More sarcastic tone',
    icon: Zap,
    comment: 'Enhance the sarcastic and opinionated brand voice',
  },
  {
    label: 'Strong call to action',
    icon: Target,
    comment: 'End with an irresistible question and strong call to action',
  },
  {
    label: 'Shorter (under 3 lines)',
    icon: TrendingDown,
    comment: 'Keep it super concise, under 3 lines with high impact',
  },
];

export function CaptionEditorCard({
  caption,
  hashtags,
  altTexts,
  isEditing,
  onToggleEditing,
  editedCaption,
  onChangeEditedCaption,
  editedHashtags,
  onChangeEditedHashtags,
  isSaving,
  onSaveCaption,
  onCancelEdit,
  showRegeneratePrompt,
  onToggleRegeneratePrompt,
  aiComment,
  onChangeAiComment,
  isRegenerating,
  onRegenerateCaption,
  copiedField,
  onCopy,
}: CaptionEditorCardProps) {
  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b">
        <div>
          <h3 className="text-sm font-semibold flex items-center gap-1.5">
            <MessageSquare className="h-4 w-4 text-foreground dark:text-primary" />
            Caption & Hashtags
          </h3>
          <p className="text-xs text-muted-foreground">
            {caption
              ? `${caption.split(/\s+/).filter(Boolean).length} words • ${caption.length} chars`
              : 'No caption'}
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <Button
            variant={isEditing ? 'secondary' : 'outline'}
            size="sm"
            onClick={onToggleEditing}
            className="gap-1.5 text-xs font-medium h-8"
          >
            <Edit3 className="h-3.5 w-3.5 text-foreground dark:text-primary" />
            {isEditing ? 'Cancel Edit' : 'Edit Caption'}
          </Button>

          <Button
            variant={showRegeneratePrompt ? 'secondary' : 'outline'}
            size="sm"
            onClick={onToggleRegeneratePrompt}
            disabled={isRegenerating}
            className="gap-1.5 text-xs font-medium h-8 border-border dark:border-primary/30 text-foreground dark:text-primary hover:bg-muted dark:hover:bg-primary/10"
          >
            {isRegenerating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-foreground dark:text-primary" />
            )}
            Regenerate with AI
          </Button>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onCopy(caption, 'caption')}
                className="gap-1 text-xs h-8 px-2.5"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedField === 'caption' ? 'Copied!' : 'Copy'}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">
              {copiedField === 'caption' ? 'Copied!' : 'Copy caption'}
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      {showRegeneratePrompt && (
        <div className="rounded-none border border-border dark:border-primary bg-surface p-4 space-y-3 animate-in fade-in duration-150">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-foreground dark:text-primary" />
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-foreground">
                AI Caption Copilot
              </span>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">
              Add specific guidance or comment
            </span>
          </div>

          <div className="flex gap-2">
            <Input
              placeholder="e.g. Make it punchier, emphasize Meta vs Google chips, add strong call to action..."
              value={aiComment}
              onChange={(e) => onChangeAiComment(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isRegenerating) {
                  e.preventDefault();
                  onRegenerateCaption();
                }
              }}
              disabled={isRegenerating}
              className="h-9 text-xs bg-background"
            />
            <Button
              size="sm"
              onClick={() => onRegenerateCaption()}
              disabled={isRegenerating}
              className="h-9 text-xs font-mono font-bold shrink-0 bg-primary text-primary-foreground hover:opacity-90 gap-1.5 px-3.5 border border-primary rounded-none"
            >
              {isRegenerating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Regenerating...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Generate
                </>
              )}
            </Button>
          </div>

          <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
            <span className="text-[11px] font-mono text-muted-foreground mr-1">Presets:</span>
            {CAPTION_PRESETS.map((preset, idx) => {
              const Icon = preset.icon;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={isRegenerating}
                  onClick={() => {
                    onChangeAiComment(preset.comment);
                    onRegenerateCaption(preset.comment);
                  }}
                  className="inline-flex items-center gap-1 text-[10px] font-mono font-medium bg-background hover:bg-primary hover:text-primary-foreground border border-border px-2 py-0.5 rounded-none transition-colors"
                >
                  <Icon className="h-3 w-3" />
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {isEditing ? (
        <div className="rounded-none border border-border bg-card p-4 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-foreground">Edit Caption Text</label>
              <span className="text-[11px] text-muted-foreground">
                {editedCaption.length} characters •{' '}
                {editedCaption.split(/\s+/).filter(Boolean).length} words
              </span>
            </div>
            <Textarea
              rows={9}
              value={editedCaption}
              onChange={(e) => onChangeEditedCaption(e.target.value)}
              placeholder="Write your custom caption..."
              className="text-sm font-sans leading-relaxed resize-y bg-background"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Edit Hashtags</label>
            <Input
              value={editedHashtags}
              onChange={(e) => onChangeEditedHashtags(e.target.value)}
              placeholder="#tech #ai #programming #nvidia #coding"
              className="text-xs bg-background"
            />
            <p className="text-[10px] text-muted-foreground">
              Separate hashtags with spaces or commas
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t">
            <Button
              variant="ghost"
              size="sm"
              onClick={onCancelEdit}
              disabled={isSaving}
              className="text-xs h-8"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={onSaveCaption}
              disabled={isSaving}
              className="text-xs font-semibold h-8 bg-primary text-primary-foreground gap-1.5"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Save Caption
                </>
              )}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div>
            <div className="p-4 bg-surface rounded-none border border-border whitespace-pre-wrap text-xs font-mono leading-relaxed text-foreground select-text">
              {caption || (
                <span className="text-muted-foreground italic font-mono">
                  No caption generated yet. Click &apos;Regenerate with AI&apos; or &apos;Edit
                  Caption&apos;.
                </span>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground">
                Hashtags ({hashtags.length})
              </p>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onCopy(hashtags.join(' '), 'hashtags')}
                    className="gap-1 text-xs font-mono h-7 px-2 rounded-none border-border"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedField === 'hashtags' ? 'Copied!' : 'Copy all'}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top">
                  {copiedField === 'hashtags' ? 'Copied!' : 'Copy all hashtags'}
                </TooltipContent>
              </Tooltip>
            </div>
            <div className="flex flex-wrap gap-1.5 p-3 bg-surface rounded-none border border-border">
              {hashtags.map((tag, idx) => (
                <Badge
                  key={idx}
                  variant="secondary"
                  className="cursor-pointer hover:bg-secondary/80 text-xs py-0.5 font-mono rounded-none border"
                  onClick={() => onCopy(tag, `tag-${idx}`)}
                >
                  {tag}
                  {copiedField === `tag-${idx}` && (
                    <Check className="h-3 w-3 ml-1 text-[var(--ok)]" />
                  )}
                </Badge>
              ))}
            </div>
          </div>
        </>
      )}

      {altTexts.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2">
            Alt Text for Screen Readers
          </p>
          <div className="space-y-1.5">
            {altTexts.map((alt, idx) => (
              <div
                key={idx}
                className="p-2.5 bg-surface rounded-none border border-border text-xs font-mono"
              >
                <span className="font-bold text-muted-foreground">Slide {idx + 1}:</span> {alt}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
