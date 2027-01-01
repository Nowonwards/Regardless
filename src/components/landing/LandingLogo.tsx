import React from 'react';
import Link from 'next/link';

interface LandingLogoProps {
  showWordmark?: boolean;
  className?: string;
  href?: string;
}

/**
 * Renders the geometric Regardless brand mark and optional wordmark.
 */
export function LandingLogo({
  showWordmark = true,
  className = '',
  href = '#top',
}: LandingLogoProps) {
  const content = (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <svg
        width="36"
        height="36"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 border-2 border-border bg-[#0B0B0C]"
        aria-hidden="true"
      >
        <rect width="36" height="36" fill="#0B0B0C" />
        <rect x="27" y="0" width="9" height="9" fill="#FF4B1F" />
        <rect x="7" y="7" width="5" height="22" fill="#F4F1EA" />
        <rect x="12" y="7" width="11" height="4" fill="#F4F1EA" />
        <rect x="19" y="7" width="4" height="12" fill="#F4F1EA" />
        <rect x="12" y="15" width="11" height="4" fill="#F4F1EA" />
        <polygon points="14,19 19,19 25,29 19.5,29" fill="#F4F1EA" />
      </svg>
      {showWordmark && (
        <span className="font-sans text-xl font-black leading-none tracking-[-0.03em] text-foreground md:text-2xl">
          Regardless
        </span>
      )}
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="inline-flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        aria-label="Regardless Home"
      >
        {content}
      </Link>
    );
  }

  return content;
}
