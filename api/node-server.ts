/**
 * Long-running Node HTTP adapter for the Vercel serverless handlers in ./api.
 * Used to host the notes API outside Vercel (for example on Render) while keeping
 * the same route handlers, so behaviour stays identical (DRY).
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { VercelRequest, VercelResponse } from '@vercel/node';

import google from './auth/google/index.js';
import googleCallback from './auth/google/callback.js';
import googleLink from './auth/google/link.js';
import logout from './auth/logout.js';
import login from './auth/login.js';
import register from './auth/register.js';
import me from './auth/me.js';
import { HttpError } from './_lib/http.js';
import { jwtSecret } from './_lib/auth.js';
import notes from './notes/index.js';
import noteById from './notes/[id].js';

type Handler = (req: VercelRequest, res: VercelResponse) => unknown | Promise<unknown>;
type Query = Record<string, string | string[]>;

interface Route {
  readonly pattern: RegExp;
  readonly params: readonly string[];
  readonly handler: Handler;
}

const route = (pattern: RegExp, params: readonly string[], handler: Handler): Route => ({ pattern, params, handler });

const routes: readonly Route[] = [
  route(/^\/api\/auth\/google\/?$/, [], google),
  route(/^\/api\/auth\/google\/callback\/?$/, [], googleCallback),
  route(/^\/api\/auth\/google\/link\/?$/, [], googleLink),
  route(/^\/api\/auth\/logout\/?$/, [], logout),
  route(/^\/api\/auth\/login\/?$/, [], login),
  route(/^\/api\/auth\/register\/?$/, [], register),
  route(/^\/api\/auth\/me\/?$/, [], me),
  route(/^\/api\/notes\/?$/, [], notes),
  route(/^\/api\/notes\/([^/]+)\/?$/, ['id'], noteById),
];

const MAX_BODY_BYTES = 2 * 1024 * 1024;

const readBody = (req: IncomingMessage): Promise<unknown> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      // Keep draining without buffering, so the client still receives the 413 answer.
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    });
    req.on('end', () => {
      if (size > MAX_BODY_BYTES) {
        reject(new HttpError(413, 'Request body too large.'));
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) {
        resolve(undefined);
        return;
      }
      const type = req.headers['content-type'] ?? '';
      if (type.includes('application/json')) {
        try {
          resolve(JSON.parse(raw));
        } catch {
          resolve(raw);
        }
        return;
      }
      resolve(raw);
    });
    req.on('error', reject);
  });

const parseQuery = (url: URL): Query => {
  const query: Query = {};
  for (const [key, value] of url.searchParams) {
    const existing = query[key];
    if (existing === undefined) query[key] = value;
    else if (Array.isArray(existing)) existing.push(value);
    else query[key] = [existing, value];
  }
  return query;
};

/** Adds the subset of the VercelResponse API that the handlers use. */
const adaptResponse = (res: ServerResponse): VercelResponse => {
  const adapted = res as unknown as VercelResponse & {
    status: (code: number) => VercelResponse;
    json: (body: unknown) => VercelResponse;
    send: (body: unknown) => VercelResponse;
  };
  adapted.status = (code: number) => {
    res.statusCode = code;
    return adapted;
  };
  adapted.json = (body: unknown) => {
    if (!res.hasHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
    return adapted;
  };
  adapted.send = (body: unknown) => {
    if (body === undefined || body === null) res.end();
    else if (typeof body === 'string' || Buffer.isBuffer(body)) res.end(body);
    else {
      if (!res.hasHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    }
    return adapted;
  };
  return adapted;
};

const sendJson = (res: ServerResponse, status: number, body: unknown): void => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
};

export const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/health' || url.pathname === '/api/health') {
      sendJson(res, 200, { ok: true, service: 'notes-api' });
      return;
    }
    const match = routes
      .map((r) => ({ r, m: r.pattern.exec(url.pathname) }))
      .find((entry) => entry.m !== null);
    if (!match || !match.m) {
      sendJson(res, 404, { error: 'Not found.' });
      return;
    }
    const query = parseQuery(url);
    match.r.params.forEach((name, index) => {
      query[name] = decodeURIComponent(match.m?.[index + 1] ?? '');
    });
    const body = await readBody(req);
    const vercelReq = Object.assign(req, { query, body, cookies: {} }) as unknown as VercelRequest;
    await match.r.handler(vercelReq, adaptResponse(res));
    if (!res.writableEnded) res.end();
  } catch (error) {
    const failure = error instanceof HttpError ? error : new HttpError(400, 'Bad request.');
    if (!res.headersSent) sendJson(res, failure.status, { error: failure.message });
    else if (!res.writableEnded) res.end();
  }
});

// Refuse to start rather than sign sessions with a guessable secret.
jwtSecret();

const port = Number(process.env.PORT) || 4000;
server.listen(port, () => {
  console.log(`notes-api listening on :${port}`);
});
