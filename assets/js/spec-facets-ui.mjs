import { facets } from './catalog-parts.mjs?v=ux-20261216';
import { applySelection, getStepOptions, joinApprovedFacets } from './spec-facets-core.mjs?v=stock-20261216';
import { familyLabel, familyMatches } from './product-keywords.mjs?v=stock-20261216';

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
const compact = window.matchMedia('(max-width: 560px)');
const selection = {};
let rows = [];
let familyQuery = '';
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

function applyFilters(restored = false) {
  if (selection.family) ready.showFacetResults(applySelection(rows, selection), selection, restored);
  else if (restored) ready.facetUnavailable();
  else ready.showNormalSearch();
}

function clearFrom(key) {
  for (const later of order.slice(order.indexOf(key))) delete selection[later];
}

function choose(key, value) {
  const next = selection[key] === value ? '' : value;
  const resetsLater = order.slice(order.indexOf(key) + 1).some(k => selection[k]);
  clearFrom(key);
  if (next) selection[key] = next;
  render(key);
  if (resetsLater) status.textContent += message(
    ' · 앞선 선택이 바뀌어 뒤에 선택한 조건을 해제했습니다.',
    ' · Changing an earlier selection cleared the filters that followed.');
  applyFilters();
}

function renderToolbar(options) {
  const toolbar = document.createElement('div');
  toolbar.className = 'spec-facets-tools';
  for (const family of ['MLCC', 'Chip Resistor']) {
    if (!options.some(option => option.value === family)) continue;
    const shortcut = document.createElement('button');
    shortcut.type = 'button';
    shortcut.value = family;
    shortcut.textContent = family;
    shortcut.setAttribute('aria-pressed', String(selection.family === family));
    shortcut.addEventListener('click', () => {
      familyQuery = '';
      choose('family', family);
      steps.querySelector(`.spec-facets-tools [value="${family}"]`)?.focus({ preventScroll: true });
    });
    toolbar.append(shortcut);
  }
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'spec-facets-skip';
  skip.textContent = message('결과로 건너뛰기 ↓', 'Skip to results ↓');
  skip.addEventListener('click', () => {
    const detail = document.querySelector('.has-open-detail #productDetailTitle');
    const target = detail && window.matchMedia('(max-width: 1049px)').matches
      ? detail : document.getElementById('resultsTitle');
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  });
  toolbar.append(skip);
  steps.append(toolbar);
}

// One Tab stop per list, regardless of the number of choices.
function enableKeyboard(choices) {
  const visible = () => [...choices.querySelectorAll('button:not([hidden])')];
  choices.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const buttons = visible();
    const index = buttons.indexOf(event.target);
    const columns = Math.max(1, getComputedStyle(choices).gridTemplateColumns.split(' ').length);
    const delta = { ArrowDown: columns, ArrowUp: -columns, ArrowLeft: -1, ArrowRight: 1 };
    const next = event.key === 'Home' ? buttons[0] : event.key === 'End' ? buttons.at(-1)
      : buttons[index + delta[event.key]];
    if (!next) return;
    event.target.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  });
  const buttons = visible();
  const selected = buttons.find(button => button.getAttribute('aria-pressed') === 'true');
  (selected || buttons[0]).tabIndex = 0;
}

function renderFamilyFilter(fieldset, choices) {
  const input = document.createElement('input');
  input.id = 'specFamilyFilter';
  input.type = 'search';
  input.placeholder = message('제품군 이름 검색', 'Filter product families');
  input.setAttribute('aria-label', input.placeholder);
  input.value = familyQuery;
  const empty = document.createElement('p');
  empty.setAttribute('role', 'status');
  empty.textContent = message('일치하는 제품군이 없습니다.', 'No matching families.');
  function filter() {
    familyQuery = input.value;
    let first, selected;
    let visible = 0;
    for (const button of choices.querySelectorAll('button')) {
      button.hidden = !familyMatches(button.value, familyQuery);
      button.tabIndex = -1;
      if (!button.hidden) {
        visible++;
        first ||= button;
        if (selection.family === button.value) selected = button;
      }
    }
    const total = choices.childElementCount;
    fieldset.querySelector('legend').textContent = message(...labels.family) +
      (visible === total ? ` (${total})` : ` (${visible}/${total})`);
    empty.hidden = Boolean(first);
    if (first) (selected || first).tabIndex = 0;
    choices.scrollTop = 0;
  }
  filter();
  input.addEventListener('input', filter);
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Enter' && choices.querySelectorAll('button:not([hidden])').length === 1) {
      event.preventDefault();
      const only = choices.querySelector('button:not([hidden])');
      if (only.value !== selection.family) only.click();
      steps.querySelector('#specFamilyFilter')?.focus({ preventScroll: true });
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      choices.querySelector('[tabindex="0"]')?.focus();
    }
  });
  fieldset.append(input, empty);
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
      choose(key, selection[key]);
      (activeFilters.querySelector('button') || steps.querySelector('button'))?.focus();
    });
    activeFilters.append(button);
  }
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'btn btn-outline';
  reset.textContent = message('모든 규격 조건 해제', 'Clear all specification filters');
  reset.addEventListener('click', () => {
    familyQuery = '';
    clearFrom('family');
    render('family');
    applyFilters();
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
  const total = rows.length.toLocaleString('en-US');
  const selected = applySelection(rows, selection).length.toLocaleString('en-US');
  status.textContent = selection.family
    ? message(`규격 검색 대상 ${total}건 중 ${selected}건 일치`, `${selected} ${selected === '1' ? 'match' : 'matches'} among ${total} parts with specifications`)
    : message(`규격이 등록된 ${total}개 품목에서 찾습니다. 전체 품목은 품번·키워드로 검색하세요.`,
      `Filter ${total} parts with specifications. For the full catalog, search by part number or keyword.`);
  const options = getStepOptions(rows, selection);
  for (const option of options.family) option.label = familyLabel(option.value, english());
  options.family.sort((a, b) => a.label.localeCompare(b.label, english() ? 'en' : 'ko'));
  renderActiveFilters(options);
  renderToolbar(options.family);
  for (const key of order) {
    if (!options[key].length) continue;
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'spec-facets-step';
    const legend = document.createElement('legend');
    legend.textContent = key === 'value' && selection.family === 'MLCC'
      ? message('정전용량', 'Capacitance')
      : key === 'value' && selection.family === 'Chip Resistor' ? message('저항값', 'Resistance')
        : key === 'size' ? sizeHeading(options.size) : labels[key][english() ? 1 : 0];
    fieldset.append(legend);
    if (compact.matches && key !== 'family') {
      const select = document.createElement('select');
      select.dataset.facet = key;
      select.setAttribute('aria-label', legend.textContent);
      select.append(new Option(message('전체', 'All'), ''));
      for (const option of options[key]) {
        select.append(new Option(`${option.label} (${option.count.toLocaleString('en-US')})`, option.value));
      }
      select.value = selection[key] || '';
      select.addEventListener('change', () => choose(key, select.value));
      if (activeList?.dataset.facet === key) focusTarget = select;
      fieldset.append(select);
      steps.append(fieldset);
      continue;
    }
    const choices = document.createElement('div');
    choices.className = 'spec-facets-choices';
    choices.dataset.facet = key;
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', legend.textContent);
    choices.setAttribute('aria-description', message('방향키로 이동하고 Enter로 선택하세요.',
      'Use the arrow keys to move and Enter to choose.'));
    for (const option of options[key]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = -1;
      button.value = option.value;
      const label = document.createElement('span');
      label.textContent = option.label;
      const count = document.createElement('span');
      count.className = 'spec-facets-choice-count';
      count.textContent = `(${option.count.toLocaleString('en-US')})`;
      button.append(label, count);
      if (activeList?.dataset.facet === key && activeValue === option.value) focusTarget = button;
      button.setAttribute('aria-pressed', String(selection[key] === option.value));
      button.addEventListener('click', () => choose(key, option.value));
      choices.append(button);
    }
    enableKeyboard(choices);
    if (key === 'family') renderFamilyFilter(fieldset, choices);
    fieldset.append(choices);
    steps.append(fieldset);
  }
  // Only measure after every fieldset has its final width; the family list changes columns.
  for (const choices of steps.querySelectorAll('.spec-facets-choices')) {
    const key = choices.dataset.facet;
    if (order.indexOf(key) < resetFrom) choices.scrollTop = previous.get(key) ?? 0;
  }
  keepSelectionInView();
  focusTarget?.focus({ preventScroll: true });
}

function keepSelectionInView() {
  for (const choices of steps.querySelectorAll('.spec-facets-choices')) {
    const selectedButton = choices.querySelector('[aria-pressed="true"]:not([hidden])');
    if (selectedButton) {
      const offset = selectedButton.getBoundingClientRect().top - choices.getBoundingClientRect().top;
      if (offset < 0 || offset + selectedButton.offsetHeight > choices.clientHeight) choices.scrollTop += offset;
    }
  }
}

let ready;

export function clearSelection() {
  if (!selection.family && !familyQuery) return;
  familyQuery = '';
  clearFrom('family');
  render();
}

export async function initializeFilters(search) {
  ready = search;
  try {
    const index = await facets();
    const result = joinApprovedFacets(ready.inventoryData, index,
      { expectedKind: 'approved-catalog' });
    rows = ready.setApprovedFacets(index, result.rows);
    state = 'ready';
    let dropped = false;
    for (const key of order) {
      const value = ready.restoredFacets?.[key];
      if (!value) continue;
      if (getStepOptions(rows, selection)[key].some(option => option.value === value)) selection[key] = value;
      else dropped = true;
    }
    render();
    if (dropped) status.textContent += message(
      ' · 현재 목록에 없는 조건은 제외했습니다.',
      ' · Filters unavailable in the current catalog were omitted.');
    if (ready.restoredFacets?.family) applyFilters(true);
    else ready.restorePosition();
  } catch (error) {
    console.error('Approved facet index rejected:', error);
    state = 'unavailable';
    render();
    ready.facetUnavailable();
  }
}

compact.addEventListener('change', () => render());
new ResizeObserver(keepSelectionInView).observe(steps);
new MutationObserver(() => render()).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
