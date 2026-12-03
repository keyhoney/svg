import { geminiConfigFromBindings, type WorkerEnv } from '../_lib/config.ts';
import { json, type PagesContext } from '../_lib/http.ts';

export async function onRequestGet(
  context: PagesContext<WorkerEnv>
): Promise<Response> {
  const config = geminiConfigFromBindings(context.env);
  return json({
    ok: true,
    model: config.model,
    thinkingLevel: config.thinkingLevel,
  });
}
