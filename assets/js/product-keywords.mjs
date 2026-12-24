import {electricalQuery} from './electrical.mjs?v=20261224';
import { canonicalDecimal } from './spec-facets-core.mjs?v=20261224';

// Keep the original, approved family key for links and filtering in either language.
const englishNames = new Map([
  ['집적 회로(IC)', 'Integrated circuits (ICs)'], ['RF 및 무선', 'RF and wireless'],
  ['8 비트 마이크로컨트롤러 - MCU', '8-bit Microcontrollers - MCU'],
  ['감시 회로', 'Supervisory Circuits'],
  ['공통 모드 초크 / 필터', 'Common Mode Chokes / Filters'],
  ['단일 색상 LED', 'Single Color LEDs'],
  ['로그 증폭기', 'Logarithmic Amplifiers'],
  ['모듈 커넥터 / 이더넷 커넥터', 'Modular / Ethernet Connectors'],
  ['박막 저항기 - SMD', 'Thin Film Resistors - SMD'],
  ['버퍼 및 라인 드라이버', 'Buffers and Line Drivers'],
  ['보드-보드 및 메자닌 커넥터', 'Board-to-Board and Mezzanine Connectors'],
  ['선형 전압 레귤레이터', 'Linear Voltage Regulators'],
  ['소신호 스위칭 다이오드', 'Small Signal Switching Diodes'],
  ['쇼트키 다이오드 및 정류기', 'Schottky Diodes and Rectifiers'],
  ['스위칭 전압 조정기', 'Switching Voltage Regulators'],
  ['신호 컨디셔닝', 'Signal Conditioning'],
  ['알루미늄 전해 커패시터 - 방사형 리드', 'Aluminum Electrolytic Capacitors - Radial Lead'],
  ['원통형 배터리 접점, 클립, 홀더 및 스프링', 'Cylindrical Battery Contacts, Clips, Holders and Springs'],
  ['위상 고정 루프 - PLL', 'Phase-Locked Loops - PLL'],
  ['카트리지 퓨즈', 'Cartridge Fuses'],
  ['코인셀 배터리 홀더', 'Coin Cell Battery Holders'],
  ['클럭 발생기 및 지원 제품', 'Clock Generators and Support Products'],
  ['토글 스위치', 'Toggle Switches'],
  ['트리머 저항기 - 스루 홀', 'Trimmer Resistors - Through Hole'],
  ['파워 인덕터 - SMD', 'Power Inductors - SMD'],
  ['페라이트 비드', 'Ferrite Beads'],
  ['표면 장착 퓨즈', 'Surface Mount Fuses'],
  ['퓨즈 클립', 'Fuse Clips'],
  ['플립 플롭', 'Flip-Flops'],
  ['헤더 및 와이어 하우징', 'Headers and Wire Housings'],
  ['후막 저항기 - SMD', 'Thick Film Resistors - SMD'],
  ['D-Sub 표준 커넥터', 'Standard D-Sub Connectors'],
  ['DC 팬', 'DC Fans'],
  ['ESD 보호 다이오드/TVS 다이오드', 'ESD Protection / TVS Diodes'],
  ['FFC / FPC 점퍼 케이블', 'FFC / FPC Jumper Cables'],
  ['FFC 및 FPC 커넥터', 'FFC and FPC Connectors'],
  ['LDO 전압 레귤레이터', 'LDO Voltage Regulators'],
  ['LED 조명 드라이버 IC', 'LED Lighting Driver ICs'],
  ['LED 조명 파이프', 'LED Light Pipes'],
  ['MEMS 발진기', 'MEMS Oscillators'],
  ['NFC/RFID 트랜스폰더 코일', 'NFC/RFID Transponder Coils'],
  ['NOR 플래시', 'NOR Flash'],
  ['NTC 서미스터', 'NTC Thermistors'],
  ['PCI 익스프레스 / PCI 커넥터', 'PCI Express / PCI Connectors'],
  ['PIN 다이오드', 'PIN Diodes'],
  ['RF MOSFET 트랜지스터', 'RF MOSFET Transistors'],
  ['RF 인덕터 - SMD', 'RF Inductors - SMD'],
  ['RF 케이블 어셈블리', 'RF Cable Assemblies'],
  ['USB 커넥터', 'USB Connectors']
]);

const koreanNames = new Map([
  ['Inductor', '인덕터'],
  ['Antenna', '안테나'],
  ['Chip Resistor', '칩 저항기'],
  ['Diplexer / Triplexer', '다이플렉서 / 트리플렉서'],
  ['EMI Filter', 'EMI 필터'],
  ['RF Balun', 'RF 발룬'],
  ['RF Balun Filter', 'RF 발룬 필터'],
  ['RF Coupler', 'RF 커플러'],
  ['RF Filter', 'RF 필터'],
  ['Single-Layer Capacitor', '단층 커패시터']
]);

export function familyLabel(value, english) {
  return (english ? englishNames : koreanNames).get(value) || value;
}

const fold = value => String(value ?? '').normalize('NFKC').toUpperCase()
  .replace(/[–−]/g, '-').replace(/\s+/g, '');

const familyTerm = text => fold(text).replaceAll('콘덴서', '커패시터').replaceAll('-', '');

export function familyMatches(value, input) {
  const query = familyTerm(input);
  const names = [familyLabel(value, true), familyLabel(value, false)];
  if (value === 'MLCC') names.push('적층 세라믹 커패시터', 'Multilayer Ceramic Capacitors');
  // "RF" is a technical abbreviation, also found inside unrelated words like "surface".
  if (query === 'RF') return names.some(name => /\bRF\b/i.test(name));
  return names.some(name => familyTerm(name).includes(query));
}

// Public product-family pages may exist before individual stock records.
const packagingPages = new Map([
  ['sensors', ['센서패키징', 'SENSORPACKAGING']],
  ['windows', ['윈도우및렌즈캡', '윈도우렌즈캡', 'WINDOWSANDLENSCAPS']],
  ['high-temperature', ['고온센서패키징', 'HIGHTEMPERATURESENSORPACKAGING', 'HEATAN']],
  ['optical', ['광학센서패키징', 'OPTICALSENSORPACKAGING']],
  ['integrated', ['통합센서패키징', 'INTEGRATEDSENSORPACKAGING']],
  ['mems', ['MEMS리드와윈도우', 'MEMS리드', 'MEMSLIDSANDWINDOWS']],
  ['lens-caps', ['렌즈캡', 'LENSCAPS', 'LENSCAP']],
  ['window-caps', ['윈도우및윈도우캡', '윈도우캡', 'WINDOWSANDWINDOWCAPS', 'WINDOWCAPS']],
  ['lightview', ['LIGHTVIEW', 'LIGHTVIEW패키지', 'LIGHTVIEWPACKAGES']]
]);

export function packagingGuide(query) {
  const term = familyTerm(query).replace(/[®·]/g, '');
  const name = term.replace(/^(?:SCHOTT(?!KY)|쇼트(?!키))(?:EP)?/, '');
  const part = name.replace(/^(?:밀폐형|HERMETIC)/, '');
  const base = '/manufacturers/schott';
  for (const [key, terms] of packagingPages) {
    if (terms.includes(part)) return base + (key === 'sensors' || key === 'windows' ? '#' : '/') + key;
  }
  return name !== term ? base : '';
}

const scales = { '': 0, p: -12, n: -9, u: -6, μ: -6, m: -3, k: 3, M: 6 };

// Exact decimal keys in the same units as the facet index. Do not match 1 nF in 11 nF,
// confuse mΩ and MΩ, or infer a unit from an unlabelled numeric field.
function quantityKey(input) {
  const match = /^((?:\d+(?:\.\d+)?|\.\d+))\s*([pnuμm]?f|[mk]?(?:Ω|ohms?))$/i.exec(input);
  if (!match) return null;
  const farads = /f$/i.test(match[2]);
  const prefix = match[2].replace(/(f|Ω|ohms?)$/i, '');
  const scale = scales[prefix === 'M' ? 'M' : prefix.toLowerCase()];
  const number = match[1].replace(/^0+(?=\d)/, '').replace(/^\./, '0.');
  return canonicalDecimal(number + 'e' + scale) + (farads ? ':F' : ':ohm');
}

// Preserve the prefix case: milli (m) and mega (M) differ by nine orders of magnitude.
function quantityText(text) {
  return text.normalize('NFKC').replace(/\s+/g, '').replace(/(?:ohms?|옴|ω)$/i, 'Ω')
    .replace(/[uU]/g, 'μ').replace(/[KPNF]/g, letter => letter.toLowerCase());
}

export function quantityMatches(option, query) {
  const text = quantityText(query).replace(/^\d{1,3}(?:,\d{3})+(?![\d,])/, n => n.replaceAll(',', ''));
  if (!text) return true;
  const key = quantityKey(text);
  if (key) return key === option.value;
  // Before the unit is complete, narrow the displayed numbers or unit names by prefix.
  const label = quantityText(option.label);
  const target = /^[\d.]/.test(text) ? label : label.replace(/^[\d.]+/, '');
  return target.startsWith(text.replace(/oh?$/i, 'Ω'));
}

function matchesQuantity(key, fields, row, specs) {
  if (row?.value) return row.value === key;
  // Only consult named specification values, never a substring in a part number.
  const unitField = fields.findIndex(v => /^cap unit of meas$/i.test(v));
  const unit = specs.find(s => /^cap unit of meas$/i.test(s.label))?.raw_value ||
    (unitField >= 0 && fields[unitField + 1]);
  const matches = (label, raw) => {
    const capacitance = key.endsWith(':F');
    if (!(capacitance ? /^(capacitance( value)?|정전용량)$/i : /^(resistance( value)?|저항값)$/i).test(label)) return false;
    let value = String(raw).normalize('NFKC').trim();
    if (capacitance && /^\d+(?:\.\d+)?$/.test(value) && /^[pnuµμm]?f$/i.test(unit)) value += unit.normalize('NFKC');
    return quantityKey(value) === key;
  };
  return specs.some(s => matches(s.label, s.raw_value)) || fields.some((v, i) => matches(v, fields[i + 1]));
}

export function createKeywordMatcher(raw) {
  const electricalMatch=electricalQuery(raw);
  const tokens = raw.normalize('NFKC').trim().split(/\s+/);
  const terms = [], quantities = [];
  for (let i = 0; i < tokens.length; i++) {
    let token = tokens[i];
    if (/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(token) && tokens[i + 1] && quantityKey(token + ' ' + tokens[i + 1])) {
      token += tokens[++i];
    }
    const key = quantityKey(token);
    if (key) quantities.push(key);
    else terms.push(fold(token));
  }

  return (fields, row, specifications = []) => {
    if (electricalMatch?.(row)) return true;
    if (!quantities.every(key => matchesQuantity(key, fields, row, specifications))) return false;
    if (!terms.length) return true;
    const values = fields.slice();
    if (row) values.push(row.sizeLabel, row.valueLabel, row.toleranceLabel, row.frequencyLabel,
      familyLabel(row.family, true), familyLabel(row.family, false));
    for (const spec of specifications) values.push(spec.label, spec.raw_value);
    const haystack = values.map(fold);
    // A SCHOTT manufacturer search must not pick up unrelated Schottky diodes.
    return terms.every(term => haystack.some(field =>
      term === 'SCHOTT' ? field.replaceAll('SCHOTTKY', '').includes(term) : field.includes(term)));
  };
}
