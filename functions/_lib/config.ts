import {
  DEFAULT_GEMINI_CONFIG,
  type GeminiConfig,
  type GeminiThinkingName,
} from '../../server/gemini.ts';

/**
 * Environment bindings exposed to Cloudflare Pages Functions. Only
 * `GEMINI_API_KEY` is required; everything else falls back to the same
 * defaults as local development.
 */
export interface WorkerEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_THINKING_LEVEL?: string;
  GEMINI_TEMPERATURE?: string;
  GEMINI_RESPONSE_SCHEMA?: string;
  GEMINI_TIMEOUT_MS?: string;
  GEMINI_MAX_RETRIES?: string;
}

const THINKING_LEVELS: readonly GeminiThinkingName[] = [
  'AUTO',
  'MINIMAL',
  'LOW',
  'MEDIUM',
  'HIGH',
];

function toThinking(value: string | undefined): GeminiThinkingName {
  const upper = (value ?? '').trim().toUpperCase() as GeminiThinkingName;
  return THINKING_LEVELS.includes(upper) ? upper : DEFAULT_GEMINI_CONFIG.thinkingLevel;
}

function toNumber(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function toBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  return value.trim().toLowerCase() === 'true';
}

export function geminiConfigFromBindings(env: WorkerEnv): GeminiConfig {
  return {
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_CONFIG.model,
    thinkingLevel: toThinking(env.GEMINI_THINKING_LEVEL),
    temperature: toNumber(
      env.GEMINI_TEMPERATURE,
      DEFAULT_GEMINI_CONFIG.temperature,
      0,
      2
    ),
    responseSchema: toBoolean(
      env.GEMINI_RESPONSE_SCHEMA,
      DEFAULT_GEMINI_CONFIG.responseSchema
    ),
    timeoutMs: Math.round(
      toNumber(
        env.GEMINI_TIMEOUT_MS,
        DEFAULT_GEMINI_CONFIG.timeoutMs,
        1_000,
        180_000
      )
    ),
    maxRetries: Math.round(
      toNumber(
        env.GEMINI_MAX_RETRIES,
        DEFAULT_GEMINI_CONFIG.maxRetries,
        0,
        5
      )
    ),
  };
}
