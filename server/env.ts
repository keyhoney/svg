import 'dotenv/config';
import { z } from 'zod';
import type { GeminiConfig } from './gemini.ts';

/**
 * Centralized, validated environment configuration.
 *
 * Every option that used to be hard-coded (model name, thinking budget,
 * temperature, timeouts, rate limits) is now overridable without a code change.
 * Invalid values fail fast at startup instead of surfacing as runtime errors.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),

  // Gemini
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
  GEMINI_THINKING_LEVEL: z
    .enum(['AUTO', 'MINIMAL', 'LOW', 'MEDIUM', 'HIGH'])
    .default('AUTO'),
  GEMINI_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.1),
  GEMINI_RESPONSE_SCHEMA: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  GEMINI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(180_000).default(35_000),
  GEMINI_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),

  // HTTP hardening
  GENERATE_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(30),
  GENERATE_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  MAX_BODY_BYTES: z.string().default('6mb'),
  // Set true when deployed behind a reverse proxy / load balancer so
  // express-rate-limit reads the real client IP from X-Forwarded-For.
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export type AppEnv = z.infer<typeof EnvSchema>;

function parseEnv(): AppEnv {
  const result = EnvSchema.safeParse(process.env);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`INVALID_ENV_CONFIG: ${details}`);
  }
  return result.data;
}

export const env = parseEnv();

export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';

export function geminiConfigFromEnv(): GeminiConfig {
  return {
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL,
    thinkingLevel: env.GEMINI_THINKING_LEVEL,
    temperature: env.GEMINI_TEMPERATURE,
    responseSchema: env.GEMINI_RESPONSE_SCHEMA,
    timeoutMs: env.GEMINI_TIMEOUT_MS,
    maxRetries: env.GEMINI_MAX_RETRIES,
  };
}
