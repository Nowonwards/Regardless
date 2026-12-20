'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

export interface PaginationMetadata {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

interface PaginationBarProps {
  page: number;
  totalPages: number;
  total: number;
  limit: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (limit: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
}

function getVisiblePages(current: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(totalPages - 1, current + 1);

  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) {
    pages.push(p);
  }
  if (end < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

/**
 * Reusable neobrutalist numbered pagination bar with item counts and optional page size control.
 */
export function PaginationBar({
  page,
  totalPages,
  total,
  limit,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50],
  itemLabel = 'items',
}: PaginationBarProps) {
  if (total === 0) return null;

  const safePage = Math.min(Math.max(1, page), Math.max(1, totalPages));
  const startItem = (safePage - 1) * limit + 1;
  const endItem = Math.min(total, safePage * limit);
  const visiblePages = getVisiblePages(safePage, totalPages);

  return (
    <div
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 border-2 border-border bg-card"
      data-testid="pagination-bar"
    >
      <div className="flex items-center gap-3 flex-wrap">
        <span className="font-mono text-xs text-muted-foreground">
          Showing <strong className="text-foreground">{startItem}–{endItem}</strong> of{' '}
          <strong className="text-foreground">{total}</strong> {itemLabel}
        </span>

        {onPageSizeChange && (
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[11px] text-muted-foreground">Per page</span>
            <Select
              value={String(limit)}
              onValueChange={(v) => onPageSizeChange(parseInt(v, 10) || 10)}
            >
              <SelectTrigger
                aria-label="Items per page"
                className="w-[74px] h-8 border border-border bg-background text-xs font-mono"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions.map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="Previous page"
          className="h-8 px-2.5 rounded-none border border-border font-mono text-xs font-bold"
        >
          <ChevronLeft className="h-3.5 w-3.5 mr-1" />
          Prev
        </Button>

        {visiblePages.map((entry, idx) =>
          entry === 'ellipsis' ? (
            <span
              key={`ellipsis-${idx}`}
              className="px-2 font-mono text-xs text-muted-foreground select-none"
            >
              ...
            </span>
          ) : (
            <Button
              key={entry}
              type="button"
              variant={entry === safePage ? 'default' : 'outline'}
              size="sm"
              onClick={() => onPageChange(entry)}
              aria-current={entry === safePage ? 'page' : undefined}
              className={cn(
                'h-8 min-w-[32px] px-2 rounded-none border border-border font-mono text-xs font-bold',
                entry === safePage
                  ? 'bg-primary text-primary-foreground shadow-[2px_2px_0_0_var(--border)]'
                  : 'bg-background text-foreground'
              )}
            >
              {entry}
            </Button>
          )
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="Next page"
          className="h-8 px-2.5 rounded-none border border-border font-mono text-xs font-bold"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5 ml-1" />
        </Button>
      </div>
    </div>
  );
}
