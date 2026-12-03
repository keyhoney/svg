import type { DiagramSpec, RenderOptions } from '../shared/schema.ts';
import { checkInvariants } from '../shared/invariants.ts';
import { renderDiagram } from '../shared/svgEngine.ts';
import { isAppError } from './errors.ts';
import { parseGeometryIntent, type GeminiConfig } from './gemini.ts';
import { preflightPrompt } from './preflight.ts';
import {
  diagramSpecSchema,
  formatValidationIssues,
  generateRequestSchema,
  type ValidationIssue,
} from './validation.ts';

export interface ApiResponse {
  status: number;
  body: Record<string, unknown>;
}

function validationMessage(issue: ValidationIssue | undefined): string {
  switch (issue?.code) {
    case 'EMPTY_INPUT':
      return '자연어 설명을 입력하거나 스케치 캔버스에 도형을 그려 주세요.';
    case 'PROMPT_TOO_LONG':
      return '요청 문장은 600자 이하로 입력해 주세요.';
    case 'IMAGE_TOO_LARGE':
      return '스케치 이미지가 너무 큽니다. 더 작은 이미지로 다시 시도해 주세요.';
    case 'INVALID_IMAGE':
      return '지원하지 않는 이미지 형식입니다. PNG 또는 JPEG 스케치를 사용해 주세요.';
    default:
      return '요청 형식이 올바르지 않습니다. 입력 내용을 확인해 주세요.';
  }
}

function toPriorSpec(value: unknown): DiagramSpec | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const result = diagramSpecSchema.safeParse(value);
  return result.success ? (result.data as unknown as DiagramSpec) : undefined;
}

/**
 * Map any thrown value to the JSON contract shared by the Express server and
 * the Cloudflare Pages Functions. Keeping this in one place guarantees both
 * runtimes return identical error codes.
 */
export function mapError(error: unknown): ApiResponse {
  if (isAppError(error)) {
    return {
      status: error.status,
      body: { error: error.message, code: error.code, details: error.details },
    };
  }

  const message = error instanceof Error ? error.message : String(error);

  if (message === 'GEMINI_API_KEY_MISSING') {
    return {
      status: 503,
      body: {
        error:
          'GEMINI_API_KEY가 설정되어 있지 않습니다. .env.local 파일 또는 배포 환경 변수에 API 키를 설정해 주세요.',
        code: 'GEMINI_API_KEY_MISSING',
      },
    };
  }

  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
    return {
      status: 401,
      body: {
        error:
          'Gemini API 키가 유효하지 않거나 권한이 없습니다. API 키를 확인해 주세요.',
        code: 'API_KEY_INVALID',
      },
    };
  }

  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return {
      status: 429,
      body: {
        error: 'API 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.',
        code: 'RATE_LIMITED',
      },
    };
  }

  if (message === 'NO_VALID_SHAPES_PARSED') {
    return {
      status: 422,
      body: {
        error:
          '입력이나 스케치에서 지원하는 수학 도형을 찾지 못했습니다. 도형 형태를 조금 더 선명하게 그리거나 자연어 설명을 함께 입력해 주세요.',
        code: 'NO_VALID_SHAPES_PARSED',
      },
    };
  }

  console.error('Diagram generation failed:', error);
  return {
    status: 500,
    body: {
      error: '도형 생성 중 오류가 발생했습니다. 입력 내용을 확인하고 다시 시도해 주세요.',
      code: 'GENERATION_FAILED',
    },
  };
}

/**
 * Full generate pipeline: validate → preflight → LLM intent → normalize →
 * render → invariant check. Returns a plain object so it can be adapted to
 * Express (`res.status().json()`) or a WHATWG `Response`.
 */
export async function generateDiagram(
  body: unknown,
  config: GeminiConfig
): Promise<ApiResponse> {
  const parsed = generateRequestSchema.safeParse(body ?? {});
  if (!parsed.success) {
    const issues = formatValidationIssues(parsed.error);
    const primary = issues[0];
    const status = primary?.code === 'IMAGE_TOO_LARGE' ? 413 : 400;
    return {
      status,
      body: {
        error: validationMessage(primary),
        code: primary?.code ?? 'INVALID_INPUT',
        issues,
      },
    };
  }

  const { prompt, image, options, hints, priorSpec } = parsed.data;

  try {
    // Deterministic preflight: stop before the model call for requests that are
    // provably impossible regardless of how the model would render them.
    const preflight = preflightPrompt(prompt);
    if (preflight.clarifications.length > 0) {
      return {
        status: 422,
        body: {
          error: preflight.clarifications[0],
          code: 'CLARIFICATION_REQUIRED',
          clarifications: preflight.clarifications,
        },
      };
    }

    const result = await parseGeometryIntent(
      {
        prompt,
        imageBase64: image,
        hints,
        priorSpec: toPriorSpec(priorSpec),
      },
      config
    );

    // Policy: when the request is ambiguous or impossible, stop and ask
    // instead of silently guessing an incorrect diagram.
    if (result.clarifications.length > 0) {
      return {
        status: 422,
        body: {
          error: result.clarifications[0],
          code: 'CLARIFICATION_REQUIRED',
          clarifications: result.clarifications,
          json: result.spec,
          meta: result.meta,
        },
      };
    }

    const rendered = renderDiagram(result.spec, (options ?? {}) as RenderOptions);
    const invariantIssues = rendered.diagnostics
      ? checkInvariants(rendered.diagnostics)
      : [];

    return {
      status: 200,
      body: {
        svg: rendered.svg,
        json: result.spec,
        metrics: rendered.metrics,
        bounds: rendered.bounds,
        invariantIssues,
        meta: result.meta,
      },
    };
  } catch (error) {
    return mapError(error);
  }
}
