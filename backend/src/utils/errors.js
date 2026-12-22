export class AppError extends Error {
  constructor(message, statusCode = 400, code = 'BAD_REQUEST') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function assertFound(doc, message = 'Resource not found') {
  if (!doc) {
    throw new AppError(message, 404, 'NOT_FOUND');
  }
  return doc;
}

