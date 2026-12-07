const indexUrl = 'https://www.ceranix.co.kr/data/cross-reference-index.v1.json';
const productUrl = 'https://www.ceranix.co.kr/product-search';
const displayLimit = 25;
const form = document.getElementById('ceranixCrossForm');
const input = document.getElementById('ceranixCrossPart');
const status = document.getElementById('ceranixCrossStatus');
const results = document.getElementById('ceranixCrossResults');
let indexPromise;
let lastState;
let request = 0;

const label = (ko, en) => document.documentElement.lang === 'ko' ? ko : en;

function loadIndex() {
  indexPromise ??= fetch(indexUrl).then(async response => {
    if (!response.ok) throw new Error('Cross-reference index unavailable');
    const index = await response.json();
    if (index?.version !== 1 || index.matchType !== 'FiveSpecMatch' ||
        !index.items || typeof index.items !== 'object' || Array.isArray(index.items)) {
      throw new Error('Unsupported cross-reference index');
    }
    return index.items;
  }).catch(error => {
    indexPromise = undefined;
    throw error;
  });
  return indexPromise;
}

function findMatches(items, key) {
  const keys = Object.keys(items).filter(partKey => partKey !== key && partKey.includes(key)).sort();
  if (Object.hasOwn(items, key)) keys.unshift(key);

  const entries = [];
  let total = 0;
  for (const partKey of keys) {
    const groups = items[partKey];
    if (!groups || typeof groups !== 'object' || Array.isArray(groups)) continue;
    for (const [manufacturer, entry] of Object.entries(groups)) {
      if (typeof entry?.partNumber !== 'string' || !Array.isArray(entry.pdcCandidates) ||
          !entry.pdcCandidates.length ||
          !entry.pdcCandidates.every(part => typeof part === 'string' && part.trim())) continue;
      total += 1;
      if (entries.length < displayLimit) entries.push([manufacturer, entry]);
    }
  }
  return { entries, total };
}

function render(state) {
  lastState = state;
  results.replaceChildren();
  if (state === 'loading') {
    status.textContent = label('후보를 찾는 중입니다.', 'Looking up candidates.');
    return;
  }
  if (state === 'error') {
    status.textContent = label('후보 정보를 불러오지 못했습니다.', 'Candidate lookup is unavailable.');
    return;
  }
  if (!state.total) {
    status.textContent = label('일치하는 타사 품번이 없습니다.', 'No matching competitor part number.');
    return;
  }

  status.textContent = label(
    `타사 품번 ${state.total.toLocaleString('ko-KR')}건 일치 · ${state.entries.length}건 표시. 적용 전 CERANIX PDC 후보의 상세 사양을 확인하세요.`,
    `${state.total.toLocaleString('en-US')} competitor matches · showing ${state.entries.length}. Check the full specifications of CERANIX PDC candidates before substitution.`
  );
  for (const [manufacturer, entry] of state.entries) {
    const group = document.createElement('section');
    const title = document.createElement('h3');
    title.textContent = `${manufacturer} ${entry.partNumber}`;
    const list = document.createElement('ul');
    for (const part of entry.pdcCandidates) {
      const row = document.createElement('li');
      const link = document.createElement('a');
      const url = new URL(productUrl);
      url.searchParams.set('part', part);
      link.href = url.href;
      link.textContent = part;
      row.append(link);
      list.append(row);
    }
    group.append(title, list);
    results.append(group);
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const version = ++request;
  const key = input.value.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!key) {
    render({ entries: [], total: 0 });
    return;
  }

  render('loading');
  try {
    const items = await loadIndex();
    if (version !== request) return;
    render(findMatches(items, key));
  } catch {
    if (version === request) render('error');
  }
});

window.addEventListener('maxgain:languagechange', () => {
  if (lastState) render(lastState);
});
