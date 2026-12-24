import {enrich} from './verified-filters.mjs?v=20261224';
import { facets } from './catalog-parts.mjs?v=ux-20261216';
import { extraFilters, specKeys, restoreFilters, applySelection, getStepOptions, joinApprovedFacets } from './spec-facets-core.mjs?v=20261224';
import { familyLabel, familyMatches, quantityMatches } from './product-keywords.mjs?v=20261224';
import { groupFamilies } from './spec-family-groups.mjs?v=20261224';

const status = document.getElementById('specFacetsStatus');
const steps = document.getElementById('specFacetsSteps');
const searchHint = document.getElementById('specFacetsSearchHint');
const activeFilters = document.getElementById('specFacetsActive');
const order = ['family', ...specKeys];
const selection = {};
let ready;
let rows = [];
let state = 'loading';
let browsing = false;
let groupIndex = null;
let familyQuery = '';
let valueQuery = '';
let unit = '';
const english = () => document.documentElement.lang === 'en';
const message = (ko, en) => english() ? en : ko;
const number = count => count.toLocaleString('en-US');
const partCount = count => message(number(count) + '건', number(count) + (count === 1 ? ' part' : ' parts'));

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, onClick, className) {
  const node = element('button', className, text);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

function sizeHeading(options) {
  const formats = new Set(options.map(option => option.value.split(':', 1)[0]));
  const units = ['EIA-inch', 'metric', 'manufacturer-case'].filter(format => formats.has(format)).map(format => format === 'metric' ? 'mm' : format === 'EIA-inch'
    ? 'EIA-inch' : message('제조사 표기', 'Manufacturer code'));
  return message('크기', 'Size') + ' (' + units.join(' / ') + ')';
}

function applyFilters(restored = false) {
  if (selection.family) ready.showFacetResults(applySelection(rows, selection), selection, restored);
  else if (restored) ready.facetUnavailable();
  else ready.showNormalSearch();
}

function resetConditions() {
  for (const key of order) delete selection[key];
  valueQuery = unit = '';
}

function bringIntoView(node) {
  node.focus({ preventScroll: true });
  const bounds = node.getBoundingClientRect();
  const bottom = activeFilters.hidden ? window.innerHeight : Math.min(window.innerHeight, activeFilters.getBoundingClientRect().top);
  if (bounds.top < 96 || bounds.bottom > bottom) {
    node.scrollIntoView({ block: 'start', behavior: 'instant' });
  }
}

function showResults() {
  const detail = document.querySelector('.has-open-detail #productDetailTitle');
  const target = detail && window.matchMedia('(max-width: 1049px)').matches
    ? detail : document.getElementById('resultsTitle');
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'start' });
}

function chooseFamily(value) {
  const changed = selection.family !== value;
  if (changed) {
    resetConditions();
    selection.family = value;
  }
  browsing = false;
  render();
  if (changed) applyFilters();
  const heading = steps.querySelector('.spec-family-heading');
  bringIntoView(heading);
}

function choose(key, option) {
  if (!option.count && selection[key] !== option.value) return;
  if (selection[key] === option.value) delete selection[key];
  else selection[key] = option.value;
  if (key === 'value') {
    valueQuery = selection.value ? option.label : '';
    unit = '';
  }
  render();
  applyFilters();
  const list = steps.querySelector('[data-facet="' + key + '"]');
  if (!list) return bringIntoView(steps.querySelector(".spec-family-heading"));
  const previous = [...list.querySelectorAll('button')].find(item => item.value === option.value);
  bringIntoView(previous || list.querySelector('[tabindex="0"]') || steps.querySelector('.spec-family-heading'));
}

// Keep a single Tab stop in each grid. Disabled combinations stay visible.
function enableKeyboard(grid) {
  const items = [...grid.querySelectorAll('button')];
  const first = grid.querySelector('[aria-pressed="true"]') || grid.querySelector('button:enabled');
  if (!first) return;
  for (const item of items) item.tabIndex = item === first ? 0 : -1;
  grid.onkeydown = event => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const delta = { ArrowDown: columns, ArrowUp: -columns, ArrowLeft: -1, ArrowRight: 1 };
    const enabled = items.filter(item => !item.disabled);
    let next = event.key === 'Home' ? enabled[0] : event.key === 'End' ? enabled.at(-1) : null;
    if (!next) {
      let index = items.indexOf(event.target);
      do { index += delta[event.key]; } while (items[index]?.disabled);
      next = items[index];
    }
    if (!next) return;
    grid.querySelector('[tabindex="0"]').tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  };
}

function choicesGrid(key, label) {
  const grid = element('div', 'spec-facets-choices');
  grid.dataset.facet = key;
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', label);
  grid.setAttribute('aria-description', message('방향키로 이동하고 Enter로 선택하세요.',
    'Use the arrow keys to move and Enter to choose.'));
  return grid;
}

function filterInput(id, label, placeholder, value, onInput) {
  const input = element('input', 'spec-filter');
  input.id = id;
  input.type = 'search';
  input.placeholder = placeholder;
  input.setAttribute('aria-label', label);
  input.value = value;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.maxLength = 100;
  input.addEventListener('input', () => onInput(input.value));
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    const list = input.parentElement.querySelector('[data-facet]');
    if (!list) return;
    const buttons = list.querySelectorAll('button:enabled');
    if (event.key === 'Enter' && buttons.length === 1) {
      event.preventDefault();
      if (id === 'specFamilyFilter' || buttons[0].getAttribute('aria-pressed') !== 'true') buttons[0].click();
    } else if (event.key === 'ArrowDown' && buttons.length) {
      event.preventDefault();
      list.querySelector('[tabindex="0"]')?.focus();
    }
  });
  return input;
}

function choice(key, option) {
  const item = button('', () => key === 'family' ? chooseFamily(option.value) : choose(key, option));
  item.value = option.value;
  item.disabled = !option.count;
  item.setAttribute('aria-pressed', String(selection[key] === option.value));
  item.append(element('span', '', option.label), element('span', 'spec-facets-choice-count',
    '(' + number(option.count) + ')'));
  return item;
}

function renderBrowser(options) {
  const groups = groupFamilies(options, english());
  const families = element('div', 'spec-families');
  const panel = element('div');
  const input = filterInput('specFamilyFilter', message('제품군 이름 검색', 'Search product families'),
    message('제품군 검색   예) 저항, RF, USB', 'Find a family, e.g. resistor, RF, USB'), familyQuery,
    value => { familyQuery = value; groupIndex = null; refresh(); });

  function browse(index) {
    groupIndex = index;
    input.value = familyQuery = '';
    refresh();
    bringIntoView(panel.querySelector('[tabindex="0"]') || panel.querySelector('button'));
  }

  function refresh() {
    panel.replaceChildren();
    const group = groups.find(entry => entry.index === groupIndex);
    const query = familyQuery.trim();
    const heading = element('div', 'spec-facets-tools');
    const title = element('strong');
    title.setAttribute('role', 'status');
    heading.append(title);
    if (!query && !group && groupIndex !== 'all') {
      const shortcuts = element('div', 'spec-shortcuts');
      for (const key of ['MLCC', 'Chip Resistor']) {
        const option = options.find(item => item.value === key);
        if (!option) continue;
        const shortcut = button('', () => chooseFamily(key));
        shortcut.value = key;
        shortcut.append(element('strong', '', option.label), element('span', '', partCount(option.count)));
        shortcuts.append(shortcut);
      }
      title.textContent = message('분류별로 찾기', 'Browse by category');
      heading.append(button(message('전체 ' + options.length + '개 보기', 'All ' + options.length + ' families'),
        () => browse('all'), 'spec-link'));
      const categories = element('div', 'spec-groups');
      for (const entry of groups) {
        const category = button(entry.label, () => browse(entry.index));
        category.append(element('span', 'spec-group-count', entry.options.length));
        category.setAttribute('aria-label', entry.label + message(' 제품군 ' + entry.options.length + '개', ', ' + entry.options.length + ' families'));
        categories.append(category);
      }
      panel.append(shortcuts, heading, categories);
      return;
    }
    const matches = query ? options.filter(item => familyMatches(item.value, query)) : group?.options ?? options;
    const label = query ? message('검색 결과', 'Matching families') : group?.label ?? message('전체 제품군', 'All families');
    title.textContent = label + ' (' + matches.length + ')';
    heading.append(button(message('분류로 돌아가기', 'Back to categories'), () => browse(null), 'spec-link'));
    panel.append(heading);
    if (!matches.length) {
      panel.append(element('p', '', message('일치하는 제품군이 없습니다.', 'No matching families.')));
      return;
    }
    const grid = choicesGrid('family', label);
    for (const option of matches) grid.append(choice('family', option));
    enableKeyboard(grid);
    panel.append(grid);
  }

  if (selection.family) {
    const cancel = button(message('기존 선택으로 돌아가기', 'Keep current family'),
      () => chooseFamily(selection.family), 'spec-link');
    families.append(cancel);
  }
  families.append(input, panel);
  steps.append(families);
  refresh();
}

function renderStep(key, label, options) {
  const fieldset = element('fieldset', 'spec-facets-step spec-step-' + key);
  const legend = element('legend', '', label);
  const grid = choicesGrid(key, label);
  const empty = element('p', 'spec-no-match');
  empty.setAttribute('role', 'status');
  const pageSize = key === 'value' ? 9 : key === 'frequency' ? 12 : 9;
  let limit = pageSize;
  const more = button('', () => {
    const index = grid.childElementCount;
    limit += 24;
    refresh();
    grid.children[index]?.focus();
  }, 'spec-link');
  fieldset.append(legend);

  function refresh() {
    const query = key === 'value' && valueQuery.trim();
    let matches = options;
    if (key === 'value') {
      matches = options.filter(item => (!unit || item.label.endsWith(' ' + unit)) &&
        (!query || quantityMatches(item, query)));
    }
    const available = matches.filter(item => item.count);
    // Long lists only show possible values. Short lists keep the unavailable combinations in place.
    const visible = options.length > pageSize ? available.slice() : matches;
    const selectedIndex = visible.findIndex(item => item.value === selection[key]);
    // Keep a selected value reachable without expanding hundreds of earlier entries.
    if (selectedIndex >= pageSize) visible.unshift(...visible.splice(selectedIndex, 1));
    grid.replaceChildren(...visible.slice(0, limit).map(item => choice(key, item)));
    enableKeyboard(grid);
    grid.hidden = !visible.length;
    empty.hidden = Boolean(available.length);
    empty.textContent = matches.length
      ? message('다른 조건을 해제하면 선택할 수 있습니다.', 'Clear another filter to see available options.')
      : message('등록된 값이 없습니다. 숫자와 단위를 확인하세요.', 'No matches. Check the number and unit.');
    more.hidden = visible.length <= limit;
    more.textContent = message('더 보기', 'Show more') + ' (' + grid.childElementCount + '/' + visible.length + ')';
  }

  if (key === 'value') {
    const units = ['', ...new Set(options.map(option => option.label.split(' ').at(-1)))];
    const unitBar = element('div', 'spec-units');
    unitBar.setAttribute('role', 'group');
    unitBar.setAttribute('aria-label', message('표시 단위', 'Displayed unit'));
    function updateUnits() {
      for (const node of unitBar.children) node.setAttribute('aria-pressed', String(node.value === unit));
    }
    const numeric = text => /^[\d.,\s]*$/.test(text.normalize('NFKC'));
    const input = filterInput('specValueFilter', label + message(' 검색', ' search'),
      options[0].value.endsWith(':ohm') ? message('예) 10 kΩ 또는 10000 Ω', 'e.g. 10 kΩ or 10000 Ω')
        : message('예) 1 nF 또는 1000 pF', 'e.g. 1 nF or 1000 pF'), valueQuery,
      value => {
        valueQuery = value;
        if (!numeric(value)) unit = '';
        limit = pageSize;
        updateUnits();
        refresh();
      });
    for (const suffix of units) {
      const tab = button(suffix || message('전체', 'All'), () => {
        if (!numeric(valueQuery)) input.value = valueQuery = '';
        unit = suffix;
        limit = pageSize;
        updateUnits();
        refresh();
      });
      tab.value = suffix;
      unitBar.append(tab);
    }
    updateUnits();
    fieldset.append(input);
    if (units.length > 2) fieldset.append(unitBar);
  }
  fieldset.append(grid, empty, more);
  steps.append(fieldset);
  refresh();
}

function renderDetails(options, count) {
  const title = element('div', 'spec-facets-tools');
  const heading = element('h3', 'spec-family-heading', familyLabel(selection.family, english()));
  heading.tabIndex = -1;
  title.append(heading, button(message('제품군 변경', 'Change family'), () => {
    browsing = true;
    groupIndex = null;
    familyQuery = '';
    render();
    bringIntoView(steps.querySelector('#specFamilyFilter'));
  }, 'spec-link'));
  steps.append(title);

  const labels = {
    value: options.value[0]?.value.endsWith(':ohm') ? message('저항값', 'Resistance') : message('정전용량', 'Capacitance'),
    size: sizeHeading(options.size),
    tolerance: message('허용오차', 'Tolerance'),
    frequency: message('주파수 범위', 'Frequency range')
  };
  for (const [key, [ko, en]] of Object.entries(extraFilters)) labels[key] = message(ko, en);
  if (selection.family==='페라이트 비드') labels.testFrequency=message('임피던스 측정 주파수','Impedance test frequency');
  else if (options.testFrequency.some(o=>o.value.includes(' – '))) labels.testFrequency=message('표기 주파수 범위','Listed frequency range');
  for (const o of options.voltageType) if (o.value==='—') o.label=message('미표기','Unspecified');
  if (!count) {
    const notice=element('div','spec-conflict');
    notice.setAttribute('role','status');
    notice.append(element('strong','',message('일치하는 품목이 없습니다. 조건을 해제해 보세요.','No matches. Remove a filter to continue.')));
    for (const key of specKeys.filter(k=>selection[k])) {
      const alternative={...selection};
      delete alternative[key];
      const n=applySelection(rows,alternative).length;
      const label=labels[key]+' '+selection[key];
      notice.append(button(message(label+' 해제 시 '+number(n)+'건','Remove '+label+' · '+number(n)+' results'),
        ()=>choose(key,{value:selection[key]}),'spec-link'));
    }
    steps.append(notice);
  }
  if (options.span.length) steps.append(element('p','spec-span-note',message(
    '계산 폭은 표시 범위의 최댓값과 최솟값 차이입니다. 제조사 명시 대역폭과 다를 수 있습니다.',
    'Calculated span is the difference between frequency endpoints. It can differ from the specified bandwidth.')));
  for (const [key, label] of Object.entries(labels)) {
    if (options[key].length) renderStep(key, label, options[key]);
  }

  for (const key of order) {
    if (key === 'family' || !selection[key]) continue;
    const option = options[key].find(item => item.value === selection[key]) || {label:selection[key],value:selection[key]};
    if (key==='span') option.label=message('계산 폭 ','Span ')+option.label;
    const remove = button(option.label + ' ×', () => choose(key, option), 'spec-remove');
    remove.setAttribute('aria-label', message(option.label + ' 해제', 'Remove ' + option.label));
    activeFilters.append(remove);
  }
  const reset = button(message('전체 해제', 'Clear all'), () => {
    clearSelection();
    applyFilters();
    bringIntoView(steps.querySelector('#specFamilyFilter'));
  }, 'spec-link');
  activeFilters.append(reset, button(message('결과 ' + number(count) + '건 보기 ↓', 'Show ' + number(count) + (count === 1 ? ' result ↓' : ' results ↓')),
    showResults, 'spec-facets-skip'));
  if (activeFilters.querySelectorAll('.spec-remove').length>1) {
    const toggle=button('',()=>{
      activeFilters.classList.toggle('is-compact');
      updateToggle();
    },'spec-link spec-fold');
    function updateToggle() {
      const compact=activeFilters.classList.contains('is-compact');
      toggle.textContent=compact ? message('조건 펼치기','Show filters') : message('접기','Collapse');
      toggle.setAttribute('aria-expanded',String(!compact));
    }
    updateToggle();
    activeFilters.prepend(toggle);
  } else activeFilters.classList.remove('is-compact');
  activeFilters.hidden = false;
}

function render() {
  steps.replaceChildren();
  activeFilters.replaceChildren();
  activeFilters.hidden = true;
  searchHint.hidden = state !== 'ready' || !selection.family || browsing;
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
  const options = getStepOptions(rows, selection);
  if (selection.family && !browsing) {
    const count = applySelection(rows, selection).length;
    status.textContent = message('규격 검색 대상 ' + number(rows.length) + '건 중 ' + number(count) + '건 일치',
      number(count) + (count === 1 ? ' match' : ' matches') + ' among ' + number(rows.length) + ' parts with specifications');
    renderDetails(options, count);
    return;
  }

  status.textContent = message('제품군 ' + options.family.length + '개 · 규격 등록 품목 ' + number(rows.length) + '개',
    options.family.length + ' families · ' + number(rows.length) + ' parts with specifications');
  for (const option of options.family) option.label = familyLabel(option.value, english());
  options.family.sort((a, b) => a.label.localeCompare(b.label, english() ? 'en' : 'ko'));
  renderBrowser(options.family);
}

export function clearSelection() {
  if (!selection.family && !familyQuery && groupIndex === null) return;
  familyQuery = '';
  groupIndex = null;
  browsing = false;
  resetConditions();
  render();
}

export async function initializeFilters(search) {
  ready = search;
  try {
    const index = await facets();
    const result = joinApprovedFacets(ready.inventoryData, index,
      { expectedKind: 'approved-catalog' });
    await enrich(result.rows,index);
    rows = ready.setApprovedFacets(index, result.rows);
    state = 'ready';
    Object.assign(selection,restoreFilters(ready.restoredFacets,rows));
    if (selection.value) valueQuery=rows.find(r=>r.family===selection.family && r.value===selection.value)?.valueLabel||'';
    render();
    if (ready.restoredFacets?.family) applyFilters(true);
    else ready.restorePosition();
  } catch (error) {
    console.error('Approved facet index rejected:', error);
    state = 'unavailable';
    render();
    ready.facetUnavailable();
  }
}

new MutationObserver(() => render()).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
