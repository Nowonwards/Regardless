'use client';

import React from 'react';
import {
  Cpu,
  Sparkles,
  Layers,
  ChevronDown,
  Check,
  RefreshCw,
  Save,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { StatusTag } from './StatusTag';
import { KeyField } from './KeyField';
import { cn } from '@/lib/utils';

export interface ProviderRowProps {
  id: 'ollama' | 'higgsfield' | 'composio';
  name: string;
  desc: string;
  tags: string[];
  connected: boolean;
  isOpen: boolean;
  onToggle: () => void;
  maskedKey?: string | null;
  keyInput: string;
  onKeyInputChange: (val: string) => void;
  keyPlaceholder: string;
  keyLabel: string;
  docsUrl: string;
  docsUrlLabel: string;
  steps: string[];
  // Ollama specific
  baseUrl?: string;
  onBaseUrlChange?: (val: string) => void;
  model?: string;
  onModelChange?: (val: string) => void;
  modelOptions?: { value: string; label: string }[];
  // Actions
  onTest: () => void;
  testing: boolean;
  testResult: { success: boolean; message: string } | null;
  onSaveKey: () => void;
  savingKey: boolean;
  onDisconnect: () => void;
  disconnecting: boolean;
  // Composio OAuth
  onComposioOAuth?: () => void;
}

const PROVIDER_ICONS = {
  ollama: Cpu,
  higgsfield: Sparkles,
  composio: Layers,
};

export function ProviderRow({
  id,
  name,
  desc,
  tags,
  connected,
  isOpen,
  onToggle,
  maskedKey,
  keyInput,
  onKeyInputChange,
  keyPlaceholder,
  keyLabel,
  docsUrl,
  docsUrlLabel,
  steps,
  baseUrl,
  onBaseUrlChange,
  model,
  onModelChange,
  modelOptions = [],
  onTest,
  testing,
  testResult,
  onSaveKey,
  savingKey,
  onDisconnect,
  disconnecting,
  onComposioOAuth,
}: ProviderRowProps) {
  const IconComponent = PROVIDER_ICONS[id];

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onToggle();
    }
  };

  return (
    <section
      id={`provider-row-${id}`}
      className={cn(
        'border-2 border-border bg-card mb-4 transition-shadow duration-100',
        isOpen ? 'shadow-[6px_6px_0_0_var(--border)]' : 'shadow-none'
      )}
    >
      {/* Closed header toggle */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        aria-controls={`provider-body-${id}`}
        onClick={onToggle}
        onKeyDown={handleKeyDown}
        className="grid grid-cols-[44px_minmax(0,1fr)_auto_auto] gap-4 items-center p-3.5 sm:p-4 cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
      >
        <div className="w-11 h-11 border-2 border-border bg-background grid place-items-center shrink-0">
          <IconComponent className="h-5 w-5 text-foreground" strokeWidth={2} />
        </div>

        <div className="min-w-0">
          <h3 className="text-lg font-extrabold tracking-tight font-sans text-foreground leading-snug">
            {name}
          </h3>
          <p className="text-sm text-[var(--dim)] leading-snug truncate mt-0.5 font-sans">
            {desc}
          </p>
          <div className="flex gap-1.5 flex-wrap mt-2">
            {tags.map((t) => (
              <span
                key={t}
                className="inline-block font-mono text-[11px] font-medium px-[7px] py-[1px] border-2 border-border bg-card whitespace-nowrap text-foreground"
              >
                {t}
              </span>
            ))}
          </div>
        </div>

        <div className="shrink-0">
          {connected ? (
            <StatusTag label="Connected" variant="on" />
          ) : (
            <StatusTag label="Not connected" variant="off" />
          )}
        </div>

        <div className="shrink-0 text-foreground">
          <ChevronDown
            className={cn(
              'h-5 w-5 transition-transform duration-100',
              isOpen ? 'rotate-180' : 'rotate-0'
            )}
          />
        </div>
      </div>

      {/* Open body */}
      {isOpen && (
        <div
          id={`provider-body-${id}`}
          className="grid grid-cols-1 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-6 p-4 sm:p-5 border-t-2 border-border"
        >
          {/* Left Column: Key configuration and actions */}
          <div>
            {connected && maskedKey && (
              <div className="border-2 border-[var(--ok)] bg-background p-2.5 sm:p-3 flex items-center gap-3 mb-4">
                <span className="text-[var(--ok)]">
                  <Check className="h-5 w-5 stroke-[2.5]" />
                </span>
                <div>
                  <small className="block font-mono text-[11px] font-bold text-[var(--ok)] uppercase tracking-wider">
                    ACTIVE KEY
                  </small>
                  <b className="font-mono text-sm font-bold text-foreground">
                    {maskedKey}
                  </b>
                </div>
              </div>
            )}

            {/* Key input field */}
            <KeyField
              id={`key-${id}`}
              label={keyLabel}
              value={keyInput}
              onChange={onKeyInputChange}
              placeholder={keyPlaceholder}
            />

            {/* Ollama specific inputs */}
            {id === 'ollama' && (
              <div className="mt-3 space-y-3">
                <div>
                  <label
                    htmlFor="ollama-base-url"
                    className="block font-sans font-bold text-[13px] text-foreground mb-1.5"
                  >
                    Base URL
                  </label>
                  <input
                    id="ollama-base-url"
                    type="text"
                    value={baseUrl || 'https://api.ollama.com'}
                    onChange={(e) => onBaseUrlChange && onBaseUrlChange(e.target.value)}
                    className="w-full font-mono text-[15px] leading-normal border-2 border-border bg-background text-foreground px-3 py-2.25 mb-1 focus:outline-none focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                  />
                  <p className="text-[13px] text-[var(--dim)] font-sans">
                    Ollama Cloud API URL. No local server required.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="ollama-cloud-model"
                    className="block font-sans font-bold text-[13px] text-foreground mb-1.5"
                  >
                    Cloud model
                  </label>
                  <select
                    id="ollama-cloud-model"
                    value={model || 'gemma4:31b'}
                    onChange={(e) => onModelChange && onModelChange(e.target.value)}
                    className="w-full font-mono text-[15px] leading-normal border-2 border-border bg-background text-foreground px-3 py-2.25 mb-1 focus:outline-none focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 cursor-pointer"
                  >
                    {modelOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[13px] text-[var(--dim)] font-sans">
                    Default: Google Gemma 4 (31B parameter).
                  </p>
                </div>
              </div>
            )}

            {/* Composio OAuth button */}
            {id === 'composio' && (
              <div className="mt-2 mb-4">
                <a
                  href="https://app.composio.dev/settings"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-sans font-bold text-[13px] px-[11px] py-[5px] border-2 border-border bg-card text-foreground cursor-pointer shadow-[3px_3px_0_0_var(--border)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-[1px_1px_0_0_var(--border)] inline-flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 transition-transform"
                >
                  <span>Connect with Composio OAuth</span>
                  <Check className="h-3.5 w-3.5" />
                </a>
              </div>
            )}

            {/* Actions row: Test, Save, Disconnect, Inline result */}
            <div className="flex gap-3 flex-wrap items-center mt-3 p-[0_4px_4px_0]">
              <button
                type="button"
                onClick={onTest}
                disabled={testing || savingKey || disconnecting}
                className="font-sans font-bold text-sm px-4 py-2 border-2 border-border bg-card text-foreground cursor-pointer shadow-[4px_4px_0_0_var(--border)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0_0_var(--border)] inline-flex items-center gap-2 hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 transition-transform"
              >
                {testing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span>Test connection</span>
              </button>

              <button
                type="button"
                onClick={onSaveKey}
                disabled={testing || savingKey || disconnecting}
                className="font-sans font-bold text-sm px-4 py-2 border-2 border-border bg-primary text-[#0B0B0C] cursor-pointer shadow-[4px_4px_0_0_var(--border)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0_0_var(--border)] inline-flex items-center gap-2 hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 transition-transform"
              >
                {savingKey ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>Save key</span>
              </button>

              {connected && (
                <button
                  type="button"
                  onClick={onDisconnect}
                  disabled={testing || savingKey || disconnecting}
                  className="font-sans font-bold text-sm px-4 py-2 border-2 border-[var(--bad)] bg-card text-[var(--bad)] cursor-pointer shadow-[4px_4px_0_0_var(--bad)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0_0_var(--bad)] inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 transition-transform"
                >
                  {disconnecting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  <span>Disconnect</span>
                </button>
              )}

              {/* Inline result text */}
              {testing ? (
                <span className="font-mono text-xs font-medium text-[var(--dim)] ml-1">
                  Testing...
                </span>
              ) : testResult ? (
                <span
                  className={cn(
                    'font-mono text-xs font-medium ml-1',
                    testResult.success ? 'text-[var(--ok)]' : 'text-[var(--bad)]'
                  )}
                >
                  {testResult.message}
                </span>
              ) : null}
            </div>
          </div>

          {/* Right Column: How to get your key */}
          <div className="border-2 border-border bg-background p-3.5 sm:p-4">
            <h4 className="font-sans text-sm font-bold mb-2 flex justify-between gap-2.5 items-baseline flex-wrap">
              <span className="text-foreground">How to get your key</span>
              <a
                href={docsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary font-mono text-xs overflow-wrap:anywhere break-all hover:underline"
              >
                {docsUrlLabel}
              </a>
            </h4>
            <ol className="list-decimal pl-5 text-sm text-[var(--dim)] space-y-1.5 font-sans">
              {steps.map((s, idx) => (
                <li key={idx} className="leading-relaxed">
                  {s}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
