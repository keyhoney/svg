import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { generateDiagram } from './server/apiCore.ts';
import { env, geminiConfigFromEnv, isProduction, isTest } from './server/env.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const GENERATE_PATHS = [
  '/api/generate',
  '/generate',
  '/api/generate-from-sketch',
  '/generate-from-sketch',
];

function resolveDistDir(): string | null {
  const candidates = [
    path.resolve(__dirname, 'dist'), // dev: server.ts at project root
    path.resolve(__dirname, '..', 'dist'), // bundled: dist-server/server.js
    path.resolve(process.cwd(), 'dist'),
  ];
  return candidates.find((dir) => fs.existsSync(dir)) ?? null;
}

async function handleGenerate(
  req: express.Request,
  res: express.Response
): Promise<void> {
  const result = await generateDiagram(req.body ?? {}, geminiConfigFromEnv());
  res.status(result.status).json(result.body);
}

export interface CreateAppOptions {
  /** Mount Vite's dev middleware (defaults to true outside production). */
  withVite?: boolean;
}

export async function createApp(options: CreateAppOptions = {}): Promise<express.Express> {
  const withVite = options.withVite ?? !isProduction;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(
    helmet({
      // Vite dev serves inline bootstrap scripts; in production the built
      // assets are external, so helmet's default CSP stays enabled. The
      // `upgrade-insecure-requests` directive is removed so self-hosted HTTP
      // deployments (e.g. `npm start` on localhost) still load their assets.
      contentSecurityPolicy: withVite
        ? false
        : { directives: { 'upgrade-insecure-requests': null } },
      crossOriginEmbedderPolicy: false,
    })
  );
  app.use(express.json({ limit: env.MAX_BODY_BYTES }));

  const generateLimiter = rateLimit({
    windowMs: env.GENERATE_RATE_LIMIT_WINDOW_MS,
    limit: env.GENERATE_RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => isTest,
    handler: (_req, res) => {
      res.status(429).json({
        error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
        code: 'RATE_LIMITED',
      });
    },
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      model: env.GEMINI_MODEL,
      thinkingLevel: env.GEMINI_THINKING_LEVEL,
    });
  });

  app.use(GENERATE_PATHS, generateLimiter);
  for (const route of GENERATE_PATHS) {
    app.post(route, handleGenerate);
  }

  // Normalize body-parser failures into JSON responses.
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const type = (err as { type?: string } | null)?.type;
      if (type === 'entity.too.large') {
        res.status(413).json({
          error: '요청 본문이 너무 큽니다. 스케치 이미지 크기를 줄여 주세요.',
          code: 'BODY_TOO_LARGE',
        });
        return;
      }
      if (err instanceof SyntaxError) {
        res.status(400).json({
          error: '요청 JSON 형식이 올바르지 않습니다.',
          code: 'INVALID_JSON',
        });
        return;
      }
      next(err);
    }
  );

  if (withVite) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = resolveDistDir();
    if (distDir) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return app;
}

export async function startServer(): Promise<ReturnType<express.Express['listen']>> {
  const app = await createApp({ withVite: !isProduction });
  return app.listen(env.PORT, '0.0.0.0', () => {
    console.log(
      `SVG_HowLearn server running on http://0.0.0.0:${env.PORT} (model: ${env.GEMINI_MODEL})`
    );
  });
}

const entry = process.argv[1];
const isDirectRun = (() => {
  if (!entry) return false;
  try {
    return pathToFileURL(path.resolve(entry)).href === import.meta.url;
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  startServer().catch((error) => {
    console.error('Failed to start server:', error);
    process.exit(1);
  });
}
