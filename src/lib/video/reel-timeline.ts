import { z } from 'zod';
import {
  ReelBeat,
  ReelScene,
  ReelTimeline,
  ReelTimelineBeat,
  ReelTimelineWord,
  ReelVisualType,
} from '@/types';

export const REEL_FPS = 30;
export const REEL_LEAD_IN_SEC = 0.3;
export const REEL_TAIL_SEC = 0.5;
export const REEL_BEAT_GAP_SEC = 0.12;
export const SCENE_LEAD_FRAMES = 3;
export const ONSCREEN_MAX_CHARS_PER_LINE = 28;
export const ONSCREEN_MAX_LINES = 2;

const VALID_VISUAL_TYPES = [
  'architecture_diagram',
  'terminal',
  'stat_card',
  'timeline',
  'comparison',
  'typography',
  'bento_grid',
  'keynote_hero',
] as const;

/**
 * Converts seconds to exact frame count using the single shared REEL_FPS constant.
 */
export function secToFrames(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.round(seconds * REEL_FPS);
}

/**
 * Converts a frame index/count back to seconds using REEL_FPS.
 */
export function framesToSec(frames: number): number {
  if (!Number.isFinite(frames) || frames <= 0) return 0;
  return Number((frames / REEL_FPS).toFixed(4));
}

/**
 * Normalizes and wraps on-screen caption text at word boundaries to satisfy
 * max 28 chars per line and max 2 lines without cutting words in half.
 */
export function clampOnscreenText(
  text: string,
  maxCharsPerLine = ONSCREEN_MAX_CHARS_PER_LINE,
  maxLines = ONSCREEN_MAX_LINES
): string {
  const words = String(text || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  if (words.length === 0) return '';

  const lines: string[] = [];
  let currentLine = '';

  for (const rawWord of words) {
    const word =
      rawWord.length > maxCharsPerLine
        ? `${rawWord.slice(0, Math.max(1, maxCharsPerLine - 1))}…`
        : rawWord;

    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      currentLine = candidate;
    } else {
      if (currentLine) lines.push(currentLine);
      if (lines.length >= maxLines) {
        currentLine = '';
        break;
      }
      currentLine = word;
    }
  }

  if (currentLine && lines.length < maxLines) {
    lines.push(currentLine);
  }

  return lines.slice(0, maxLines).join('\n');
}

function toSingleSentence(text: string): string {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const match = cleaned.match(/^.+?[.!?](?=\s|$)/);
  const sentence = match ? match[0].trim() : cleaned;
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}

function normalizeVisualType(raw?: unknown): ReelVisualType {
  const candidate = String(raw || '')
    .trim()
    .toLowerCase();
  if ((VALID_VISUAL_TYPES as readonly string[]).includes(candidate)) {
    return candidate as ReelVisualType;
  }
  return 'typography';
}

const RawBeatInputSchema = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  narration: z.string().min(1),
  onscreen_text: z.string().optional(),
  visual_type: z.string().optional(),
  broll_keywords: z.array(z.string()).optional(),
  broker_keywords: z.array(z.string()).optional(),
  source_url: z.string().nullable().optional(),
});

export const ReelScriptSchema = z
  .array(RawBeatInputSchema)
  .min(1)
  .transform((items): ReelBeat[] =>
    items.slice(0, 12).map((item, idx) => {
      const narration = toSingleSentence(item.narration);
      const rawKeywords = item.broll_keywords || item.broker_keywords || [];
      const brollKeywords = rawKeywords
        .map((k) => String(k || '').trim())
        .filter(Boolean)
        .slice(0, 5);
      const rawOnscreen = item.onscreen_text?.trim() || narration;
      return {
        id: item.id !== undefined ? String(item.id) : `beat-${idx + 1}`,
        narration,
        onscreen_text: clampOnscreenText(rawOnscreen),
        visual_type: normalizeVisualType(item.visual_type),
        broll_keywords: brollKeywords,
        source_url: item.source_url || null,
      };
    })
  );

/**
 * Parses LLM output into validated ReelBeat[] (accepting `beats` array or wrapped `{ beats }`).
 */
export function parseReelScriptBeats(raw: unknown): ReelBeat[] {
  const candidate =
    raw && typeof raw === 'object' && !Array.isArray(raw) && Array.isArray((raw as any).beats)
      ? (raw as any).beats
      : raw;
  const parsed = ReelScriptSchema.safeParse(candidate);
  return parsed.success ? parsed.data : [];
}

function splitShortTitle(text: string, fallback: string): string {
  const words = String(text || '')
    .replace(/[^\w\s$%.\-+/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (words.length === 0) return fallback;
  return words.slice(0, 3).join(' ');
}

const ACRONYMS = new Set([
  'DB',
  'AI',
  'API',
  'UI',
  'UX',
  'SQL',
  'LLM',
  'GPU',
  'CPU',
  'SDK',
  'CLI',
  'RAG',
  'RAM',
  'OS',
  'IO',
  'P95',
  'MS',
  'JSON',
  'HTML',
  'CSS',
  'HTTP',
  'HTTPS',
  'URL',
  'TTS',
  'SVG',
  'PNG',
  'MP4',
  'FPS',
  'IOS',
  'MACOS',
]);

function titleCaseLabel(raw: string): string {
  return raw
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => {
      const upper = w.toUpperCase();
      if (ACRONYMS.has(upper)) return upper;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(' ');
}

function capitalizeSentence(text: string): string {
  const cleaned = String(text || '').trim();
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Builds topic-grounded structured `visualPayload` data for a beat when the LLM
 * omits `visualPayload`, ensuring SVG B-roll renderers display real visuals
 * instead of collapsing every beat to duplicated headline typography.
 */
export function synthesizeVisualPayload(
  beat: ReelBeat,
  title: string,
  beatIndex: number
): Record<string, unknown> {
  const cleanTitle = (title || 'Key Breakdown').trim();
  const keywords = (beat.broll_keywords || []).map((k) => k.trim()).filter(Boolean);
  const narration = String(beat.narration || '').trim();
  const clauses = narration
    .split(/[,;:.]|(?:\s+(?:while|because|then|and|but|vs\.?)\s+)/i)
    .map((c) => c.trim())
    .filter((c) => c.length >= 4);

  switch (beat.visual_type) {
    case 'stat_card': {
      const numericMatches = Array.from(
        narration.matchAll(/(\$?\d+(?:\.\d+)?\s*(?:%|x|ms|s|m|k|b|gb|tb|mb)?)/gi)
      )
        .map((m) => m[1].trim())
        .filter((v) => v.length > 0 && !/^\d{4}$/.test(v));

      const primaryValue = numericMatches[0] || (keywords[0] ? titleCaseLabel(keywords[0]).slice(0, 10) : 'High');
      const secondaryValue = numericMatches[1] || (keywords[1] ? titleCaseLabel(keywords[1]).slice(0, 10) : 'Baseline');
      return {
        label: (keywords[0] || cleanTitle).toUpperCase().slice(0, 26),
        metrics: [
          {
            name: titleCaseLabel(keywords[0] || splitShortTitle(clauses[0] || cleanTitle, 'Target')),
            value: primaryValue,
            ratio: 0.86,
          },
          {
            name: titleCaseLabel(keywords[1] || splitShortTitle(clauses[1] || 'Previous Approach', 'Baseline')),
            value: secondaryValue,
            ratio: 0.44,
          },
        ],
        callout: (clauses[0] || narration).slice(0, 68),
      };
    }

    case 'terminal': {
      const slug = cleanTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 18) || 'workflow';
      const cmdTopic = (keywords[0] || slug).toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
      const detailLine = (clauses[0] || narration).slice(0, 46);
      return {
        filename: `${slug}.sh`,
        lines: [
          `$ run --focus=${cmdTopic}`,
          `→ ${detailLine}`,
          ...(keywords[1] ? [`→ check: ${keywords[1]}`] : ['→ validating output metrics']),
        ],
        statusLine: `STEP 0${beatIndex + 1} VERIFIED`,
      };
    }

    case 'architecture_diagram': {
      const nodeLabels = [
        keywords[0] || splitShortTitle(clauses[0] || 'Input', 'Input'),
        keywords[1] || splitShortTitle(clauses[1] || 'Process', 'Process'),
        keywords[2] || splitShortTitle(clauses[2] || 'Outcome', 'Outcome'),
      ];
      return {
        nodes: nodeLabels.map((lbl, idx) => ({
          title: titleCaseLabel(lbl).slice(0, 16),
          subtitle: idx === 0 ? 'Trigger' : idx === 1 ? 'Core Step' : 'Result',
        })),
        notes: [
          (clauses[0] || narration).slice(0, 56),
          ...(clauses[1] ? [clauses[1].slice(0, 56)] : []),
        ],
      };
    }

    case 'timeline': {
      const stepLabels = [
        clauses[0] || keywords[0] || `Start with ${cleanTitle}`,
        clauses[1] || keywords[1] || 'Validate key tradeoff',
        clauses[2] || keywords[2] || 'Ship and measure impact',
      ];
      return {
        steps: stepLabels.slice(0, 3).map((detail, idx) => ({
          time: `0${idx + 1}`,
          title: titleCaseLabel(keywords[idx] || splitShortTitle(detail, `Stage ${idx + 1}`)).slice(0, 22),
          detail: detail.slice(0, 48),
        })),
      };
    }

    case 'keynote_hero':
      return {
        kicker: (keywords[0] || cleanTitle).toUpperCase().slice(0, 24),
        headline: clampOnscreenText(beat.onscreen_text || cleanTitle, 28, 2).replace(/\n/g, ' '),
        subtext: capitalizeSentence((clauses[0] || narration).slice(0, 88)),
      };

    case 'bento_grid': {
      const bentoClauses = clauses.length >= 2 ? clauses : keywords;
      const items = [0, 1, 2, 3]
        .map((idx) => {
          const kw = keywords[idx];
          const clause = bentoClauses[idx];
          if (!kw && !clause) return null;
          const label = titleCaseLabel(kw || splitShortTitle(clause || `Point ${idx + 1}`, `Point ${idx + 1}`)).slice(0, 22);
          const metricMatch = (clause || narration).match(/(\d+(?:\.\d+)?(?:x|%|ms|s|M|B|K|\+)?)/);
          return {
            label,
            value: metricMatch ? metricMatch[1] : `0${idx + 1}`,
            detail: capitalizeSentence((clause || kw || '').slice(0, 44)),
          };
        })
        .filter((item): item is { label: string; value: string; detail: string } => Boolean(item));
      return {
        title: titleCaseLabel(keywords[0] || cleanTitle).slice(0, 28),
        items:
          items.length >= 2
            ? items
            : [
                {
                  label: 'Highlight',
                  value: '01',
                  detail: capitalizeSentence((clauses[0] || narration).slice(0, 44)),
                },
                {
                  label: 'Takeaway',
                  value: '02',
                  detail: capitalizeSentence((clauses[1] || cleanTitle).slice(0, 44)),
                },
              ],
      };
    }

    case 'comparison': {
      const fromToMatch = narration.match(/\bfrom\s+([^,.;]+?)\s+to\s+([^,.;]+)/i);
      const hasContrast =
        Boolean(fromToMatch) ||
        /\b(?:vs\.?|versus|instead of|than|compared to|before)\b/i.test(narration);
      if (!hasContrast) {
        return {
          title: titleCaseLabel(keywords[0] || cleanTitle).slice(0, 28),
          _fallbackLayout: 'bento_grid',
          items: [
            {
              label: titleCaseLabel(keywords[0] || 'Core Idea').slice(0, 20),
              value: '01',
              detail: capitalizeSentence((clauses[0] || narration).slice(0, 48)),
            },
            {
              label: titleCaseLabel(keywords[1] || 'Next Step').slice(0, 20),
              value: '02',
              detail: capitalizeSentence((clauses[1] || `Apply on ${cleanTitle}`).slice(0, 48)),
            },
          ],
        };
      }
      const vsSplit = fromToMatch
        ? [fromToMatch[1].trim(), fromToMatch[2].trim()]
        : narration.split(/\s+(?:vs\.?|versus|instead of|than|compared to)\s+/i);
      const leftText = capitalizeSentence((vsSplit[0] || clauses[0] || 'Previous approach').slice(0, 38));
      const rightText = capitalizeSentence((vsSplit[1] || clauses[1] || `With ${cleanTitle}`).slice(0, 38));
      return {
        leftTitle: 'Before',
        rightTitle: 'After',
        rows: [
          {
            left: leftText,
            right: rightText,
          },
          {
            left: keywords[0] ? `${titleCaseLabel(keywords[0])} baseline` : 'Higher friction',
            right: keywords[1] ? `${titleCaseLabel(keywords[1])} advantage` : 'Measurable gain',
          },
        ],
      };
    }

    case 'typography':
    default:
      return {
        quote: narration,
        subtext:
          keywords.length > 0
            ? `${titleCaseLabel(keywords.slice(0, 3).join(' · '))}`
            : cleanTitle,
      };
  }
}

/**
 * Converts structured ReelBeat[] into ReelScene[] while preserving beat visual types,
 * synthesizing topic-grounded visualPayload objects, and keeping on-screen text bounded.
 */
export function beatsToReelScenes(beats: ReelBeat[], title: string): ReelScene[] {
  let cursorSec = REEL_LEAD_IN_SEC;
  return beats.map((beat, idx) => {
    const startSec = cursorSec;
    const endSec = startSec + 3.5;
    cursorSec = endSec + REEL_BEAT_GAP_SEC;
    const fmtTime = (s: number) => {
      const whole = Math.floor(s);
      const mins = Math.floor(whole / 60);
      const secs = whole % 60;
      return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    };

    const headline = clampOnscreenText(beat.onscreen_text || title, 28, 2).replace(/\n/g, ' ');
    const payload = synthesizeVisualPayload(beat, title, idx);
    const resolvedVisualType: ReelVisualType =
      payload._fallbackLayout === 'bento_grid' ? 'bento_grid' : beat.visual_type;
    if ('_fallbackLayout' in payload) {
      delete payload._fallbackLayout;
    }
    return {
      sceneNumber: idx + 1,
      timeRange: `${fmtTime(startSec)} - ${fmtTime(endSec)}`,
      headline,
      visualCue: beat.broll_keywords.join(', ') || beat.onscreen_text,
      spokenNarration: beat.narration,
      onScreenText: beat.onscreen_text,
      takeaway: beat.narration,
      visualType: resolvedVisualType,
      visualPayload: payload,
    };
  });
}

/**
 * Builds 6-8 tight one-sentence beats (target 2-4s each, 25-35s total) with Beat 1 as a hook,
 * converting existing scenes or key points if LLM beat JSON was unavailable.
 */
export function buildBeatFallbackFromScenesOrPoints(
  title: string,
  keyPoints: string[] = [],
  existingScenes?: ReelScene[],
  existingBeats?: ReelBeat[]
): ReelBeat[] {
  if (Array.isArray(existingBeats) && existingBeats.length > 0) {
    const reparsed = parseReelScriptBeats(existingBeats);
    if (reparsed.length > 0) return reparsed;
  }

  if (Array.isArray(existingScenes) && existingScenes.length > 0) {
    const converted = existingScenes
      .filter((s) => (s.spokenNarration || s.onScreenText || s.headline)?.trim())
      .map((scene, idx) => ({
        id: `beat-${idx + 1}`,
        narration: toSingleSentence(scene.spokenNarration || scene.onScreenText || scene.headline),
        onscreen_text: clampOnscreenText(scene.onScreenText || scene.headline || title),
        visual_type: normalizeVisualType(scene.visualType),
        broll_keywords: scene.visualCue
          ? scene.visualCue
              .split(/[,;]+/)
              .map((k) => k.trim())
              .filter(Boolean)
              .slice(0, 4)
          : [title],
        source_url: null,
      }));
    if (converted.length > 0) return converted;
  }

  const cleanTitle = (title || 'Key Breakdown').trim();
  const points = keyPoints.filter((p) => typeof p === 'string' && p.trim().length > 0);
  const rawBeats: Array<{
    narration: string;
    onscreen: string;
    visual_type: ReelVisualType;
    keywords: string[];
  }> = [
    {
      narration: `Here is why ${cleanTitle} changes the equation right now.`,
      onscreen: cleanTitle,
      visual_type: 'typography',
      keywords: [cleanTitle, 'hook'],
    },
    {
      narration: points[0] || `Most teams overlook the core tradeoff behind ${cleanTitle}.`,
      onscreen: points[0] || 'Core Tradeoff',
      visual_type: 'stat_card',
      keywords: [cleanTitle, 'metrics'],
    },
    {
      narration: points[1] || `Looking closely at the architecture reveals where speed actually comes from.`,
      onscreen: points[1] || 'How It Works',
      visual_type: 'architecture_diagram',
      keywords: [cleanTitle, 'architecture'],
    },
    {
      narration: points[2] || `Side-by-side numbers show why latency drops under real workloads.`,
      onscreen: points[2] || 'Real Comparison',
      visual_type: 'comparison',
      keywords: [cleanTitle, 'benchmark'],
    },
    {
      narration: points[3] || `Execution happens cleanly in predictable stages from setup to delivery.`,
      onscreen: points[3] || 'Key Workflow',
      visual_type: 'timeline',
      keywords: [cleanTitle, 'workflow'],
    },
    {
      narration: points[4] || `Start testing these changes on your next build and measure the difference.`,
      onscreen: points[4] || 'Measure Your Stack',
      visual_type: 'typography',
      keywords: [cleanTitle, 'takeaway'],
    },
  ];

  return rawBeats.map((b, idx) => ({
    id: `beat-${idx + 1}`,
    narration: toSingleSentence(b.narration),
    onscreen_text: clampOnscreenText(b.onscreen),
    visual_type: b.visual_type,
    broll_keywords: b.keywords,
    source_url: null,
  }));
}

/**
 * Generates proportional word-level timestamps within `[startSec, endSec]`
 * from spoken narration text when external ASR word alignment is unavailable.
 */
export function estimateWordTimestamps(
  narration: string,
  startSec: number,
  endSec: number
): ReelTimelineWord[] {
  const words = String(narration || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0 || endSec <= startSec) return [];

  const totalDur = Math.max(0.1, endSec - startSec);
  const weights = words.map((w) => Math.max(2, w.replace(/[^a-zA-Z0-9]/g, '').length + 1));
  const totalWeight = weights.reduce((acc, val) => acc + val, 0);

  let cursor = startSec;
  return words.map((w, idx) => {
    const share = (weights[idx] / totalWeight) * totalDur;
    const wStart = Number(cursor.toFixed(3));
    const wEnd = idx === words.length - 1 ? Number(endSec.toFixed(3)) : Number((cursor + share).toFixed(3));
    cursor += share;
    return { w, startSec: wStart, endSec: Math.max(wStart, wEnd) };
  });
}

/**
 * Builds the audio-first `timeline.json` model from measured audio clip durations:
 * - Starts voice at `REEL_LEAD_IN_SEC` (0.3s)
 * - Adds `REEL_BEAT_GAP_SEC` between beats and `REEL_TAIL_SEC` (0.5s) at the end
 * - Starts each visual scene 3 frames (`SCENE_LEAD_FRAMES`) before its beat's first word
 * - Guarantees scene frame counts are monotonic and sum strictly to `totalFrames`
 */
export function buildAudioDrivenTimeline(
  beats: ReelBeat[],
  measuredDurationsSec: number[],
  wordOverrides?: Array<ReelTimelineWord[] | undefined>
): ReelTimeline {
  if (beats.length === 0) {
    throw new Error('Cannot build timeline with zero beats.');
  }
  if (measuredDurationsSec.length !== beats.length) {
    throw new Error(
      `Measured duration count (${measuredDurationsSec.length}) does not match beats (${beats.length}).`
    );
  }

  let audioCursor = REEL_LEAD_IN_SEC;
  const timedBeats = beats.map((beat, idx) => {
    const audioDur = Math.max(0.5, Number((measuredDurationsSec[idx] || 2.0).toFixed(3)));
    const startSec = Number(audioCursor.toFixed(3));
    const endSec = Number((startSec + audioDur).toFixed(3));
    const words =
      wordOverrides?.[idx] && wordOverrides[idx]!.length > 0
        ? wordOverrides[idx]!
        : estimateWordTimestamps(beat.narration, startSec, endSec);

    audioCursor = endSec + (idx < beats.length - 1 ? REEL_BEAT_GAP_SEC : 0);
    return { beat, audioDur, startSec, endSec, words };
  });

  const lastBeatEndSec = timedBeats[timedBeats.length - 1].endSec;
  const rawTotalSec = lastBeatEndSec + REEL_TAIL_SEC;
  const totalFrames = Math.max(REEL_FPS, Math.ceil(rawTotalSec * REEL_FPS));
  const totalSec = Number((totalFrames / REEL_FPS).toFixed(4));

  // Visual scene starts: beat 0 at frame 0; beats 1..N start 3 frames before beat's first word
  const sceneStarts: number[] = timedBeats.map((tb, idx) => {
    if (idx === 0) return 0;
    const firstWordSec = tb.words[0]?.startSec ?? tb.startSec;
    return Math.max(1, secToFrames(firstWordSec) - SCENE_LEAD_FRAMES);
  });

  // Enforce strictly monotonic start frames leaving at least 6 frames per scene
  for (let i = 1; i < sceneStarts.length; i++) {
    const minAllowed = sceneStarts[i - 1] + 6;
    const maxAllowed = totalFrames - 6 * (sceneStarts.length - i);
    sceneStarts[i] = Math.min(maxAllowed, Math.max(minAllowed, sceneStarts[i]));
  }

  const timelineBeats: ReelTimelineBeat[] = timedBeats.map((tb, idx) => {
    const startFrame = sceneStarts[idx];
    const nextStartFrame = idx < timedBeats.length - 1 ? sceneStarts[idx + 1] : totalFrames;
    const sceneDurationFrames = Math.max(1, nextStartFrame - startFrame);

    return {
      id: tb.beat.id,
      narration: tb.beat.narration,
      onscreen_text: tb.beat.onscreen_text,
      visual_type: tb.beat.visual_type,
      startSec: tb.startSec,
      endSec: tb.endSec,
      audioDurationSec: tb.audioDur,
      sceneStartFrame: startFrame,
      sceneDurationFrames,
      words: tb.words,
    };
  });

  return {
    fps: REEL_FPS,
    leadInSec: REEL_LEAD_IN_SEC,
    tailSec: REEL_TAIL_SEC,
    totalSec,
    totalFrames,
    beats: timelineBeats,
  };
}

/**
 * Throws if total video composition duration in seconds is shorter than measured audio duration
 * (allowing 15ms tolerance for FFmpeg's 0.01s centisecond duration display rounding).
 */
export function assertCompositionCoversAudio(
  compositionFrames: number,
  audioDurationSec: number
): void {
  const compositionSec = compositionFrames / REEL_FPS;
  if (compositionSec + 0.015 < audioDurationSec) {
    throw new Error(
      `Composition duration (${compositionSec.toFixed(3)}s / ${compositionFrames}f) is shorter than measured audio (${audioDurationSec.toFixed(3)}s).`
    );
  }
}

export interface KineticCaptionPage {
  words: ReelTimelineWord[];
  startSec: number;
  endSec: number;
}

/**
 * Splits a beat's timed word list into readable kinetic caption chunks (3-5 words each)
 * so every spoken word is highlighted in sequence without truncating sentences mid-thought.
 */
export function buildWordCaptionPages(
  words: ReelTimelineWord[],
  maxWordsPerPage = 4
): KineticCaptionPage[] {
  if (!Array.isArray(words) || words.length === 0) return [];
  const pageSize = Math.max(2, Math.min(6, Math.round(maxWordsPerPage)));
  const pages: KineticCaptionPage[] = [];

  for (let i = 0; i < words.length; i += pageSize) {
    const slice = words.slice(i, i + pageSize);
    pages.push({
      words: slice,
      startSec: slice[0].startSec,
      endSec: slice[slice.length - 1].endSec,
    });
  }

  return pages;
}
