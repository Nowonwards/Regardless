import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { AiProvidersTab } from '@/components/settings/AiProvidersTab';

describe('AiProvidersTab', () => {
  beforeEach(() => {
    global.fetch = jest.fn().mockImplementation((url) => {
      if (url === '/api/settings/ai' || String(url).startsWith('/api/settings/ai')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              config: {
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
      return Promise.resolve({ json: () => Promise.resolve({}) });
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
      expect(screen.getAllByText('Ollama Cloud').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Higgsfield AI').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Composio (Gemini and Veo)')).toBeInTheDocument();
      expect(screen.getByText('Task routing')).toBeInTheDocument();
      expect(screen.getByText('Reels and video engine')).toBeInTheDocument();
      expect(screen.getByText('Images for carousel slides')).toBeInTheDocument();
      expect(screen.getByText('Text, post copy and ideation chat')).toBeInTheDocument();
      expect(screen.getByText('2 of 3 connected')).toBeInTheDocument();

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
});
