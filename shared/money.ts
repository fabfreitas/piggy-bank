// Money is always an integer number of minor units (cents). No value is ever
// parsed or combined as a floating point number.

export const CURRENCIES = {
  EUR: { name: 'Euro', exponent: 2 },
  USD: { name: 'Dólar americano', exponent: 2 },
  GBP: { name: 'Libra esterlina', exponent: 2 },
  CHF: { name: 'Franco suíço', exponent: 2 },
  BRL: { name: 'Real brasileiro', exponent: 2 },
  JPY: { name: 'Iene japonês', exponent: 0 },
} as const;

export type Currency = keyof typeof CURRENCIES;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as Currency[];
export const DEFAULT_CURRENCY: Currency = 'EUR';

/** Largest single amount accepted: 999,999,999,999 major units. */
const MAX_MAJOR_DIGITS = 12;

export class MoneyError extends Error {}

export function assertMinor(value: number): number {
  if (!Number.isSafeInteger(value)) throw new MoneyError('Valor fora do intervalo permitido.');
  return value;
}

export function sum(values: readonly number[]): number {
  return values.reduce((total, v) => assertMinor(total + assertMinor(v)), 0);
}

/**
 * Turns typed text into minor units. Accepts "1234.5", "1.234,56", "1,234.56",
 * "1 234,56" and a leading currency sign. A single separator followed by exactly
 * three digits is read as a thousands separator, because no supported currency
 * has three decimals.
 */
export function parseAmount(input: string, currency: Currency): number {
  const { exponent } = CURRENCIES[currency];
  let text = String(input)
    .replace(/[\s  ']/g, '')
    .replace(/^(R\$|CHF|EUR|USD|GBP|BRL|JPY|[€$£¥])/i, '')
    .replace(/(€|CHF|EUR)$/i, '');

  if (text.startsWith('-')) throw new MoneyError('Informe um valor igual ou maior que zero.');
  if (!/^\d[\d.,]*$/.test(text) || /[.,]$/.test(text) || /[.,]{2}/.test(text)) {
    throw new MoneyError('Informe o valor em números, por exemplo 1250,50.');
  }

  const lastDot = text.lastIndexOf('.');
  const lastComma = text.lastIndexOf(',');
  let decimalAt = -1;
  if (lastDot >= 0 && lastComma >= 0) {
    decimalAt = Math.max(lastDot, lastComma);
  } else {
    const at = Math.max(lastDot, lastComma);
    if (at >= 0) {
      const separator = text[at]!;
      const occurrences = text.split(separator).length - 1;
      if (occurrences === 1 && text.length - at - 1 !== 3) decimalAt = at;
    }
  }

  const whole = decimalAt >= 0 ? text.slice(0, decimalAt) : text;
  const fraction = decimalAt >= 0 ? text.slice(decimalAt + 1) : '';

  if (/[.,]/.test(whole)) {
    const groupSeparator = whole.includes('.') ? '\\.' : ',';
    const grouped = new RegExp(`^\\d{1,3}(${groupSeparator}\\d{3})+$`);
    const usesDecimalSeparator = decimalAt >= 0 && whole.includes(text[decimalAt]!);
    if (!grouped.test(whole) || usesDecimalSeparator) {
      throw new MoneyError('Os separadores de milhar estão fora do lugar.');
    }
  }
  if (fraction.length > exponent) {
    throw new MoneyError(
      exponent === 0 ? `Valores em ${currency} não têm casas decimais.` : `Use no máximo ${exponent} casas decimais.`,
    );
  }

  text = whole.replace(/[.,]/g, '').replace(/^0+(?=\d)/, '');
  if (text.length > MAX_MAJOR_DIGITS) throw new MoneyError('Esse valor é grande demais.');
  return assertMinor(Number(text + fraction.padEnd(exponent, '0')));
}

/** Exact decimal string, e.g. -123456 EUR -> "-1234.56". */
export function toDecimalString(minor: number, currency: Currency): string {
  const { exponent } = CURRENCIES[currency];
  assertMinor(minor);
  const sign = minor < 0 ? '-' : '';
  const digits = String(Math.abs(minor)).padStart(exponent + 1, '0');
  if (exponent === 0) return sign + digits;
  return `${sign}${digits.slice(0, -exponent)}.${digits.slice(-exponent)}`;
}

/** An amount as typed in a Brazilian or European field, e.g. "1234,56". */
export const toInputString = (minor: number, currency: Currency) => toDecimalString(minor, currency).replace('.', ',');

const formatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(
  minor: number,
  currency: Currency,
  locale = 'pt-BR',
  options: { whole?: boolean; signed?: boolean } = {},
): string {
  const { exponent } = CURRENCIES[currency];
  // "whole" drops the decimals only when there are none to lose.
  const hideDecimals = options.whole === true && minor % 10 ** exponent === 0;
  const digits = hideDecimals ? 0 : exponent;
  const key = `${locale}|${currency}|${digits}|${options.signed === true}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      signDisplay: options.signed ? 'exceptZero' : 'auto',
    });
    formatters.set(key, formatter);
  }
  // Intl formats decimal strings exactly.
  return formatter.format(toDecimalString(minor, currency) as unknown as number);
}

/** Share of a whole as a percentage with one decimal, computed on integers. */
export function percentOf(part: number, whole: number): number {
  if (whole <= 0) return 0;
  const tenths = (BigInt(part) * 2000n + BigInt(whole)) / (BigInt(whole) * 2n);
  return Number(tenths) / 10;
}

/** The same share, written with a decimal comma, e.g. "54,5%". */
export const percentText = (part: number, whole: number) => `${String(percentOf(part, whole)).replace('.', ',')}%`;

/** A currency as written beside an amount, in any of the locales above or by hand. */
const MARK = String.raw`(?:R\$|US\$|JP¥|[€$£¥]|\b(?:${CURRENCY_CODES.join('|')})\b)`;
/** Digits with their separators; a space joins them only before a group of three. */
const DIGITS = String.raw`\d+(?:(?:[.,'’]|[ \u00a0\u202f](?=\d{3}(?!\d)))\d+)*`;
const AMOUNTS = new RegExp(
  String.raw`(${MARK}\s?[-−]?)${DIGITS}|${DIGITS}(?=\s?(?:${MARK}|(?:euros?|reais)\b))`, 'g',
);

/**
 * Writes asterisks over every amount of money in a text, always the same number
 * of them, so the size of a value does not show. The currency and the sign stay,
 * as do numbers that are not money, such as dates and percentages.
 */
export const maskAmounts = (text: string) => text.replace(AMOUNTS, (_, currency: string | undefined) => `${currency ?? ''}****`);
