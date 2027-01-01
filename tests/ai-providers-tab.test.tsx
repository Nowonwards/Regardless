import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AiProvidersTab } from '@/components/settings/AiProvidersTab';

describe('AiProvidersTab', () => {
  beforeEach(() => {
    global.fetch = jest.fn().mockImplementation((url) => {
      if (url === '/api/settings/ai') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              config: {
                gemini: {
                  connected: false,
                  hasKey: false,
                  apiKeyMasked: null,
                  model: 'gemini-3.8-flash',
                  textModel: 'gemini-3.8-flash',
                  draftModel: 'gemini-3.8-flash',
                  imageModel: 'gemini-nano-banana-2.1',
                },
                ollama: {
                  connected: true,
                  hasKey: true,
                  apiKeyMasked: 'olla••••••••1234',
                  baseUrl: 'https://api.ollama.com',
                  model: 'gemma4:31b',
                },
                higgsfield: {
                  connected: true,
                  hasKey: true,
                  apiKeyMasked: 'higg••••••••5678',
                  model: 'bytedance/seedance-2.5/text-to-video',
                },
                composio: {
                  connected: false,
                  hasKey: false,
                  apiKeyMasked: null,
                  model: 'gemini-2.5-flash',
                },
                routing: {
                  reelProvider: 'higgsfield',
                  slideProvider: 'composio_gemini',
                  textProvider: 'ollama',
                },
              },
            }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    }) as any;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders the AI provider connection cards and routing matrix', async () => {
    // Arrange & Act
    render(<AiProvidersTab />);

    // Assert
    await waitFor(() => {
      expect(screen.getByText('AI providers')).toBeInTheDocument();
      expect(screen.getAllByText('Google Gemini (Direct)').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Ollama Cloud').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Higgsfield AI').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Composio (Gemini and Veo)')).toBeInTheDocument();
      expect(screen.getByText('Task routing')).toBeInTheDocument();
      expect(screen.getByText('Reels and video engine')).toBeInTheDocument();
      expect(screen.getByText('Images for carousel slides')).toBeInTheDocument();
      expect(screen.getByText('Text, post copy and ideation chat')).toBeInTheDocument();
      expect(screen.getByText('2 of 4 connected')).toBeInTheDocument();

      // Key instructions guide
      expect(screen.getByText('How to get your key')).toBeInTheDocument();
    });
  });

  it('calls DELETE /api/settings/ai?provider=... when Disconnect is clicked', async () => {
    // Arrange
    const { fireEvent } = await import('@testing-library/react');
    render(<AiProvidersTab />);

    await waitFor(() => {
      expect(screen.getAllByText('Disconnect').length).toBeGreaterThanOrEqual(1);
    });

    // Act
    const disconnectButtons = screen.getAllByText('Disconnect');
    fireEvent.click(disconnectButtons[0]);

    // Assert
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/settings/ai?provider=ollama', {
        method: 'DELETE',
      });
    });
  });

  it('fetches dynamic Gemini models and populates Chat, Drafting, and Slides selects when connected', async () => {
    global.fetch = jest.fn().mockImplementation((url) => {
      if (url === '/api/settings/ai') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              config: {
                gemini: {
                  connected: true,
                  hasKey: true,
                  apiKeyMasked: 'AIza••••••••9999',
                  model: 'gemini-3.5-flash-lite',
                  textModel: 'gemini-3.5-flash-lite',
                  draftModel: 'gemini-3.5-flash-lite',
                  imageModel: 'gemini-nano-banana-2.1',
                },
                ollama: { connected: false, hasKey: false, apiKeyMasked: null },
                higgsfield: { connected: false, hasKey: false, apiKeyMasked: null },
                composio: { connected: false, hasKey: false, apiKeyMasked: null },
                routing: {
                  reelProvider: 'local_motion',
                  slideProvider: 'gemini',
                  textProvider: 'gemini',
                },
              },
            }),
        });
      }
      if (url === '/api/settings/ai/gemini/models') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              success: true,
              cached: false,
              textModels: [
                { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite Live' },
                { value: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash Live' },
              ],
              imageModels: [
                { value: 'gemini-nano-banana-2.1', label: 'Nano Banana 2.1 Live' },
              ],
            }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    }) as any;

    render(<AiProvidersTab />);

    const chatSelectTrigger = await screen.findByLabelText('Chat & ideation model');
    expect(chatSelectTrigger).toBeInTheDocument();
    expect(screen.getByLabelText('Drafting & copy model')).toBeInTheDocument();
    expect(screen.getByLabelText('Slides & image model')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getAllByText('Gemini 3.5 Flash-Lite Live').length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByText('gemini-3.5-flash-lite').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText('Nano Banana 2.1 Live')).toBeInTheDocument();
    });

    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = jest.fn();
    }
    fireEvent.keyDown(chatSelectTrigger, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('Gemini 3.6 Flash Live')).toBeInTheDocument();
      expect(screen.getByText('gemini-3.6-flash')).toBeInTheDocument();
      expect(screen.getByText('Gemini 2.5 Flash-Lite')).toBeInTheDocument();
      expect(screen.getByText('gemini-2.5-flash-lite')).toBeInTheDocument();
    });
  });
});
