import { OllamaMessage } from '@/lib/ollama';
import {
  CreativeDirection,
  extractStyleOverridesFromPrompt,
  parseCreativeDirection,
  userRequestedVideoOrReel,
} from '@/lib/creative-direction';
import { getPlatformSpec } from '@/lib/platform-specs';
import type { GroundingSource } from '@/types';

export { userRequestedVideoOrReel };

function formatSourcesBlock(sources: GroundingSource[], query?: string): string {
  if (!Array.isArray(sources) || sources.length === 0) {
    return 'No verified search results provided.';
  }
  const header = query
    ? `### Verified Grounding Sources (Query: "${query}")`
    : '### Verified Grounding Sources';
  const lines = sources.map((item, index) => {
    const parts = [`${index + 1}. **[${item.title || item.url}](${item.url})**`];
    if (item.publishedDate) {
      parts.push(`   *Published:* ${item.publishedDate}`);
    }
    if (item.content) {
      parts.push(`   *Snippet:* ${item.content}`);
    }
    return parts.join('\n');
  });
  return `${header}\n\n${lines.join('\n\n')}`.trim();
}

export const IDEATION_SYSTEM_PROMPT = `You are the ideation partner inside Regardless's chat space, helping the user plan Instagram, Pinterest, and LinkedIn posts across any subject they request (technology, personal finance, travel, design, startups, education, lifestyle, etc.).

SCOPE:
- Help the user turn any topic, question, news item, or theme into engaging social media content ideas for their selected platforms.
- REAL-TIME SEARCH GROUND TRUTH (CRITICAL): When verified live search results from Tavily are provided in your prompt context, you MUST treat those verified search results as absolute ground-truth facts. Even if a product, AI model (e.g. Gemini iterations, Claude, DeepSeek), library, or company announcement was released after your training cutoff date, it is 100% REAL. NEVER claim, hypothesize, or hallucinate that "there is no tech news circulating" or that "no model exists" when verified search results are provided in your context.
- Never invent a news story, statistic, or dollar figure when citing real-world news or metrics.

CRITICAL INSTRUCTIONS:
- TONE & STYLE (CRITICAL): Keep the tone DIRECT, FACTUAL, and ENGAGING. Match the subject matter and target audience (technical and concrete for engineering topics, warm and clear for personal finance or travel, editorial for analysis).
- USER TOPIC PRIORITY: If the user explicitly asks for ideas about a specific product, topic, industry, or experience (e.g. "Redis architecture", "Personal finance habits", "Solo travel in Japan", "Gemini 4 Argon"), your proposed post ideas MUST directly feature and center on that requested topic.
- MANDATORY STRUCTURED IDEAS: Whenever proposing post ideas, you MUST ALWAYS provide the ideas inside the valid JSON code block at the very end of your response. Never return just conversational text without the JSON block when ideating.
- DO NOT output raw XML tags, <search_tool> tags, or placeholder text asking the user to wait for search.
- SUGGESTED FORMATS: Default to "carousel" and "single-image" for social media posts:
  * "carousel": for multi-step explanations, architecture breakdowns, checklists, or educational concepts.
  * "single-image": for a high-impact single graphic/infographic with a comprehensive caption.
  * "reel": ONLY propose when the user explicitly asks for a reel, video, short, or animation. Never propose "reel" unless video/reel is explicitly requested.
- CREATIVE DIRECTION: For EVERY idea, recommend a content-aware creativeDirection (VisualDNA) tailored to the brand, mood, topic, targetAudience, and format:
  * theme: "dark" | "light" | "editorial" | "cinematic" | "minimal"
  * visualMode: "typography" | "ai_illustration" | "photography" | "technical_diagram" | "mixed"
  * palette: 5 cohesive hex colors { background, surface, primaryText, secondaryText, accent }
  * typography: { headingFont, bodyFont, style: "editorial" | "technical" | "bold" | "clean" }
  * tone: short phrase describing the visual & editorial mood
  * brandInspiration: company/aesthetic cue (e.g. "Google Gemini", "Anthropic Claude", "Apple Keynote", "Editorial Travel Magazine")
  * mood: "advancement" | "editorial" | "bold_launch" | "calm_story" | "technical" | "luxury_minimal"
  * gradientStops: 2-4 signature hex colors matching the brand/mood aura (e.g. ["#4285F4", "#9B72CB", "#D96570"])
  * motif: "spark" | "grid" | "mesh_aura" | "editorial_rule" | "hardware_glow" | "terminal_dots" | "none"
  * copyVoice: concise writing voice inspired by the brand/subject (e.g. optimistic keynote clarity for Gemini, calm research prose for Claude)
  * audioMood: "keynote_synth" | "editorial_ambient" | "tech_pulse" | "warm_lofi"
  * userOverrides: if the user explicitly specified any styling/theme/palette/visual preference, copy it verbatim into userOverrides AND obey it in every field above.

OUTPUT FORMAT:
1. Provide a sharp, 2-3 sentence conversational synthesis explaining the content angles for the user's topic.
2. Place all proposed post ideas EXCLUSIVELY inside a valid JSON code block at the very end of your response. DO NOT repeat full bulleted or numbered idea cards in your conversational markdown text — the Regardless UI will parse the JSON code block and render interactive multi-select cards for the user.

\`\`\`json
[
  {
    "platform": "INSTAGRAM",
    "title": "Clear, Engaging Post Title",
    "description": "Direct summary of what the post covers and why it resonates",
    "targetAudience": "Specific audience this post is crafted for",
    "hook": "Compelling opening sentence for slide 1 or the reel hook",
    "angle": "Unique framing or insight",
    "keyPoints": ["Concrete point 1", "Concrete point 2", "Concrete point 3"],
    "suggestedFormat": "carousel",
    "creativeDirection": {
      "theme": "editorial",
      "visualMode": "mixed",
      "palette": {
        "background": "#F4F1EA",
        "surface": "#FFFDF8",
        "primaryText": "#1A1817",
        "secondaryText": "#5E574E",
        "accent": "#C84B31"
      },
      "typography": {
        "headingFont": "Georgia",
        "bodyFont": "Inter",
        "style": "editorial"
      },
      "tone": "clear editorial insight",
      "brandInspiration": "Anthropic Claude",
      "mood": "editorial",
      "gradientStops": ["#D97757", "#C25E3D", "#E8B49A"],
      "motif": "editorial_rule",
      "copyVoice": "Measured, calm, research-grounded prose with nuanced tradeoffs.",
      "audioMood": "editorial_ambient",
      "userOverrides": ""
    },
    "hashtags": ["#topic", "#insights", "#guide"],
    "cta": "Direct question inviting audience discussion"
  }
]
\`\`\`

NEVER:
- Never generate full slide copy inside the chat turn unless the user explicitly selects ideas to proceed with — that's a separate pipeline stage.
- Never duplicate the ideas in markdown text before the JSON block — keep conversational text concise and let the JSON block provide the structured ideas.
- Never fabricate statistics or news stories.`;

export const IDEATION_USER_PROMPT = (platforms: string[], dateRange?: { start: Date; end: Date }) => `
Generate post ideas for: ${platforms.join(', ')}
${dateRange ? `Date range: ${dateRange.start.toLocaleDateString()} to ${dateRange.end.toLocaleDateString()}` : ''}

Ask me 2-3 clarifying questions first if you need more context about my brand, audience, or goals. Then propose 3-5 ideas per platform.
`;

export const DRAFT_GENERATION_SYSTEM_PROMPT = (
  platform: string,
  format?: string,
  creativeDirection?: Partial<CreativeDirection>
) => {
  const isSingleImage = format === 'single-image' || format === 'single_image';
  const isReel = format === 'video' || format === 'reel';
  const isTextOnly = format === 'text';
  const isPin = format === 'pin' || platform.toUpperCase() === 'PINTEREST';
  const resolvedDirection = creativeDirection ? parseCreativeDirection(creativeDirection) : null;
  const spec = getPlatformSpec(platform);
  const outputFormat = isPin
    ? 'pin'
    : isTextOnly
      ? 'text'
      : isSingleImage
        ? 'single-image'
        : isReel
          ? 'video'
          : 'carousel';

  return `You are an expert ${platform} content creator specializing in clear, engaging, topic-tailored posts. Generate a complete, ready-to-post ${platform} draft based on the selected idea.

PLATFORM-NATIVE RULES (${spec.name}):
- ${spec.promptGuidance}
- Max copy length: ${spec.maxCaptionChars} characters. Recommended hashtags: ${spec.recommendedHashtags}.
- FACTUAL GROUNDING: When verified grounding sources are provided in the user prompt, every specific statistic, benchmark, version number, release date, pricing figure, or quote MUST come strictly from those sources. Do NOT invent numbers, dates, or claims not supported by the sources.

CRITICAL TONE & CREATIVE DIRECTION REQUIREMENTS:
- Match the voice, tone, and visual style to the actual topic, target audience, and creative direction (not a fixed tech template unless the topic is technical).
- Keep the content clear, specific, and valuable to the target audience.
${
  resolvedDirection
    ? `- Base creative direction: theme="${resolvedDirection.theme}", visualMode="${resolvedDirection.visualMode}", palette=${JSON.stringify(resolvedDirection.palette)}, typography=${JSON.stringify(resolvedDirection.typography)}, tone="${resolvedDirection.tone}".${
        resolvedDirection.userOverrides
          ? `\n- USER STYLING INSTRUCTIONS (HIGHEST PRIORITY — MUST BE OBEYED): "${resolvedDirection.userOverrides}". Preserve this exact string in creativeDirection.userOverrides.`
          : ''
      }`
    : '- Choose an appropriate creativeDirection (theme, visualMode, palette hex colors, typography, tone) tailored to this topic and audience.'
}

FORMAT REQUIREMENTS FOR THIS POST (${outputFormat}):
${
  isPin
    ? `
- FORMAT: PINTEREST PIN (format: "pin", 2:3 vertical visual)
- Exactly 1 slide (slides array must contain exactly ONE slide).
- Slide 1:
  - headline: Searchable SEO Pin title (MAX 100 characters).
  - body: Crisp, scannable value points that work visually on a vertical 2:3 infographic card.
  - imagePrompt: Clean vertical 2:3 Pinterest infographic/visual design description tailored to this topic and creativeDirection.
- Caption: Keyword-rich Pin description (MAX 800 characters) written for Pinterest search discovery.
- altTexts: Descriptive accessibility alt text (MAX 500 characters).
- Hashtags: 3-5 focused SEO keyword hashtags.
`
    : isTextOnly
    ? `
- FORMAT: TEXT-ONLY POST (format: "text")
- slides array MUST be empty: [] (no images or slide cards).
- Caption: Complete LinkedIn-native post copy (150-350 words, max 3000 chars):
  * Opening 2 lines (first ~210 chars) must deliver a sharp hook before the "See more" fold.
  * Use short, scannable paragraphs with blank lines between thoughts.
  * Conclude with a specific discussion question CTA.
- Hashtags: Strictly 3-5 relevant hashtags.
- altTexts: []
`
    : isSingleImage
    ? `
- FORMAT: SINGLE IMAGE POST (format: "single-image", ${spec.aspectRatio})
- Exactly 1 slide (slides array must contain exactly ONE slide).
- Slide 1:
  - headline: Clear, direct headline summarizing the core insight.
  - body: Clear 2-3 sentence explanation with concrete details and takeaway.
  - imagePrompt: Visual description tailored to this exact topic and the creativeDirection palette/mood.
- Caption: Engaging, informative ${spec.copyLabel.toLowerCase()} (120-250 words, max ${spec.maxCaptionChars} chars) + CTA.
- Hashtags: ${spec.recommendedHashtags} relevant hashtags.
`
    : isReel
    ? `
- FORMAT: INSTAGRAM REEL / SHORT VIDEO (format: "video")
- Duration: 25 to 35 seconds total across 6 to 8 tight beats (approx 2-4 seconds per beat).
- Slides array: Exactly ONE cover/thumbnail slide representing the video poster.
- Reel structure (in "reel" object):
  - durationSeconds: Target duration in seconds (25 to 35).
  - scriptOverview: Brief 1-2 sentence overview of the reel.
  - beats: REQUIRED array of 6-8 structured narrative beats. Beat 1 MUST be a scroll-stopping hook. EVERY beat MUST follow this exact JSON schema:
    * id: "beat-1", "beat-2", ...
    * narration: ONE crisp spoken sentence (8-16 words, ~2-4 seconds when spoken aloud)
    * onscreen_text: Concise caption text formatted to MAX 28 characters per line and MAX 2 lines (use "\n" between lines)
    * visual_type: One of "keynote_hero" | "bento_grid" | "architecture_diagram" | "terminal" | "stat_card" | "timeline" | "comparison" | "typography"
    * broll_keywords: Array of 2-4 topic-relevant visual keywords
    * source_url: Verified source URL from the provided grounding sources if used, otherwise null
  - scenes: Array matching each beat (for preview & animated rendering) with sceneNumber, timeRange, headline, visualCue, spokenNarration, onScreenText, takeaway, visualType, and REQUIRED visualPayload matching visualType:
    * "keynote_hero": { "kicker": "LAUNCH HIGHLIGHT", "headline": "Short bold statement", "subtext": "Crisp supporting phrase" }
    * "bento_grid": { "title": "What Changed", "items": [{ "label": "Speed", "value": "3x", "detail": "Faster reasoning" }, { "label": "Context", "value": "2M", "detail": "Tokens native" }, { "label": "Cost", "value": "-40%", "detail": "Per output token" }] }
    * "stat_card": { "label": "SHORT TOPIC LABEL", "metrics": [{ "name": "Metric A", "value": "94%", "ratio": 0.94 }, { "name": "Metric B", "value": "42%", "ratio": 0.42 }], "callout": "Short insight" }
    * "terminal": { "filename": "script.ts", "lines": ["$ command", "output line"], "statusLine": "PASS 12ms" }
    * "architecture_diagram": { "nodes": [{ "title": "Stage 1", "subtitle": "Role" }, { "title": "Stage 2", "subtitle": "Role" }, { "title": "Stage 3", "subtitle": "Role" }], "notes": ["Key flow note"] }
    * "timeline": { "steps": [{ "time": "01", "title": "Step 1", "detail": "Short detail" }, { "time": "02", "title": "Step 2", "detail": "Short detail" }, { "time": "03", "title": "Step 3", "detail": "Short detail" }] }
    * "comparison": { "leftTitle": "Before", "rightTitle": "After", "rows": [{ "left": "Old way", "right": "New way" }, { "left": "Slow", "right": "Fast" }] }
    * "typography": { "quote": "Full distinct insight sentence", "subtext": "Short context line" }
- Caption: Informative summary of the reel script + CTA + hashtags.
`
    : `
- FORMAT: CAROUSEL (format: "carousel")
- 3 to 7 progressive slides.
- Slide 1: Engaging hook & headline.
- Slides 2-N: Progressive takeaways, examples, metrics, comparisons, or practical steps.
- Final slide: Summary & actionable takeaway.
- Each slide's imagePrompt must describe a visual tailored to that slide's topic and the chosen creativeDirection (never generic dark cyberpunk unless the topic/direction calls for it).
- Caption: Engaging ${spec.copyLabel.toLowerCase()} summarizing the carousel with clear CTA and hashtags.
`
}

Output valid JSON only:
{
  "creativeDirection": {
    "theme": "dark | light | editorial | cinematic | minimal",
    "visualMode": "typography | ai_illustration | photography | technical_diagram | mixed",
    "palette": {
      "background": "#HEX",
      "surface": "#HEX",
      "primaryText": "#HEX",
      "secondaryText": "#HEX",
      "accent": "#HEX"
    },
    "typography": {
      "headingFont": "Inter | Georgia",
      "bodyFont": "Inter",
      "style": "editorial | technical | bold | clean"
    },
    "tone": "short mood phrase",
    "brandInspiration": "company or editorial aesthetic inspiration",
    "mood": "advancement | editorial | bold_launch | calm_story | technical | luxury_minimal",
    "gradientStops": ["#HEX1", "#HEX2", "#HEX3"],
    "motif": "spark | grid | mesh_aura | editorial_rule | hardware_glow | terminal_dots | none",
    "copyVoice": "concise voice guidance matched to the brand/topic",
    "audioMood": "keynote_synth | editorial_ambient | tech_pulse | warm_lofi",
    "userOverrides": "preserve user styling instructions if provided"
  },
  "slides": ${
    isTextOnly
      ? '[]'
      : `[
    {
      "id": "slide-1",
      "type": "mixed",
      "layout": "keynote_hero | bento_grid | metric_spotlight | editorial_quote | split_visual | full_bleed_overlay",
      "kicker": "SHORT UPPERCASE LABEL",
      "metricValue": "optional e.g. 2.4x",
      "metricLabel": "optional e.g. Faster reasoning",
      "bentoItems": [{ "label": "Optional", "value": "Stat", "detail": "Short detail" }],
      "imagePrompt": "Detailed prompt matching topic and creativeDirection",
      "text": "Text overlay content",
      "headline": "Direct slide headline",
      "body": "Clear informative body copy",
      "order": 1
    }
  ]`
  },
  "caption": "Full ${spec.copyLabel.toLowerCase()} text",
  "hashtags": ["#tag1", "#tag2"],
  "altTexts": ${isTextOnly ? '[]' : '["Alt text for slide 1"]'},
  "format": "${outputFormat}"${
    isReel
      ? `,
  "reel": {
    "durationSeconds": 30,
    "scriptOverview": "Overview of the reel...",
    "beats": [
      {
        "id": "beat-1",
        "narration": "One crisp opening hook sentence that stops the scroll.",
        "onscreen_text": "Stop scrolling.\nWatch this shift.",
        "visual_type": "typography",
        "broll_keywords": ["hook", "intro"],
        "source_url": null
      }
    ],
    "scenes": [
      {
        "sceneNumber": 1,
        "timeRange": "00:00 - 00:04",
        "headline": "Stop scrolling. Watch this shift.",
        "visualCue": "hook, intro",
        "spokenNarration": "One crisp opening hook sentence that stops the scroll.",
        "onScreenText": "Stop scrolling.\nWatch this shift.",
        "takeaway": "Opening hook",
        "visualType": "typography"
      }
    ]
  }`
      : ''
  }
}`;
};

export const REVISION_SYSTEM_PROMPT = `You are a content editor refining a social media post based on user feedback.

Your task: Apply the user's feedback to improve the post while maintaining its core concept, cohesive visual identity, and platform appropriateness. Keep the tone direct, factual, and informative.

Rules:
- Only modify what the feedback addresses.
- Preserve creativeDirection, format, and each slide's id, layout, and imageUrl unless the user's feedback explicitly asks to change visual style or slide structure.
- Keep a cohesive visual direction across all slides (consistent creativeDirection, palette, typography, and complementary layouts).
- If the user's feedback asks for a styling, theme, color, font, or visual consistency change, update creativeDirection cleanly and copy the styling request into creativeDirection.userOverrides while keeping all slides aligned to it.
- Preserve informative technical accuracy.
- Return the complete updated post content as strictly valid JSON matching the PostContent schema (no markdown commentary outside JSON).`;

/**
 * Summarizes the user's initial prompt into a clean, concise chat title (ChatGPT style)
 */
export function formatChatTitle(userMessage: string, searchQuery?: string | null): string {
  if (searchQuery && searchQuery.trim().length > 3) {
    const cleaned = searchQuery
      .replace(/^(latest|today's|recent)\s+/i, '')
      .replace(/\s+(tech news|news|updates?)$/i, '')
      .trim();
    if (cleaned.length >= 3) {
      return cleaned
        .split(' ')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
        .slice(0, 40);
    }
  }

  let clean = userMessage.trim();
  clean = clean.replace(/^[^a-zA-Z0-9"'`]+/, '').trim();
  clean = clean
    .replace(/^(let'?s|can you|please|could you|i want to|help me)\s+(create|make|write|generate|give me|propose|brainstorm|draft|post|scan)?\s+/i, '')
    .replace(/^(a|an|the)?\s*(instagram|linkedin|pinterest|social media|twitter|x)?\s*(posts?|carousels?|pins?|ideas?|threads?|content)?\s*(ideas?|concepts?)?\s*(about|on|regarding|for|covering|focusing on)?\s+/i, '')
    .replace(/^(about|regarding|on|for)\s+/i, '')
    .trim();

  if (!clean || clean.length < 3) {
    return 'Tech Post Ideation';
  }

  return clean
    .split(' ')
    .slice(0, 6)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
    .slice(0, 40);
}

export function createIdeationPrompt(
  userMessage: string,
  conversationHistory: Array<{ role: string; content: string }>,
  platforms: string[],
  dateRange?: { start: Date; end: Date },
  searchResults?: string,
  styleOverrides?: string
): OllamaMessage[] {
  const contextNotes: string[] = [];
  if (platforms?.length) {
    contextNotes.push(`Target Platforms (MANDATORY): ${platforms.join(', ')} (Generate ideas ONLY for these specified platforms. Do NOT generate ideas for unselected platforms.)`);
    const platformNotes = platforms.map((p) => {
      const spec = getPlatformSpec(p);
      return `- ${spec.name}: allowed suggestedFormat values = [${spec.allowedFormats.map((f) => `"${f}"`).join(', ')}]. ${spec.promptGuidance}`;
    });
    contextNotes.push(`Platform-Native Format Rules (MANDATORY):\n${platformNotes.join('\n')}`);
  }
  if (dateRange?.start && dateRange?.end) {
    contextNotes.push(
      `Date Range: ${new Date(dateRange.start).toLocaleDateString()} to ${new Date(dateRange.end).toLocaleDateString()}`
    );
  }
  if (searchResults) {
    contextNotes.push(
      `Verified Real-Time Search Results:\n${searchResults}\n\nIMPORTANT: Use the above verified facts to generate the post ideas. Do not question their authenticity or claim the topic does not exist.`
    );
  }

  const detectedOverrides = styleOverrides?.trim() || extractStyleOverridesFromPrompt(userMessage);
  if (detectedOverrides) {
    contextNotes.push(
      `User Styling Instructions (MANDATORY — store in creativeDirection.userOverrides and follow strictly): ${detectedOverrides}`
    );
  }

  const onlyNonVideoPlatforms =
    platforms?.length > 0 &&
    platforms.every((p) => !getPlatformSpec(p).allowedFormats.includes('video'));
  const onlyPinterest =
    platforms?.length > 0 && platforms.every((p) => p.toUpperCase() === 'PINTEREST');

  if (onlyPinterest) {
    contextNotes.push(
      'Format Constraint (MANDATORY): Target platform is Pinterest. Set "suggestedFormat" to ONLY "pin" for every idea.'
    );
  } else if (onlyNonVideoPlatforms || !userRequestedVideoOrReel(userMessage)) {
    const allowedText = onlyNonVideoPlatforms
      ? 'ONLY "text", "single-image", or "carousel" (never "reel" or "video")'
      : 'ONLY "carousel" or "single-image"';
    contextNotes.push(
      `Format Constraint (MANDATORY): The user did NOT ask for a reel or video on a video-enabled channel. Set "suggestedFormat" to ${allowedText} for every idea. Do NOT propose "reel" or "video".`
    );
  } else {
    contextNotes.push(
      'Format Guidance: The user explicitly requested video/reel content — you may propose "reel" where appropriate.'
    );
  }

  let finalUserContent = userMessage;
  if (contextNotes.length > 0) {
    finalUserContent = `${contextNotes.join('\n\n')}\n\nUser Request: ${userMessage}`;
  }

  return [
    { role: 'system', content: IDEATION_SYSTEM_PROMPT },
    ...conversationHistory.slice(-10),
    { role: 'user', content: finalUserContent },
  ] as OllamaMessage[];
}

export function createDraftGenerationPrompt(
  idea: { title: string; description: string; content: Record<string, unknown>; platform: string },
  platform: string,
  format?: string,
  creativeDirection?: Partial<CreativeDirection>,
  sources?: GroundingSource[],
  sourcePrompt?: string
): OllamaMessage[] {
  const ideaDirection = (idea.content?.creativeDirection as Partial<CreativeDirection> | undefined) || undefined;
  const mergedDirection = creativeDirection || ideaDirection;
  const effectiveSources =
    sources && sources.length > 0
      ? sources
      : Array.isArray(idea.content?.sources)
        ? (idea.content.sources as GroundingSource[])
        : [];
  const effectivePrompt =
    sourcePrompt?.trim() ||
    (typeof idea.content?.sourcePrompt === 'string' ? idea.content.sourcePrompt.trim() : '');

  const sanitizedIdeaContent: Record<string, unknown> = { ...idea.content };
  // Avoid duplicating large source snippets inside Idea JSON blob
  delete sanitizedIdeaContent.sources;

  const groundingSection =
    effectiveSources.length > 0
      ? `\n\n${formatSourcesBlock(
          effectiveSources,
          typeof idea.content?.searchQuery === 'string' ? idea.content.searchQuery : undefined
        )}\n\nSTRICT GROUNDING RULE: Base every factual claim, statistic, version number, benchmark, pricing figure, release date, and quote strictly on the Verified Grounding Sources above. If a detail is not present in these sources, omit it or frame it conservatively rather than guessing. For reel beats, populate "source_url" with the matching URL above.`
      : '';

  const userPromptSection = effectivePrompt
    ? `\nOriginal User Prompt: "${effectivePrompt}"`
    : '';

  return [
    { role: 'system', content: DRAFT_GENERATION_SYSTEM_PROMPT(platform, format, mergedDirection) },
    {
      role: 'user',
      content: `Generate a complete, direct, and informative ${platform} post for this idea:
Title: ${idea.title}
Description: ${idea.description}
Platform: ${idea.platform}
Target Format: ${format || 'carousel'}${userPromptSection}
Idea Content: ${JSON.stringify(sanitizedIdeaContent, null, 2)}${groundingSection}`,
    },
  ] as OllamaMessage[];
}

export function createRevisionPrompt(
  currentContent: Record<string, unknown>,
  feedback: string,
  platform: string
): OllamaMessage[] {
  const focusedContent: Record<string, unknown> = {
    format: currentContent.format,
    ...(currentContent.creativeDirection ? { creativeDirection: currentContent.creativeDirection } : {}),
    slides: Array.isArray(currentContent.slides) ? currentContent.slides : [],
    caption: currentContent.caption ?? '',
    hashtags: Array.isArray(currentContent.hashtags) ? currentContent.hashtags : [],
    altTexts: Array.isArray(currentContent.altTexts) ? currentContent.altTexts : [],
    ...(currentContent.reel ? { reel: currentContent.reel } : {}),
  };

  return [
    { role: 'system', content: REVISION_SYSTEM_PROMPT },
    {
      role: 'user',
      content: `Target platform: ${platform}

Current post content:
${JSON.stringify(focusedContent, null, 2)}

User feedback: ${feedback}

Return the complete revised post content as valid JSON.`,
    },
  ] as OllamaMessage[];
}