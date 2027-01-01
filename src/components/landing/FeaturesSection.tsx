import React from 'react';
import Image from 'next/image';
import { Calendar, Clapperboard, Share2, Shield, Terminal } from 'lucide-react';

/**
 * Wide editorial feature cell showcasing the human approval gate with studio photography.
 */
function HumanGateCard() {
  return (
    <article className="flex flex-col overflow-hidden border-2 border-border bg-card shadow-hard-6 sm:flex-row md:col-span-6 lg:col-span-7">
      <div className="relative h-56 w-full shrink-0 border-b-2 border-border bg-[#151517] sm:h-auto sm:w-[46%] sm:border-b-0 sm:border-r-2">
        <Image
          src="/landing/studio-editorial-desk.jpg"
          alt="Editorial layout contact sheets, drafting rulers, and a vermilion registration block on a dark studio table"
          width={640}
          height={480}
          className="h-full w-full object-cover"
        />
      </div>
      <div className="flex flex-1 flex-col justify-between p-6">
        <div>
          <div className="mb-4 flex items-center justify-between">
            <span className="border border-border bg-muted px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.05em] text-foreground">
              Human Gate
            </span>
            <Shield className="h-5 w-5 text-foreground" strokeWidth={2} aria-hidden="true" />
          </div>
          <h3 className="font-sans text-xl font-black leading-tight tracking-[-0.02em] text-foreground md:text-2xl">
            Human review before anything hits public feeds.
          </h3>
          <p className="mt-3 font-sans text-sm leading-relaxed text-muted-foreground md:text-base">
            Every draft stays locked until you sign off. Request natural-language revisions, adjust
            copy inline, or reorder slides with immediate live previews.
          </p>
        </div>
      </div>
    </article>
  );
}

/**
 * High-contrast highlight card introducing the Regardless MCP server and sample tool calls.
 */
function McpServerCard() {
  return (
    <article className="flex flex-col justify-between border-2 border-border bg-highlight p-6 text-[#0B0B0C] shadow-hard-6 md:col-span-6 lg:col-span-5">
      <div>
        <div className="mb-4 flex items-center justify-between">
          <span className="border border-[#0B0B0C] bg-[#0B0B0C] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.05em] text-[#FFE600]">
            Agent Ready
          </span>
          <Terminal className="h-5 w-5 text-[#0B0B0C]" strokeWidth={2} aria-hidden="true" />
        </div>
        <h3 className="font-sans text-xl font-black leading-tight tracking-[-0.02em] text-[#0B0B0C] md:text-2xl">
          Regardless MCP Server
        </h3>
        <p className="mt-3 font-sans text-sm leading-relaxed text-[#0B0B0C]/85 md:text-base">
          Control drafts, approve posts, manage Pinterest boards, and query analytics from Claude,
          Cursor, or CLI agents.
        </p>
      </div>
      <div className="mt-6 space-y-2 border-2 border-[#0B0B0C] bg-[#0B0B0C] p-3.5 font-mono text-xs text-[#F4F1EA]">
        <p className="flex items-center justify-between gap-2">
          <span className="text-[#FFE600]">mcp.approve_post</span>
          <span className="text-[#A9A9AE]">post_id</span>
        </p>
        <p className="flex items-center justify-between gap-2 border-t border-[#333338] pt-2">
          <span className="text-[#FF4B1F]">mcp.schedule_post</span>
          <span className="text-[#A9A9AE]">slot_iso</span>
        </p>
      </div>
    </article>
  );
}

interface SecondaryFeatureCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  surfaceClass: string;
  bodyClass: string;
}

/**
 * Compact capability cell used in the lower three-column row of the bento grid.
 */
function SecondaryFeatureCard({
  icon,
  title,
  description,
  surfaceClass,
  bodyClass,
}: SecondaryFeatureCardProps) {
  return (
    <article
      className={`flex flex-col justify-between border-2 border-border p-6 shadow-hard-6 md:col-span-2 lg:col-span-4 ${surfaceClass}`}
    >
      <div>
        {icon}
        <h3 className="font-sans text-lg font-black leading-tight tracking-[-0.02em] md:text-xl">
          {title}
        </h3>
        <p className={`mt-2.5 font-sans text-sm leading-relaxed ${bodyClass}`}>{description}</p>
      </div>
    </article>
  );
}

/**
 * Five-cell asymmetric 12-column capability grid with distinct surface and media treatments.
 */
export function FeaturesSection() {
  return (
    <section
      id="features"
      className="w-full border-b-2 border-border bg-background py-16 md:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-[1280px] px-5 md:px-8 lg:px-12">
        <div className="mb-10 max-w-[660px] md:mb-12">
          <h2 className="font-sans text-3xl font-black leading-[0.98] tracking-[-0.03em] text-foreground sm:text-4xl md:text-5xl">
            Everything between the idea and the post.
          </h2>
          <p className="mt-4 font-sans text-base leading-relaxed text-muted-foreground md:text-lg">
            One studio for live research, visual rendering, editorial approval, MCP agents, and
            multi-network publishing.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-6 lg:grid-cols-12">
          <HumanGateCard />
          <McpServerCard />
          <SecondaryFeatureCard
            icon={<Calendar className="mb-4 h-5 w-5 text-primary" strokeWidth={2.25} aria-hidden="true" />}
            title="Visual editorial calendar"
            description="Day, week, and month views with drag-and-drop rescheduling and immediate gap visibility."
            surfaceClass="bg-card text-foreground"
            bodyClass="text-muted-foreground"
          />
          <SecondaryFeatureCard
            icon={<Clapperboard className="mb-4 h-5 w-5 text-foreground" strokeWidth={2.25} aria-hidden="true" />}
            title="30fps reels and manual studio"
            description="Generate kinetic narrated reels or upload custom artwork, write captions, and schedule directly."
            surfaceClass="bg-muted text-foreground"
            bodyClass="text-muted-foreground"
          />
          <SecondaryFeatureCard
            icon={<Share2 className="mb-4 h-5 w-5 text-primary" strokeWidth={2.25} aria-hidden="true" />}
            title="Native OAuth and post analytics"
            description="Connect Instagram, LinkedIn, and Pinterest boards and track impressions, clicks, and saves."
            surfaceClass="bg-foreground text-background"
            bodyClass="text-background/80"
          />
        </div>
      </div>
    </section>
  );
}
