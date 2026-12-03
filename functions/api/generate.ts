import { generateDiagram } from '../../server/apiCore.ts';
import { geminiConfigFromBindings, type WorkerEnv } from '../_lib/config.ts';
import { json, type PagesContext } from '../_lib/http.ts';

const MAX_REQUEST_BYTES = 8_000_000;

export async function onRequestPost(
  context: PagesContext<WorkerEnv>
): Promise<Response> {
  const declaredLength = Number(context.request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
    return json(
      {
        error: '요청 본문이 너무 큽니다. 스케치 이미지 크기를 줄여 주세요.',
        code: 'BODY_TOO_LARGE',
      },
      413
    );
  }

  let body: unknown;
  try {
    body = await context.request.json();
  } catch {
    return json(
      {
        error: '요청 JSON 형식이 올바르지 않습니다.',
        code: 'INVALID_JSON',
      },
      400
    );
  }

  const result = await generateDiagram(body, geminiConfigFromBindings(context.env));
  return json(result.body, result.status);
}
