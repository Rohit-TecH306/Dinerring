
//  Operational application error with HTTP status code and stable machine code.

export class AppError extends Error {

  constructor(statusCode, code, message) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}
