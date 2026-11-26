// Reads untrusted request fields into checked values.
import { CURRENCY_CODES, MoneyError, parseAmount, type Currency } from '../shared/money.ts';
import { invalid } from './errors.ts';

export type Payload = Record<string, unknown>;

export function text(p: Payload, key: string, label: string, max = 120, required = true): string {
  const raw = p[key];
  if (raw !== undefined && raw !== null && typeof raw !== 'string') throw invalid('Esse campo precisa ser um texto.', key);
  const value = (raw ?? '').toString().trim();
  if (required && !value) throw invalid(`Informe ${label}.`, key);
  if (value.length > max) throw invalid(`Use no máximo ${max} caracteres.`, key);
  return value;
}

export const optionalText = (p: Payload, key: string, label: string, max = 500) => text(p, key, label, max, false);

export function choice<T extends string>(p: Payload, key: string, label: string, options: readonly T[]): T {
  const value = p[key];
  if (typeof value !== 'string' || !(options as readonly string[]).includes(value)) {
    throw invalid(`Escolha ${label}.`, key);
  }
  return value as T;
}

export const currency = (p: Payload, key = 'currency') => choice<Currency>(p, key, 'uma moeda', CURRENCY_CODES);

export function amount(p: Payload, key: string, label: string, code: Currency, { positive = false } = {}): number {
  const raw = p[key];
  if (typeof raw !== 'string' || !raw.trim()) throw invalid(`Informe ${label}.`, key);
  let minor: number;
  try {
    minor = parseAmount(raw, code);
  } catch (error) {
    if (error instanceof MoneyError) throw invalid(error.message, key);
    throw error;
  }
  if (positive && minor <= 0) throw invalid('O valor precisa ser maior que zero.', key);
  return minor;
}

export function isoDate(value: unknown, key: string, label: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw invalid(`Escolha ${label}.`, key);
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw invalid('Essa data não existe.', key);
  }
  return value;
}

export const flag = (p: Payload, key: string) => p[key] === true;

export function email(p: Payload, key = 'email'): string {
  const value = text(p, key, 'o e-mail', 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw invalid('Informe um e-mail com @ e domínio.', key);
  return value;
}

export function password(p: Payload, key = 'password'): string {
  const value = p[key];
  if (typeof value !== 'string' || value.length < 10) throw invalid('Use uma senha com pelo menos 10 caracteres.', key);
  if (value.length > 200) throw invalid('Use uma senha com no máximo 200 caracteres.', key);
  return value;
}
