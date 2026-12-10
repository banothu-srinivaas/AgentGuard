import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { getEnv } from '../config/env';
import { sendError } from '../utils/response';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  const env = getEnv();

  if (err instanceof ZodError) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request payload', err.flatten().fieldErrors);
    return;
  }

  // Handle malformed JSON body from express.json()
  if (err instanceof SyntaxError && 'status' in err && (err as { status: number }).status === 400) {
    sendError(res, 400, 'INVALID_JSON', 'Malformed JSON request body');
    return;
  }

  if (env.nodeEnv !== 'production') {
    console.error('[AgentGuard Error]', err);
  } else {
    console.error('[AgentGuard Error]', err instanceof Error ? err.message : 'Unknown error');
  }

  sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected internal error occurred');
}
