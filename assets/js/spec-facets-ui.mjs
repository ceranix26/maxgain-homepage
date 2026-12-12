import { applySelection, getStepOptions, joinApprovedFacets } from './spec-facets-core.mjs?v=ux-20261212';

const status = document.getElementById('specFacetsStatus');
const steps = document.getElementById('specFacetsSteps');
const searchHint = document.getElementById('specFacetsSearchHint');
const activeFilters = document.getElementById('specFacetsActive');
const order = ['family', 'size', 'value', 'tolerance', 'frequency'];
const labels = {
  family: ['제품군', 'Product family'],
  size: ['크기', 'Size'],
  value: ['정전용량 / 저항값', 'Capacitance / resistance'],
  tolerance: ['허용오차', 'Tolerance'],
  frequency: ['주파수 범위', 'Frequency range']
};
const selection = {};
let rows = [];
let state = 'loading';

const english = () => document.documentElement.lang === 'en';
const message = (ko, en) => english() ? en : ko;

function sizeHeading(options) {
  const formats = new Set(options.map(option => option.value.split(':', 1)[0]));
  const units = ['EIA-inch', 'metric', 'manufacturer-case'].filter(format => formats.has(format)).map(format => format === 'metric' ? 'mm' : format === 'EIA-inch'
    ? 'EIA-inch' : message('제조사 표기', 'Manufacturer code'));
  const label = message(...labels.size);
  return formats.size === 1 && formats.has('manufacturer-case') ? label : `${label} (${units.join(' / ')})`;
}

function applyFilters(ready, restored = false) {
  if (selection.family) ready.showFacetResults(applySelection(rows, selection), selection, restored);
  else if (restored) ready.facetUnavailable();
  else ready.showNormalSearch();
}

function clearFrom(key) {
  for (const later of order.slice(order.indexOf(key))) delete selection[later];
}

function renderActiveFilters(options) {
  activeFilters.replaceChildren();
  activeFilters.hidden = !selection.family;
  if (activeFilters.hidden) return;
  for (const key of order) {
    if (!selection[key]) continue;
    const label = options[key].find(option => option.value === selection[key])?.label;
    if (!label) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-outline';
    button.textContent = message(`${label} 해제`, `Remove ${label}`);
    button.addEventListener('click', () => {
      clearFrom(key);
      render(key);
      applyFilters(window.__maxgainFacetSearchReady);
      (activeFilters.querySelector('button') || steps.querySelector('button'))?.focus();
    });
    activeFilters.append(button);
  }
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'btn btn-outline';
  reset.textContent = message('모든 규격 조건 해제', 'Clear all specification filters');
  reset.addEventListener('click', () => {
    clearFrom('family');
    render('family');
    applyFilters(window.__maxgainFacetSearchReady);
    steps.querySelector('button')?.focus();
  });
  activeFilters.append(reset);
}

function render(changed = null) {
  const previous = new Map([...steps.querySelectorAll('[data-facet]')].map(list => [list.dataset.facet, list.scrollTop]));
  const active = document.activeElement;
  const activeList = active?.closest('[data-facet]');
  const activeValue = active?.closest('button')?.value;
  const resetFrom = changed ? order.indexOf(changed) + 1 : order.length;
  let focusTarget;
  steps.replaceChildren();
  if (searchHint) searchHint.hidden = state !== 'ready' || !selection.family;
  if (state === 'loading') {
    status.textContent = message('규격 정보를 불러오는 중입니다.', 'Checking specification data.');
    return;
  }
  if (state === 'unavailable') {
    status.textContent = message('규격 필터를 불러오지 못했습니다. 검색창에서 제품을 찾아보세요.',
      'Specification search is unavailable. Part Number search remains available.');
    return;
  }
  if (!rows.length) {
    status.textContent = message('규격 필터를 준비 중입니다. 검색창에서 제품을 찾아보세요.',
      'Specification filters are being prepared. Please search by part number.');
    return;
  }
  const selected = selection.family ? applySelection(rows, selection).length : rows.length;
  status.textContent = message(selection.family ? `조건에 맞는 품목 ${selected.toLocaleString('ko-KR')}건` : `규격으로 검색할 수 있는 품목 ${rows.length.toLocaleString('ko-KR')}건`,
    `${rows.length} searchable products · ${selected} current matches`);
  const options = getStepOptions(rows, selection);
  renderActiveFilters(options);
  for (const key of order) {
    if (!options[key].length) continue;
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'spec-facets-step';
    const legend = document.createElement('legend');
    legend.textContent = key === 'value' && selection.family === 'MLCC'
      ? message('정전용량', 'Capacitance')
      : key === 'value' && selection.family === 'Chip Resistor' ? message('저항값', 'Resistance')
        : key === 'size' ? sizeHeading(options.size) : labels[key][english() ? 1 : 0];
    const choices = document.createElement('div');
    choices.className = 'spec-facets-choices';
    choices.dataset.facet = key;
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', legend.textContent);
    choices.tabIndex = 0;
    if (active === activeList && activeList?.dataset.facet === key) focusTarget = choices;
    for (const option of options[key]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.value = option.value;
      const label = document.createElement('span');
      label.textContent = option.label;
      const count = document.createElement('span');
      count.className = 'spec-facets-choice-count';
      count.textContent = `(${option.count})`;
      button.append(label, count);
      if (activeList?.dataset.facet === key && activeValue === option.value) focusTarget = button;
      button.setAttribute('aria-pressed', String(selection[key] === option.value));
      button.addEventListener('click', () => {
        const next = selection[key] === option.value ? '' : option.value;
        clearFrom(key);
        if (next) selection[key] = next;
        render(key);
        applyFilters(window.__maxgainFacetSearchReady);
      });
      choices.append(button);
    }
    fieldset.append(legend, choices);
    steps.append(fieldset);
    if (order.indexOf(key) < resetFrom) choices.scrollTop = previous.get(key) ?? 0;
  }
  focusTarget?.focus({ preventScroll: true });
}

async function initialize() {
  const ready = window.__maxgainFacetSearchReady;
  if (!ready) return;
  document.removeEventListener('maxgain-facet-search-ready', initialize);
  try {
    const response = await fetch('data/catalog-facet-index.v1.json', { cache: 'no-store' });
    if (response.status === 404) {
      state = 'ready';
      render();
      ready.facetUnavailable();
      return;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const index = await response.json();
    const result = joinApprovedFacets(ready.inventoryData, index,
      { expectedKind: 'approved-catalog' });
    rows = ready.setApprovedFacets(index, result.rows);
    state = 'ready';
    window.__maxgainFacetSearch = { onNormalSearch() {
      if (selection.family) {
        for (const key of order) delete selection[key];
        render();
      }
    } };
    for (const key of order) {
      const value = ready.restoredFacets?.[key];
      if (getStepOptions(rows, selection)[key].some(option => option.value === value)) selection[key] = value;
    }
    render();
    if (ready.restoredFacets?.family) applyFilters(ready, true);
    else ready.restorePosition();
  } catch (error) {
    console.error('Approved facet index rejected:', error);
    state = 'unavailable';
    render();
    ready.facetUnavailable();
  }
}

document.addEventListener('maxgain-facet-search-ready', initialize);
new MutationObserver(() => render()).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
initialize();
