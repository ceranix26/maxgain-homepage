// Run with node --test scripts/test-facet-options.mjs. Synthetic rows only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applySelection, getStepOptions, specKeys, reviewedOptions } from '../assets/js/spec-facets-core.mjs';
import { groupFamilies } from '../assets/js/spec-family-groups.mjs';

const resistor = (size, value, tolerance) => ({
  family: 'Chip Resistor',
  size: 'EIA-inch:' + size, sizeLabel: size,
  value: value + ':ohm', valueLabel: value === '1e4' ? '10 kΩ' : '1 kΩ',
  tolerance: tolerance + 'e0:' + tolerance + 'e0', toleranceLabel: '±' + tolerance + '%'
});
const rf = (size, min, max) => ({
  family: 'RF Filter',
  size: 'EIA-inch:' + size, sizeLabel: size,
  frequency: min + 'e0:' + max + 'e0', frequencyLabel: min + '–' + max + ' MHz'
});
const rows = [
  resistor('0402', '1e4', 1), resistor('0402', '1e4', 5),
  resistor('0603', '1e4', 1), resistor('0603', '1e4', 1),
  resistor('0805', '1e3', 1),
  rf('0402', 863, 928), rf('0805', 863, 928), rf('0805', 902, 928),
  {family: 'RF Filter'}, {family: 'EEPROM'}
];
const counts = options => Object.fromEntries(options.map(({label, count}) => [label, count]));

test('families always count all rows, even when a part has no optional specifications', () => {
  const initial = getStepOptions(rows);
  assert.deepEqual(counts(initial.family), {'Chip Resistor': 5, 'RF Filter': 4, EEPROM: 1});
  for (const selection of [{family: 'EEPROM'}, {family: 'unknown'}, {size: 'EIA-inch:0402'}]) {
    assert.deepEqual(getStepOptions(rows, selection), {
      family: initial.family, ...Object.fromEntries(specKeys.map(k => [k, []]))
    });
  }
});

test('each column counts replacements with all other filters applied, including zero-count options', () => {
  const selection = Object.freeze({family: 'Chip Resistor', size: 'EIA-inch:0402', value: '1e4:ohm', tolerance: '1e0:1e0'});
  const options = getStepOptions(rows, selection);
  assert.deepEqual(options.family, getStepOptions(rows).family);
  assert.deepEqual(counts(options.size), {'0402': 1, '0603': 2, '0805': 0});
  assert.deepEqual(options.value, [
    {value: '1e3:ohm', label: '1 kΩ', count: 0},
    {value: '1e4:ohm', label: '10 kΩ', count: 1}
  ]);
  assert.deepEqual(counts(options.tolerance), {'±1%': 1, '±5%': 1});
  assert.deepEqual(options.frequency, []);
});

test('frequency and size constrain each other without hiding unavailable choices', () => {
  const selection = {family: 'RF Filter', frequency: '902e0:928e0'};
  const options = getStepOptions(rows, selection);
  assert.deepEqual(counts(options.size), {'0402': 0, '0805': 1});
  assert.deepEqual(counts(options.frequency), {'863–928 MHz': 2, '902–928 MHz': 1});
  const conflict = {...selection, size: 'EIA-inch:0402'};
  assert.equal(applySelection(rows, conflict).length, 0);
  const alternatives = getStepOptions(rows, conflict);
  assert.deepEqual(counts(alternatives.frequency), {'863–928 MHz': 1, '902–928 MHz': 0});
  assert.deepEqual(alternatives.size, options.size);
});

// Use one representative of each approved navigation category and a new catalog key.
test('browse groups preserve keys across languages and include new families once', () => {
  const keys = ['MLCC', 'Chip Resistor', 'RF Filter', 'EMI Filter', 'USB 커넥터',
    'EEPROM', 'PIN 다이오드', '표면 장착 퓨즈', 'DC 팬', 'New catalog family'];
  const families = keys.map(value => Object.freeze({ value, count: 1 }));
  const korean = groupFamilies(families);
  const english = groupFamilies(families, true);
  assert.equal(korean.length, 9);
  for (const [i, group] of korean.entries()) {
    assert.notEqual(group.label, english[i].label);
    assert.equal(group.options[0], families[i]);
    assert.deepEqual(group.options, english[i].options);
  }
  assert.deepEqual(korean.flatMap(group => group.options), families);
  assert.equal(korean.at(-1).options.at(-1), families.at(-1));
  assert.equal(groupFamilies(families.slice(0, 2)).length, 2);
  assert.deepEqual(groupFamilies([]), []);
});

const spec = (label, raw_value, review_status = 'APPROVED') => ({label, raw_value, review_status});
test('only unambiguous approved options are used; keep absolute tolerances separate', () => {
  const extra = reviewedOptions([spec('Tolerance','±0.25pF'), spec('Voltage','50.0'), spec('Rated Voltage','50 VDC'),
    spec('Dielectric','NP0/C0G'), spec('Current Rating','500mA','UNREVIEWED')]);
  assert.equal(extra.toleranceLabel,'±0.25 pF');
  assert.equal(extra.voltage,'50 V');
  assert.equal(extra.dielectric,'C0G');
  assert.equal(extra.current,undefined);
  assert.equal(reviewedOptions([spec('Voltage','50'),spec('Rated Voltage','16V')]).voltage,undefined);
});
test('additional dimensions constrain each other and clear without hiding families', () => {
  const parts = ['16V','50V'].map((volts,i) => ({family:'MLCC',...reviewedOptions([spec('Rated Voltage',volts),
    spec('Dielectric',i ? 'X7R':'C0G')])}));
  const selection = {family:'MLCC', voltage:'50 V'};
  assert.deepEqual(applySelection(parts,selection),[parts[1]]);
  assert.deepEqual(counts(getStepOptions(parts,selection).dielectric),{C0G:0,X7R:1});
  assert.equal(getStepOptions(parts,selection).family[0].count,2);
});
