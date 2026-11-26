export class AppError extends Error {
  status: number;
  code: string;
  field: string | undefined;
  details: Record<string, unknown> | undefined;

  constructor(
    status: number,
    code: string,
    message: string,
    field?: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
    this.details = details;
  }
}

export const invalid = (message: string, field?: string) => new AppError(400, 'invalid', message, field);
export const forbidden = (message = 'Você não tem permissão para fazer isso.') =>
  new AppError(403, 'forbidden', message);
// Used for things that exist but are private too, so their existence is not revealed.
export const notFound = (message = 'Esse item não foi encontrado.') => new AppError(404, 'not_found', message);
export const conflict = (message: string, field?: string) => new AppError(409, 'conflict', message, field);
