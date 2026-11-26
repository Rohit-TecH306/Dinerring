/**
 * Reusable Zod validation middleware for request body, params, or query.
 * @param {import('zod').ZodTypeAny} schema
 * @param {'body' | 'params' | 'query'} [target='body']
 */
export function validate(schema, target = 'body') {
  return function (request, response, next) {
    const result = schema.safeParse(request[target]);

    if (!result.success) {
      return response.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request data.',
          details: result.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      });
    }

    if (target === 'body') {
      request.body = result.data;
    } else {
      request.validated = request.validated || {};
      request.validated[target] = result.data;
    }

    return next();
  };
}
