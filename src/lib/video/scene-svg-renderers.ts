import {
  CreativeDirection,
  CreativePalette,
  parseCreativeDirection,
} from '@/lib/creative-direction';
import { clampOnscreenText } from '@/lib/video/reel-timeline';
import { ReelScene } from '@/types';

export function escapeXml(unsafe: string): string {
  return String(unsafe || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Estimates rendered glyph pixel width for SVG sans-serif / monospace text
 * so typography scales & wraps cleanly without arbitrary mid-word slicing.
 */
export function measureTextWidth(text: string, fontSize: number): number {
  let units = 0;
  for (const ch of String(text || '')) {
    if ('iIl1.,\'!|:; '.includes(ch)) {
      units += 0.34;
    } else if ('WMmw@#%&'.includes(ch)) {
      units += 0.86;
    } else if (ch >= 'A' && ch <= 'Z') {
      units += 0.68;
    } else {
      units += 0.56;
    }
  }
  return units * fontSize;
}

/**
 * Fits text inside `maxWidthPx` and `maxLines` by wrapping at word boundaries and
 * stepping font size down from `initialFontSize` to `minFontSize` when needed.
 */
export function fitText(
  text: string,
  maxWidthPx: number,
  initialFontSize: number,
  minFontSize = 14,
  maxLines = 2
): { lines: string[]; fontSize: number } {
  const words = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  if (words.length === 0) {
    return { lines: [], fontSize: initialFontSize };
  }

  for (let size = initialFontSize; size >= minFontSize; size -= 2) {
    const lines: string[] = [];
    let current = '';
    let overflowed = false;

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureTextWidth(candidate, size) <= maxWidthPx) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
        if (lines.length >= maxLines || measureTextWidth(word, size) > maxWidthPx) {
          overflowed = true;
          break;
        }
      }
    }
    if (!overflowed && current) {
      lines.push(current);
    }

    if (!overflowed && lines.length <= maxLines) {
      return { lines, fontSize: size };
    }
  }

  // At minFontSize, wrap greedily up to maxLines at whole-word boundaries
  const finalLines: string[] = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (measureTextWidth(candidate, minFontSize) <= maxWidthPx) {
      current = candidate;
    } else {
      if (current) finalLines.push(current);
      if (finalLines.length >= maxLines) {
        const lastIdx = finalLines.length - 1;
        finalLines[lastIdx] = `${finalLines[lastIdx].replace(/[.,;:\s]+$/, '')}…`;
        current = '';
        break;
      }
      current = word;
    }
  }
  if (current && finalLines.length < maxLines) {
    finalLines.push(current);
  }

  return { lines: finalLines.slice(0, maxLines), fontSize: minFontSize };
}

const BANNED_TEMPLATE_LABELS = new Set([
  'TYPOGRAPHY',
  'ARCHITECTURE DIAGRAM',
  'COMPARISON',
  'STAT CARD',
  'TIMELINE',
  'TERMINAL',
  'KEY METRICS',
  'KEY INSIGHT',
  'WORKFLOW & ARCHITECTURE',
  'STEP-BY-STEP TIMELINE',
  'OVERVIEW',
  'TAKEAWAY',
  'STUDIO VOICEOVER',
]);

function resolveTopicLabel(raw?: unknown): string {
  const cleaned = String(raw || '').replace(/_/g, ' ').trim();
  if (!cleaned) return '';
  const upper = cleaned.toUpperCase();
  if (BANNED_TEMPLATE_LABELS.has(upper) || /\bREEL\b/i.test(cleaned)) {
    return '';
  }
  return upper;
}

export function wrapText(text: string, maxCharsPerLine = 28): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    if ((currentLine + ' ' + word).trim().length <= maxCharsPerLine) {
      currentLine = (currentLine + ' ' + word).trim();
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines;
}

function renderTypographyCardSvg(
  scene: ReelScene,
  payload: Record<string, unknown>,
  palette: CreativePalette
): string {
  const headlineNorm = String(scene.headline || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const preferredQuote = String(
    payload.quote || scene.takeaway || scene.spokenNarration || scene.onScreenText || scene.headline || ''
  ).trim();
  const rawQuote =
    preferredQuote.replace(/\s+/g, ' ').toLowerCase() === headlineNorm && scene.spokenNarration
      ? scene.spokenNarration
      : preferredQuote;
  const subtext = String(payload.subtext || '');

  const fittedQuote = fitText(rawQuote, 520, 30, 20, 3);
  const fittedSub =
    subtext &&
    subtext.trim().toLowerCase() !== rawQuote.trim().toLowerCase() &&
    subtext.trim().toLowerCase() !== headlineNorm
      ? fitText(subtext, 520, 17, 13, 2)
      : { lines: [], fontSize: 16 };

  const quoteSvg = fittedQuote.lines
    .map(
      (line, idx) =>
        `<text x="38" y="${78 + idx * Math.round(fittedQuote.fontSize * 1.38)}" font-family="-apple-system, system-ui, sans-serif" font-size="${fittedQuote.fontSize}" font-weight="800" fill="${palette.primaryText}">${escapeXml(line)}</text>`
    )
    .join('');

  const subSvg = fittedSub.lines
    .map(
      (line, idx) =>
        `<text x="38" y="${238 + idx * Math.round(fittedSub.fontSize * 1.4)}" font-family="-apple-system, system-ui, sans-serif" font-size="${fittedSub.fontSize}" font-weight="500" fill="${palette.secondaryText}">${escapeXml(line)}</text>`
    )
    .join('');

  return `
    <g transform="translate(60, 440)">
      <rect width="600" height="310" rx="20" fill="${palette.surface}" stroke="${palette.accent}" stroke-opacity="0.45" stroke-width="1.5" />
      <rect x="38" y="32" width="44" height="5" rx="2.5" fill="${palette.accent}" />
      ${quoteSvg}
      ${fittedSub.lines.length > 0 ? `<rect x="38" y="212" width="72" height="3" rx="1.5" fill="${palette.accent}" opacity="0.7" />` : ''}
      ${subSvg}
    </g>
  `;
}

function renderStatCardSvg(
  payload: Record<string, unknown>,
  palette: CreativePalette
): string | null {
  const rawMetrics = Array.isArray(payload.metrics) ? payload.metrics : [];
  if (rawMetrics.length === 0) return null;

  const customLabel = resolveTopicLabel(payload.label);
  const labelFit = customLabel ? fitText(customLabel, 480, 13, 11, 1) : null;
  const callout = String(payload.callout || '');
  const metrics = rawMetrics.slice(0, 2);

  const metricRows = metrics
    .map((m: any, idx: number) => {
      const yBase = (labelFit ? 88 : 62) + idx * 72;
      const nameFit = fitText(String(m?.name || `Metric ${idx + 1}`), 340, 16, 13, 1);
      const valueFit = fitText(String(m?.value || ''), 170, 18, 13, 1);
      const ratioNum = typeof m?.ratio === 'number' ? Math.max(0.08, Math.min(1, m.ratio)) : 0.65;
      const barWidth = Math.round(524 * ratioNum);
      return `
        <text x="38" y="${yBase}" font-family="-apple-system, system-ui, sans-serif" font-size="${nameFit.fontSize}" font-weight="700" fill="${palette.primaryText}">${escapeXml(nameFit.lines[0] || '')}</text>
        <text x="562" y="${yBase}" text-anchor="end" font-family="Courier, monospace" font-size="${valueFit.fontSize}" font-weight="800" fill="${palette.accent}">${escapeXml(valueFit.lines[0] || '')}</text>
        <rect x="38" y="${yBase + 16}" width="524" height="12" rx="6" fill="${palette.background}" />
        <rect x="38" y="${yBase + 16}" width="${barWidth}" height="12" rx="6" fill="${palette.accent}" />
      `;
    })
    .join('');

  const calloutFit = callout ? fitText(callout, 492, 16, 12, 1) : null;
  const calloutBlock =
    calloutFit && calloutFit.lines.length > 0
      ? `
      <rect x="38" y="232" width="524" height="54" rx="12" fill="${palette.background}" stroke="${palette.accent}" stroke-opacity="0.4" stroke-width="1.2" />
      <text x="56" y="265" font-family="-apple-system, system-ui, sans-serif" font-size="${calloutFit.fontSize}" font-weight="700" fill="${palette.primaryText}">${escapeXml(calloutFit.lines[0])}</text>
    `
      : '';

  return `
    <g transform="translate(60, 440)">
      <rect width="600" height="310" rx="20" fill="${palette.surface}" stroke="${palette.accent}" stroke-opacity="0.45" stroke-width="1.5" />
      ${
        labelFit && labelFit.lines[0]
          ? `<circle cx="38" cy="36" r="5" fill="${palette.accent}" /><text x="54" y="41" font-family="-apple-system, system-ui, sans-serif" font-size="${labelFit.fontSize}" font-weight="800" fill="${palette.secondaryText}" letter-spacing="1.2">${escapeXml(labelFit.lines[0])}</text>`
          : ''
      }
      ${metricRows}
      ${calloutBlock}
    </g>
  `;
}

function renderTerminalSvg(
  payload: Record<string, unknown>,
  palette: CreativePalette
): string | null {
  const rawLines = Array.isArray(payload.lines) ? payload.lines : [];
  if (rawLines.length === 0) return null;

  const filenameFit = fitText(String(payload.filename || ''), 360, 12, 10, 1);
  const statusFit = payload.statusLine
    ? fitText(String(payload.statusLine), 510, 13, 11, 1)
    : null;
  const lines = rawLines.slice(0, 5);

  const codeRows = lines
    .map((line: unknown, idx: number) => {
      const y = 78 + idx * 32;
      const lineFit = fitText(String(line || ''), 536, 14, 11, 1);
      return `<text x="28" y="${y}" font-family="Courier, monospace" font-size="${lineFit.fontSize}" fill="${palette.primaryText}">${escapeXml(lineFit.lines[0] || '')}</text>`;
    })
    .join('');

  const statusBlock =
    statusFit && statusFit.lines.length > 0
      ? `
      <rect x="28" y="242" width="544" height="44" rx="10" fill="${palette.background}" stroke="${palette.accent}" stroke-opacity="0.45" stroke-width="1" />
      <text x="44" y="269" font-family="Courier, monospace" font-size="${statusFit.fontSize}" font-weight="700" fill="${palette.accent}">${escapeXml(statusFit.lines[0])}</text>
    `
      : '';

  return `
    <g transform="translate(60, 440)">
      <rect width="600" height="310" rx="18" fill="${palette.surface}" stroke="${palette.accent}" stroke-opacity="0.45" stroke-width="1.5" />
      <circle cx="28" cy="24" r="5" fill="#EF4444" />
      <circle cx="46" cy="24" r="5" fill="#F59E0B" />
      <circle cx="64" cy="24" r="5" fill="#10B981" />
      ${filenameFit.lines[0] ? `<text x="300" y="28" text-anchor="middle" font-family="Courier, monospace" font-size="12" fill="${palette.secondaryText}">${escapeXml(filenameFit.lines[0])}</text>` : ''}
      <line x1="0" y1="46" x2="600" y2="46" stroke="${palette.background}" stroke-width="1.5" />
      ${codeRows}
      ${statusBlock}
    </g>
  `;
}

function renderArchitectureDiagramSvg(
  payload: Record<string, unknown>,
  palette: CreativePalette
): string | null {
  const rawNodes = Array.isArray(payload.nodes) ? payload.nodes : [];
  if (rawNodes.length === 0) return null;

  const nodes = rawNodes.slice(0, 3);
  const notes = Array.isArray(payload.notes) ? payload.notes.slice(0, 3) : [];

  const nodeWidth = 158;
  const gap = 42;
  const nodesSvg = nodes
    .map((n: any, idx: number) => {
      const x = 28 + idx * (nodeWidth + gap);
      const titleFit = fitText(String(n?.title || `Stage ${idx + 1}`), nodeWidth - 18, 13, 10, 1);
      const subFit = fitText(String(n?.subtitle || ''), nodeWidth - 18, 11, 9, 1);
      const arrow =
        idx < nodes.length - 1
          ? `<text x="${x + nodeWidth + gap / 2}" y="86" text-anchor="middle" font-size="20" font-weight="700" fill="${palette.accent}">→</text>`
          : '';
      return `
        <rect x="${x}" y="46" width="${nodeWidth}" height="68" rx="12" fill="${palette.background}" stroke="${palette.accent}" stroke-opacity="0.6" stroke-width="1.5" />
        <text x="${x + nodeWidth / 2}" y="76" text-anchor="middle" font-family="-apple-system, system-ui, sans-serif" font-size="${titleFit.fontSize}" font-weight="800" fill="${palette.primaryText}">${escapeXml(titleFit.lines[0] || '')}</text>
        <text x="${x + nodeWidth / 2}" y="96" text-anchor="middle" font-family="-apple-system, system-ui, sans-serif" font-size="${subFit.fontSize}" fill="${palette.secondaryText}">${escapeXml(subFit.lines[0] || '')}</text>
        ${arrow}
      `;
    })
    .join('');

  const notesSvg = notes
    .map((note: unknown, idx: number) => {
      const y = 136 + idx * 52;
      const noteFit = fitText(String(note || ''), 510, 14, 11, 1);
      return `
        <rect x="28" y="${y}" width="544" height="40" rx="10" fill="${palette.background}" />
        <text x="46" y="${y + 25}" font-family="-apple-system, system-ui, sans-serif" font-size="${noteFit.fontSize}" font-weight="600" fill="${palette.primaryText}">${escapeXml(noteFit.lines[0] || '')}</text>
      `;
    })
    .join('');

  return `
    <g transform="translate(60, 440)">
      <rect width="600" height="310" rx="20" fill="${palette.surface}" stroke="${palette.accent}" stroke-opacity="0.45" stroke-width="1.5" />
      ${nodesSvg}
      ${notesSvg}
    </g>
  `;
}

function renderTimelineSvg(
  payload: Record<string, unknown>,
  palette: CreativePalette
): string | null {
  const rawSteps = Array.isArray(payload.steps) ? payload.steps : [];
  if (rawSteps.length === 0) return null;

  const steps = rawSteps.slice(0, 3);

  const stepsSvg = steps
    .map((step: any, idx: number) => {
      const y = 44 + idx * 84;
      const timeFit = fitText(String(step?.time || `0${idx + 1}`), 90, 11, 9, 1);
      const titleFit = fitText(String(step?.title || `Step ${idx + 1}`), 340, 15, 12, 1);
      const detailFit = fitText(String(step?.detail || ''), 456, 13, 11, 1);
      return `
        <line x1="48" y1="${y + 18}" x2="48" y2="${idx < steps.length - 1 ? y + 88 : y + 18}" stroke="${palette.accent}" stroke-width="2" />
        <circle cx="48" cy="${y + 18}" r="8" fill="${palette.accent}" />
        <rect x="76" y="${y - 4}" width="492" height="68" rx="12" fill="${palette.background}" />
        <text x="94" y="${y + 20}" font-family="-apple-system, system-ui, sans-serif" font-size="${timeFit.fontSize}" font-weight="800" fill="${palette.accent}">${escapeXml((timeFit.lines[0] || '').toUpperCase())}</text>
        <text x="190" y="${y + 20}" font-family="-apple-system, system-ui, sans-serif" font-size="${titleFit.fontSize}" font-weight="800" fill="${palette.primaryText}">${escapeXml(titleFit.lines[0] || '')}</text>
        <text x="94" y="${y + 44}" font-family="-apple-system, system-ui, sans-serif" font-size="${detailFit.fontSize}" fill="${palette.secondaryText}">${escapeXml(detailFit.lines[0] || '')}</text>
      `;
    })
    .join('');

  return `
    <g transform="translate(60, 440)">
      <rect width="600" height="310" rx="20" fill="${palette.surface}" stroke="${palette.accent}" stroke-opacity="0.45" stroke-width="1.5" />
      ${stepsSvg}
    </g>
  `;
}

function renderComparisonSvg(
  payload: Record<string, unknown>,
  palette: CreativePalette
): string | null {
  const rawRows = Array.isArray(payload.rows) ? payload.rows : [];
  if (rawRows.length === 0) return null;

  const leftFit = fitText(String(payload.leftTitle || 'Before'), 220, 15, 12, 1);
  const rightFit = fitText(String(payload.rightTitle || 'After'), 220, 15, 12, 1);
  const rows = rawRows.slice(0, 3);

  const rowsSvg = rows
    .map((row: any, idx: number) => {
      const y = 84 + idx * 68;
      const lFit = fitText(String(row?.left || ''), 230, 14, 11, 1);
      const rFit = fitText(String(row?.right || ''), 230, 14, 11, 1);
      return `
        <rect x="28" y="${y}" width="262" height="52" rx="10" fill="${palette.background}" />
        <text x="44" y="${y + 31}" font-family="-apple-system, system-ui, sans-serif" font-size="${lFit.fontSize}" font-weight="600" fill="${palette.secondaryText}">${escapeXml(lFit.lines[0] || '')}</text>
        <rect x="310" y="${y}" width="262" height="52" rx="10" fill="${palette.background}" stroke="${palette.accent}" stroke-opacity="0.55" stroke-width="1.2" />
        <text x="326" y="${y + 31}" font-family="-apple-system, system-ui, sans-serif" font-size="${rFit.fontSize}" font-weight="700" fill="${palette.primaryText}">${escapeXml(rFit.lines[0] || '')}</text>
      `;
    })
    .join('');

  return `
    <g transform="translate(60, 440)">
      <rect width="600" height="310" rx="20" fill="${palette.surface}" stroke="${palette.accent}" stroke-opacity="0.45" stroke-width="1.5" />
      <text x="159" y="58" text-anchor="middle" font-family="-apple-system, system-ui, sans-serif" font-size="${leftFit.fontSize}" font-weight="800" fill="${palette.secondaryText}">${escapeXml(leftFit.lines[0] || '')}</text>
      <text x="441" y="58" text-anchor="middle" font-family="-apple-system, system-ui, sans-serif" font-size="${rightFit.fontSize}" font-weight="800" fill="${palette.accent}">${escapeXml(rightFit.lines[0] || '')}</text>
      ${rowsSvg}
    </g>
  `;
}

/**
 * Selects and renders the B-roll SVG panel based on scene.visualType and scene.visualPayload.
 */
export function renderSceneBrollSvg(scene: ReelScene, palette: CreativePalette): string {
  const payload =
    scene.visualPayload && typeof scene.visualPayload === 'object' ? scene.visualPayload : {};

  let rendered: string | null = null;

  switch (scene.visualType) {
    case 'stat_card':
      rendered = renderStatCardSvg(payload, palette);
      break;
    case 'terminal':
      rendered = renderTerminalSvg(payload, palette);
      break;
    case 'architecture_diagram':
      rendered = renderArchitectureDiagramSvg(payload, palette);
      break;
    case 'timeline':
      rendered = renderTimelineSvg(payload, palette);
      break;
    case 'comparison':
      rendered = renderComparisonSvg(payload, palette);
      break;
    case 'typography':
    default:
      rendered = null;
      break;
  }

  return rendered || renderTypographyCardSvg(scene, payload, palette);
}

/**
 * Builds a clean Full HD (1080x1920) vertical SVG scene frame themed by CreativeDirection,
 * using fitText/measureText and schema-bounded captions with zero template labels or fake waveforms.
 */
export function buildSceneSvg(
  scene: ReelScene,
  _sceneIndex: number,
  _totalScenes: number,
  overallTitle: string,
  direction?: Partial<CreativeDirection>
): string {
  const width = 720;
  const height = 1280;
  const outputWidth = 1080;
  const outputHeight = 1920;
  const resolved = parseCreativeDirection(direction);
  const { palette, typography, theme } = resolved;

  const headingFontFamily =
    typography.style === 'editorial' || typography.headingFont.toLowerCase().includes('georgia')
      ? 'Georgia, serif'
      : '-apple-system, system-ui, sans-serif';

  const titleFit = fitText(scene.headline || overallTitle, 590, 44, 28, 3);
  const headlineSvg = titleFit.lines
    .map(
      (line, i) =>
        `<tspan x="60" dy="${i === 0 ? 0 : Math.round(titleFit.fontSize * 1.24)}" font-size="${titleFit.fontSize}" font-weight="900" fill="${palette.primaryText}">${escapeXml(line)}</tspan>`
    )
    .join('');

  // Enforce schema constraint: max 28 chars/line, max 2 lines, word-boundary only.
  // Avoid duplicating the exact top headline inside the bottom caption box when richer narration exists.
  const rawHeadline = (scene.headline || overallTitle || '').replace(/\s+/g, ' ').trim();
  const rawOnscreen = (scene.onScreenText || scene.spokenNarration || '').replace(/\s+/g, ' ').trim();
  const captionSource =
    rawOnscreen.toLowerCase() === rawHeadline.toLowerCase() &&
    scene.spokenNarration &&
    scene.spokenNarration.trim().toLowerCase() !== rawHeadline.toLowerCase()
      ? scene.spokenNarration
      : rawOnscreen;
  const showCaptionCard =
    Boolean(captionSource) && captionSource.replace(/\s+/g, ' ').trim().toLowerCase() !== rawHeadline.toLowerCase();
  const boundedCaption = clampOnscreenText(captionSource);
  const captionRawLines = boundedCaption.split('\n').filter(Boolean).slice(0, 2);
  const captionSvg = captionRawLines
    .map(
      (line, i) =>
        `<tspan x="40" dy="${i === 0 ? 0 : 40}" font-size="27" font-weight="800" fill="${palette.primaryText}">${escapeXml(line)}</tspan>`
    )
    .join('');

  const brollSvg = renderSceneBrollSvg(scene, palette);
  const isLightTheme = theme === 'light' || theme === 'editorial' || theme === 'minimal';
  const gridOpacity = isLightTheme ? '0.05' : '0.07';
  const handle = resolved.handle || '';

  return `
    <svg width="${outputWidth}" height="${outputHeight}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="bg-base" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stop-color="${palette.background}" />
          <stop offset="100%" stop-color="${palette.surface}" stop-opacity="0.92" />
        </linearGradient>
        <radialGradient id="ambient-glow" cx="0.82" cy="0.16" r="0.65">
          <stop offset="0%" stop-color="${palette.accent}" stop-opacity="${isLightTheme ? '0.10' : '0.18'}" />
          <stop offset="100%" stop-color="${palette.background}" stop-opacity="0" />
        </radialGradient>
      </defs>

      <rect width="${width}" height="${height}" fill="${palette.background}" />
      <rect width="${width}" height="${height}" fill="url(#bg-base)" opacity="0.55" />
      <rect width="${width}" height="${height}" fill="url(#ambient-glow)" />

      <pattern id="bg-grid" width="48" height="48" patternUnits="userSpaceOnUse">
        <path d="M 48 0 L 0 0 0 48" fill="none" stroke="${palette.secondaryText}" stroke-width="1" opacity="${gridOpacity}" />
      </pattern>
      <rect width="${width}" height="${height}" fill="url(#bg-grid)" />

      <!-- Main Scene Headline -->
      <text x="60" y="185" font-family="${headingFontFamily}">
        ${headlineSvg}
      </text>

      <rect x="60" y="382" width="84" height="6" rx="3" fill="${palette.accent}" />

      <!-- Dynamic Topic B-Roll Panel -->
      ${brollSvg}

      ${
        showCaptionCard
          ? `<!-- Schema-Bounded Spoken Beat Caption Card (max 28 chars/line, max 2 lines) -->
      <g transform="translate(60, 810)">
        <rect width="600" height="144" rx="18" fill="${palette.surface}" stroke="${palette.accent}" stroke-opacity="0.35" stroke-width="1.2" />
        <rect x="16" y="28" width="6" height="88" rx="3" fill="${palette.accent}" />
        <text x="40" y="64" font-family="-apple-system, system-ui, sans-serif">
          ${captionSvg}
        </text>
      </g>`
          : ''
      }

      ${
        handle
          ? `<text x="${width - 60}" y="1190" text-anchor="end" font-family="-apple-system, system-ui, sans-serif" font-size="14" font-weight="700" fill="${palette.secondaryText}">${escapeXml(handle)}</text>`
          : ''
      }
    </svg>
  `;
}
