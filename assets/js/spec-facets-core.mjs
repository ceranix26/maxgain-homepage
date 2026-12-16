// Approved public catalog consumer.
const REVIEW_STATES = new Set(['APPROVED', 'UNREVIEWED', 'REJECTED']);
const SIZE_SYSTEMS = new Set(['EIA-inch', 'metric', 'manufacturer-case']);
const OWN = (value, key) => Object.hasOwn(value, key);

function requireObject(value, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${path}: object required`);
  return value;
}

function requireKeys(value, required, allowed, path) {
  requireObject(value, path);
  for (const key of required) if (!OWN(value, key)) throw new Error(`${path}.${key}: required`);
  for (const key of Object.keys(value)) if (!allowed.includes(key)) throw new Error(`${path}.${key}: unknown field`);
}

function requireText(value, path) {
  if (typeof value !== 'string' || !value.trim() || /[\u0000-\u001f]/.test(value)) {
    throw new Error(`${path}: nonempty text required`);
  }
}

function requireTime(value, path) {
  requireText(value, path);
  if (!/^\d{4}-\d\d-\d\dT/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new Error(`${path}: date-time required`);
  }
}

export function canonicalDecimal(value) {
  const match = typeof value === 'string' &&
    /^(0|[1-9]\d*)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(value);
  if (!match) throw new Error('nonnegative decimal string required');
  const exponent = Number(match[3] || '0');
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 1000) throw new Error('invalid decimal exponent');
  let digits = `${match[1]}${match[2] || ''}`.replace(/^0+/, '');
  if (!digits) return '0e0';
  const trimmed = digits.replace(/0+$/, '');
  return `${trimmed}e${exponent - (match[2]?.length || 0) + digits.length - trimmed.length}`;
}

function requireDecimal(value, path, positive = false) {
  let canonical;
  try { canonical = canonicalDecimal(value); } catch { throw new Error(`${path}: nonnegative decimal string required`); }
  if (positive && canonical === '0e0') throw new Error(`${path}: invalid number`);
}

function validateEvidence(values, path, datasetKind, reviewTargetVersion) {
  if (!Array.isArray(values) || !values.length) throw new Error(`${path}: evidence required`);
  values.forEach((value, index) => {
    const at = `${path}[${index}]`;
    const archived = value && OWN(value, 'archiveSha256');
    const hashKey = archived ? 'archiveSha256' : 'sourceSha256';
    const timeKey = archived ? 'archivedAt' : 'retrievedAt';
    const fields = ['sourceLabel', 'rawValue', 'sourceUrl', hashKey, timeKey,
      'reviewTargetVersion', 'reviewStatus'];
    requireKeys(value, fields, fields, at);
    requireText(value.sourceLabel, `${at}.sourceLabel`);
    requireText(value.rawValue, `${at}.rawValue`);
    requireText(value.sourceUrl, `${at}.sourceUrl`);
    let url;
    try { url = new URL(value.sourceUrl); } catch { throw new Error(`${at}.sourceUrl: invalid URL`); }
    if (url.protocol !== 'https:' || url.username || url.password || url.hash ||
        (datasetKind === 'approved-catalog' && url.hostname.endsWith('.invalid'))) {
      throw new Error(`${at}.sourceUrl: approved HTTPS URL required`);
    }
    if (!/^[a-f0-9]{64}$/.test(value[hashKey])) throw new Error(`${at}.${hashKey}: SHA256 required`);
    requireTime(value[timeKey], `${at}.${timeKey}`);
    requireText(value.reviewTargetVersion, `${at}.reviewTargetVersion`);
    if (value.reviewTargetVersion !== reviewTargetVersion) throw new Error(`${at}.reviewTargetVersion: mismatched record version`);
    if (!REVIEW_STATES.has(value.reviewStatus)) throw new Error(`${at}.reviewStatus: unsupported`);
  });
}

const WR12_SIZE_REFERENCE = Object.freeze({
  policy_id: 'walsin-wr12-user-confirmed-size.v1',
  authority: 'USER_CONFIRMED_MAPPING',
  reference_url: 'https://www.passivecomponent.com/wp-content/uploads/chipR/ASC_WR.pdf',
  reference_document: 'ASC_WR_V34 Oct-2025',
  reference_pages: '3-4',
  pdf_capture_status: 'NOT_CAPTURED_NO_SHA_CLAIM'
});

function validateField(value, path, datasetKind, reviewTargetVersion, type, context = null) {
  const required = type === 'size' ? ['raw', 'normalized', 'system', 'evidence']
    : type === 'quantity' ? ['raw', 'normalizedValue', 'unit', 'evidence']
      : type === 'tolerance' ? ['raw', 'plusPercent', 'minusPercent', 'evidence']
        : type === 'frequency' ? ['raw', 'minMHz', 'maxMHz', 'evidence']
          : ['raw', 'normalized', 'evidence'];
  requireKeys(value, required, type === 'size' ? [...required, 'normalization_reference'] : required, path);
  requireText(value.raw, `${path}.raw`);
  if (type === 'quantity') {
    requireDecimal(value.normalizedValue, `${path}.normalizedValue`, value.unit === 'F');
    if (!['F', 'ohm'].includes(value.unit)) throw new Error(`${path}.unit: unsupported`);
  } else if (type === 'tolerance') {
    requireDecimal(value.plusPercent, `${path}.plusPercent`);
    requireDecimal(value.minusPercent, `${path}.minusPercent`);
  } else if (type === 'frequency') {
    requireDecimal(value.minMHz, `${path}.minMHz`);
    requireDecimal(value.maxMHz, `${path}.maxMHz`, true);
    if (!Number.isFinite(Number(value.maxMHz)) || Number(value.minMHz) > Number(value.maxMHz)) {
      throw new Error(`${path}: invalid frequency range`);
    }
  } else {
    requireText(value.normalized, `${path}.normalized`);
    if (type === 'family' && value.normalized.length > 80) throw new Error(`${path}.normalized: oversized family`);
    if (type === 'size' && !SIZE_SYSTEMS.has(value.system)) throw new Error(`${path}.system: required`);
  }
  validateEvidence(value.evidence, `${path}.evidence`, datasetKind, reviewTargetVersion);
  if (type === 'size' && OWN(value, 'normalization_reference')) {
    const reference = value.normalization_reference;
    const keys = Object.keys(WR12_SIZE_REFERENCE);
    requireKeys(reference, keys, keys, `${path}.normalization_reference`);
    if (keys.some(key => reference[key] !== WR12_SIZE_REFERENCE[key]) ||
        context?.manufacturer !== 'Walsin' || !context.partNumber.startsWith('WR12X') ||
        value.raw !== '1206(3216)' || value.normalized !== '1206' || value.system !== 'EIA-inch' ||
        value.evidence.some(proof => proof.sourceLabel.toLowerCase() !== 'size' || proof.rawValue !== '1206(3216)')) {
      throw new Error(`${path}.normalization_reference: unsupported or mismatched policy`);
    }
  }
}

export function validateFacetIndex(index, { expectedKind } = {}) {
  requireKeys(index, ['version', 'datasetKind', 'generatedAt', 'items'],
    ['version', 'datasetKind', 'generatedAt', 'items'], 'index');
  if (index.version !== 1) throw new Error('index.version: unsupported');
  if (!['synthetic-fixture', 'approved-catalog'].includes(index.datasetKind) ||
      (expectedKind && index.datasetKind !== expectedKind)) throw new Error('index.datasetKind: unexpected');
  requireTime(index.generatedAt, 'index.generatedAt');
  requireObject(index.items, 'index.items');
  const aliases = new Map();
  for (const [partNumber, item] of Object.entries(index.items)) {
    requireText(partNumber, 'index.items key');
    const path = `index.items[${partNumber}]`;
    requireKeys(item, ['manufacturer', 'aliases', 'parseStatus', 'reviewTargetVersion', 'reviewStatus', 'facets'],
      ['manufacturer', 'aliases', 'parseStatus', 'reviewTargetVersion', 'reviewStatus', 'facets', 'supplemental_specs'], path);
    requireText(item.manufacturer, `${path}.manufacturer`);
    requireText(item.reviewTargetVersion, `${path}.reviewTargetVersion`);
    if (!Array.isArray(item.aliases)) throw new Error(`${path}.aliases: array required`);
    item.aliases.forEach((alias, aliasIndex) => {
      const at = `${path}.aliases[${aliasIndex}]`;
      requireKeys(alias, ['partNumber', 'relation', 'reviewStatus', 'evidence'],
        ['partNumber', 'relation', 'reviewStatus', 'evidence'], at);
      requireText(alias.partNumber, `${at}.partNumber`);
      if (alias.relation !== 'LEGACY_TO_GPN') throw new Error(`${at}.relation: unsupported`);
      if (!REVIEW_STATES.has(alias.reviewStatus)) throw new Error(`${at}.reviewStatus: unsupported`);
      validateEvidence(alias.evidence, `${at}.evidence`, index.datasetKind, item.reviewTargetVersion);
    });
    if (new Set(item.aliases.map(alias => partKey(alias.partNumber))).size !== item.aliases.length) {
      throw new Error(`${path}.aliases: duplicate`);
    }
    if (!['PARSED_EXACT', 'REVIEW_REQUIRED'].includes(item.parseStatus)) throw new Error(`${path}.parseStatus: unsupported`);
    if (!REVIEW_STATES.has(item.reviewStatus)) throw new Error(`${path}.reviewStatus: unsupported`);
    if (OWN(item, 'supplemental_specs')) {
      if (!Array.isArray(item.supplemental_specs) || !item.supplemental_specs.length || item.supplemental_specs.length > 100) {
        throw new Error(`${path}.supplemental_specs: invalid list`);
      }
      const pairs = new Set();
      item.supplemental_specs.forEach((spec, position) => {
        const at = `${path}.supplemental_specs[${position}]`;
        const keys = ['label', 'raw_value', 'review_status', 'evidence'];
        requireKeys(spec, keys, keys, at);
        requireText(spec.label, `${at}.label`);
        requireText(spec.raw_value, `${at}.raw_value`);
        if (spec.label.length > 200 || spec.raw_value.length > 2000 || spec.review_status !== 'APPROVED') {
          throw new Error(`${at}: unapproved or oversized`);
        }
        const pair = JSON.stringify([spec.label, spec.raw_value]);
        if (pairs.has(pair)) throw new Error(`${at}: duplicate value`);
        pairs.add(pair);
        validateEvidence(spec.evidence, `${at}.evidence`, index.datasetKind, item.reviewTargetVersion);
        if (spec.evidence.some(proof => proof.reviewStatus !== 'APPROVED')) throw new Error(`${at}: unapproved evidence`);
      });
    }
    const f = item.facets;
    requireObject(f, `${path}.facets`);
    validateField(f.family, `${path}.facets.family`, index.datasetKind, item.reviewTargetVersion, 'family');
    const types = {size: 'size', capacitance: 'quantity', resistance: 'quantity',
      tolerance: 'tolerance', frequency: 'frequency'};
    requireKeys(f, ['family'], ['family', ...Object.keys(types)], `${path}.facets`);
    for (const [key, type] of Object.entries(types)) {
      if (!OWN(f, key)) continue;
      validateField(f[key], `${path}.facets.${key}`, index.datasetKind, item.reviewTargetVersion,
        type, { partNumber, manufacturer: item.manufacturer });
    }
    if ((f.capacitance && (f.capacitance.unit !== 'F' || f.resistance)) ||
        (f.resistance && f.resistance.unit !== 'ohm')) throw new Error(`${path}.facets: incompatible quantity`);
    if (index.datasetKind === 'approved-catalog' && (!isSelectable(item) || item.aliases.some(alias => !isApprovedAlias(alias)))) {
      throw new Error(`${path}: unapproved data cannot be published`);
    }
    for (const name of [partNumber, ...item.aliases.filter(isApprovedAlias).map(alias => alias.partNumber)]) {
      const key = partKey(name);
      const owner = aliases.get(key);
      if (owner && owner !== partNumber) throw new Error(`Conflicting alias: ${name}`);
      aliases.set(key, partNumber);
    }
  }
  return index;
}

export function validateInventory(inventory) {
  requireKeys(inventory, ['updatedAt', 'baseDate', 'source', 'totalPartNumbers', 'items'],
    ['updatedAt', 'baseDate', 'source', 'totalPartNumbers', 'items'], 'inventory');
  requireTime(inventory.updatedAt, 'inventory.updatedAt');
  requireText(inventory.baseDate, 'inventory.baseDate');
  requireText(inventory.source, 'inventory.source');
  requireObject(inventory.items, 'inventory.items');
  if (inventory.totalPartNumbers !== Object.keys(inventory.items).length) throw new Error('inventory count mismatch');
  for (const [partNumber, stock] of Object.entries(inventory.items)) {
    requireText(partNumber, 'inventory item key');
    requireKeys(stock, ['status', 'label', 'stockLevel'], ['status', 'label', 'stockLevel'], `inventory[${partNumber}]`);
    if (!['in-stock', 'out-of-stock', 'unknown'].includes(stock.status)) throw new Error(`inventory[${partNumber}].status`);
    requireText(stock.label, `inventory[${partNumber}].label`);
    if (typeof stock.stockLevel !== 'string') throw new Error(`inventory[${partNumber}].stockLevel`);
  }
  return inventory;
}

// Identity joins retain exact case, spacing, punctuation, and leading zeroes.
export const partKey = value => typeof value === 'string' ? value : null;
const valueKey = field => `${canonicalDecimal(field.normalizedValue)}:${field.unit}`;
const toleranceKey = field => `${canonicalDecimal(field.plusPercent)}:${canonicalDecimal(field.minusPercent)}`;
const frequencyKey = field => `${canonicalDecimal(field.minMHz)}:${canonicalDecimal(field.maxMHz)}`;

function isSelectable(item) {
  return item.parseStatus === 'PARSED_EXACT' && item.reviewStatus === 'APPROVED' &&
    Object.values(item.facets).every(field =>
      field.evidence.every(evidence => evidence.reviewStatus === 'APPROVED'));
}

function isApprovedAlias(alias) {
  return alias.reviewStatus === 'APPROVED' &&
    alias.evidence.every(evidence => evidence.reviewStatus === 'APPROVED');
}

// The inventory feed publishes bands, not quantities. Retain the first
// populated in-stock band in feed order, just as the part search does.
export function groupStock(entries) {
  if (entries.some(entry => entry.status === 'in-stock')) {
    const band = entries.find(entry => entry.status === 'in-stock' && entry.stockLevel);
    return {status: 'in-stock', stockLevel: band?.stockLevel || ''};
  }
  const out = entries.length > 0 && entries.every(entry => entry.status === 'out-of-stock');
  return {status: out ? 'out-of-stock' : 'unknown', stockLevel: ''};
}

export function joinApprovedFacets(inventory, index, { expectedKind } = {}) {
  validateInventory(inventory);
  validateFacetIndex(index, { expectedKind });
  const stock = new Map(Object.entries(inventory.items).map(([part, value]) => [partKey(part), { part, value }]));
  const rows = [];
  const counts = { catalogRecords: Object.keys(index.items).length, unreviewed: 0, noActiveInventoryMatch: 0, usable: 0 };
  for (const [canonicalPartNumber, item] of Object.entries(index.items)) {
    if (!isSelectable(item)) { counts.unreviewed += 1; continue; }
    // A verified Legacy number remains searchable even without its own stock record.
    const legacyPartNumbers = item.aliases.filter(isApprovedAlias).map(alias => alias.partNumber);
    const matched = [...new Set([canonicalPartNumber, ...legacyPartNumbers].map(partKey))]
      .map(key => stock.get(key)).filter(Boolean);
    if (!matched.length) { counts.noActiveInventoryMatch += 1; continue; }
    const f = item.facets;
    const quantity = f.capacitance || f.resistance;
    rows.push({
      canonicalPartNumber,
      legacyPartNumbers,
      inventoryPartNumbers: matched.map(entry => entry.part),
      manufacturer: item.manufacturer,
      family: f.family.normalized,
      size: f.size ? `${f.size.system}:${f.size.normalized}` : undefined,
      sizeLabel: f.size?.normalized,
      value: quantity ? valueKey(quantity) : undefined,
      valueLabel: quantity ? formatQuantity(quantity) : undefined,
      tolerance: f.tolerance ? toleranceKey(f.tolerance) : undefined,
      toleranceLabel: f.tolerance ? formatTolerance(f.tolerance) : undefined,
      frequency: f.frequency ? frequencyKey(f.frequency) : undefined,
      frequencyLabel: f.frequency ? `${decimalText(f.frequency.minMHz)}–${decimalText(f.frequency.maxMHz)} MHz` : undefined,
      status: groupStock(matched.map(entry => entry.value)).status
    });
  }
  counts.usable = rows.length;
  return { rows, counts };
}

function decimalText(value, shift = 0) {
  const [digits, power] = canonicalDecimal(value).split('e');
  if (digits === '0') return '0';
  const point = digits.length + Number(power) + shift;
  if (point > 40 || point < -40) return `${digits[0]}${digits.length > 1 ? `.${digits.slice(1)}` : ''}e${point - 1}`;
  if (point <= 0) return `0.${'0'.repeat(-point)}${digits}`;
  if (point >= digits.length) return digits + '0'.repeat(point - digits.length);
  return `${digits.slice(0, point)}.${digits.slice(point)}`;
}

function formatQuantity(field) {
  const [digits, power] = canonicalDecimal(field.normalizedValue).split('e');
  const magnitude = digits === '0' ? -Infinity : digits.length - 1 + Number(power);
  const units = field.unit === 'F'
    ? [[0, 'F'], [-3, 'mF'], [-6, 'µF'], [-9, 'nF'], [-12, 'pF']]
    : [[6, 'MΩ'], [3, 'kΩ'], [0, 'Ω']];
  const [unitPower, label] = units.find(([candidate]) => magnitude >= candidate) || units.at(-1);
  return `${decimalText(field.normalizedValue, -unitPower)} ${label}`;
}

function formatTolerance(field) {
  const plus = decimalText(field.plusPercent), minus = decimalText(field.minusPercent);
  return canonicalDecimal(field.plusPercent) === canonicalDecimal(field.minusPercent)
    ? `±${plus}%` : `+${plus}% / -${minus}%`;
}

export function applySelection(rows, selection = {}) {
  return rows.filter(row => (!selection.family || row.family === selection.family) &&
    (!selection.size || row.size === selection.size) &&
    (!selection.value || row.value === selection.value) &&
    (!selection.tolerance || row.tolerance === selection.tolerance) &&
    (!selection.frequency || row.frequency === selection.frequency));
}

function compareQuantityKeys(left, right) {
  const [a, aUnit] = left.split(':'), [b, bUnit] = right.split(':');
  if (aUnit !== bUnit || !['F', 'ohm'].includes(aUnit)) return null;
  if (a === '0e0' || b === '0e0') return Number(b === '0e0') - Number(a === '0e0');
  const [aDigits, aPower] = a.split('e'), [bDigits, bPower] = b.split('e');
  const scale = aDigits.length + Number(aPower) - bDigits.length - Number(bPower);
  const width = Math.max(aDigits.length, bDigits.length);
  return scale || aDigits.padEnd(width, '0').localeCompare(bDigits.padEnd(width, '0'));
}

function optionCounts(rows, key, labelKey = key) {
  const options = new Map();
  for (const row of rows) {
    const value = row[key];
    if (!value) continue;
    const entry = options.get(value) || { value, label: row[labelKey], count: 0 };
    entry.count += 1;
    options.set(value, entry);
  }
  return [...options.values()].sort((a, b) =>
    (key === 'value' ? compareQuantityKeys(a.value, b.value) : null) ??
    a.label.localeCompare(b.label, 'ko', { numeric: true }));
}

export function getStepOptions(rows, selection = {}) {
  const byFamily = applySelection(rows, { family: selection.family });
  const bySize = applySelection(byFamily, { size: selection.size });
  const byValue = applySelection(bySize, { value: selection.value });
  return {
    family: optionCounts(rows, 'family'),
    size: selection.family ? optionCounts(byFamily, 'size', 'sizeLabel') : [],
    value: selection.family ? optionCounts(bySize, 'value', 'valueLabel') : [],
    tolerance: selection.family ? optionCounts(byValue, 'tolerance', 'toleranceLabel') : [],
    frequency: selection.family ? optionCounts(bySize, 'frequency', 'frequencyLabel') : []
  };
}
