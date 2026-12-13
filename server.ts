import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createApiRouter } from './server/routes.ts';

export async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });
  app.use(express.json({ limit: '15mb' }));

  app.use('/api/v1', createApiRouter());

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const errObj = err as { type?: string; status?: number; message?: string } | undefined;
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
      res.status(413).json({
        error: 'Request payload exceeds the 15 MB JSON limit (max 10 MB uploaded file).',
      });
      return;
    }
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    res.status(errObj?.status && errObj.status >= 400 && errObj.status < 600 ? errObj.status : 500).json({
      error: message,
    });
  });

  return app;
}

function resolveServerPort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const cliPort = Number(process.argv[portFlagIdx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  return Number(process.env.PORT || 3000);
}

async function startServer() {
  const app = await createApp();
  const httpServer = http.createServer(app);
  const port = resolveServerPort();

  const distDir = path.resolve(process.cwd(), 'dist');
  const hasDistBuild = fs.existsSync(path.join(distDir, 'index.html'));
  const isRunningViaTsx = process.execArgv.some((arg) => arg.includes('tsx'));
  const isDevLifecycle =
    process.env.npm_lifecycle_event === 'dev' || isRunningViaTsx;
  const serveProductionStatic =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start' ||
    (hasDistBuild && !isDevLifecycle);

  if (serveProductionStatic) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const enableHmr = process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true';
    if (!enableHmr) {
      process.env.DISABLE_HMR = 'true';
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: enableHmr ? { server: httpServer } : false,
        ws: enableHmr ? { server: httpServer } : false,
        watch: enableHmr ? undefined : null,
      },
      appType: 'spa',
    });

    if (!enableHmr) {
      app.use((req, res, next) => {
        if (req.path !== '/@vite/client') return next();
        const origWrite = res.write.bind(res);
        const origEnd = res.end.bind(res);
        const chunks: Buffer[] = [];
        res.write = ((chunk: unknown) => {
          if (chunk) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
          }
          return true;
        }) as typeof res.write;
        res.end = ((chunk?: unknown) => {
          if (chunk && typeof chunk !== 'function') {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
          }
          if (chunks.length === 0) {
            res.write = origWrite;
            res.end = origEnd;
            return origEnd();
          }
          const raw = Buffer.concat(chunks).toString('utf8');
          const patched = raw
            .replace('async connect(handlers) {', 'async connect(handlers) { return;')
            .replace('async disconnect() {', 'async disconnect() { return;')
            .replace('send(data) {', 'send(data) { return;');
          const outBuf = Buffer.from(patched, 'utf8');
          res.removeHeader('Content-Length');
          res.setHeader('Content-Length', String(outBuf.length));
          res.write = origWrite;
          res.end = origEnd;
          return origEnd(outBuf);
        }) as typeof res.end;
        return next();
      });
    }

    app.use(vite.middlewares);
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Al-Furqaan Markaz server listening on http://0.0.0.0:${port}`);
  });
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Failed to start Al-Furqaan Markaz server:', err);
    process.exit(1);
  });
}
