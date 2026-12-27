import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ZodError } from 'zod';

/** An error whose message is safe to show to the caller. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly headers: Record<string, string> = {},
    /** Extra JSON fields for the response body. */
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

const METHODS_WITH_BODY = new Set(['POST', 'PUT', 'PATCH']);

/**
 * Cross-origin pages cannot send `application/json` without a CORS preflight (which this API never
 * grants), so requiring it also stops forged form posts, including from sibling subdomains.
 */
const assertJsonRequest = (req: VercelRequest): void => {
  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new HttpError(415, 'Send the request as application/json.');
};

export const readJsonBody = (req: VercelRequest): unknown => {
  try {
    const body: unknown = req.body;
    if (!body) return {};
    return typeof body === 'string' ? JSON.parse(body) : body;
  } catch {
    throw new HttpError(400, 'Request body is not valid JSON.');
  }
};

const prismaCode = (error: unknown): unknown =>
  typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;

const toHttpError = (error: unknown): HttpError => {
  if (error instanceof HttpError) return error;
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    const field = issue?.path[0];
    return new HttpError(400, issue?.message ?? 'Invalid request.', 'invalid_request', {}, field === undefined ? {} : { field });
  }
  if (prismaCode(error) === 'P2002') return new HttpError(409, 'That already exists.', 'conflict');
  if (prismaCode(error) === 'P2025') return new HttpError(404, 'Not found.', 'not_found');
  console.error(error);
  return new HttpError(500, 'Something went wrong. Please try again.', 'internal_error');
};

type Route = (req: VercelRequest, res: VercelResponse) => Promise<void>;

/** Shared request pipeline: method and content-type checks, no caching, one error format. */
export const handle =
  (methods: ReadonlyArray<string>, route: Route): Route =>
  async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const method = req.method ?? '';
      if (!methods.includes(method)) {
        throw new HttpError(405, `Method ${method || 'UNKNOWN'} not allowed.`, undefined, { Allow: methods.join(', ') });
      }
      if (METHODS_WITH_BODY.has(method)) assertJsonRequest(req);
      await route(req, res);
    } catch (error) {
      const failure = toHttpError(error);
      for (const [name, value] of Object.entries(failure.headers)) res.setHeader(name, value);
      res.status(failure.status).json({
        error: failure.message,
        ...(failure.code ? { code: failure.code } : {}),
        ...failure.details,
      });
    }
  };
