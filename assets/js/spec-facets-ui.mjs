import { applySelection, getStepOptions, joinApprovedFacets } from './spec-facets-core.mjs?v=20261203-archive';

const status = document.getElementById('specFacetsStatus');
const steps = document.getElementById('specFacetsSteps');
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

function render() {
  steps.replaceChildren();
  if (state === 'loading') {
    status.textContent = message('규격 정보를 확인하는 중입니다.', 'Checking specification data.');
    return;
  }
  if (state === 'unavailable') {
    status.textContent = message('규격 검색을 사용할 수 없습니다. Part Number 검색은 계속 사용할 수 있습니다.',
      'Specification search is unavailable. Part Number search remains available.');
    return;
  }
  if (!rows.length) {
    status.textContent = message('조건 검색 정보가 준비 중입니다. 품번으로 검색해 주세요.',
      'Specification filters are being prepared. Please search by part number.');
    return;
  }
  const selected = selection.family ? applySelection(rows, selection).length : rows.length;
  status.textContent = message(`검색 대상 ${rows.length}건 · 현재 선택 ${selected}건`,
    `${rows.length} searchable products · ${selected} current matches`);
  const options = getStepOptions(rows, selection);
  for (const key of order) {
    if (!options[key].length) continue;
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'spec-facets-step';
    const legend = document.createElement('legend');
    legend.textContent = key === 'value' && selection.family === 'MLCC'
      ? message('정전용량', 'Capacitance')
      : key === 'value' && selection.family === 'Chip Resistor' ? message('저항값', 'Resistance')
        : labels[key][english() ? 1 : 0];
    const choices = document.createElement('div');
    choices.className = 'spec-facets-choices';
    for (const option of options[key]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${option.label} (${option.count})`;
      button.setAttribute('aria-pressed', String(selection[key] === option.value));
      button.addEventListener('click', () => {
        const next = selection[key] === option.value ? '' : option.value;
        for (const later of order.slice(order.indexOf(key))) delete selection[later];
        if (next) selection[key] = next;
        render();
        if (selection.family) window.__maxgainFacetSearchReady.showFacetResults(applySelection(rows, selection));
        else window.__maxgainFacetSearchReady.showNormalSearch();
      });
      choices.append(button);
    }
    fieldset.append(legend, choices);
    steps.append(fieldset);
  }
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
    render();
  } catch (error) {
    console.error('Approved facet index rejected:', error);
    state = 'unavailable';
    render();
  }
}

document.addEventListener('maxgain-facet-search-ready', initialize);
new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
initialize();
