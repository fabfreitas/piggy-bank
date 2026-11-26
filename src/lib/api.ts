export class ApiError extends Error {
  status: number;
  code: string;
  field: string | undefined;
  details: Record<string, any> | undefined;

  constructor(status: number, body: { code: string; message: string; field?: string; details?: Record<string, any> }) {
    super(body.message);
    this.status = status;
    this.code = body.code;
    this.field = body.field;
    this.details = body.details;
  }
}

export async function request<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, body === undefined ? undefined : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { code: 'offline', message: 'Não foi possível falar com o servidor. Confira se ele está rodando e tente de novo.' });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new ApiError(response.status, data?.error ?? { code: 'server', message: 'O servidor respondeu de um jeito inesperado.' });
  }
  return data as T;
}

/** Identifies one submission, so sending it twice applies it once. */
export function operationId(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
