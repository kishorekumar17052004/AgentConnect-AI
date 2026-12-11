import { ValidationError } from '../errors.js';

/**
 * Validate request body, query, and params against Zod schemas.
 * Replaces req properties with parsed/trimmed values.
 */
export function validateRequest(schemas = {}) {
  return (req, _res, next) => {
    const errors = [];

    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          errors.push({
            location: part,
            field: issue.path.join('.') || part,
            message: issue.message
          });
        }
      } else {
        if (part === 'query') {
          req.validatedQuery = result.data;
        } else {
          req[part] = result.data;
        }
      }
    }

    if (errors.length > 0) {
      return next(new ValidationError('Request validation failed', errors));
    }

    return next();
  };
}
