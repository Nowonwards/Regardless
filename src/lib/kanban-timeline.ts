import {
  addDays,
  addMonths,
  addWeeks,
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isSameWeek,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns';

export type KanbanTimelineRange = 'day' | 'week' | 'month' | 'all';

export interface KanbanTimelineBounds {
  start: Date;
  end: Date;
  label: string;
}

export interface TimelinePostDates {
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
  scheduledAt?: Date | string | null;
  publishedAt?: Date | string | null;
}

function parseValidDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Returns the inclusive start/end bounds and display label for a Kanban timeline range.
 * Returns null for the unbounded "all" backlog view.
 */
export function getKanbanTimelineBounds(
  range: KanbanTimelineRange,
  anchorDate: Date
): KanbanTimelineBounds | null {
  if (range === 'all') {
    return null;
  }

  if (range === 'day') {
    return {
      start: startOfDay(anchorDate),
      end: endOfDay(anchorDate),
      label: format(anchorDate, 'EEE, MMM d, yyyy'),
    };
  }

  if (range === 'week') {
    const start = startOfWeek(anchorDate, { weekStartsOn: 1 });
    const end = endOfWeek(anchorDate, { weekStartsOn: 1 });
    const sameYear = start.getFullYear() === end.getFullYear();
    const label = sameYear
      ? `${format(start, 'MMM d')} – ${format(end, 'MMM d, yyyy')}`
      : `${format(start, 'MMM d, yyyy')} – ${format(end, 'MMM d, yyyy')}`;
    return { start, end, label };
  }

  return {
    start: startOfMonth(anchorDate),
    end: endOfMonth(anchorDate),
    label: format(anchorDate, 'MMMM yyyy'),
  };
}

/**
 * Shifts the anchor date backward (-1) or forward (+1) by one unit of the active range.
 */
export function shiftKanbanAnchorDate(
  range: KanbanTimelineRange,
  anchorDate: Date,
  delta: -1 | 1
): Date {
  if (range === 'day') return addDays(anchorDate, delta);
  if (range === 'week') return addWeeks(anchorDate, delta);
  if (range === 'month') return addMonths(anchorDate, delta);
  return anchorDate;
}

/**
 * Checks whether the anchor date represents the current day, week, or month.
 */
export function isCurrentKanbanPeriod(
  range: KanbanTimelineRange,
  anchorDate: Date,
  now: Date = new Date()
): boolean {
  if (range === 'all') return true;
  if (range === 'day') return isSameDay(anchorDate, now);
  if (range === 'week') return isSameWeek(anchorDate, now, { weekStartsOn: 1 });
  return isSameMonth(anchorDate, now);
}

/**
 * Returns true if a post had any creation, movement, scheduling, or publishing
 * activity inside the active Kanban timeline window.
 */
export function matchesKanbanTimeline(
  post: TimelinePostDates,
  range: KanbanTimelineRange,
  anchorDate: Date
): boolean {
  const bounds = getKanbanTimelineBounds(range, anchorDate);
  if (!bounds) {
    return true;
  }

  const startMs = bounds.start.getTime();
  const endMs = bounds.end.getTime();
  const candidates = [post.createdAt, post.updatedAt, post.scheduledAt, post.publishedAt];

  return candidates.some((raw) => {
    const dt = parseValidDate(raw);
    if (!dt) return false;
    const ms = dt.getTime();
    return ms >= startMs && ms <= endMs;
  });
}
