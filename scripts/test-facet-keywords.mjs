// Run with node --test scripts/test-facet-keywords.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createKeywordMatcher, familyLabel, familyMatches, packagingGuide, quantityMatches } from '../assets/js/product-keywords.mjs';

const resistor = { label: '10 kΩ', value: '1e4:ohm' };
const capacitor = { label: '1 nF', value: '1e-9:F' };

test('a complete quantity must match the exact normalized value and dimension', () => {
  for (const query of ['10 kΩ', '10000 Ω', '10,000 ohms', '10KOhm', '10 k 옴', '１０ｋΩ']) {
    assert.ok(quantityMatches(resistor, query), query);
  }
  for (const query of ['1000 pF', '1,000 pF', '1nF', '0.001 µF', '.001 μF', '.001uF']) {
    assert.ok(quantityMatches(capacitor, query), query);
  }
  for (const query of ['10 Ω', '1000 Ω', '10 kF', '10,00 Ω', '10 nF']) {
    assert.ok(!quantityMatches(resistor, query), query);
  }
  assert.ok(!quantityMatches({ label: '11 nF', value: '11e-9:F' }, '1 nF'));
});

test('partial quantities filter displayed prefixes without folding m into M', () => {
  for (const query of ['', '1', '10', '10 K', '10 kOh', 'kΩ']) {
    assert.ok(quantityMatches(resistor, query), query);
  }
  assert.ok(!quantityMatches(resistor, '11'));
  assert.ok(quantityMatches({ label: '4.7 µF', value: '47e-7:F' }, '4.7u'));
  const mega = { label: '1 MΩ', value: '1e6:ohm' };
  for (const query of ['1 M', '1 MΩ', '1 Mohm', '1000 kΩ']) assert.ok(quantityMatches(mega, query), query);
  for (const query of ['1 m', '1 mΩ', '1 mohm']) assert.ok(!quantityMatches(mega, query), query);
  assert.ok(quantityMatches({ label: '0.001 Ω', value: '1e-3:ohm' }, '1 mΩ'));
});

test('family names are searchable in either language and accept capacitor aliases', () => {
  for (const query of ['MLCC', '커패시터', '적층 세라믹 콘덴서', 'capacitor', 'multi-layer ceramic']) {
    assert.ok(familyMatches('MLCC', query), query);
  }
  assert.ok(familyMatches('Single-Layer Capacitor', '단층콘덴서'));
  assert.ok(familyMatches('Chip Resistor', '칩저항'));
  assert.ok(familyMatches('쇼트키 다이오드 및 정류기', 'Schottky'));
  assert.equal(familyLabel('페라이트 비드', true), 'Ferrite Beads');
  assert.equal(familyLabel('MLCC', false), 'MLCC');
  assert.equal(familyLabel('New family', true), 'New family');
});

test('RF is a standalone abbreviation in family names', () => {
  assert.ok(familyMatches('RF Balun Filter', 'rf'));
  assert.ok(familyMatches('RF 인덕터 - SMD', 'RF'));
  assert.ok(!familyMatches('표면 장착 퓨즈', 'RF'));
  assert.ok(familyMatches('표면 장착 퓨즈', 'surface'));
});

test('SCHOTT and Schottky searches remain distinct', () => {
  const company = createKeywordMatcher('SCHOTT');
  assert.equal(company(['Schottky Diodes and Rectifiers']), false);
  assert.equal(company(['Diodes Incorporated'], {family:'쇼트키 다이오드 및 정류기'}), false);
  assert.equal(company(['SCHOTT EP']), true);
  assert.equal(createKeywordMatcher('Schottky')([], {family:'쇼트키 다이오드 및 정류기'}), true);
});

test('product family guides stay separate from inventory and unrelated searches', () => {
  const base = '/manufacturers/schott';
  assert.equal(packagingGuide('SCHOTT EP'), base);
  assert.equal(packagingGuide('SCHOTT® LightView 패키지'), base + '/lightview');
  assert.equal(packagingGuide('고온 센서 패키징'), base + '/high-temperature');
  assert.equal(packagingGuide('Hermetic MEMS lids and windows'), base + '/mems');
  assert.equal(packagingGuide('밀폐형 윈도우 및 렌즈 캡'), base + '#windows');
  assert.equal(packagingGuide('Hermetic sensor packaging'), base + '#sensors');
  for (const term of ['Schottky', '쇼트키 다이오드', 'MLCC', 'MEMS']) assert.equal(packagingGuide(term), '');
});
