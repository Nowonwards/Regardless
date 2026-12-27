import {
  createDraftGenerationPrompt,
  createIdeationPrompt,
  formatChatTitle,
  IDEATION_SYSTEM_PROMPT,
  userRequestedVideoOrReel,
} from '@/lib/agents/prompts';

describe('Ideation Prompts & Search Grounding', () => {
  it('creates ideation prompt with mandatory search grounding and target platforms', () => {
    // Arrange
    const userMessage = "let's create instagram posts ideas on gemini 4 argon";
    const history = [{ role: 'assistant', content: 'What would you like to post about?' }];
    const platforms = ['INSTAGRAM'];
    const fakeSearchResults =
      '### Verified Tech News / Live Search Results (Query: "gemini 4 argon")\n' +
      'Summary: Gemini 4 Argon is now available in GitHub Copilot and Google Antigravity.';

    // Act
    const prompt = createIdeationPrompt(
      userMessage,
      history,
      platforms,
      undefined,
      fakeSearchResults
    );

    // Assert
    expect(prompt.length).toBeGreaterThanOrEqual(3);
    expect(prompt[0].role).toBe('system');
    expect(prompt[0].content).toContain('REAL-TIME SEARCH GROUND TRUTH (CRITICAL)');
    expect(prompt[0].content).toContain(
      'NEVER claim, hypothesize, or hallucinate that "there is no tech news circulating"'
    );

    const lastMessage = prompt[prompt.length - 1];
    expect(lastMessage.role).toBe('user');
    expect(lastMessage.content).toContain('Target Platforms (MANDATORY): INSTAGRAM');
    expect(lastMessage.content).toContain('Verified Real-Time Search Results');
    expect(lastMessage.content).toContain('Gemini 4 Argon is now available in GitHub Copilot');
    expect(lastMessage.content).toContain('Do not question their authenticity or claim the topic does not exist.');
    expect(lastMessage.content).toContain(`User Request: ${userMessage}`);
  });

  it('formats clean chat titles from user prompt and search query', () => {
    // Arrange & Act
    const titleFromSearch = formatChatTitle('give me ideas', 'gemini 4 argon news');
    const titleFromMessage = formatChatTitle("let's create instagram posts ideas on gemini 4 argon");

    // Assert
    expect(titleFromSearch).toBe('Gemini 4 Argon');
    expect(titleFromMessage).toBe('Gemini 4 Argon');
  });

  it('contains strict JSON block requirements in system prompt', () => {
    // Assert
    expect(IDEATION_SYSTEM_PROMPT).toContain('MANDATORY STRUCTURED IDEAS');
    expect(IDEATION_SYSTEM_PROMPT).toContain('```json');
    expect(IDEATION_SYSTEM_PROMPT).toContain(
      'ONLY propose when the user explicitly asks for a reel, video, short, or animation'
    );
  });

  it('detects explicit video/reel requests and constrains ideation formats accordingly', () => {
    // Arrange
    const normalPrompt = 'create post ideas comparing Gemini 4 Neon and Claude Opus 5.5';
    const reelPrompt = 'give me 3 Instagram reel video ideas for Gemini 4 Neon';

    // Act
    const normalMessages = createIdeationPrompt(normalPrompt, [], ['INSTAGRAM']);
    const reelMessages = createIdeationPrompt(reelPrompt, [], ['INSTAGRAM']);

    // Assert
    expect(userRequestedVideoOrReel(normalPrompt)).toBe(false);
    expect(userRequestedVideoOrReel(reelPrompt)).toBe(true);
    expect(normalMessages[normalMessages.length - 1].content).toContain(
      'Format Constraint (MANDATORY)'
    );
    expect(reelMessages[reelMessages.length - 1].content).toContain('Format Guidance');
    expect(reelMessages[reelMessages.length - 1].content).not.toContain(
      'Format Constraint (MANDATORY)'
    );
  });

  it('injects platform-native format rules for LinkedIn and Pinterest ideation', () => {
    const liPrompt = createIdeationPrompt('API scaling lessons', [], ['LINKEDIN']);
    const pinPrompt = createIdeationPrompt('SQL indexing cheat sheet', [], ['PINTEREST']);

    expect(liPrompt[liPrompt.length - 1].content).toContain('Platform-Native Format Rules (MANDATORY)');
    expect(liPrompt[liPrompt.length - 1].content).toContain('never "reel" or "video"');
    expect(pinPrompt[pinPrompt.length - 1].content).toContain('Set "suggestedFormat" to ONLY "pin"');
  });

  it('injects verified Tavily sources and original prompt into draft generation prompt', () => {
    const draftPrompt = createDraftGenerationPrompt(
      {
        title: 'Release Breakdown',
        description: 'Key metrics from the release',
        platform: 'LINKEDIN',
        content: {
          hook: 'What actually changed',
          sources: [
            {
              title: 'Official Docs',
              url: 'https://example.com/docs',
              content: 'Throughput increased by 2.4x in benchmarks.',
              publishedDate: '2026-12-10',
            },
          ],
          sourcePrompt: 'Write a LinkedIn post on the new release benchmarks',
        },
      },
      'LINKEDIN',
      'text'
    );

    expect(draftPrompt[0].content).toContain('FORMAT: TEXT-ONLY POST');
    expect(draftPrompt[0].content).toContain('slides array MUST be empty');
    expect(draftPrompt[1].content).toContain('Verified Grounding Sources');
    expect(draftPrompt[1].content).toContain('Throughput increased by 2.4x');
    expect(draftPrompt[1].content).toContain('https://example.com/docs');
    expect(draftPrompt[1].content).toContain('Original User Prompt: "Write a LinkedIn post on the new release benchmarks"');
  });
});
