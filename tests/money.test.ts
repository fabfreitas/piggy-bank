import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMoney, MoneyError, parseAmount, percentOf, sum, toDecimalString } from '../shared/money.ts';

test('reads both European and English number styles', () => {
  for (const [text, minor] of [
    ['1234.5', 123450], ['1234,50', 123450], ['1.234,56', 123456], ['1,234.56', 123456],
    ['1 234,56', 123456], ['€ 1.500', 150000], ['1,500', 150000], ['0,07', 7], ['12.000.000', 1200000000],
  ] as const) {
    assert.equal(parseAmount(text, 'EUR'), minor, text);
  }
  assert.equal(parseAmount('1500', 'JPY'), 1500);
});

test('refuses text that is not an exact amount', () => {
  for (const text of ['', 'abc', '-5', '1.2.3', '1,23.45', '12.', '1e5', '10,555.5.5', '1000000000000000']) {
    assert.throws(() => parseAmount(text, 'EUR'), MoneyError, text);
  }
  assert.throws(() => parseAmount('10.5', 'JPY'));
  assert.throws(() => parseAmount('1.2345', 'EUR'));
});

test('adds without floating-point drift', () => {
  assert.equal(sum([parseAmount('0.10', 'EUR'), parseAmount('0.20', 'EUR')]), parseAmount('0.30', 'EUR'));
  assert.equal(sum(Array(1000).fill(parseAmount('0.01', 'EUR'))), 1000);
  assert.throws(() => sum([Number.MAX_SAFE_INTEGER, 1]));
});

test('formats exactly', () => {
  assert.equal(toDecimalString(-5, 'EUR'), '-0.05');
  assert.equal(formatMoney(5000000, 'EUR', 'en-IE'), '€50,000.00');
  assert.equal(formatMoney(5000000, 'EUR', 'en-IE', { whole: true }), '€50,000');
  assert.equal(formatMoney(5000001, 'EUR', 'en-IE', { whole: true }), '€50,000.01');
  assert.equal(percentOf(34000, 50000), 68);
  assert.equal(percentOf(1, 3), 33.3);
  assert.equal(percentOf(5, 0), 0);
});
