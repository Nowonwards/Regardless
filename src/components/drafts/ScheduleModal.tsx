'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  format,
  addDays,
  setHours,
  setMinutes,
  isPast,
  startOfDay,
  formatDistanceToNowStrict,
} from 'date-fns';
import { Calendar as CalendarIcon, Clock, Sparkles, X, Check, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Calendar } from '@/components/ui/calendar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Platform } from '@/types';
import { cn } from '@/lib/utils';

interface ScheduleModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (scheduledDate: Date) => void;
  platform: Platform;
  postTitle: string;
  initialDate?: Date | string | null;
}

const TIME_PRESETS = [
  { label: '9:00 AM', hour: '9', minute: '00', period: 'AM' as const },
  { label: '12:00 PM', hour: '12', minute: '00', period: 'PM' as const },
  { label: '3:30 PM', hour: '3', minute: '30', period: 'PM' as const },
  { label: '6:00 PM', hour: '6', minute: '00', period: 'PM' as const },
  { label: '8:00 PM', hour: '8', minute: '00', period: 'PM' as const },
];

type QuickPresetId = '15m' | '1h' | 'tom9' | 'tom18' | 'd2' | 'd3' | null;

const QUICK_PRESETS: Array<{ id: Exclude<QuickPresetId, null>; label: string; sub: string }> = [
  { id: '15m', label: 'In 15 min', sub: 'Quick publish' },
  { id: '1h', label: 'In 1 hour', sub: 'Later today' },
  { id: 'tom9', label: 'Tomorrow', sub: '9:00 AM' },
  { id: 'tom18', label: 'Tomorrow', sub: '6:00 PM' },
  { id: 'd2', label: 'In 2 days', sub: '11:30 AM' },
  { id: 'd3', label: 'In 3 days', sub: '3:00 PM' },
];

const PLATFORM_BADGE_CLASSES: Record<Platform, string> = {
  INSTAGRAM: 'badge-instagram',
  PINTEREST: 'badge-pinterest',
  LINKEDIN: 'badge-linkedin',
};

function getLocalTimezoneLabel(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const shortPart = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName')?.value;
    return shortPart || tz || 'Local time';
  } catch {
    return 'Local time';
  }
}

export function ScheduleModal({
  open,
  onClose,
  onConfirm,
  platform,
  postTitle,
  initialDate,
}: ScheduleModalProps) {
  const getDefaultDate = () => {
    if (initialDate) {
      const parsed = new Date(initialDate);
      if (!isNaN(parsed.getTime()) && !isPast(parsed)) return parsed;
    }
    return setMinutes(setHours(addDays(new Date(), 1), 10), 0);
  };

  const [selectedDay, setSelectedDay] = useState<Date | undefined>(() => getDefaultDate());
  const [selectedHour, setSelectedHour] = useState<string>(() => {
    const d = getDefaultDate();
    const h = d.getHours();
    return h === 0 ? '12' : h > 12 ? String(h - 12) : String(h);
  });
  const [selectedMinute, setSelectedMinute] = useState<string>(() =>
    String(getDefaultDate().getMinutes()).padStart(2, '0')
  );
  const [selectedPeriod, setSelectedPeriod] = useState<'AM' | 'PM'>(() =>
    getDefaultDate().getHours() >= 12 ? 'PM' : 'AM'
  );
  const [activePreset, setActivePreset] = useState<QuickPresetId>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const timezoneLabel = useMemo(() => getLocalTimezoneLabel(), []);

  if (!open) return null;

  const calculateTargetDate = (): Date => {
    const base = selectedDay || new Date();
    let hour = parseInt(selectedHour, 10) || 12;
    if (selectedPeriod === 'PM' && hour < 12) hour += 12;
    if (selectedPeriod === 'AM' && hour === 12) hour = 0;
    const minute = parseInt(selectedMinute, 10) || 0;
    const result = new Date(base);
    result.setSeconds(0, 0);
    return setMinutes(setHours(result, hour), minute);
  };

  const targetDate = calculateTargetDate();
  const isTargetInPast = isPast(targetDate);
  const relativeText = !isTargetInPast
    ? `Publishes in ${formatDistanceToNowStrict(targetDate)}`
    : null;

  const syncFromDate = (target: Date) => {
    setSelectedDay(target);
    const h = target.getHours();
    setSelectedHour(h === 0 ? '12' : h > 12 ? String(h - 12) : String(h));
    setSelectedMinute(String(target.getMinutes()).padStart(2, '0'));
    setSelectedPeriod(h >= 12 ? 'PM' : 'AM');
  };

  const handleQuickPreset = (id: Exclude<QuickPresetId, null>) => {
    setActivePreset(id);
    if (id === '15m') {
      syncFromDate(new Date(Date.now() + 15 * 60 * 1000));
    } else if (id === '1h') {
      syncFromDate(new Date(Date.now() + 60 * 60 * 1000));
    } else if (id === 'tom9') {
      syncFromDate(setMinutes(setHours(addDays(new Date(), 1), 9), 0));
    } else if (id === 'tom18') {
      syncFromDate(setMinutes(setHours(addDays(new Date(), 1), 18), 0));
    } else if (id === 'd2') {
      syncFromDate(setMinutes(setHours(addDays(new Date(), 2), 11), 30));
    } else if (id === 'd3') {
      syncFromDate(setMinutes(setHours(addDays(new Date(), 3), 15), 0));
    }
  };

  const adjustMinutes = (delta: number) => {
    setActivePreset(null);
    const current = calculateTargetDate();
    syncFromDate(new Date(current.getTime() + delta * 60 * 1000));
  };

  const handleConfirm = () => {
    if (isTargetInPast) return;
    onConfirm(targetDate);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-modal-title"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
      />

      {/* Modal Container */}
      <div className="relative z-10 w-full max-w-[680px] max-h-[92vh] overflow-y-auto rounded-none border-2 border-border bg-card p-5 sm:p-6 space-y-5 shadow-[6px_6px_0_0_var(--border)] animate-in fade-in duration-100">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b-2 border-border pb-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center flex-wrap gap-2">
              <div className="p-1.5 rounded-none border-2 border-border bg-surface text-foreground">
                <CalendarIcon className="h-4 w-4" />
              </div>
              <h3
                id="schedule-modal-title"
                className="font-display text-lg font-extrabold tracking-tight text-foreground"
              >
                Schedule Post
              </h3>
              <Badge
                variant="outline"
                className={cn(
                  'text-[10px] font-mono font-bold uppercase tracking-wider rounded-none border',
                  PLATFORM_BADGE_CLASSES[platform]
                )}
              >
                {platform}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground line-clamp-1 font-sans">{postTitle}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close schedule modal"
            className="h-8 w-8 shrink-0 inline-flex items-center justify-center border-2 border-border bg-surface text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Quick Scheduling Presets (clean 3-col grid, no heavy shadows) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-mono font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Quick Presets
            </label>
            <span className="text-[10px] font-mono text-muted-foreground uppercase">
              {timezoneLabel}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {QUICK_PRESETS.map((preset) => {
              const isActive = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleQuickPreset(preset.id)}
                  className={cn(
                    'flex items-center justify-between gap-2 px-3 py-2 text-left border-2 transition-colors rounded-none',
                    isActive
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border bg-surface hover:bg-muted text-foreground'
                  )}
                >
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wide whitespace-nowrap">
                    {preset.label}
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground whitespace-nowrap">
                    {preset.sub}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Date & Time Picker Layout */}
        <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-5 items-start">
          {/* Calendar Day Picker (single crisp border) */}
          <div className="rounded-none border-2 border-border bg-card flex justify-center">
            <Calendar
              mode="single"
              className="border-0 p-3"
              selected={selectedDay}
              onSelect={(day) => {
                if (day) {
                  setActivePreset(null);
                  setSelectedDay(day);
                }
              }}
              disabled={{ before: startOfDay(new Date()) }}
            />
          </div>

          {/* Time Configuration & Target Confirmation Column */}
          <div className="space-y-4 min-w-0">
            {/* Time Selectors */}
            <div className="space-y-2.5">
              <label className="text-[11px] font-mono font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-primary" />
                Publishing Time
              </label>

              <div className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
                <Select
                  value={selectedHour}
                  onValueChange={(val) => {
                    setActivePreset(null);
                    setSelectedHour(val);
                  }}
                >
                  <SelectTrigger
                    aria-label="Hour"
                    className="w-full h-10 border-2 border-border bg-background text-xs font-mono font-bold rounded-none"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: 12 }, (_, i) => String(i + 1)).map((h) => (
                      <SelectItem key={h} value={h} className="font-mono">
                        {h.padStart(2, '0')}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <span className="font-mono font-bold text-muted-foreground text-base">:</span>

                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={2}
                    value={selectedMinute}
                    onChange={(e) => {
                      setActivePreset(null);
                      const val = e.target.value.replace(/\D/g, '');
                      if (val === '') {
                        setSelectedMinute('');
                        return;
                      }
                      const num = parseInt(val, 10);
                      if (num >= 0 && num <= 59) {
                        setSelectedMinute(val.slice(0, 2));
                      }
                    }}
                    onBlur={() => {
                      const num = parseInt(selectedMinute, 10);
                      if (isNaN(num) || num < 0) {
                        setSelectedMinute('00');
                      } else if (num > 59) {
                        setSelectedMinute('59');
                      } else {
                        setSelectedMinute(String(num).padStart(2, '0'));
                      }
                    }}
                    placeholder="00"
                    aria-label="Minute (00-59)"
                    className="w-full h-10 pl-3 pr-7 text-center rounded-none border-2 border-border bg-background text-xs font-mono font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-muted-foreground pointer-events-none">
                    m
                  </span>
                </div>

                {/* AM / PM Segmented Switch */}
                <div className="inline-flex rounded-none border-2 border-border bg-surface p-0.5 h-10 shrink-0">
                  {(['AM', 'PM'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setActivePreset(null);
                        setSelectedPeriod(p);
                      }}
                      className={cn(
                        'px-2.5 text-xs font-mono font-bold rounded-none transition-colors',
                        selectedPeriod === p
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Minute Fine-Tune Steppers (label above full 6-col bar — no wrap) */}
            <div className="space-y-1.5">
              <span className="block text-[10px] font-mono font-bold text-muted-foreground uppercase tracking-wider">
                Fine-tune minutes
              </span>
              <div className="grid grid-cols-6 gap-1">
                {[-15, -5, -1, 1, 5, 15].map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    onClick={() => adjustMinutes(delta)}
                    className="h-7 text-[10px] font-mono font-bold rounded-none border border-border bg-surface hover:bg-muted text-foreground transition-colors tabular-nums"
                  >
                    {delta > 0 ? `+${delta}m` : `${delta}m`}
                  </button>
                ))}
              </div>
            </div>

            {/* Popular Time Slots (single clean row) */}
            <div className="space-y-1.5">
              <span className="block text-[10px] font-mono font-bold text-muted-foreground uppercase tracking-wider">
                Popular times
              </span>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
                {TIME_PRESETS.map((t) => {
                  const isSelected =
                    selectedHour === t.hour &&
                    selectedMinute === t.minute &&
                    selectedPeriod === t.period;
                  return (
                    <button
                      key={t.label}
                      type="button"
                      onClick={() => {
                        setActivePreset(null);
                        setSelectedHour(t.hour);
                        setSelectedMinute(t.minute);
                        setSelectedPeriod(t.period);
                      }}
                      className={cn(
                        'h-7 text-[10px] font-mono font-semibold rounded-none border transition-colors whitespace-nowrap tabular-nums px-1',
                        isSelected
                          ? 'bg-foreground text-background border-foreground font-bold'
                          : 'bg-surface border-border text-muted-foreground hover:text-foreground hover:bg-muted'
                      )}
                    >
                      {t.label.replace(':00 ', '')}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Target Auto-Publish Summary Card */}
            <div
              className={cn(
                'p-3.5 rounded-none border-2 space-y-1.5 transition-colors',
                isTargetInPast
                  ? 'bg-destructive/5 border-destructive text-destructive'
                  : 'bg-surface border-border text-foreground'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-muted-foreground uppercase text-[10px] tracking-wider">
                  Auto-publish slot
                </span>
                {isTargetInPast ? (
                  <Badge
                    variant="outline"
                    className="text-[10px] font-mono h-5 bg-destructive text-destructive-foreground border-destructive font-bold rounded-none gap-1"
                  >
                    <AlertTriangle className="h-2.5 w-2.5" /> Past
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="text-[10px] font-mono h-5 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-600/40 font-bold rounded-none gap-1"
                  >
                    <Check className="h-2.5 w-2.5" /> Ready
                  </Badge>
                )}
              </div>

              <p className="font-display font-bold text-sm text-foreground leading-snug">
                {format(targetDate, 'EEE, MMM d, yyyy • h:mm a')}
              </p>

              {isTargetInPast ? (
                <p className="text-[11px] font-mono text-destructive">
                  Selected time is in the past. Choose a future time.
                </p>
              ) : (
                <p className="text-[11px] font-mono text-muted-foreground">
                  {relativeText} · {timezoneLabel}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t-2 border-border">
          <p className="text-[11px] font-mono text-muted-foreground leading-snug">
            Publishes automatically at the scheduled time.
          </p>

          <div className="flex items-center justify-end gap-2.5 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
              className="rounded-none border-2 border-border text-xs font-mono h-9 px-4 shadow-none hover:bg-muted"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleConfirm}
              disabled={isTargetInPast}
              className="rounded-none text-xs font-mono font-bold uppercase tracking-wider gap-1.5 bg-primary hover:opacity-90 text-primary-foreground border-2 border-border h-9 px-5 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              Confirm Schedule
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
