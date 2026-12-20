'use client';

import { useState, useRef, useCallback, useEffect } from 'react';

export interface PipelineStep {
  id: string;
  label: string;
  status: 'running' | 'done' | 'error';
  detail?: string;
}

export interface StreamState {
  isStreaming: boolean;
  isDone: boolean;
  error: string | null;
  thinking: string;
  steps: PipelineStep[];
  text: string;
  thinkingMs: number;
  startTime: number | null;
  sessionId?: string;
  title?: string;
  sources?: any[];
}

const initialState: StreamState = {
  isStreaming: false,
  isDone: false,
  error: null,
  thinking: '',
  steps: [],
  text: '',
  thinkingMs: 0,
  startTime: null,
};

export function useChatStream() {
  const [state, setState] = useState<StreamState>(initialState);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Batching thinking and text deltas with requestAnimationFrame
  const pendingThinkingRef = useRef('');
  const pendingTextRef = useRef('');
  const rafIdRef = useRef<number | null>(null);

  const flushBatchedDeltas = useCallback(() => {
    if (!pendingThinkingRef.current && !pendingTextRef.current) return;
    const addThinking = pendingThinkingRef.current;
    const addText = pendingTextRef.current;
    pendingThinkingRef.current = '';
    pendingTextRef.current = '';

    setState((prev) => ({
      ...prev,
      thinking: addThinking ? prev.thinking + addThinking : prev.thinking,
      text: addText ? prev.text + addText : prev.text,
    }));
  }, []);

  const scheduleFlush = useCallback(() => {
    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        flushBatchedDeltas();
      });
    }
  }, [flushBatchedDeltas]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  const resetStream = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    pendingThinkingRef.current = '';
    pendingTextRef.current = '';
    setState(initialState);
  }, []);

  const startStream = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    pendingThinkingRef.current = '';
    pendingTextRef.current = '';
    setState({
      ...initialState,
      isStreaming: true,
      startTime: Date.now(),
    });
  }, []);

  const stopStream = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    flushBatchedDeltas();
    setState((prev) => ({
      ...prev,
      isStreaming: false,
      steps: prev.steps.map((s) => (s.status === 'running' ? { ...s, status: 'done', detail: 'Stopped' } : s)),
    }));
  }, [flushBatchedDeltas]);

  const processLine = useCallback(
    (line: string) => {
      if (!line.startsWith('data:')) return;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) return;

      try {
        const data = JSON.parse(jsonStr);
        if (data.type === 'step') {
          setState((prev) => {
            const existingIdx = prev.steps.findIndex((s) => s.id === data.id);
            let nextSteps: PipelineStep[];
            const updatedStep: PipelineStep = {
              id: data.id,
              label: data.label,
              status: data.status,
              detail: data.detail,
            };
            if (existingIdx !== -1) {
              nextSteps = [...prev.steps];
              nextSteps[existingIdx] = updatedStep;
            } else {
              nextSteps = [...prev.steps, updatedStep];
            }
            return { ...prev, steps: nextSteps };
          });
        } else if (data.type === 'thinking') {
          pendingThinkingRef.current += data.delta || '';
          scheduleFlush();
        } else if (data.type === 'text' || data.type === 'chunk' || data.chunk) {
          const delta = data.delta || data.chunk || '';
          pendingTextRef.current += delta;
          scheduleFlush();
        } else if (data.type === 'search_result') {
          setState((prev) => ({
            ...prev,
            sources: data.sources || [],
          }));
        } else if (data.type === 'session_info') {
          setState((prev) => ({
            ...prev,
            sessionId: data.sessionId,
            title: data.title,
          }));
        } else if (data.type === 'done' || data.done) {
          flushBatchedDeltas();
          setState((prev) => ({
            ...prev,
            isStreaming: false,
            isDone: true,
            thinkingMs: data.thinkingMs || prev.thinkingMs,
            sessionId: data.sessionId || prev.sessionId,
            title: data.title || prev.title,
            sources: data.sources || prev.sources,
            steps: prev.steps.map((s) => (s.status === 'running' ? { ...s, status: 'done' } : s)),
          }));
        } else if (data.type === 'error' || data.error) {
          flushBatchedDeltas();
          const errMsg = data.message || data.error || 'Generation failed';
          setState((prev) => ({
            ...prev,
            isStreaming: false,
            error: errMsg,
            steps: prev.steps.map((s) => (s.status === 'running' ? { ...s, status: 'error', detail: errMsg } : s)),
          }));
        }
      } catch {
        // Skip unparseable chunks
      }
    },
    [flushBatchedDeltas, scheduleFlush]
  );

  return {
    state,
    setState,
    abortControllerRef,
    resetStream,
    startStream,
    stopStream,
    processLine,
    flushBatchedDeltas,
  };
}
