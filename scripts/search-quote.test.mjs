// Run with node --test scripts/search-quote.test.mjs. No live data or network calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createKeywordMatcher, familyLabel } from '../assets/js/product-keywords.mjs';
import { canonicalDecimal, groupStock } from '../assets/js/spec-facets-core.mjs';

test('same capacitance across units, without numeric substring matches', () => {
  const row = { family: 'MLCC', value: canonicalDecimal('1e-9') + ':F' };
  for (const query of ['1 nF', '1nF', '1000 pF', '0.001 µF', '0.001 μF']) {
    const matches = createKeywordMatcher(query);
    assert.ok(matches([], row));
    assert.ok(matches(['Capacitance', '1000', 'Cap Unit of Meas', 'pF']));
    assert.ok(matches([], undefined, [{label: 'Capacitance', raw_value: '1000pF'}]));
    assert.ok(!matches(['11nF', 'Capacitance', '11 nF']));
    assert.ok(!matches(['Capacitance', '1000']));
  }
});

test('resistance units preserve the distinction between milli and mega', () => {
  const fields = ['Resistance', '1000 ohm'];
  assert.ok(createKeywordMatcher('1 kΩ')(fields));
  assert.ok(!createKeywordMatcher('1 MΩ')(['Resistance', '1 mΩ']));
  assert.ok(!createKeywordMatcher('1 nF')(['Resistance', '1 nF']));
});

test('all keywords are required across part, manufacturer, family and specifications', () => {
  const matches = createKeywordMatcher('Walsin 0402 X7R');
  const fields = ['0402B102J500CT', 'Walsin'];
  assert.ok(matches(fields, undefined, [{label: 'Dielectric', raw_value: 'X7R'}]));
  assert.ok(!matches(fields));
  assert.ok(!matches(['0402', 'X7R']));
  assert.ok(createKeywordMatcher('칩 저항기')([], {family:'Chip Resistor'}));
  assert.equal(familyLabel('RF 인덕터 - SMD', true), 'RF Inductors - SMD');
});

test('quote list keeps the requested part, related number and even invalid draft quantities', () => {
  const data = new Map();
  const sandbox = {
    window: {},
    sessionStorage: {
      getItem: key => data.get(key),
      setItem: (key, value) => data.set(key, value),
      removeItem: key => data.delete(key)
    }
  };
  runInNewContext(readFileSync(new URL('../assets/js/quote-list.js', import.meta.url), 'utf8'), sandbox);
  const list = sandbox.window.maxgainQuoteList;
  assert.equal(list.add('REQUESTED', 'Maker', 'RELATED').status, 'added');
  assert.equal(list.add('REQUESTED', 'Maker', 'RELATED').status, 'duplicate');
  assert.equal(list.read().length, 1);
  assert.equal(list.read()[0].related, 'RELATED');
  for (const value of ['1000','1,000','1','999,999,999']) {
    assert.ok(list.validQuantity(value));
    assert.equal(list.normalizeQuantity(value), value.replaceAll(',', ''));
  }
  for (const value of ['1,00', '10,', '1a', '0', '-3', '1.5', '1000000000']) {
    assert.ok(!list.validQuantity(value));
    const rows = list.read();
    rows[0].quantity = list.normalizeQuantity(value);
    list.write(rows);
    assert.equal(list.read()[0].quantity, value);
    assert.equal(list.read()[0].partNumber, 'REQUESTED');
  }
});

test('GPN and Legacy share availability and retain the published band without adding bands', () => {
  const available = stockLevel => ({status: 'in-stock', stockLevel});
  const empty = {status: 'out-of-stock', stockLevel: '재고 없음'};
  const unknown = {status: 'unknown', stockLevel: ''};
  assert.deepEqual(groupStock([empty, available('1,000+')]), available('1,000+'));
  assert.deepEqual(groupStock([available('1,000+'), empty]), available('1,000+'));
  assert.deepEqual(groupStock([available('500+'), available('1,000+')]), available('500+'));
  assert.deepEqual(groupStock([available(''), available('100+')]), available('100+'));
  assert.deepEqual(groupStock([unknown, empty]), unknown);
  assert.deepEqual(groupStock([empty, empty]), {status: 'out-of-stock', stockLevel: ''});
});
