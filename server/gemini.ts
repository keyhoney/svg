import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { DiagramSpec } from '../shared/schema.ts';
import { AppError } from './errors.ts';
import { normalizeIntent } from './normalizeIntent.ts';
import {
  formatValidationIssues,
  geometryIntentSchema,
  type SketchHints,
} from './validation.ts';

export type GeminiThinkingName =
  | 'AUTO'
  | 'MINIMAL'
  | 'LOW'
  | 'MEDIUM'
  | 'HIGH';

/**
 * Runtime configuration for the Gemini parser. Passed in explicitly so the
 * same code runs on Node (Express) and on Cloudflare Workers, where bindings
 * are not available through `process.env` at module load time.
 */
export interface GeminiConfig {
  apiKey?: string;
  model: string;
  thinkingLevel: GeminiThinkingName;
  temperature: number;
  responseSchema: boolean;
  timeoutMs: number;
  maxRetries: number;
}

export const DEFAULT_GEMINI_CONFIG: GeminiConfig = {
  model: 'gemini-3.5-flash-lite',
  thinkingLevel: 'AUTO',
  temperature: 0.1,
  responseSchema: true,
  timeoutMs: 35_000,
  maxRetries: 2,
};

const SYSTEM_INSTRUCTION = `너는 수학 도형 설계 엔진(Mathematical Geometry Intent Parser)이다.
사용자의 자연어 요청과(또는) 손그림 스케치 이미지를 분석하여 반드시 유효한 JSON 객체만 반환한다.

## 출력 형식 (반드시 준수)
{
  "type": "geometry",
  "title": "한국어 제목",
  "summary": "도형 구성을 1문장으로",
  "showGrid": true,
  "showAxes": false,
  "clarifications": [],
  "objects": [
    {
      "ref": "c1",
      "shape": "circle",
      "center": [0, 0],
      "radius": 5,
      "label": "O",
      "showRadius": true,
      "color": "primary",
      "relations": []
    },
    {
      "ref": "sq1",
      "shape": "square",
      "vertices": ["A", "B", "C", "D"],
      "color": "emerald",
      "relations": [{ "type": "inscribed", "targetRef": "c1" }]
    }
  ]
}

## 핵심 규칙
1. 자연어 설명이 있으면 설명을 최우선한다. 손그림은 참고 자료이다.
2. 손그림이 삐뚤어도 수학적으로 이상적인 도형으로 해석한다(대충 그린 원 → circle, 네모 → square/rectangle).
3. 픽셀/화면 좌표를 추정하지 말고 도형 종류와 기하 관계만 추출한다.
4. SVG, Markdown, 설명 문장을 절대 출력하지 말고 JSON만 출력한다.
5. 모든 도형에는 **고유한 ref**를 부여한다. (c1, sq1, tri1 처럼 의미 있는 이름 권장)
6. 관계는 **반드시 relations 배열**로 표현하고, 기준 도형은 **targetRef**로 참조한다. 배열 순서에 의존하지 않는다.
   - 원에 내접하는 정사각형: square의 relations = [{ "type": "inscribed", "targetRef": "c1" }]
   - 직선에 평행한 직선: line2의 relations = [{ "type": "parallel", "targetRef": "line1" }]
   - 한 도형에 여러 관계가 있으면 relations 배열에 모두 넣는다.
7. 좌표·치수는 수학적 값으로만 준다(반지름 5, 한 변 8). 추정 좌표는 꼭 필요한 경우에만 사용한다.
8. 꼭짓점 라벨은 vertices 배열에 넣는다(예: ["A","B","C","D"]).
9. 함수 그래프(y=x^2, sin(x))나 벡터가 있으면 coordinate_plane을 함께 두거나 showAxes:true, showGrid:true로 설정한다.
10. 요청이 모호하거나 수학적으로 불가능하면 **추측해서 그리지 말고** clarifications 배열에 한국어 질문을 넣는다. 단, objects에는 가능한 최선의 구성을 함께 담는다.
    - 예: "원에 내접하는 직사각형"은 항상 가능하지만, "정사각형이 아닌 직사각형에 원을 내접"은 불가능하다.
    - 예: 기준 도형이 여러 개인데 어느 것인지 불분명하면 clarifications에 질문한다.
11. color는 primary, emerald, amber, rose, secondary, slate 중에서 선택한다.

## 한국어 수학 용어 사전 (정규화)
| 한국어 | 의미/정규화 | 비고 |
|---|---|---|
| 내접 / 내접하는 | inscribed | 원 안에서 꼭짓점이 닿음, 또는 다각형 안 원이 변에 접함 |
| 외접 / 외접하는 | circumscribed | 밖에서 감쌈/접함 |
| 현 | chord | 원 위 두 점을 잇는 선분 |
| 접선 / 접하는 직선 | tangent | 반지름과 수직 |
| 부채꼴 / 중심각 | sector | startAngle, endAngle |
| 호 | arc | 원의 일부 |
| 대각선 | diagonals: true | 다각형 |
| 수선의 발 / 수직 | perpendicular | 직각 표시 |
| 평행 | parallel | 방향이 같음 |
| 정삼각형 | equilateral_triangle | |
| 정다각형 | polygon (sidesCount) | |

## 예시 1 — 원에 내접하는 정사각형과 대각선
입력: "반지름 5인 원 O에 내접하는 정사각형 ABCD를 그리고 대각선을 표시해줘"
출력:
{ "type": "geometry", "title": "원 O에 내접하는 정사각형 ABCD", "summary": "반지름 5인 원에 내접하는 정사각형 ABCD와 대각선입니다.", "objects": [
  { "ref": "c1", "shape": "circle", "center": [0,0], "radius": 5, "label": "O", "showRadius": true, "color": "primary", "relations": [] },
  { "ref": "sq1", "shape": "square", "vertices": ["A","B","C","D"], "diagonals": true, "color": "emerald", "relations": [{ "type": "inscribed", "targetRef": "c1" }] }
] }

## 예시 2 — 두 원과 공통 외접선 (다중 참조)
입력: "반지름이 3과 2인 두 원에 공통 외접선을 그려줘"
출력:
{ "type": "geometry", "title": "두 원의 공통 외접선", "summary": "반지름 3과 2인 두 원과 공통 외접선입니다.", "objects": [
  { "ref": "c1", "shape": "circle", "radius": 3, "label": "O1", "color": "primary", "relations": [] },
  { "ref": "c2", "shape": "circle", "radius": 2, "label": "O2", "color": "emerald", "relations": [{ "type": "outside", "targetRef": "c1" }] },
  { "ref": "l1", "shape": "line", "color": "amber", "relations": [{ "type": "tangent", "targetRef": "c1" }] }
] }

## 예시 3 — 불가능/모호한 요청
입력: "가로 6, 세로 4인 직사각형 안에 원을 내접시켜줘"
출력:
{ "type": "geometry", "title": "직사각형과 원", "summary": "직사각형 안에 원을 배치합니다.", "clarifications": ["원은 정사각형이 아닌 직사각형에 내접할 수 없습니다. 직사각형을 정사각형으로 바꿀까요, 아니면 원을 직사각형 안에 자유롭게 배치할까요?"], "objects": [
  { "ref": "r1", "shape": "rectangle", "width": 6, "height": 4, "color": "primary", "relations": [] },
  { "ref": "c1", "shape": "circle", "radius": 2, "label": "O", "color": "emerald", "relations": [{ "type": "inside", "targetRef": "r1" }] }
] }`;

/**
 * Structured output schema. Kept intentionally simple: the Gemini backend
 * rejects schemas whose nested enums/length limits explode the search state
 * space. Shape/relation enums and strict validation live in the Zod layer.
 */
const INTENT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    type: { type: Type.STRING },
    title: { type: Type.STRING },
    summary: { type: Type.STRING },
    showGrid: { type: Type.BOOLEAN },
    showAxes: { type: Type.BOOLEAN },
    clarifications: { type: Type.ARRAY, items: { type: Type.STRING } },
    objects: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          ref: { type: Type.STRING },
          shape: { type: Type.STRING },
          label: { type: Type.STRING },
          color: { type: Type.STRING },
          center: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          radius: { type: Type.NUMBER },
          side: { type: Type.NUMBER },
          width: { type: Type.NUMBER },
          height: { type: Type.NUMBER },
          length: { type: Type.NUMBER },
          angle: { type: Type.NUMBER },
          startAngle: { type: Type.NUMBER },
          endAngle: { type: Type.NUMBER },
          sidesCount: { type: Type.NUMBER },
          rotation: { type: Type.NUMBER },
          sides: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          points: {
            type: Type.ARRAY,
            items: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          },
          from: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          to: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          domain: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          xRange: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          yRange: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          expression: { type: Type.STRING },
          vertices: { type: Type.ARRAY, items: { type: Type.STRING } },
          diagonals: { type: Type.BOOLEAN },
          showRadius: { type: Type.BOOLEAN },
          showAngles: { type: Type.BOOLEAN },
          rightAngle: { type: Type.BOOLEAN },
          dashed: { type: Type.BOOLEAN },
          fill: { type: Type.BOOLEAN },
          relations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                type: { type: Type.STRING },
                targetRef: { type: Type.STRING },
              },
              required: ['type'],
            },
          },
        },
        required: ['ref', 'shape'],
      },
    },
  },
  required: ['title', 'objects'],
} as const;

function getAiClient(apiKey: string | undefined): GoogleGenAI {
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AppError('GEMINI_API_KEY_MISSING', 'GEMINI_API_KEY가 설정되어 있지 않습니다.', 503);
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractBase64Image(input: string): { mimeType: string; data: string } {
  const match = input.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return { mimeType: 'image/png', data: input.trim() };
}

function toThinkingLevel(value: string): ThinkingLevel {
  switch (value) {
    case 'MINIMAL':
      return ThinkingLevel.MINIMAL;
    case 'LOW':
      return ThinkingLevel.LOW;
    case 'MEDIUM':
      return ThinkingLevel.MEDIUM;
    case 'HIGH':
      return ThinkingLevel.HIGH;
    default:
      return ThinkingLevel.LOW;
  }
}

const COMPLEXITY_PATTERN =
  /내접|외접|접선|평행|수직|교점|중점|중선|내심|외심|무게중심|대각선|공통|두 원|세 도형|정다각형|내분|외분/g;

/**
 * Spend thinking budget where it pays off: sketches and multi-relation requests
 * get more reasoning, simple single-shape prompts stay fast.
 */
function resolveThinkingLevel(
  prompt: string,
  hasImage: boolean,
  configured: GeminiThinkingName
): ThinkingLevel {
  if (configured !== 'AUTO') {
    return toThinkingLevel(configured);
  }
  if (hasImage) return ThinkingLevel.MEDIUM;
  const complexity = prompt.match(COMPLEXITY_PATTERN)?.length ?? 0;
  if (prompt.length > 120 || complexity >= 3) return ThinkingLevel.MEDIUM;
  return ThinkingLevel.LOW;
}

function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  const fence = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  return fence ? fence[1].trim() : trimmed;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isNonRetryable(message: string): boolean {
  return (
    message.includes('API_KEY_INVALID') ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('INVALID_ARGUMENT') ||
    message.includes('400') ||
    message.includes('403') ||
    message.includes('401')
  );
}

function isSchemaError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('response_schema') ||
    lower.includes('responseschema') ||
    lower.includes('response schema') ||
    lower.includes('schema')
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface GenerateGeometryInput {
  prompt?: string;
  imageBase64?: string;
  hints?: SketchHints;
  priorSpec?: DiagramSpec;
}

export interface ParsedGeometryResult {
  spec: DiagramSpec;
  clarifications: string[];
  notes: string[];
  meta: {
    model: string;
    thinkingLevel: string;
    temperature: number;
    responseSchemaUsed: boolean;
  };
}

export async function parseGeometryIntent(
  {
    prompt,
    imageBase64,
    hints,
    priorSpec,
  }: GenerateGeometryInput,
  config: GeminiConfig = DEFAULT_GEMINI_CONFIG
): Promise<ParsedGeometryResult> {
  const ai = getAiClient(config.apiKey);
  const cleanPrompt = (prompt ?? '').trim();
  const cleanImage = (imageBase64 ?? '').trim();

  if (!cleanPrompt && !cleanImage) {
    throw new AppError('EMPTY_INPUT', '입력이 비어 있습니다.', 400);
  }

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (cleanImage) {
    const { mimeType, data } = extractBase64Image(cleanImage);
    parts.push({ inlineData: { mimeType, data } });
  }

  if (hints && Array.isArray(hints.candidates) && hints.candidates.length > 0) {
    parts.push({
      text: `스케치에서 자동 검출된 후보(참고용, 신뢰하지 말고 원본과 대조): ${JSON.stringify(
        hints.candidates
      )}`,
    });
  }

  if (priorSpec) {
    parts.push({
      text: `직전 결과(후속 수정용): ${JSON.stringify(priorSpec)}\n위 결과를 참고하되, 새 요청을 반영해 전체 도형 구조 JSON을 다시 출력하세요.`,
    });
  }

  if (cleanPrompt && cleanImage) {
    parts.push({
      text: `사용자 설명(최우선): ${cleanPrompt}\n위 손그림 스케치는 참고 자료입니다. 설명을 우선하되, 충돌하면 설명을 따르세요.`,
    });
  } else if (cleanImage) {
    parts.push({
      text: '첨부된 손그림 스케치를 분석하여 사용자가 의도한 수학 도형과 관계를 해석하고, 수학적으로 올바른 도형 구조 JSON만 출력하세요.',
    });
  } else {
    parts.push({ text: cleanPrompt });
  }

  const contents = cleanImage
    ? { parts }
    : (parts.find((part): part is { text: string } => 'text' in part)?.text ??
      cleanPrompt);
  const thinkingLevel = resolveThinkingLevel(
    cleanPrompt,
    Boolean(cleanImage),
    config.thinkingLevel
  );
  let schemaEnabled = config.responseSchema;

  let response: Awaited<ReturnType<typeof ai.models.generateContent>> | undefined;
  let lastError: unknown;
  let attemptsLeft = config.maxRetries + 1;

  while (attemptsLeft > 0) {
    attemptsLeft--;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    try {
      response = await ai.models.generateContent({
        model: config.model,
        contents,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel },
          responseMimeType: 'application/json',
          temperature: config.temperature,
          ...(schemaEnabled ? { responseSchema: INTENT_SCHEMA } : {}),
          abortSignal: controller.signal,
        },
      });
      break;
    } catch (err) {
      lastError = err;
      const message = messageOf(err);

      if (controller.signal.aborted) {
        throw new AppError(
          'AI_TIMEOUT',
          'AI 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.',
          504
        );
      }

      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        throw new AppError(
          'RATE_LIMITED',
          'AI API 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.',
          429
        );
      }

      if (message.includes('UNAVAILABLE') || message.includes('503')) {
        throw new AppError(
          'AI_UNAVAILABLE',
          'AI 모델이 일시적으로 혼잡합니다. 잠시 후 다시 시도해 주세요.',
          503
        );
      }

      // Some models reject `responseSchema`. Fall back once to plain JSON mode
      // instead of failing the whole request.
      if (schemaEnabled && isSchemaError(message)) {
        console.warn(
          '[gemini] responseSchema rejected; falling back to JSON mode:',
          message.slice(0, 500)
        );
        schemaEnabled = false;
        attemptsLeft += 1;
        continue;
      }

      if (isNonRetryable(message)) {
        throw err;
      }

      if (attemptsLeft > 0) {
        await delay(400 * (config.maxRetries - attemptsLeft + 1));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  if (!response) {
    if (lastError instanceof AppError) {
      throw lastError;
    }
    const cause = messageOf(lastError);
    if (cause.includes('RESOURCE_EXHAUSTED') || cause.includes('429')) {
      throw new AppError(
        'RATE_LIMITED',
        'AI API 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.',
        429
      );
    }
    if (cause.includes('API_KEY_INVALID') || cause.includes('PERMISSION_DENIED')) {
      throw new AppError(
        'API_KEY_INVALID',
        'Gemini API 키가 유효하지 않거나 권한이 없습니다.',
        401
      );
    }
    if (cause.includes('UNAVAILABLE') || cause.includes('503')) {
      throw new AppError(
        'AI_UNAVAILABLE',
        'AI 모델이 일시적으로 혼잡합니다. 잠시 후 다시 시도해 주세요.',
        503
      );
    }
    throw new AppError('GENERATION_FAILED', '도형 생성을 완료하지 못했습니다.', 502, {
      cause,
    });
  }

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new AppError('EMPTY_AI_RESPONSE', 'AI가 빈 응답을 반환했습니다.', 502);
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(stripCodeFence(rawText));
  } catch {
    throw new AppError('INVALID_AI_JSON', 'AI 응답을 JSON으로 해석하지 못했습니다.', 502);
  }

  const parsed = geometryIntentSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new AppError(
      'INVALID_AI_SCHEMA',
      'AI 응답이 요구된 도형 스키마를 만족하지 않습니다.',
      502,
      formatValidationIssues(parsed.error)
    );
  }

  const normalized = normalizeIntent(parsed.data);

  return {
    spec: normalized.spec,
    clarifications: normalized.clarifications,
    notes: normalized.notes,
    meta: {
      model: config.model,
      thinkingLevel:
        config.thinkingLevel === 'AUTO'
          ? String(thinkingLevel)
          : config.thinkingLevel,
      temperature: config.temperature,
      responseSchemaUsed: schemaEnabled,
    },
  };
}

export async function parsePromptToDiagramSpec(
  prompt: string,
  config?: GeminiConfig
): Promise<DiagramSpec> {
  const result = await parseGeometryIntent({ prompt }, config);
  return result.spec;
}
