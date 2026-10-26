import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { generateStreamCompletion, OllamaMessage } from '@/lib/ollama';
import { getResolvedAiCredentials } from '@/lib/ai-config';
import { generateGeminiText } from '@/lib/composio';
import { createIdeationPrompt, formatChatTitle } from '@/lib/agents/prompts';
import {
  executeTavilySearch,
  formatSearchResultsForPrompt,
  determineSearchQueryWithLLM,
  buildTechNewsSearchQuery,
} from '@/lib/agents/tools/tavily-search';
import { Platform } from '@/types';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { message, sessionId, platforms, dateRange, searchNews } = body;

    if (!message) {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 });
    }

    const aiCreds = await getResolvedAiCredentials(user.id);
    if (!aiCreds.ollamaApiKey && !aiCreds.composioApiKey) {
      const noProviderMsg =
        'No AI provider is connected to your account. ' +
        'Please visit Settings > AI Providers to connect your Ollama Cloud or Composio API key ' +
        'so generation runs using your own account limits.';
      return NextResponse.json(
        {
          error: noProviderMsg,
          code: 'NO_AI_PROVIDER',
          message: noProviderMsg,
          actionUrl: '/settings?tab=ai',
          actionLabel: 'Connect AI Provider',
        },
        { status: 400 }
      );
    }

    const targetPlatforms: Platform[] = platforms?.length ? platforms : ['INSTAGRAM'];
    const calculatedTitle = formatChatTitle(message);

    // Lazy session creation: only create session when user actually communicates!
    let session =
      sessionId && sessionId !== 'new'
        ? await prisma.chatSession.findUnique({
            where: { id: sessionId },
            include: { messages: { orderBy: { createdAt: 'asc' } } },
          })
        : null;

    if (!session) {
      session = await prisma.chatSession.create({
        data: {
          userId: user.id,
          title: calculatedTitle,
          dateRangeStart: dateRange?.start ? new Date(dateRange.start) : null,
          dateRangeEnd: dateRange?.end ? new Date(dateRange.end) : null,
        },
        include: { messages: true },
      });
    } else if (!session.title || session.title.startsWith('Session ')) {
      session = await prisma.chatSession.update({
        where: { id: session.id },
        data: { title: calculatedTitle },
        include: { messages: { orderBy: { createdAt: 'asc' } } },
      });
    }

    const conversationHistory: OllamaMessage[] = (session.messages || []).map((m) => ({
      role: m.role as 'user' | 'assistant' | 'system',
      content: m.content,
    }));

    const encoder = new TextEncoder();
    const abortSignal = request.signal;

    const stream = new ReadableStream({
      async start(controller) {
        let fullContent = '';
        let thinkingStartTime: number | null = null;
        let thinkingEndTime: number | null = null;

        const sendEvent = (data: Record<string, unknown>) => {
          if (abortSignal.aborted) return;
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
          } catch {
            // Stream closed
          }
        };

        try {
          // Emit session info immediately
          sendEvent({
            type: 'session_info',
            sessionId: session!.id,
            title: session!.title,
          });

          // Perform live search for tech news for the ideation query if enabled
          let searchResultsText: string | undefined = undefined;
          let searchResultData: any = null;
          let searchQueryUsed: string | null = null;

          if (process.env.TAVILY_API_KEY && searchNews !== false) {
            sendEvent({
              type: 'step',
              id: 'search',
              label: 'Analyzing search need',
              status: 'running',
              detail: 'Evaluating query for live tech news',
            });

            try {
              const searchDecision = await determineSearchQueryWithLLM(message, user.id);
              if (searchDecision.needed && searchDecision.query) {
                searchQueryUsed = searchDecision.query;

                sendEvent({
                  type: 'step',
                  id: 'search',
                  label: 'Searching live tech news',
                  status: 'running',
                  detail: `Query: "${searchDecision.query}"`,
                });

                let searchResult = await executeTavilySearch(searchDecision.query, {
                  sessionId: session!.id,
                  topic: 'news',
                  maxResults: 5,
                });

                if (!searchResult.results || searchResult.results.length === 0) {
                  searchResult = await executeTavilySearch(searchDecision.query, {
                    sessionId: session!.id,
                    topic: 'general',
                    maxResults: 5,
                  });
                }

                if (!searchResult.results || searchResult.results.length === 0) {
                  const fallbackQuery = buildTechNewsSearchQuery(message);
                  if (fallbackQuery !== searchDecision.query) {
                    const fallbackResult = await executeTavilySearch(fallbackQuery, {
                      sessionId: session!.id,
                      topic: 'general',
                      maxResults: 5,
                    });
                    if (fallbackResult.results && fallbackResult.results.length > 0) {
                      searchResult = fallbackResult;
                      searchQueryUsed = fallbackQuery;
                    }
                  }
                }

                if (searchResult.results && searchResult.results.length > 0) {
                  searchResultsText = formatSearchResultsForPrompt(searchResult);
                  searchResultData = searchResult;
                  sendEvent({
                    type: 'step',
                    id: 'search',
                    label: 'Searching live tech news',
                    status: 'done',
                    detail: `Found ${searchResult.results.length} verified sources`,
                  });
                  sendEvent({
                    type: 'search_result',
                    query: searchQueryUsed,
                    sources: searchResult.results,
                    answer: searchResult.answer,
                  });
                } else {
                  sendEvent({
                    type: 'step',
                    id: 'search',
                    label: 'Searching live tech news',
                    status: 'done',
                    detail: 'No external articles found; using model knowledge',
                  });
                }
              } else {
                sendEvent({
                  type: 'step',
                  id: 'search',
                  label: 'Search analysis',
                  status: 'done',
                  detail: 'Using conversation context',
                });
              }
            } catch (searchError) {
              sendEvent({
                type: 'step',
                id: 'search',
                label: 'Live news search',
                status: 'done',
                detail: 'Search skipped; using model knowledge',
              });
            }
          }

          if (abortSignal.aborted) {
            controller.close();
            return;
          }

          // Step: Drafting & ideas generation
          sendEvent({
            type: 'step',
            id: 'draft',
            label: 'Generating post ideas & angles',
            status: 'running',
            detail: searchResultData ? 'Synthesizing verified news' : 'Formulating creative hooks',
          });

          const prompt = createIdeationPrompt(
            message,
            conversationHistory,
            targetPlatforms,
            dateRange,
            searchResultsText
          );

          const systemMsg = prompt.find((p) => p.role === 'system')?.content;
          const userMsgWithContext = prompt[prompt.length - 1]?.content || message;

          const fullPromptForGemini =
            conversationHistory.length > 0
              ? `Previous conversation history:\n${conversationHistory
                  .slice(-6)
                  .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
                  .join('\n\n')}\n\n---\n\n${userMsgWithContext}`
              : userMsgWithContext;

          const onThinkingCallback = (delta: string) => {
            if (!delta) return;
            const now = Date.now();
            if (thinkingStartTime === null) thinkingStartTime = now;
            thinkingEndTime = now;
            sendEvent({ type: 'thinking', delta });
          };

          const onChunkCallback = (chunk: string) => {
            if (!chunk) return;
            fullContent += chunk;
            sendEvent({ type: 'text', delta: chunk, chunk });
          };

          if (aiCreds.routing.textProvider === 'composio_gemini') {
            try {
              const geminiText = await generateGeminiText(fullPromptForGemini, systemMsg, user.id);
              if (geminiText) {
                fullContent = geminiText;
                sendEvent({ type: 'text', delta: geminiText, chunk: geminiText });
              } else {
                throw new Error('Empty response from Gemini');
              }
            } catch (geminiErr) {
              await generateStreamCompletion(
                prompt,
                {
                  apiKey: aiCreds.ollamaApiKey || undefined,
                  host: aiCreds.ollamaBaseUrl,
                  model: aiCreds.ollamaModel,
                  temperature: 0.8,
                  think: true,
                  signal: abortSignal,
                },
                onChunkCallback,
                onThinkingCallback
              );
            }
          } else {
            try {
              await generateStreamCompletion(
                prompt,
                {
                  apiKey: aiCreds.ollamaApiKey || undefined,
                  host: aiCreds.ollamaBaseUrl,
                  model: aiCreds.ollamaModel,
                  temperature: 0.8,
                  think: true,
                  signal: abortSignal,
                },
                onChunkCallback,
                onThinkingCallback
              );
            } catch (ollamaErr) {
              const geminiText = await generateGeminiText(fullPromptForGemini, systemMsg, user.id);
              if (geminiText) {
                fullContent = geminiText;
                sendEvent({ type: 'text', delta: geminiText, chunk: geminiText });
              } else {
                throw ollamaErr;
              }
            }
          }

          if (abortSignal.aborted) {
            controller.close();
            return;
          }

          sendEvent({
            type: 'step',
            id: 'draft',
            label: 'Generating post ideas & angles',
            status: 'done',
            detail: 'Complete',
          });

          const thinkingMs =
            thinkingStartTime !== null && thinkingEndTime !== null
              ? Math.max(0, thinkingEndTime - thinkingStartTime)
              : 0;

          // Strip reasoning from persisted content before database save
          let cleanContent = fullContent;
          cleanContent = cleanContent.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

          await prisma.chatMessage.create({
            data: {
              sessionId: session!.id,
              role: 'user',
              content: message,
            },
          });

          await prisma.chatMessage.create({
            data: {
              sessionId: session!.id,
              role: 'assistant',
              content: cleanContent,
              metadata: searchResultData
                ? {
                    searchQuery: searchQueryUsed,
                    searchSources: searchResultData.results,
                    searchAnswer: searchResultData.answer,
                  }
                : undefined,
            },
          });

          sendEvent({
            type: 'done',
            done: true,
            thinkingMs,
            sessionId: session!.id,
            title: session!.title,
            sources: searchResultData?.results,
          });

          controller.close();
        } catch (error) {
          if (abortSignal.aborted) {
            try {
              controller.close();
            } catch {}
            return;
          }

          const rawMsg = error instanceof Error ? error.message : 'Generation failed';
          const isAuthError =
            rawMsg.includes('401') ||
            rawMsg.includes('801') ||
            rawMsg.toLowerCase().includes('invalid api key') ||
            rawMsg.toLowerCase().includes('unauthorized') ||
            rawMsg.toLowerCase().includes('authenticationerror');

          const userFriendlyMessage = isAuthError
            ? 'Your AI provider API key is invalid or unauthorized (401). Please check and update your API key in Settings > AI Providers.'
            : rawMsg;

          sendEvent({
            type: 'error',
            code: isAuthError ? 'PROVIDER_AUTH_ERROR' : 'GENERATION_ERROR',
            message: userFriendlyMessage,
            error: userFriendlyMessage,
            actionUrl: '/settings?tab=ai',
            actionLabel: isAuthError ? 'Fix AI Provider Key' : 'Check AI Settings',
          });

          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch (error) {
    console.error('Chat API error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}