'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getSlideDimensionsForAspectRatio } from '@/lib/creative-direction';
import { createDynamicSlideElement, type DynamicSlideCardData } from '@/lib/og/slide-layouts';

interface SlideViewportProps {
  data: DynamicSlideCardData;
  className?: string;
}

const DEFAULT_SCALE = 0.33;

/**
 * Renders a real Satori-compatible slide layout inside a responsive scaled container.
 * Uses ResizeObserver (guarded for jsdom) to keep exact native aspect ratio proportions.
 */
export function SlideViewport({ data, className = '' }: SlideViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { width, height } = getSlideDimensionsForAspectRatio(data.aspectRatio || '4:5');
  const [scale, setScale] = useState(DEFAULT_SCALE);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return undefined;

    const updateScale = () => {
      if (node.clientWidth > 0) {
        setScale(node.clientWidth / width);
      }
    };

    updateScale();

    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    const observer = new ResizeObserver(updateScale);
    observer.observe(node);
    return () => observer.disconnect();
  }, [width]);

  const slideElement = useMemo(() => createDynamicSlideElement(data), [data]);

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden bg-[#12141C] ${className}`}
      style={{ aspectRatio: `${width} / ${height}` }}
    >
      <div
        className="pointer-events-none select-none"
        style={{
          width: `${width}px`,
          height: `${height}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        {slideElement}
      </div>
    </div>
  );
}
