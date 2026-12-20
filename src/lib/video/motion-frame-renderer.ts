import {
  CreativeDirection,
  parseCreativeDirection,
} from '@/lib/creative-direction';
import {
  ReelScene,
  ReelTimeline,
  ReelTimelineBeat,
} from '@/types';
import {
  buildWordCaptionPages,
  REEL_FPS,
} from './reel-timeline';

export const REEL_WIDTH = 1080;
export const REEL_HEIGHT = 1920;

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

export function easeInOutSine(t: number): number {
  const x = clamp01(t);
  return -(Math.cos(Math.PI * x) - 1) / 2;
}

/**
 * Overshooting spring curve that settles smoothly to 1.0 around t=1.
 */
export function springOut(t: number): number {
  const x = clamp01(t);
  if (x === 0 || x === 1) return x;
  const c4 = (2 * Math.PI) / 3.4;
  return Math.pow(2, -9 * x) * Math.sin((x * 9 - 0.75) * c4) + 1;
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = String(text || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (candidate.length <= maxChars) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      if (lines.length >= maxLines) return lines;
      line = w;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function getGradientStops(direction: CreativeDirection): string[] {
  if (direction.gradientStops && direction.gradientStops.length >= 2) {
    return direction.gradientStops;
  }
  return [direction.palette.accent, direction.palette.primaryText];
}

function getHeadingFont(direction: CreativeDirection): string {
  const isSerif =
    direction.theme === 'editorial' ||
    direction.typography.style === 'editorial' ||
    direction.typography.headingFont.toLowerCase().includes('georgia') ||
    direction.typography.headingFont.toLowerCase().includes('serif');
  return isSerif
    ? 'Georgia, Playfair Display, Times New Roman, serif'
    : 'Inter, Helvetica Neue, Arial, sans-serif';
}

function renderDriftingAuraAndMotif(
  direction: CreativeDirection,
  globalTimeSec: number,
  transparentBg: boolean
): string {
  const stops = getGradientStops(direction);
  const c1 = stops[0];
  const c2 = stops[1] || stops[0];
  const c3 = stops[2] || stops[0];
  const { palette } = direction;

  if (transparentBg) {
    return `
      <defs>
        <linearGradient id="scrimGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#05070D" stop-opacity="0.58" />
          <stop offset="45%" stop-color="#05070D" stop-opacity="0.34" />
          <stop offset="100%" stop-color="#05070D" stop-opacity="0.88" />
        </linearGradient>
        <linearGradient id="brandGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${c1}" />
          <stop offset="50%" stop-color="${c2}" />
          <stop offset="100%" stop-color="${c3}" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="${REEL_WIDTH}" height="${REEL_HEIGHT}" fill="url(#scrimGrad)" />
    `;
  }

  // Smooth drifting coordinates guarantee continuous pixel motion even on long TTS beats
  const orb1X = Math.round(780 + Math.sin(globalTimeSec * 0.65) * 145);
  const orb1Y = Math.round(420 + Math.cos(globalTimeSec * 0.52) * 110);
  const orb2X = Math.round(280 + Math.cos(globalTimeSec * 0.48) * 140);
  const orb2Y = Math.round(1380 + Math.sin(globalTimeSec * 0.58) * 120);
  const orb3X = Math.round(540 + Math.sin(globalTimeSec * 0.35 + 1.2) * 180);
  const orb3Y = Math.round(920 + Math.cos(globalTimeSec * 0.42 + 0.7) * 90);
  const gridShift = Math.round((globalTimeSec * 18) % 90);
  const motifRot = (globalTimeSec * 14) % 360;
  const motifScale = (1 + Math.sin(globalTimeSec * 1.9) * 0.08).toFixed(3);

  const gridLines: string[] = [];
  if (direction.motif === 'grid' || direction.motif === 'terminal_dots' || direction.mood === 'technical') {
    for (let x = -90 + gridShift; x < REEL_WIDTH + 90; x += 90) {
      gridLines.push(
        `<line x1="${x}" y1="0" x2="${x}" y2="${REEL_HEIGHT}" stroke="${palette.primaryText}" stroke-opacity="0.045" stroke-width="1" />`
      );
    }
    for (let y = -90 + gridShift; y < REEL_HEIGHT + 90; y += 90) {
      gridLines.push(
        `<line x1="0" y1="${y}" x2="${REEL_WIDTH}" y2="${y}" stroke="${palette.primaryText}" stroke-opacity="0.045" stroke-width="1" />`
      );
    }
  }

  let motifSvg = '';
  if (direction.motif === 'spark') {
    motifSvg = `
      <g transform="translate(860 320) rotate(${motifRot.toFixed(1)}) scale(${motifScale})" opacity="0.22">
        <path d="M0 -95 C12 -22 22 -12 95 0 C22 12 12 22 0 95 C-12 22 -22 12 -95 0 C-22 -12 -12 -22 0 -95 Z" fill="url(#brandGrad)" />
      </g>
      <g transform="translate(170 1240) rotate(${(-motifRot * 0.65).toFixed(1)}) scale(${(0.65 + Math.cos(globalTimeSec * 1.4) * 0.08).toFixed(3)})" opacity="0.16">
        <path d="M0 -55 C7 -14 14 -7 55 0 C14 7 7 14 0 55 C-7 14 -14 7 -55 0 C-14 -7 -7 -14 0 -55 Z" fill="url(#brandGrad)" />
      </g>
    `;
  } else if (direction.motif === 'hardware_glow') {
    const rPulse = Math.round(240 + Math.sin(globalTimeSec * 1.2) * 28);
    motifSvg = `
      <circle cx="540" cy="860" r="${rPulse}" fill="none" stroke="url(#brandGrad)" stroke-width="2" opacity="0.18" />
      <circle cx="540" cy="860" r="${rPulse + 88}" fill="none" stroke="${c1}" stroke-width="1.5" opacity="0.10" />
    `;
  }

  return `
    <defs>
      <linearGradient id="brandGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${c1}" />
        <stop offset="50%" stop-color="${c2}" />
        <stop offset="100%" stop-color="${c3}" />
      </linearGradient>
      <radialGradient id="aura1" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${c1}" stop-opacity="0.34" />
        <stop offset="55%" stop-color="${c2}" stop-opacity="0.14" />
        <stop offset="100%" stop-color="${c1}" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="aura2" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${c3}" stop-opacity="0.28" />
        <stop offset="60%" stop-color="${c2}" stop-opacity="0.09" />
        <stop offset="100%" stop-color="${c3}" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="aura3" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${c2}" stop-opacity="0.18" />
        <stop offset="100%" stop-color="${c2}" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect x="0" y="0" width="${REEL_WIDTH}" height="${REEL_HEIGHT}" fill="${palette.background}" />
    <circle cx="${orb1X}" cy="${orb1Y}" r="540" fill="url(#aura1)" />
    <circle cx="${orb2X}" cy="${orb2Y}" r="520" fill="url(#aura2)" />
    <circle cx="${orb3X}" cy="${orb3Y}" r="380" fill="url(#aura3)" />
    ${gridLines.join('\n')}
    ${motifSvg}
    <rect x="0" y="0" width="${REEL_WIDTH}" height="8" fill="url(#brandGrad)" />
  `;
}

function renderTopProgressSegments(
  timeline: ReelTimeline,
  beatIndex: number,
  beatProgress: number,
  direction: CreativeDirection
): string {
  const count = Math.max(1, timeline.beats.length);
  const marginX = 56;
  const gap = 10;
  const totalWidth = REEL_WIDTH - marginX * 2;
  const segWidth = (totalWidth - gap * (count - 1)) / count;
  const y = 66;
  const h = 7;

  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = marginX + i * (segWidth + gap);
    const fillRatio = i < beatIndex ? 1 : i === beatIndex ? clamp01(beatProgress) : 0;
    parts.push(
      `<rect x="${x.toFixed(1)}" y="${y}" width="${segWidth.toFixed(1)}" height="${h}" rx="3.5" fill="${direction.palette.primaryText}" fill-opacity="0.18" />`
    );
    if (fillRatio > 0) {
      parts.push(
        `<rect x="${x.toFixed(1)}" y="${y}" width="${(segWidth * fillRatio).toFixed(1)}" height="${h}" rx="3.5" fill="url(#brandGrad)" />`
      );
    }
  }
  return parts.join('\n');
}

function renderHeaderChrome(
  scene: ReelScene,
  beatIndex: number,
  totalBeats: number,
  direction: CreativeDirection
): string {
  const stops = getGradientStops(direction);
  const brandLabel = (direction.brandInspiration || direction.mood || 'FEATURE')
    .replace(/_/g, ' ')
    .toUpperCase()
    .slice(0, 22);
  const visualTag = (scene.visualType || 'story').replace(/_/g, ' ').toUpperCase();

  return `
    <g transform="translate(56 106)">
      <rect x="0" y="0" width="${Math.min(440, 120 + brandLabel.length * 13)}" height="48" rx="24" fill="${direction.palette.surface}" fill-opacity="0.88" stroke="${stops[0]}" stroke-opacity="0.55" stroke-width="1.5" />
      <circle cx="28" cy="24" r="7" fill="${stops[0]}" />
      <text x="48" y="31" font-family="Courier New, monospace" font-size="20" font-weight="700" letter-spacing="1.6" fill="${direction.palette.primaryText}">${escapeXml(brandLabel)}</text>
    </g>
    <text x="${REEL_WIDTH - 56}" y="138" text-anchor="end" font-family="Courier New, monospace" font-size="20" font-weight="700" letter-spacing="1.5" fill="${direction.palette.secondaryText}">0${beatIndex + 1}/0${totalBeats} · ${escapeXml(visualTag.slice(0, 12))}</text>
  `;
}

function renderAnimatedBody(
  scene: ReelScene,
  beatProgress: number,
  localTimeSec: number,
  globalTimeSec: number,
  direction: CreativeDirection,
  transparentBg: boolean
): string {
  const { palette } = direction;
  const stops = getGradientStops(direction);
  const headingFont = getHeadingFont(direction);
  const payload = (scene.visualPayload || {}) as Record<string, any>;
  const vType = scene.visualType || 'typography';
  const cardFill = transparentBg ? '#0B1020' : palette.surface;
  const cardOpacity = transparentBg ? '0.82' : '0.92';
  const fg = transparentBg ? '#F8FAFC' : palette.primaryText;
  const muted = transparentBg ? '#CBD5E1' : palette.secondaryText;

  // Smooth spring entrance + gentle float so even centered cards stay alive
  const enterT = springOut(localTimeSec / 0.55);
  const exitFade = beatProgress > 0.92 ? 1 - easeOutCubic((beatProgress - 0.92) / 0.08) * 0.35 : 1;
  const enterY = Math.round((1 - enterT) * 58 + Math.sin(globalTimeSec * 1.1) * 5);
  const groupOpacity = clamp01(easeOutCubic(localTimeSec / 0.25) * exitFade).toFixed(3);

  if (vType === 'keynote_hero' || vType === 'typography') {
    const rawHeadline =
      typeof payload.headline === 'string'
        ? payload.headline
        : typeof payload.quote === 'string'
          ? payload.quote
          : scene.headline || scene.spokenNarration;
    const subtext =
      typeof payload.subtext === 'string' ? payload.subtext : scene.visualCue || '';
    const kicker =
      typeof payload.kicker === 'string'
        ? payload.kicker.toUpperCase()
        : (direction.mood || 'INSIGHT').replace(/_/g, ' ').toUpperCase();
    const lines = wrapText(rawHeadline, 20, 4);
    const fontSize = lines.length >= 4 ? 64 : lines.length === 3 ? 72 : 84;
    const startY = 720 - Math.round((lines.length * fontSize * 1.14) / 2);

    const headlineTspans = lines
      .map((line, idx) => {
        const lineT = easeOutCubic((localTimeSec - idx * 0.09) / 0.4);
        const ly = startY + idx * Math.round(fontSize * 1.16) + Math.round((1 - lineT) * 28);
        return `<text x="72" y="${ly}" font-family="${headingFont}" font-size="${fontSize}" font-weight="700" fill="${fg}" fill-opacity="${lineT.toFixed(3)}" letter-spacing="-1.6">${escapeXml(line)}</text>`;
      })
      .join('\n');

    const barWidth = Math.round(180 * easeOutCubic((localTimeSec - 0.15) / 0.55));
    const subLines = wrapText(subtext, 38, 2);

    return `
      <g opacity="${groupOpacity}" transform="translate(0 ${enterY})">
        <rect x="72" y="${startY - 122}" width="${Math.min(420, 68 + kicker.length * 14)}" height="44" rx="22" fill="${stops[0]}" fill-opacity="0.22" stroke="${stops[0]}" stroke-opacity="0.65" stroke-width="1.5" />
        <text x="98" y="${startY - 93}" font-family="Courier New, monospace" font-size="20" font-weight="700" letter-spacing="2" fill="${fg}">${escapeXml(kicker.slice(0, 24))}</text>
        ${headlineTspans}
        <rect x="72" y="${startY + lines.length * Math.round(fontSize * 1.16) + 12}" width="${barWidth}" height="8" rx="4" fill="url(#brandGrad)" />
        ${subLines
          .map(
            (sl, idx) =>
              `<text x="72" y="${startY + lines.length * Math.round(fontSize * 1.16) + 74 + idx * 42}" font-family="Inter, Arial, sans-serif" font-size="30" font-weight="500" fill="${muted}">${escapeXml(sl)}</text>`
          )
          .join('\n')}
      </g>
    `;
  }

  if (vType === 'bento_grid') {
    const title = String(payload.title || scene.headline || 'At a Glance').slice(0, 32);
    const items = Array.isArray(payload.items) && payload.items.length > 0
      ? payload.items.slice(0, 4)
      : [
          { label: 'Speed', value: '3x', detail: 'Faster response latency' },
          { label: 'Context', value: '2M', detail: 'Native multimodal window' },
          { label: 'Quality', value: 'SOTA', detail: 'Stronger reasoning depth' },
          { label: 'Scale', value: 'Ready', detail: 'Built for production apps' },
        ];

    const cards = items
      .map((item: any, idx: number) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cardT = springOut((localTimeSec - idx * 0.1) / 0.5);
        const cw = 456;
        const ch = 285;
        const cx = 72 + col * (cw + 24);
        const cy = 540 + row * (ch + 24) + Math.round((1 - cardT) * 44);
        const accent = stops[idx % stops.length] || palette.accent;
        const val = String(item.value || '').slice(0, 12);
        const lbl = String(item.label || '').toUpperCase().slice(0, 20);
        const detLines = wrapText(String(item.detail || ''), 24, 2);

        return `
          <g opacity="${clamp01(cardT).toFixed(3)}">
            <rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" rx="30" fill="${cardFill}" fill-opacity="${cardOpacity}" stroke="${accent}" stroke-opacity="0.58" stroke-width="2" />
            <circle cx="${cx + cw - 36}" cy="${cy + 38}" r="8" fill="${accent}" />
            <text x="${cx + 34}" y="${cy + 46}" font-family="Courier New, monospace" font-size="20" font-weight="700" letter-spacing="1.4" fill="${accent}">${escapeXml(lbl)}</text>
            <text x="${cx + 34}" y="${cy + 144}" font-family="${headingFont}" font-size="${val.length > 7 ? 52 : 68}" font-weight="700" fill="${fg}">${escapeXml(val)}</text>
            ${detLines
              .map(
                (dl, di) =>
                  `<text x="${cx + 34}" y="${cy + 206 + di * 32}" font-family="Inter, Arial, sans-serif" font-size="24" fill="${muted}">${escapeXml(dl)}</text>`
              )
              .join('\n')}
          </g>
        `;
      })
      .join('\n');

    return `
      <g opacity="${groupOpacity}" transform="translate(0 ${enterY})">
        <text x="72" y="476" font-family="${headingFont}" font-size="56" font-weight="700" fill="${fg}" letter-spacing="-1.2">${escapeXml(title)}</text>
        ${cards}
      </g>
    `;
  }

  if (vType === 'stat_card') {
    const label = String(payload.label || scene.headline || 'BENCHMARK').toUpperCase().slice(0, 28);
    const metrics = Array.isArray(payload.metrics) && payload.metrics.length > 0
      ? payload.metrics.slice(0, 3)
      : [
          { name: 'Primary', value: '94%', ratio: 0.94 },
          { name: 'Baseline', value: '48%', ratio: 0.48 },
        ];
    const callout = String(payload.callout || '');
    const countT = easeOutCubic((localTimeSec - 0.1) / 1.0);

    const bars = metrics
      .map((m: any, idx: number) => {
        const y = 585 + idx * 195;
        const targetRatio = clamp01(Number(m.ratio) || 0.7);
        const curRatio = targetRatio * countT;
        const trackW = 816;
        const fillW = Math.max(18, Math.round(trackW * curRatio));
        const rawVal = String(m.value || '');
        const numMatch = rawVal.match(/^([^\d]*)(\d+(?:\.\d+)?)(.*)$/);
        const displayVal = numMatch
          ? `${numMatch[1]}${(parseFloat(numMatch[2]) * countT).toFixed(numMatch[2].includes('.') ? 1 : 0)}${numMatch[3]}`
          : rawVal;
        const accent = stops[idx % stops.length] || palette.accent;

        return `
          <text x="128" y="${y}" font-family="Inter, Arial, sans-serif" font-size="30" font-weight="600" fill="${fg}">${escapeXml(String(m.name || '').slice(0, 28))}</text>
          <text x="944" y="${y}" text-anchor="end" font-family="${headingFont}" font-size="52" font-weight="700" fill="${accent}">${escapeXml(displayVal)}</text>
          <rect x="128" y="${y + 28}" width="${trackW}" height="32" rx="16" fill="${fg}" fill-opacity="0.12" />
          <rect x="128" y="${y + 28}" width="${fillW}" height="32" rx="16" fill="${accent}" />
        `;
      })
      .join('\n');

    const calloutLines = wrapText(callout, 38, 2);

    return `
      <g opacity="${groupOpacity}" transform="translate(0 ${enterY})">
        <rect x="72" y="390" width="936" height="840" rx="38" fill="${cardFill}" fill-opacity="${cardOpacity}" stroke="${stops[0]}" stroke-opacity="0.45" stroke-width="2" />
        <text x="128" y="476" font-family="Courier New, monospace" font-size="24" font-weight="700" letter-spacing="2.2" fill="${stops[0]}">${escapeXml(label)}</text>
        <line x1="128" y1="504" x2="944" y2="504" stroke="${fg}" stroke-opacity="0.12" stroke-width="2" />
        ${bars}
        ${calloutLines
          .map(
            (cl, idx) =>
              `<text x="128" y="${1118 + idx * 38}" font-family="Inter, Arial, sans-serif" font-size="28" fill="${muted}">${escapeXml(cl)}</text>`
          )
          .join('\n')}
      </g>
    `;
  }

  if (vType === 'architecture_diagram') {
    const nodes = Array.isArray(payload.nodes) && payload.nodes.length > 0
      ? payload.nodes.slice(0, 3)
      : [
          { title: 'Input', subtitle: 'Multimodal prompt' },
          { title: 'Engine', subtitle: 'Core reasoning' },
          { title: 'Output', subtitle: 'Verified result' },
        ];
    const notes = Array.isArray(payload.notes) ? payload.notes.slice(0, 2) : [];
    const activeNode = Math.min(nodes.length - 1, Math.floor(beatProgress * nodes.length * 1.15));

    const nodeSvgs = nodes
      .map((n: any, idx: number) => {
        const y = 460 + idx * 246;
        const isLit = idx <= activeNode;
        const accent = stops[idx % stops.length] || palette.accent;
        const nodeT = springOut((localTimeSec - idx * 0.16) / 0.48);
        const pulse = idx === activeNode ? 1 : 0.45;
        const arrowSvg =
          idx < nodes.length - 1
            ? `<line x1="540" y1="${y + 152}" x2="540" y2="${y + 236}" stroke="${isLit ? accent : muted}" stroke-width="5" stroke-dasharray="10 8" stroke-dashoffset="${-Math.round(globalTimeSec * 45)}" opacity="${isLit ? 0.95 : 0.35}" />`
            : '';

        return `
          <g opacity="${clamp01(nodeT).toFixed(3)}">
            <rect x="116" y="${y}" width="848" height="152" rx="30" fill="${cardFill}" fill-opacity="${isLit ? '0.95' : '0.68'}" stroke="${isLit ? accent : muted}" stroke-opacity="${isLit ? '0.95' : '0.30'}" stroke-width="${isLit ? '3.5' : '1.5'}" />
            <circle cx="176" cy="${y + 76}" r="22" fill="${accent}" fill-opacity="${pulse}" />
            <text x="176" y="${y + 84}" text-anchor="middle" font-family="Courier New, monospace" font-size="22" font-weight="700" fill="#FFFFFF">0${idx + 1}</text>
            <text x="228" y="${y + 68}" font-family="${headingFont}" font-size="40" font-weight="700" fill="${fg}">${escapeXml(String(n.title || '').slice(0, 22))}</text>
            <text x="228" y="${y + 114}" font-family="Inter, Arial, sans-serif" font-size="26" fill="${muted}">${escapeXml(String(n.subtitle || '').slice(0, 38))}</text>
            ${arrowSvg}
          </g>
        `;
      })
      .join('\n');

    return `
      <g opacity="${groupOpacity}" transform="translate(0 ${enterY})">
        <text x="540" y="392" text-anchor="middle" font-family="Courier New, monospace" font-size="22" font-weight="700" letter-spacing="2.4" fill="${stops[0]}">SYSTEM FLOW</text>
        ${nodeSvgs}
        ${notes
          .map(
            (nt: any, idx: number) =>
              `<text x="540" y="${1232 + idx * 36}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="26" fill="${muted}">${escapeXml(String(nt).slice(0, 52))}</text>`
          )
          .join('\n')}
      </g>
    `;
  }

  if (vType === 'timeline') {
    const steps = Array.isArray(payload.steps) && payload.steps.length > 0
      ? payload.steps.slice(0, 3)
      : [
          { time: '01', title: 'Shift', detail: 'What changed first' },
          { time: '02', title: 'Mechanism', detail: 'Why it performs better' },
          { time: '03', title: 'Outcome', detail: 'What to try next' },
        ];
    const spineLen = Math.round(540 * easeOutCubic((localTimeSec - 0.05) / 0.85));

    return `
      <g opacity="${groupOpacity}" transform="translate(0 ${enterY})">
        <text x="72" y="408" font-family="Courier New, monospace" font-size="22" font-weight="700" letter-spacing="2.4" fill="${stops[0]}">STEP BY STEP</text>
        <line x1="128" y1="510" x2="128" y2="${510 + spineLen}" stroke="url(#brandGrad)" stroke-width="6" stroke-linecap="round" />
        ${steps
          .map((s: any, idx: number) => {
            const y = 478 + idx * 252;
            const stT = springOut((localTimeSec - idx * 0.18) / 0.5);
            const accent = stops[idx % stops.length] || palette.accent;
            const detLines = wrapText(String(s.detail || ''), 30, 2);
            return `
              <g opacity="${clamp01(stT).toFixed(3)}">
                <circle cx="128" cy="${y + 42}" r="28" fill="${cardFill}" stroke="${accent}" stroke-width="4" />
                <text x="128" y="${y + 50}" text-anchor="middle" font-family="Courier New, monospace" font-size="22" font-weight="700" fill="${fg}">${escapeXml(String(s.time || `0${idx + 1}`).slice(0, 4))}</text>
                <rect x="190" y="${y - 20}" width="818" height="190" rx="28" fill="${cardFill}" fill-opacity="${cardOpacity}" stroke="${accent}" stroke-opacity="0.4" stroke-width="1.5" />
                <text x="232" y="${y + 44}" font-family="${headingFont}" font-size="38" font-weight="700" fill="${fg}">${escapeXml(String(s.title || '').slice(0, 24))}</text>
                ${detLines
                  .map(
                    (dl, di) =>
                      `<text x="232" y="${y + 96 + di * 36}" font-family="Inter, Arial, sans-serif" font-size="26" fill="${muted}">${escapeXml(dl)}</text>`
                  )
                  .join('\n')}
              </g>
            `;
          })
          .join('\n')}
      </g>
    `;
  }

  if (vType === 'comparison') {
    const leftTitle = String(payload.leftTitle || 'Before').toUpperCase().slice(0, 14);
    const rightTitle = String(payload.rightTitle || 'After').toUpperCase().slice(0, 14);
    const rows = Array.isArray(payload.rows) && payload.rows.length > 0
      ? payload.rows.slice(0, 3)
      : [{ left: 'Previous flow', right: 'New capability' }];
    const rightT = springOut((localTimeSec - 0.18) / 0.55);

    return `
      <g opacity="${groupOpacity}" transform="translate(0 ${enterY})">
        <text x="540" y="420" text-anchor="middle" font-family="Courier New, monospace" font-size="22" font-weight="700" letter-spacing="2.4" fill="${stops[0]}">SIDE BY SIDE</text>
        <rect x="64" y="476" width="460" height="580" rx="34" fill="${cardFill}" fill-opacity="0.72" stroke="${muted}" stroke-opacity="0.35" stroke-width="1.5" />
        <text x="108" y="544" font-family="Courier New, monospace" font-size="26" font-weight="700" letter-spacing="1.6" fill="${muted}">${escapeXml(leftTitle)}</text>
        <g opacity="${clamp01(rightT).toFixed(3)}" transform="translate(0 ${Math.round((1 - rightT) * 32)})">
          <rect x="556" y="476" width="460" height="580" rx="34" fill="${cardFill}" fill-opacity="0.95" stroke="${stops[0]}" stroke-width="2.5" />
          <text x="600" y="544" font-family="Courier New, monospace" font-size="26" font-weight="700" letter-spacing="1.6" fill="${stops[0]}">${escapeXml(rightTitle)}</text>
        </g>
        ${rows
          .map((r: any, idx: number) => {
            const y = 656 + idx * 170;
            const leftLines = wrapText(String(r.left || ''), 20, 3);
            const rightLines = wrapText(String(r.right || ''), 20, 3);
            return `
              ${leftLines
                .map(
                  (ll, li) =>
                    `<text x="108" y="${y + li * 38}" font-family="Inter, Arial, sans-serif" font-size="30" fill="${muted}">${escapeXml(ll)}</text>`
                )
                .join('\n')}
              ${rightLines
                .map(
                  (rl, ri) =>
                    `<text x="600" y="${y + ri * 38}" font-family="Inter, Arial, sans-serif" font-size="30" font-weight="700" fill="${fg}">${escapeXml(rl)}</text>`
                )
                .join('\n')}
            `;
          })
          .join('\n')}
      </g>
    `;
  }

  // terminal (typing animation + blinking cursor)
  const filename = String(payload.filename || 'demo.ts').slice(0, 26);
  const allLines: string[] = Array.isArray(payload.lines) && payload.lines.length > 0
    ? payload.lines.map((l: any) => String(l))
    : ['$ run --benchmark', '→ streaming tokens...'];
  const statusLine = String(payload.statusLine || 'READY').slice(0, 26);
  const totalChars = allLines.reduce((acc, l) => acc + l.length, 0);
  const charsShown = Math.floor(totalChars * easeOutCubic(clamp01(localTimeSec / 1.4)));
  let remaining = charsShown;
  const cursorVisible = Math.floor(globalTimeSec * 2.5) % 2 === 0;

  const renderedLines: string[] = [];
  for (let i = 0; i < Math.min(6, allLines.length); i++) {
    const raw = allLines[i].slice(0, 38);
    if (remaining <= 0) break;
    const shown = raw.slice(0, remaining);
    remaining -= raw.length;
    const showCursor = remaining <= 0 && cursorVisible;
    const isCmd = raw.trim().startsWith('$');
    renderedLines.push(
      `<text x="116" y="${596 + i * 64}" font-family="Courier New, monospace" font-size="28" font-weight="${isCmd ? '700' : '400'}" fill="${isCmd ? stops[0] : fg}">${escapeXml(shown)}${showCursor ? '▌' : ''}</text>`
    );
  }

  return `
    <g opacity="${groupOpacity}" transform="translate(0 ${enterY})">
      <rect x="64" y="420" width="952" height="720" rx="34" fill="#0B111C" fill-opacity="0.96" stroke="${stops[0]}" stroke-opacity="0.55" stroke-width="2" />
      <rect x="64" y="420" width="952" height="84" rx="34" fill="#131D2E" />
      <circle cx="118" cy="462" r="10" fill="#FF5F56" />
      <circle cx="152" cy="462" r="10" fill="#FFBD2E" />
      <circle cx="186" cy="462" r="10" fill="#27C93F" />
      <text x="540" y="470" text-anchor="middle" font-family="Courier New, monospace" font-size="22" font-weight="700" fill="#94A3B8">${escapeXml(filename)}</text>
      ${renderedLines.join('\n')}
      <rect x="116" y="1028" width="${Math.min(460, 64 + statusLine.length * 16)}" height="54" rx="27" fill="${stops[0]}" fill-opacity="0.22" stroke="${stops[0]}" stroke-opacity="0.6" stroke-width="1.5" />
      <text x="148" y="1064" font-family="Courier New, monospace" font-size="24" font-weight="700" fill="#F8FAFC">● ${escapeXml(statusLine)}</text>
    </g>
  `;
}

function renderKineticCaptions(
  beat: ReelTimelineBeat,
  globalTimeSec: number,
  direction: CreativeDirection
): string {
  const pages = buildWordCaptionPages(beat.words, 4);
  if (pages.length === 0) return '';

  // Find active chunk; stay on first before beat starts, last after beat ends
  let activePage = pages[0];
  for (const page of pages) {
    if (globalTimeSec >= page.startSec - 0.08) {
      activePage = page;
    }
  }

  const stops = getGradientStops(direction);
  const words = activePage.words;
  const charWidths = words.map((w) => Math.max(2, w.w.length) * 26 + 44);
  const gap = 16;
  const totalWidth = charWidths.reduce((a, b) => a + b, 0) + gap * Math.max(0, words.length - 1);
  const scaleDown = totalWidth > 930 ? 930 / totalWidth : 1;
  const pillY = 1490;
  const fontSize = Math.round(42 * scaleDown);

  const wordNodes: string[] = [];
  let cursorX = Math.round((REEL_WIDTH - totalWidth * scaleDown) / 2);

  for (let i = 0; i < words.length; i++) {
    const wordObj = words[i];
    const wWidth = Math.round(charWidths[i] * scaleDown);
    const nextStart = i < words.length - 1 ? words[i + 1].startSec : wordObj.endSec + 0.08;
    const isActive = globalTimeSec >= wordObj.startSec && globalTimeSec < nextStart;
    const isPast = globalTimeSec >= nextStart;

    if (isActive) {
      wordNodes.push(
        `<rect x="${cursorX}" y="${pillY - Math.round(fontSize * 1.1)}" width="${wWidth}" height="${Math.round(fontSize * 1.55)}" rx="18" fill="url(#brandGrad)" />`
      );
    }

    wordNodes.push(
      `<text x="${Math.round(cursorX + wWidth / 2)}" y="${pillY}" text-anchor="middle" font-family="Inter, Helvetica Neue, Arial, sans-serif" font-size="${fontSize}" font-weight="700" fill="${isActive ? '#FFFFFF' : direction.palette.primaryText}" fill-opacity="${isActive ? '1' : isPast ? '0.92' : '0.68'}">${escapeXml(wordObj.w)}</text>`
    );

    cursorX += wWidth + Math.round(gap * scaleDown);
  }

  return `
    <rect x="64" y="${pillY - 82}" width="${REEL_WIDTH - 128}" height="128" rx="34" fill="${direction.palette.surface}" fill-opacity="0.88" stroke="${stops[0]}" stroke-opacity="0.45" stroke-width="1.5" />
    ${wordNodes.join('\n')}
  `;
}

/**
 * Renders one 1080x1920 SVG frame for the 30fps animated Hybrid Motion Reel engine.
 * Supports `transparentBg: true` for compositing crisp animated graphics over AI B-roll clips.
 */
export function renderAnimatedReelFrameSvg(params: {
  scene: ReelScene;
  beat: ReelTimelineBeat;
  beatIndex: number;
  beatLocalFrame: number;
  globalFrame: number;
  timeline: ReelTimeline;
  title: string;
  direction?: Partial<CreativeDirection>;
  transparentBg?: boolean;
}): string {
  const direction = parseCreativeDirection(params.direction);
  const fps = params.timeline.fps || REEL_FPS;
  const globalTimeSec = params.globalFrame / fps;
  const localTimeSec = params.beatLocalFrame / fps;
  const beatDurationFrames = Math.max(1, params.beat.sceneDurationFrames);
  const beatProgress = clamp01(params.beatLocalFrame / Math.max(1, beatDurationFrames - 1));
  const transparentBg = Boolean(params.transparentBg);
  const handle = (direction.handle || '@regardless.ai').slice(0, 48);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${REEL_WIDTH}" height="${REEL_HEIGHT}" viewBox="0 0 ${REEL_WIDTH} ${REEL_HEIGHT}">
  ${renderDriftingAuraAndMotif(direction, globalTimeSec, transparentBg)}
  ${renderTopProgressSegments(params.timeline, params.beatIndex, beatProgress, direction)}
  ${renderHeaderChrome(params.scene, params.beatIndex, params.timeline.beats.length, direction)}
  ${renderAnimatedBody(params.scene, beatProgress, localTimeSec, globalTimeSec, direction, transparentBg)}
  ${renderKineticCaptions(params.beat, globalTimeSec, direction)}
  <text x="540" y="1752" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="26" font-weight="600" fill="${transparentBg ? '#F8FAFC' : direction.palette.secondaryText}" fill-opacity="0.82">${escapeXml(handle)}</text>
</svg>`;
}
