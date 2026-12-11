import type { ErrorRequestHandler, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';
import { isProduction } from '../config/env.js';

interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new AppError(404, 'ROUTE_NOT_FOUND', `Route ${req.method} ${req.originalUrl} does not exist`));
};

function isDuplicateKeyError(err: unknown): err is { code: number; keyValue?: Record<string, unknown> } {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 11000;
}

/** Converts every error into the same JSON shape: { error: { code, message, details? } } */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let status = 500;
  let body: ErrorBody = { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } };

  if (err instanceof AppError) {
    status = err.statusCode;
    body = { error: { code: err.code, message: err.message, details: err.details } };
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    body = { error: { code: 'BAD_REQUEST', message: `Invalid value for ${err.path}` } };
  } else if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    body = {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Some fields are invalid',
        details: Object.values(err.errors).map((e) => ({ field: e.path, message: e.message })),
      },
    };
  } else if (isDuplicateKeyError(err)) {
    status = 409;
    const fields = Object.keys(err.keyValue ?? {});
    body = { error: { code: 'CONFLICT', message: `A record with the same ${fields.join(', ') || 'value'} already exists` } };
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    body = { error: { code: 'BAD_REQUEST', message: 'Request body is not valid JSON' } };
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    body = { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' } };
  }

  if (status >= 500) {
    console.error('[error]', err);
    // Never leak stack traces or internal messages to clients in production.
    if (!isProduction && err instanceof Error) body.error.details = { message: err.message };
  }

  res.status(status).json(body);
};
