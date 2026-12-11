import { z } from 'zod';
import { AppError } from './AppError.js';

/**
 * Parse untrusted input (body, query or params) with a Zod schema.
 * Returns typed, cleaned data or throws a 400 AppError listing every invalid field.
 *
 * Because every handler only uses the parsed result, unexpected keys and operator
 * objects such as { "$gt": "" } never reach a MongoDB query (NoSQL injection guard).
 */
export function validate<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => ({
      field: issue.path.join('.') || '(root)',
      message: issue.message,
    }));
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid', fields);
  }
  return result.data;
}

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid id');

export const idParams = z.object({ id: objectId });
