import { electricalQuery, electricalSelection } from './electrical.mjs?v=20261224';
import { createKeywordMatcher, familyLabel, packagingGuide } from './product-keywords.mjs?v=20261224';
import { groupStock, specKeys } from './spec-facets-core.mjs?v=20261224';

(() => {
  const $ = id => document.getElementById(id), keywordInput = $('keyword'), summary = $('searchSummary'), results = $('results'), featuredTrack = $('featuredTrack'), featuredViewport = $('featuredViewport');
  let inventoryItems = [], featuredItems = [], productSpecs = {}, productAliasMap = {}, productAliasData = { aliases: {} }, productCandidates = {}, manufacturerMap = {}, productItemGroups = {}, productByPartNumberKey = new Map(), inventorySource = {}, loaded = false, featuredAutoTimer = null, featuredAutoPaused = false, selectedPartNumber = '', exclusionDiagnosticLogged = false, currentMatches = [], approvedFacetByInventoryPart = new Map(), approvedCanonicalByPart = new Map(), displaySpecsByInventoryPart = new Map();
  const nonProductPatterns = ['택배', '배송', '운임', '수수료', '포장비', '작업비', '가공비', '금형비','샘플', 'SHIPPING', 'FREIGHT', 'DELIVERY', 'HANDLING', 'TOOLING', 'SAMPLE', 'FILTER TAPE', 'ADAPTER', 'TOOL', 'CHIP외'];
  const productDetailContent = $('productDetailContent');
  const sourcingInquiry = $('sourcingInquiry');
  const quoteListLink = $('quoteListLink');
  const quoteListStatus = $('quoteListStatus');
  const quoteList = window.maxgainQuoteList;
  const searchStateKey = 'maxgain-product-search.v1';
  const pageControls = $('searchPages');
  const workspace = $('searchWorkspace');
  const narrowDetail = window.matchMedia('(max-width: 1049px)');
  const params = new URLSearchParams(location.search);
  const linkedFacets = Object.fromEntries(['family', ...specKeys]
    .filter(key => params.has(key)).map(key => [key, params.get(key)]));
  const facetToggle = $('specFacetsTitle');
  const facetPanel = $('specPanel');
  const fromSpecs = location.hash === '#specFacetsTitle';
  const navigation = performance.getEntriesByType('navigation')[0]?.type;
  const returning = navigation === 'reload' || navigation === 'back_forward';
  let restored = {};
  try { restored = JSON.parse(sessionStorage.getItem(searchStateKey)) || {}; } catch {}
  if (returning && history.state?.productSearch?.url === location.href) {
    restored = history.state.productSearch;
  } else if (params.has('q') || linkedFacets.family || fromSpecs || (returning && restored.url !== location.href)) {
    restored = {
      keyword: params.get('q')?.trim().slice(0, 300) || '',
      facets: params.has('q') ? {} : linkedFacets,
      selected: params.get('part'), page: Number(params.get('page')),
      pageSize: Number(params.get('limit')), detailOpen: params.has('part') && params.get('view') !== 'list',
      filtersOpen: fromSpecs || Boolean(linkedFacets.family && params.get('filters') !== 'closed')
    };
  }
  let pageSize = restored.pageSize === 50 ? 50 : 25;
  let currentPage = Number.isSafeInteger(restored.page) && restored.page > 0 ? restored.page : 1;
  let searchTerm = typeof restored.keyword === 'string' ? restored.keyword : '';
  let facetSelection = {};
  let detailOpen = restored.detailOpen === true;
  let inventoryDate = null;
  let facetsReady = false;
  let facetsFailed = false;
  let searchIndexReady = false;
  let searchIndexFailed = false;
  let indexPromise;
  $('searchPageSize').value = String(pageSize);
  keywordInput.value = searchTerm;
  selectedPartNumber = typeof restored.selected === 'string' ? restored.selected : '';

  function toggleFacets(open) {
    facetPanel.hidden = !open;
    facetToggle.setAttribute('aria-expanded', String(open));
  }
  toggleFacets(restored.filtersOpen ?? Boolean(restored.facets?.family));
  facetToggle.addEventListener('click', () => { toggleFacets(facetPanel.hidden); rememberSearch(); });
  $('retrySpecs').addEventListener('click', () => {
    toggleFacets(true);
    (facetPanel.querySelector('input, button') || facetToggle).focus();
    facetToggle.scrollIntoView({ block: 'start' });
  });

  function rememberSearch() {
    if (!loaded || !facetsReady) return;
    const activeCount = Object.keys(facetSelection).length;
    facetToggle.textContent = msg(facetToggle.dataset.ko, facetToggle.dataset.en) + (activeCount ? ` (${activeCount})` : '');
    const url = new URL(location.href);
    for (const key of ['q', 'family', ...specKeys, 'limit', 'page', 'part', 'view', 'filters']) {
      url.searchParams.delete(key);
    }
    if (searchTerm) url.searchParams.set('q', searchTerm);
    if (stockFilter.checked) url.searchParams.set('stock', '1');
    else url.searchParams.delete('stock');
    if (facetSelection.family) {
      for (const [key, value] of Object.entries(facetSelection)) if (value) url.searchParams.set(key, value);
      if (facetPanel.hidden) url.searchParams.set('filters', 'closed');
    }
    if (pageSize !== 25) url.searchParams.set('limit', pageSize);
    if (currentPage > 1) url.searchParams.set('page', currentPage);
    if (selectedPartNumber) {
      url.searchParams.set('part', selectedPartNumber);
      if (!detailOpen) url.searchParams.set('view', 'list');
    }
    if (url.hash === '#specFacetsTitle' && (facetPanel.hidden || facetSelection.family)) url.hash = '';
    const state = {
      url: url.href, keyword: searchTerm, facets: facetSelection, pageSize, page: currentPage,
      selected: selectedPartNumber, detailOpen, filtersOpen: !facetPanel.hidden, top: window.scrollY
    };
    try { sessionStorage.setItem(searchStateKey, JSON.stringify(state)); } catch {}
    try { history.replaceState({ ...history.state, productSearch: state }, '', url); } catch {}
  }
  function restorePosition() {
    if (Number.isFinite(restored.top)) {
      const top = restored.top;
      requestAnimationFrame(() => window.scrollTo({ top, behavior: 'instant' }));
    }
    restored = {};
  }
  function inventoryTimestamp() {
    if (!inventoryDate) return '';
    return new Intl.DateTimeFormat(lang() === 'en' ? 'en-GB' : 'ko-KR', {
      timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).format(inventoryDate);
  }
  let inventoryLoadFailed = false;
  const inventoryErrorMessage = () => msg('재고 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.', 'Inventory data could not be loaded. Please try again later.');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lang = () => document.documentElement.lang === 'en' ? 'en' : 'ko', msg = (ko, en) => lang() === 'en' ? en : ko, normalize = v => String(v ?? '').trim().toUpperCase().replace(/\s+/g, ''), partNumberKey = v => String(v ?? '').trim().toUpperCase();
  function buildProductAliasMap(aliasData = null) {
    const map = new Map(), conflicts = new Set();
    const addAlias = (alias, primary) => {
      if (typeof alias !== 'string' || typeof primary !== 'string' || !alias.trim() || !primary.trim()) return;
      const normalizedAlias = partNumberKey(alias), normalizedPrimary = partNumberKey(primary);
      if (!normalizedAlias || !normalizedPrimary || conflicts.has(normalizedAlias)) return;
      const existing = map.get(normalizedAlias);
      if (existing && partNumberKey(existing) !== normalizedPrimary) {
        map.delete(normalizedAlias);
        conflicts.add(normalizedAlias);
        console.warn(`Conflicting product alias ignored: ${alias}`);
        return;
      }
      map.set(normalizedAlias, primary.trim());
    };
    Object.entries((aliasData || productAliasData).aliases || {}).forEach(([alias, primary]) => addAlias(alias, primary));
    Object.entries(productSpecs).forEach(([partNumber, details]) => {
      const partNumbers = details?.partNumbers;
      if (!partNumbers || typeof partNumbers !== 'object' || Array.isArray(partNumbers)) return;
      const primary = typeof partNumbers.primary === 'string' && partNumbers.primary.trim()
        ? partNumbers.primary.trim()
        : partNumber;
      addAlias(partNumber, primary);
      for (const alias of [...(Array.isArray(partNumbers.legacy) ? partNumbers.legacy : []), ...(Array.isArray(partNumbers.aliases) ? partNumbers.aliases : [])]) {
        addAlias(alias, primary);
      }
    });
    productAliasMap = Object.fromEntries(map);
  }
  function getPrimaryPartNumber(partNumber) {
    const details = productSpecs[partNumber];
    const declaredPrimary = typeof details?.partNumbers?.primary === 'string'
      ? details.partNumbers.primary.trim()
      : '';
    return approvedCanonicalByPart.get(partNumber) || productAliasMap[partNumberKey(partNumber)] || declaredPrimary || partNumber;
  }
  function getPartNumberDetails(partNumber) {
    if (productSpecs[partNumber]) return productSpecs[partNumber];
    const inventoryMatch = productByPartNumberKey.get(partNumberKey(partNumber)) || inventoryItems.find(item =>
      item.partNumbers.some(alias => partNumberKey(alias) === partNumberKey(partNumber))
    );
    if (!inventoryMatch) return undefined;
    return productSpecs[inventoryMatch.partNumber] ||
      inventoryMatch.inventoryPartNumbers.map(alias => productSpecs[alias]).find(Boolean);
  }
  function isNonProductPartNumber(partNumber) {
    const normalizedPartNumber = String(partNumber ?? '').trim().toLocaleUpperCase();
    return nonProductPatterns.some(pattern =>
      normalizedPartNumber.includes(pattern.toLocaleUpperCase())
    );
  }
  function createProductInventory(items) {
    const groups = new Map();
    const excludedPartNumbers = new Set();
    const aliasesByPrimary = new Map();
    for (const [alias, primary] of Object.entries(productAliasMap)) {
      const key = partNumberKey(primary);
      if (!aliasesByPrimary.has(key)) aliasesByPrimary.set(key, []);
      aliasesByPrimary.get(key).push(alias);
    }
    for (const [partNumber, info] of Object.entries(items || {})) {
      if (isNonProductPartNumber(partNumber)) {
        excludedPartNumbers.add(partNumber.trim().toLocaleUpperCase());
        continue;
      }
      const primary = getPrimaryPartNumber(partNumber);
      const key = partNumberKey(primary);
      if (!groups.has(key)) {
        groups.set(key, {
          partNumber: primary,
          normalized: normalize(primary),
          partNumbers: [],
          inventoryPartNumbers: [],
          stockEntries: []
        });
      }
      const product = groups.get(key);
      product.partNumbers.push(partNumber);
      product.inventoryPartNumbers.push(partNumber);
      product.stockEntries.push({
        status: info?.status,
        stockLevel: info?.stockLevel || ''
      });
    }
    for (const product of groups.values()) {
      const details = productSpecs[product.partNumber] ||
        product.inventoryPartNumbers.map(part => productSpecs[part]).find(Boolean);
      const partNumbers = details?.partNumbers;
      const declaredPrimary = approvedCanonicalByPart.get(product.inventoryPartNumbers[0]) ||
        (typeof partNumbers?.primary === 'string' && partNumbers.primary.trim()
          ? partNumbers.primary.trim() : product.partNumber);
      product.partNumber = declaredPrimary;
      product.partNumbers.push(declaredPrimary);
      const approved = approvedFacetForItem(product);
      const catalogLegacy = approved && !approved.synthetic && approved.row.canonicalPartNumber === declaredPrimary
        ? approved.row.legacyPartNumbers : [];
      const legacy = [...(Array.isArray(partNumbers?.legacy) ? partNumbers.legacy : []), ...catalogLegacy];
      product.legacyKeys = new Set(legacy.map(partNumberKey).filter(key => key && key !== partNumberKey(declaredPrimary)));
      product.partNumbers.push(...legacy);
      product.partNumbers.push(...(Array.isArray(partNumbers?.aliases) ? partNumbers.aliases : []));
      product.partNumbers.push(...(aliasesByPrimary.get(partNumberKey(declaredPrimary)) || []));
      product.partNumbers = [...new Map(product.partNumbers
        .filter(value => typeof value === 'string' && value.trim())
        .map(value => [partNumberKey(value), value.trim()])).values()];
      product.searchTerms = [...new Set(product.partNumbers.map(normalize))];
      product.normalized = normalize(declaredPrimary);
      // These are different names for one product. Candidate part numbers never enter the group.
      Object.assign(product, groupStock(product.stockEntries));
      delete product.stockEntries;
    }
    if (!exclusionDiagnosticLogged) {
      console.info(`Excluded non-product entries: ${excludedPartNumbers.size}`);
      exclusionDiagnosticLogged = true;
    }
    return [...groups.values()];
  }
  function isJohansonProduct(item) {
    return [item.partNumber, ...(item.inventoryPartNumbers || []), ...(item.partNumbers || [])]
      .some(part => /^Johanson/i.test(manufacturerMap[partNumberKey(part)] || ''));
  }
  async function loadProductManufacturers() {
    try {
      const response = await fetch('data/product-manufacturers.json');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      manufacturerMap = Object.fromEntries(Object.entries(data.items || {}).map(([part, info]) => [partNumberKey(part), info?.manufacturer || '']));
    } catch (error) {
      console.warn('Product manufacturers could not be loaded:', error);
    }
  }
  async function loadProductItemGroups() {
    try {
      const response = await fetch('data/product-item-groups.json');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!data.items || typeof data.items !== 'object' || Array.isArray(data.items)) throw new Error('Invalid product item groups format');
      productItemGroups = Object.fromEntries(Object.entries(data.items).map(([part, groups]) => [
        partNumberKey(part),
        [...new Set((Array.isArray(groups) ? groups : [groups]).map(group => String(group ?? '').trim()).filter(Boolean))]
      ]));
    } catch (error) {
      console.warn('ECOUNT item groups could not be loaded:', error);
    }
  }
  function refreshInventoryProducts() {
    inventoryItems = createProductInventory(inventorySource);
    productByPartNumberKey = new Map(inventoryItems.flatMap(item => item.partNumbers.map(part => [partNumberKey(part), item])));
    featuredItems = randomSample(inventoryItems.filter(item => item.status === 'in-stock' && isJohansonProduct(item)), 30);
    renderFeatured();
    if (!facetSelection.family && !restored.facets?.family) renderSearch(true);
  }
  function approvedFacetForItem(item) {
    const matches = new Set(item.inventoryPartNumbers.map(part => approvedFacetByInventoryPart.get(part)).filter(Boolean));
    return matches.size === 1 ? [...matches][0] : null;
  }
  function displaySpecsForItem(item) {
    const matches = new Set(item.inventoryPartNumbers.map(part => displaySpecsByInventoryPart.get(part)).filter(Boolean));
    const facet = approvedFacetForItem(item);
    if (matches.size > 1 && (!facet || [...matches].some(entry => entry.manufacturer !== facet.row.manufacturer))) return null;
    const display = displaySpecsByInventoryPart.get(item.partNumber) || [...matches][0];
    if (facet && display && facet.row.manufacturer !== display.manufacturer) return null;
    const supplemental = !facet?.synthetic && Array.isArray(facet?.source.supplemental_specs)
      ? facet.source.supplemental_specs : [];
    if (!display && !supplemental.length) return null;
    const values = new Map();
    for (const spec of [...(display?.specifications || []), ...supplemental]) {
      if (/^(?:none|n\/a|not specified|-)$/i.test(spec.raw_value.trim())) continue;
      const key = JSON.stringify([spec.label, spec.raw_value]);
      if (!values.has(key)) values.set(key, spec);
    }
    return { manufacturer: display?.manufacturer || facet.row.manufacturer, specifications: [...values.values()] };
  }
  function prepareKeywordIndex() {
    if (indexPromise || !loadDisplay) return;
    indexPromise = loadDisplay().then(joined => {
      displaySpecsByInventoryPart = joined;
      searchIndexReady = true;
    }).catch(error => {
      console.warn('Supplemental specification search unavailable', error);
      searchIndexFailed = true;
    }).finally(() => {
      if (searchTerm && !facetSelection.family) renderSearch(true);
    });
  }
  function specKey(label) {
    const key = String(label).toLowerCase().replace(/[^a-z0-9가-힣]+/g, ' ').trim();
    if (/^(size|case size|size for capacitors eia|크기)$/.test(key)) return 'size';
    if (/^(resistance|resistance value|저항값)$/.test(key)) return 'resistance';
    if (/^(capacitance|capacitance value|정전용량)$/.test(key)) return 'capacitance';
    if (/^(tolerance|허용오차|공차)$/.test(key)) return 'tolerance';
    if (/^(tcr|temp coefficient)$/.test(key)) return 'tcr';
    if (/^(rated power|power rating)$/.test(key)) return 'power';
    if (/^(voltage|rated voltage)$/.test(key)) return 'voltage';
    if (/^(operating temp range|operating temperature)$/.test(key)) return 'operating-temperature';
    if (/^(product subfamily|product family|family)$/.test(key)) return 'family';
    return key;
  }
  const specLabelsKo = {
    type: '유형', function: '기능', protocol: '통신 규격', 'logic type': '논리 유형', 'amplifier type': '증폭기 유형',
    current: '표기 전류', 'listed voltage': '표기 전압', category: '분류', description: '제품 설명', source: '출처', dielectric: '유전체', 'temperature characteristic': '온도 특성',
    inductance: '인덕턴스', 'current rating': '정격전류', 'saturation current': '포화전류', dcr: '직류 저항', impedance: '임피던스',
    frequency: '주파수', bandwidth: '대역폭', 'insertion loss': '삽입손실', polarity: '극성', 'drain voltage': '드레인 전압',
    'drain current': '드레인 전류', 'rds on': '온저항', positions: '핀 수', pitch: '피치', 'connector type': '결합 방식',
    mounting: '실장 방식', package: '패키지', 'device package': '소자 패키지', 'supply voltage': '공급전압',
    'case size eia': '크기 (EIA)', 'temperature coefficient': '온도계수',
    size: '크기', resistance: '저항값', capacitance: '정전용량', tolerance: '허용오차',
    'frequency range': '주파수 범위', tcr: '저항 온도계수',
    'dielectric temp coefficient': '유전체 온도 특성', voltage: '전압',
    power: '정격 전력', 'operating-temperature': '동작 온도', family: '제품군',
    series: '시리즈', termination: '종단 처리', packaging: '포장'
  };
  function formatSpecRows(rows, partNumber) {
    const order = [
      'size', 'case size eia', 'resistance', 'capacitance', 'inductance', 'impedance', 'tolerance',
      'voltage', 'dielectric', 'temperature characteristic', 'temperature coefficient', 'dielectric temp coefficient',
      'power', 'tcr', 'current rating', 'saturation current', 'current', 'dcr', 'frequency range', 'frequency',
      'bandwidth', 'insertion loss', 'polarity', 'drain voltage', 'listed voltage', 'drain current', 'rds on',
      'positions', 'pitch', 'connector type', 'mounting', 'package', 'supply voltage',
      'operating-temperature', 'family', 'series', 'termination', 'packaging'
    ];
    const secondary = /^(schedule b|itar|eccn|harmonization|country of origin|rohs compliance|reach|aec q200 qualified|part weight mg|packaged weight lb|product release date|lead time typical weeks|ncnr|marking|standard item|packaging qty|storage temp range|specification number)/;
    const capUnit = rows.find(([label]) => specKey(label) === 'cap unit of meas')?.[1];
    const explicitUnit = typeof capUnit === 'string' && /^(F|mF|uF|µF|μF|nF|pF)$/.test(capUnit.trim())
      ? capUnit.trim() : '';
    const canPairUnit = explicitUnit && rows.some(([label, value]) =>
      specKey(label) === 'capacitance' && /^\d+(?:\.\d+)?$/.test(String(value).trim()));
    const seen = new Set(), formatted = [];
    for (const [label, value] of rows) {
      const name = String(label).trim(), key = specKey(name);
      if (key === 'cap unit of meas' && canPairUnit) continue;
      const original = String(value).trim();
      let raw = key === 'capacitance' && canPairUnit && /^\d+(?:\.\d+)?$/.test(original)
        ? `${original} ${explicitUnit}` : original;
      // The official exact-part page gives 250.0V and Ni/Sn (RoHS) in its description.
      // This is a part-specific annotation, not a general interpretation of termination code 68.
      if (partNumber === 'QSCP251Q100J1GV001T' && key === 'voltage' && original === '250.0') raw = original + ' V';
      if (key === 'termination' && /^\d+$/.test(original)) {
        raw = partNumber === 'QSCP251Q100J1GV001T' && original === '68'
          ? '68 · Ni/Sn (RoHS)'
          : msg(`코드 ${original} · 설명 확인 필요`, `Code ${original} · interpretation unverified`);
      }
      if (key === 'size' && /\(eia\)/i.test(name)) raw += ' (EIA)';
      if (key === 'web page link') continue;
      if (!name || !raw || seen.has(JSON.stringify([key, raw]))) continue;
      seen.add(JSON.stringify([key, raw]));
      const displayLabel = lang() === 'ko' && Object.hasOwn(specLabelsKo, key) ? specLabelsKo[key] : name;
      formatted.push({ label: displayLabel, value: raw, key, position: formatted.length });
    }
    formatted.sort((a, b) => {
      const rank = row => order.includes(row.key) ? order.indexOf(row.key) : secondary.test(row.key) ? 100 : order.length;
      return rank(a) - rank(b) || a.position - b.position;
    });
    return {
      primary: formatted.filter(row => !secondary.test(row.key)),
      other: formatted.filter(row => secondary.test(row.key))
    };
  }
  function specRowsHtml(rows, className = 'product-detail-specs') {
    return `<dl class="${className}">${rows.map(row => `<div class="product-detail-spec"><dt>${esc(row.label)}</dt><dd>${esc(row.value)}</dd></div>`).join('')}</dl>`;
  }
  function setApprovedFacets(index, rows, { synthetic = false } = {}) {
    const next = new Map();
    const byRow = new Map();
    for (const row of rows) {
      const source = index.items[row.canonicalPartNumber];
      if (!source) throw new Error('Approved facet source missing');
      const display = { row, source, synthetic };
      byRow.set(row, display);
      for (const part of row.inventoryPartNumbers) {
        if (next.has(part)) throw new Error(`Conflicting approved facet for ${part}`);
        next.set(part, display);
      }
    }
    approvedFacetByInventoryPart = next;
    facetsReady = true;
    if (!synthetic) {
      approvedCanonicalByPart = new Map([...next].map(([part, match]) => [part, match.row.canonicalPartNumber]));
      refreshInventoryProducts();
    }
    const visible = new Set(inventoryItems.map(approvedFacetForItem).filter(Boolean));
    if (synthetic && loaded && keywordInput.value.trim()) renderSearch(true);
    return rows.filter(row => visible.has(byRow.get(row)));
  }
  function stockBadge(item) {
    if (item.status === 'in-stock') return `<span class="stock-badge stock-in">${msg('재고 있음', 'In stock')}</span>`;
    if (item.status === 'out-of-stock') return `<span class="stock-badge stock-out">${msg('재고 없음', 'Out of stock')}</span>`;
    return `<span class="stock-badge stock-unknown">${msg('재고 확인 필요', 'Availability unverified')}</span>`;
  }
  const localizedFamily = value => familyLabel(value, lang() === 'en');
  function requestedPart(item) {
    return item.partNumbers.find(part => partNumberKey(part) === partNumberKey(searchTerm)) || item.partNumber;
  }
  function relatedPart(item) {
    const requested = requestedPart(item);
    if (requested !== item.partNumber) return item.partNumber;
    const others = item.partNumbers.filter(part => partNumberKey(part) !== partNumberKey(requested));
    return others.length === 1 ? others[0] : '';
  }
  function inquiryURL(item) {
    const query = new URLSearchParams({partNumber: requestedPart(item)});
    const related = relatedPart(item);
    if (related) query.set('related', related);
    return '/contact?' + query;
  }
  function linkedNumbers(item) {
    const numbers = item.partNumbers.filter(part => partNumberKey(part) !== partNumberKey(item.partNumber));
    const requested = requestedPart(item);
    return numbers.map(part => {
      const label = item.legacyKeys.has(partNumberKey(part))
        ? msg('이전 품번 (Legacy)', 'Legacy part number') : msg('연결된 품번', 'Linked part number');
      return `<div class="product-detail-part linked-part">
        <span>${label}${requested === part ? msg(' · 요청 품번', ' · Requested') : ''}</span>
        <strong>${esc(part)}</strong>
      </div>`;
    }).join('');
  }
  let loadDisplay, clearFilters;
  function renderProductDetail(item) {
    quoteListStatus.textContent = '';
    workspace.classList.toggle('has-open-detail', Boolean(item) && detailOpen);
    if (!item) {
      productDetailContent.innerHTML = `<p>${msg('제품을 선택하면 상세 규격을 확인할 수 있습니다.', 'Select a product to view detailed specifications.')}</p>`;
      return;
    }
    if (loadDisplay && !searchIndexReady) {
      const missing = item.inventoryPartNumbers.filter(part => !displaySpecsByInventoryPart.has(part));
      if (missing.length) loadDisplay(missing).then(joined => {
        const added = missing.some(part => joined.has(part));
        displaySpecsByInventoryPart = joined;
        if (added && selectedPartNumber === item.partNumber) {
          const focused = productDetailContent.contains(document.activeElement) && document.activeElement.id;
          const notice = quoteListStatus.textContent;
          renderProductDetail(item);
          quoteListStatus.textContent = notice;
          if (focused) $(focused)?.focus({ preventScroll: true });
        }
      }).catch(error => console.warn('Catalog detail unavailable', error));
    }
    const inStock = item.status === 'in-stock', details = getPartNumberDetails(item.partNumber), approved = approvedFacetForItem(item), display = displaySpecsForItem(item);
    const specs = details?.specs && typeof details.specs === 'object' && !Array.isArray(details.specs)
      ? Object.entries(details.specs).filter(([name, value]) => name && ['string', 'number', 'boolean'].includes(typeof value) && String(value).trim() !== '')
      : [];
    const visibleSpecs = formatSpecRows([
      ...specs,
      ...(display?.specifications || []).map(spec => [spec.label, spec.raw_value])
    ], item.partNumber);
    const keySpecs = visibleSpecs.primary.slice(0, 6);
    const remainingSpecs = [...visibleSpecs.primary.slice(6), ...visibleSpecs.other];
    const specSections = (keySpecs.length ? specRowsHtml(keySpecs) : '') +
      (remainingSpecs.length ? `<details class="product-detail-other"><summary>${msg('전체 규격 더 보기', 'More specifications')}</summary>${specRowsHtml(remainingSpecs)}</details>` : '');
    const metadata = [
      ['manufacturer', msg('제조사', 'Manufacturer'), approved?.row.manufacturer || display?.manufacturer || manufacturerMap[partNumberKey(item.partNumber)] || details?.manufacturer],
      ['category', msg('카테고리', 'Category'), localizedFamily(approved?.row.family || details?.category)]
    ].filter(([, , value]) => typeof value === 'string' && value.trim());
    const getDocument = document => {
      const url = typeof document?.url === 'string' ? document.url.trim() : '';
      try {
        const parsedUrl = new URL(url);
        if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') return null;
        return {
          url: parsedUrl.href,
          title: typeof document.title === 'string' && document.title.trim()
            ? document.title.trim()
            : parsedUrl.href
        };
      } catch {
        return null;
      }
    };
    const sourceDocument = getDocument(details?.source);
    const ecdDocument = getDocument(details?.ecd);
    const technicalDocuments = [
      sourceDocument && {
        ...sourceDocument,
        label: msg('공식 데이터시트', 'Official datasheet')
      },
      ecdDocument && {
        ...ecdDocument,
        label: msg('제품 ECD', 'Product ECD')
      }
    ].filter(Boolean);
    const officialHosts = ['www.johansontechnology.com', 'www.johansondielectrics.com'];
    const candidateLinks = (Array.isArray(productCandidates[item.partNumber]?.candidates) ? productCandidates[item.partNumber].candidates : [])
      .map(candidate => {
        try {
          const parsedUrl = new URL(candidate?.url);
          const partNumber = typeof candidate.partNumber === 'string' ? candidate.partNumber.trim() : '';
          if (!partNumber || parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password ||
              !officialHosts.includes(parsedUrl.hostname)) return null;
          return { partNumber, url: parsedUrl.href, electrode: candidate.electrode === 'BME' ? 'BME' : '' };
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    const candidateSpecList = candidateLinks
      .map(candidate => ({ ...candidate, specs: productSpecs[candidate.partNumber]?.specs }))
      .filter(candidate => candidate.specs && typeof candidate.specs === 'object');
    const specRows = rows => specRowsHtml(formatSpecRows(rows).primary);
    const approvedFacetHtml = approved && !display ? (() => {
      const facets = approved.source.facets;
      const quantity = facets.capacitance || facets.resistance;
      const values = [
        [msg('제품군', 'Product family'), localizedFamily(approved.row.family)],
        facets.size && [msg('크기', 'Size'), approved.row.sizeLabel],
        quantity && [facets.capacitance ? msg('정전용량', 'Capacitance') : msg('저항값', 'Resistance'), approved.row.valueLabel],
        facets.tolerance && [msg('허용오차', 'Tolerance'), approved.row.toleranceLabel],
        facets.frequency && [msg('주파수 범위', 'Frequency range'), approved.row.frequencyLabel]
      ].filter(Boolean);
      if (facets.size?.normalization_reference?.authority === 'USER_CONFIRMED_MAPPING') {
        values.push([msg('크기 매핑', 'Size mapping'),
          msg('사용자 확인: 1206(EIA-inch) / 3216(metric). 참고 PDF 원본 해시 미확인.',
            'User-confirmed: 1206 (EIA-inch) / 3216 (metric). Reference PDF hash not captured.')]);
      }
      const title = approved.synthetic
        ? msg('합성 규격 예시 · 실제 승인 아님', 'Synthetic specification example · not an actual approval')
        : msg('규격', 'Specifications');
      return `<section class="approved-facet-detail"><h3>${title}</h3>${specRows(values)}</section>`;
    })() : '';
    let candidateSpecBody = '';
    if (candidateSpecList.length) {
      const names = [...new Set(candidateSpecList.flatMap(candidate => Object.keys(candidate.specs)))];
      const common = [], differing = [];
      names.forEach(name => {
        const values = candidateSpecList.map(candidate => candidate.specs[name]);
        const same = candidateSpecList.length > 1 && values.every(value => value !== undefined && String(value) === String(values[0]));
        if (same || candidateSpecList.length === 1) common.push([name, values[0]]);
        else differing.push(name);
      });
      candidateSpecBody = (common.length ? `<h3 class="product-detail-subtitle">${candidateSpecList.length > 1 ? msg('후보 공통 규격', 'Shared specifications') : msg('후보 규격', 'Candidate specifications')}</h3>${specRows(common)}` : '') +
        (differing.length ? `<h3 class="product-detail-subtitle">${msg('후보별 규격 차이', 'Differences between candidates')}</h3><div class="product-detail-diff"><table><thead><tr><th></th>${candidateSpecList.map(candidate => `<th>${esc(candidate.partNumber)}</th>`).join('')}</tr></thead><tbody>${differing.map(name => `<tr><th>${esc(name)}</th>${candidateSpecList.map(candidate => `<td>${esc(candidate.specs[name] ?? '-')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '');
    }
    const imageData = typeof details?.image === 'string'
      ? { value: details.image.trim(), source: '', type: '' }
      : details?.image && typeof details.image === 'object' && !Array.isArray(details.image)
        ? {
          value: typeof details.image.url === 'string' ? details.image.url.trim() : '',
          source: typeof details.image.source === 'string' ? details.image.source.trim() : '',
          type: typeof details.image.type === 'string' ? details.image.type.trim() : ''
        }
        : { value: '', source: '', type: '' };
    const imageValue = imageData.value;
    let safeImageSource = '';
    if (imageValue.startsWith('assets/images/products/')) {
      const segments = imageValue.split('/');
      if (/^assets\/images\/products\/[A-Za-z0-9._/-]+$/.test(imageValue) &&
          segments.every(segment => segment && segment !== '.' && segment !== '..')) {
        safeImageSource = imageValue;
      }
    } else if (imageValue) {
      try {
        const imageUrl = new URL(imageValue);
        if (imageUrl.protocol === 'https:' && !imageUrl.username && !imageUrl.password) {
          safeImageSource = imageUrl.href;
        }
      } catch {}
    }
    const imageLabels = [];
    if (imageData.type === 'representative') {
      imageLabels.push(msg('제품군 대표 이미지', 'Representative product image'));
    }
    if (imageData.source) {
      imageLabels.push(imageData.source === 'Mouser'
        ? msg('출처: Mouser', 'Source: Mouser')
        : msg(`출처: ${imageData.source}`, `Source: ${imageData.source}`));
    }
    const productImage = safeImageSource
      ? `<div style="display:grid;justify-items:end;gap:4px;max-width:160px;min-width:0"><img class="product-detail-image" src="${esc(safeImageSource)}" alt="${esc(`${item.partNumber} ${msg('제품 이미지', 'product image')}`)}">${imageLabels.map(label => `<small>${esc(label)}</small>`).join('')}</div>`
      : '';
    const linked = linkedNumbers(item);
    const candidateTitle = msg('관련 품번 후보', 'Related part numbers');
    productDetailContent.innerHTML = `
      <div class="product-detail-overview${productImage ? ' has-product-image' : ''}">
        <div class="product-detail-overview-info">
          <div class="product-detail-part">
            <span>${item.legacyKeys.size ? msg('대표 품번 (GPN)', 'Global part number (GPN)') : msg('품번', 'Part number')}</span>
            <strong>${esc(item.partNumber)}</strong>
          </div>
          ${linked}
          <div class="product-detail-stock">
            ${linked ? `<span class="stock-label">${msg('통합 재고', 'Shared stock')}</span>` : ''}
            ${stockBadge(item)}
            ${inStock && item.stockLevel ? `<span class="stock-level">${esc(item.stockLevel === "소량" ? msg("소량", "Limited stock") : item.stockLevel)}</span>` : ''}
          </div>
          ${inventoryDate ? `<small class="detail-stock-date">${msg('재고 기준', 'Stock as of')} ${esc(inventoryTimestamp())} (KST)</small>` : ''}
        </div>
        ${productImage}
      </div>
      <div class="quote-actions">
        <a class="detail-inquiry" href="${esc(inquiryURL(item))}">${msg('이 품목 견적 문의', 'Request a quote for this part')}</a>
        <button type="button" class="btn btn-outline" id="addQuoteItem">${msg('견적 목록에 담기', 'Add to quote list')}</button>
        <a class="btn btn-outline quote-list-link" id="detailQuoteList" href="/contact?mode=quote" hidden></a>
      </div>
      ${metadata.length ? `<div class="product-detail-meta">${metadata.map(([, label, value]) =>
        `<div class="product-detail-spec"><strong>${label}</strong><span>${esc(value.trim())}</span></div>`).join('')}</div>` : ''}
      ${candidateLinks.length ? `<div class="product-detail-documents product-detail-candidates">
        <h3>${candidateTitle}</h3>
        <p>${msg('주문 전에 호환 여부를 확인해 주세요.', 'Confirm compatibility before ordering.')}</p>
        ${candidateLinks.map(candidate => `<a href="${esc(candidate.url)}" target="_blank" rel="noopener noreferrer">${esc(candidate.partNumber)}${candidate.electrode ? ` (${candidate.electrode})` : ''}</a>`).join('')}
      </div>` : ''}
      ${approvedFacetHtml}${candidateSpecBody}${specSections}
      ${specSections || candidateSpecBody || approvedFacetHtml ? '' : `<p class="product-detail-pending">${msg('표시할 규격 정보가 없습니다. 필요한 규격은 문의해 주세요.', 'No specifications are available to display. Contact us for the specifications you need.')}</p>`}
      ${technicalDocuments.length ? `<div class="product-detail-documents"><h3>${msg('기술 자료', 'Technical documents')}</h3>
        ${technicalDocuments.map(document => `<a href="${esc(document.url)}" title="${esc(document.title)}" target="_blank" rel="noopener noreferrer">${document.label}</a>`).join('')}</div>` : ''}`;
    updateQuoteListLink();
    productDetailContent.querySelector('.product-detail-image')?.addEventListener('error', event => {
      event.currentTarget.parentElement.hidden = true;
    }, { once: true });
  }
  async function loadProductSpecs() {
    try {
      const response = await fetch('data/product-specs.json');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!data.items || typeof data.items !== 'object' || Array.isArray(data.items)) {
        throw new Error('Invalid product specifications format');
      }
      productSpecs = data.items;
      buildProductAliasMap();
    } catch (error) {
      console.warn('Product specifications could not be loaded:', error);
    }
  }
  async function loadProductAliases() {
    try {
      const response = await fetch('data/product-aliases.json');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!data.aliases || typeof data.aliases !== 'object' || Array.isArray(data.aliases)) {
        throw new Error('Invalid product aliases format');
      }
      productAliasData = data;
      buildProductAliasMap(data);
    } catch (error) {
      console.warn('Product aliases could not be loaded:', error);
    }
  }
  async function loadProductCandidates() {
    try {
      const response = await fetch('data/product-candidates.json');
      if (!response.ok) return;
      const data = await response.json();
      if (!data.items || typeof data.items !== 'object' || Array.isArray(data.items)) return;
      productCandidates = data.items;
    } catch (error) {
      console.warn('Product candidates could not be loaded:', error);
    }
  }
  function randomSample(items, count) { const copy = items.slice(); for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[copy[i], copy[j]] = [copy[j], copy[i]]; } return copy.slice(0, Math.min(count, copy.length)); }
  function renderFeatured() { if (!featuredItems.length) { featuredTrack.innerHTML = `<p class="featured-loading">${msg('표시할 재고 제품이 없습니다.', 'No in-stock products are available.')}</p>`; return; } featuredTrack.innerHTML = featuredItems.map(item => `<button class="featured-card" type="button" data-part-number="${esc(item.partNumber)}"><strong>${esc(item.partNumber)}</strong><span class="stock-badge stock-in">${msg('재고 있음', 'In stock')}</span></button>`).join(''); featuredTrack.querySelectorAll('.featured-card').forEach(card => card.addEventListener('click', () => { keywordInput.value = card.dataset.partNumber || ''; renderSearch(); summary.scrollIntoView({ behavior: 'smooth', block: 'center' }); })); }
  function productMeta(item) {
    const details = getPartNumberDetails(item.partNumber) || {};
    const approved = approvedFacetForItem(item);
    const display = displaySpecsForItem(item);
    const manufacturer = approved?.row.manufacturer || display?.manufacturer || manufacturerMap[partNumberKey(item.partNumber)] || details.manufacturer || '';
    const category = localizedFamily(approved?.row.family || (typeof details.category === 'string' ? details.category : ''));
    const specs = details.specs && typeof details.specs === 'object' ? details.specs : {};
    const itemGroupCodes = [...new Set([item.partNumber, ...(item.inventoryPartNumbers || []), ...(item.partNumbers || [])]
      .flatMap(part => productItemGroups[partNumberKey(part)] || []))];
    const summaryKeys = ['Case Size', 'Capacitance', 'Resistance', 'Rated Voltage', 'Series'];
    const specSummary = approved
      ? [approved.row.sizeLabel, approved.row.valueLabel, approved.row.toleranceLabel,
        approved.row.frequencyLabel].filter(Boolean).join(' · ')
      : summaryKeys.map(key => specs[key]).filter(value => typeof value === 'string' && value.trim()).slice(0, 3).join(' · ');
    return { manufacturer, category, specSummary, itemGroupCodes };
  }
  function productSearchFields(item) {
    const details = getPartNumberDetails(item.partNumber) || {};
    const meta = productMeta(item);
    const specs = details.specs && typeof details.specs === 'object' && !Array.isArray(details.specs)
      ? Object.entries(details.specs).flatMap(([name, value]) => [name, value])
      : [];
    return [...item.searchTerms, meta.manufacturer, details.category, ...specs, ...meta.itemGroupCodes];
  }
  // Keep ordinary text/part matches, but offer an exact electrical shortcut.
  const shortcuts=document.createElement('div');
  shortcuts.className='spec-shortcuts';
  summary.after(shortcuts);
  function renderShortcuts() {
    shortcuts.replaceChildren();
    const test=electricalQuery(searchTerm);
    if (!test || !searchTerm) return;
    const families=new Map();
    for (const item of currentMatches) {
      const facet=approvedFacetForItem(item);
      if (!facet || facet.synthetic || !test(facet.row)) continue;
      const {family}=facet.row;
      families.set(family,(families.get(family)||0)+1);
    }
    if (!families.size) return;
    const selection=electricalSelection(searchTerm);
    shortcuts.append(msg('규격 일치','Exact specification')+' · '+Object.values(selection).join(' '));
    for (const [family,count] of families) {
      const link=document.createElement('a');
      link.href='/product-search?'+new URLSearchParams({family,...selection});
      link.textContent=localizedFamily(family)+' ('+count+')';
      shortcuts.append(link);
    }
  }
  function renderMatchedResults() {
    renderShortcuts();
    const total = currentMatches.length;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    currentPage = Math.min(currentPage, pageCount);
    const offset = (currentPage - 1) * pageSize;
    const visible = currentMatches.slice(offset, offset + pageSize);
    if (!visible.some(item => item.partNumber === selectedPartNumber)) {
      selectedPartNumber = total === 1 ? visible[0].partNumber : '';
      detailOpen = total === 1;
    }
    pageControls.hidden = total <= 25;
    workspace.classList.toggle('single-result', total === 1);
    workspace.classList.toggle('no-results', !total);
    if (!total) detailOpen = false;
    rememberSearch();
    $('searchPrev').disabled = currentPage === 1;
    $('searchNext').disabled = currentPage === pageCount;
    $('searchPagePosition').textContent = `${currentPage} / ${pageCount}`;
    if (!total) {
      results.innerHTML = '';
      renderProductDetail(null);
      return;
    }
    const count = total.toLocaleString();
    const range = `${(offset + 1).toLocaleString()}–${(offset + visible.length).toLocaleString()}`;
    summary.textContent = msg(`검색 결과 ${count}건 · ${range} 표시`, `${count} search results · Showing ${range}`);
    if (total === 1) summary.textContent = msg('검색 결과 1건', '1 result');
    $('productDetailTitle').textContent = total === 1 && narrowDetail.matches
      ? msg('검색 결과 1건', '1 result') : msg('제품 상세 정보', 'Product details');
    const records = visible.map(item => ({ item, meta: productMeta(item) }));
    const showItemGroup = records.some(({ meta }) => meta.itemGroupCodes.length);
    const headers = [msg('품번', 'Part Number'), msg('제조사', 'Manufacturer'),
      ...(showItemGroup ? [msg('품목그룹', 'Item group')] : []),
      msg('제품 정보', 'Product information'), msg('재고 상태', 'Availability')];
    results.innerHTML = `<table class="results-table"><thead><tr>${headers.map(header => `<th scope="col">${header}</th>`).join('')}</tr></thead><tbody>${records.map(({ item, meta }) => {
      const selectedRow = item.partNumber === selectedPartNumber;
      const part = requestedPart(item);
      const stockHint = item.partNumbers.length > 1 ? msg('통합 재고', 'Shared stock') : '';
      return `<tr class="${selectedRow ? 'is-selected' : ''}">
        <td class="result-part"><button class="product-row-button" type="button" data-part-number="${esc(item.partNumber)}" aria-pressed="${selectedRow}" aria-controls="searchDetail">${esc(part)}</button></td>
        <td class="result-manufacturer">${esc(meta.manufacturer || msg('제조사 미등록', 'Manufacturer not listed'))}</td>
        ${showItemGroup ? `<td class="result-category result-group" data-label="${msg('품목그룹', 'Item group')}">${meta.itemGroupCodes.map(esc).join(', ')}</td>` : ''}
        <td class="result-description${meta.specSummary ? ' has-summary' : ''}">
          <span class="mobile-manufacturer">${esc(meta.manufacturer || msg('제조사 미등록', 'Manufacturer not listed'))} · </span>
          <span class="result-category">${esc(meta.category)}${meta.category && meta.specSummary ? ' · ' : ''}</span><span class="result-spec-summary">${esc(meta.specSummary || (!meta.category && msg('제품 정보 미등록', 'Product information unavailable')) || '')}</span>
        </td>
        <td class="result-availability">${stockBadge(item)}${stockHint ? `<small>${stockHint}</small>` : ''}</td>
      </tr>`;
    }).join('')}</tbody></table>`;
    renderProductDetail(visible.find(item => item.partNumber === selectedPartNumber) || null);
  }
  function hideSourcingInquiry() {
    $('searchRecovery').hidden = true;
    $('schottGuide').hidden = true;
    sourcingInquiry.hidden = true;
    sourcingInquiry.removeAttribute('href');
  }
  function updateQuoteListLink() {
    const entries = quoteList?.read() || [];
    const count = entries.length;
    quoteListLink.hidden = !count;
    quoteListLink.textContent = msg(`견적 목록 (${count})`, `Quote list (${count})`);
    const detailLink = $('detailQuoteList');
    const item = currentMatches.find(row => row.partNumber === selectedPartNumber);
    if (!item || !detailLink) return;
    const manufacturer = productMeta(item).manufacturer;
    const index = entries.findIndex(row => row.partNumber === requestedPart(item) && row.manufacturer === manufacturer);
    const added = index !== -1;
    const add = $('addQuoteItem');
    add.disabled = added;
    add.textContent = added ? msg('목록에 담김', 'Added to list') : msg('견적 목록에 담기', 'Add to quote list');
    detailLink.hidden = !count;
    detailLink.textContent = added ? msg('수량 입력하기', 'Enter quantity') : quoteListLink.textContent;
    detailLink.href = '/contact?mode=quote' + (added ? '#quote-item-' + (index + 1) : '');
  }
  const stockFilter = $('mdStock');
  stockFilter.checked = new URL(location.href).searchParams.get('stock') === '1';
  let latestFacetRows = [];
  function notifyDirectory(term) {
    const inventory = new Map();
    for (const item of currentMatches.slice(0, 500)) {
      const brand = productMeta(item).manufacturer;
      if (!brand) continue;
      for (const part of item.partNumbers) inventory.set(part.toUpperCase(), { brand, status:item.status });
    }
    const detail = {term, inventory, stockOnly:stockFilter.checked};
    $('maker-directory').catalogQuery = detail;
    window.dispatchEvent(new CustomEvent('maxgain:catalogquery',{detail}));
  }
  window.addEventListener('maxgain:quotechange', updateQuoteListLink);
  stockFilter.addEventListener('change', () => {
    currentPage = 1;
    if (facetSelection.family) showFacetResults(latestFacetRows, facetSelection);
    else renderSearch(true);
  });
  function showFacetResults(rows, conditions = {}, restore = false) {
    latestFacetRows = rows;
    notifyDirectory('');
    hideSourcingInquiry();
    searchTerm = keywordInput.value = '';
    if (!restore || !rows.length) toggleFacets(true);
    facetSelection = { ...conditions };
    const exactInventoryKeys = new Set(rows.flatMap(row => row.inventoryPartNumbers));
    currentMatches = inventoryItems.filter(item => item.inventoryPartNumbers.some(part => exactInventoryKeys.has(part)));
    if (stockFilter.checked) currentMatches = currentMatches.filter(item => item.status === 'in-stock');
    if (!restore) { currentPage = 1; selectedPartNumber = ''; detailOpen = false; }
    renderMatchedResults();
    if (!currentMatches.length) summary.textContent = msg('조건에 맞는 품목이 없습니다. 필터 조건을 바꿔 보세요.', 'No parts match. Try changing the filter criteria.');
    if (restore) restorePosition();
  }
  function renderSearch(preserveSelection = false, keepFilters = false) {
    shortcuts.replaceChildren();
    hideSourcingInquiry();
    if (!preserveSelection) {
      if (searchIndexFailed && loadDisplay) {
        searchIndexFailed = false;
        indexPromise = undefined;
      }
      searchTerm = keywordInput.value.trim();
      if (!keepFilters) toggleFacets(false);
      clearFilters?.();
      facetSelection = {};
      restored = {};
      currentPage = 1;
      selectedPartNumber = '';
      detailOpen = false;
    }
    const raw = searchTerm, keyword = normalize(raw);
    if (!loaded || !facetsReady) {
      summary.textContent = inventoryLoadFailed ? inventoryErrorMessage() : msg('품목을 불러오는 중입니다.', 'Loading parts…');
      return;
    }
    if (!keyword) {
      notifyDirectory('');
      currentMatches = stockFilter.checked ? inventoryItems.filter(item => item.status === 'in-stock') : [];
      selectedPartNumber = '';
      renderMatchedResults();
      if (!stockFilter.checked) summary.textContent = msg(`품번·키워드 검색 대상 ${inventoryItems.length.toLocaleString()}건`, `Search across ${inventoryItems.length.toLocaleString()} part numbers.`);
      return;
    }
    const maker = /^(ITF|SANLAND)$/i.test(raw.trim()) ? raw.trim().toUpperCase() : '';
    const guide = maker ? '/manufacturers/' + maker.toLowerCase() : packagingGuide(raw);
    const panel = $('schottGuide');
    panel.hidden = !guide;
    if (guide) {
      const link = panel.querySelector('a');
      const brand = maker || 'SCHOTT';
      link.href = guide;
      link.dataset.ko = brand + ' 제품군 보기 →';
      link.dataset.en = 'Explore ' + brand + ' products →';
      link.textContent = msg(link.dataset.ko, link.dataset.en);
    }
    const exact = inventoryItems.filter(item => {
      if (item.searchTerms.includes(keyword)) return true;
      const facet = approvedFacetForItem(item);
      return facet && !facet.synthetic && normalize(facet.row.canonicalPartNumber) === keyword;
    });
    if (!exact.length && !searchIndexReady && !searchIndexFailed) {
      rememberSearch();
      if (loadDisplay) prepareKeywordIndex();
      currentMatches = [];
      workspace.classList.remove('has-open-detail');
      workspace.classList.add('no-results');
      results.replaceChildren();
      pageControls.hidden = true;
      summary.textContent = msg('품번과 규격을 검색하고 있습니다.', 'Searching part numbers and specifications…');
      return;
    }
    const matches = createKeywordMatcher(raw);
    currentMatches = exact.length ? exact : inventoryItems.filter(item => {
      const facet = approvedFacetForItem(item);
      const specs = searchIndexReady ? displaySpecsForItem(item)?.specifications : undefined;
      return matches(productSearchFields(item), facet?.synthetic ? undefined : facet?.row, specs);
    })
      .sort((a, b) => {
        const rank = item => item.searchTerms.some(term => term.startsWith(keyword)) ? 0 :
          item.searchTerms.some(term => term.includes(keyword)) ? 1 : 2;
        return rank(a) - rank(b) || a.partNumber.localeCompare(b.partNumber);
      });
    if (stockFilter.checked) currentMatches = currentMatches.filter(item => item.status === 'in-stock');
    renderMatchedResults();
    notifyDirectory(raw);
    if (!currentMatches.length) {
      summary.textContent = stockFilter.checked ? msg('재고가 있는 일치 품목이 없습니다. 재고 조건을 해제해 보세요.', 'No in-stock matches. Clear the stock filter.') : guide
        ? msg('일치하는 등록 품번이 없습니다. 위 제품군에서 사양을 확인하고 문의하실 수 있습니다.',
          'No matching part numbers. Explore the product families above to review specifications and send an inquiry.')
        : msg(`“${raw}”에 맞는 품목을 찾지 못했습니다. 품번을 확인하거나 필요한 사양을 알려 주세요.`,
        `No matches for “${raw}”. Check the part number or send us your requirements.`);
      $('searchRecovery').hidden = false;
      if (raw.length <= 300) {
        sourcingInquiry.href = '/contact?' + new URLSearchParams({ mode: 'sourcing', requirements: raw });
        sourcingInquiry.hidden = false;
      }
    }
    if (!exact.length && (searchIndexFailed || facetsFailed)) {
      summary.textContent += msg(' 일부 규격을 불러오지 못했습니다. 잠시 후 다시 검색해 주세요.', ' Some specifications are unavailable. Please reload and try again.');
    }
    restorePosition();
  }
  function cardStep() { const card = featuredTrack.querySelector('.featured-card'); return card ? card.getBoundingClientRect().width + 16 : featuredViewport.clientWidth * .9; }
  function scrollFeatured(direction, count = 5) { featuredViewport.scrollBy({ left: direction * cardStep() * count, behavior: 'smooth' }); }
  function stopFeaturedAutoSlide() { if (featuredAutoTimer) { clearInterval(featuredAutoTimer); featuredAutoTimer = null; } }
  function startFeaturedAutoSlide() { stopFeaturedAutoSlide(); if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; featuredAutoTimer = setInterval(() => { if (featuredAutoPaused) return; const card = featuredTrack.querySelector('.featured-card'); if (!card) return; const step = cardStep(), maxScroll = featuredViewport.scrollWidth - featuredViewport.clientWidth; if (featuredViewport.scrollLeft >= maxScroll - step * .5) { featuredViewport.scrollTo({ left: 0, behavior: 'smooth' }); } else { featuredViewport.scrollBy({ left: step, behavior: 'smooth' }); } }, 4000); }
  async function initialize() {
    try {
      const modules = Promise.allSettled([
        import('./catalog-display-specs-ui.mjs?v=ux-20261216'),
        import('./spec-facets-ui.mjs?v=20261224')
      ]);
      const inventoryPromise = fetch('data/inventory-status.json').then(async response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (!data?.items || typeof data.items !== 'object' || Array.isArray(data.items)) {
          throw new Error('Invalid inventory data');
        }
        return data;
      });
      const [inventoryData] = await Promise.all([
        inventoryPromise,
        loadProductSpecs(),
        loadProductAliases(),
        loadProductCandidates(),
        loadProductManufacturers(),
        loadProductItemGroups()
      ]);
      const help = $('keywordHelp');
      if (Object.values(productItemGroups).some(groups => groups.length)) {
        help.dataset.ko = '이전 품번, 제조사, 품목그룹 코드, 규격도 검색됩니다. 예) 0402 X7R, 1 nF';
        help.dataset.en = 'Try a previous part number, manufacturer, item group code or specifications such as 0402 X7R or 1 nF.';
        help.textContent = msg(help.dataset.ko, help.dataset.en);
      }
      const asOf = new Date(inventoryData.updatedAt || '');
      if (Number.isFinite(asOf.getTime())) {
        inventoryDate = asOf;
        const timestamp = language => new Intl.DateTimeFormat(language, {
          timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
        }).format(asOf);
        const inventoryAsOf = $('inventoryAsOf');
        inventoryAsOf.dataset.ko = `재고 정보 기준 ${timestamp('ko-KR')} (KST)`;
        inventoryAsOf.dataset.en = `Stock data as of ${timestamp('en-GB')} (KST)`;
        inventoryAsOf.textContent = msg(inventoryAsOf.dataset.ko, inventoryAsOf.dataset.en);
        inventoryAsOf.hidden = false;
      }
      inventorySource = inventoryData.items || {};
      loaded = true;
      const [displayModule, filtersModule] = await modules;
      if (displayModule.status === 'fulfilled') {
        loadDisplay = displayModule.value.createDisplayLoader(inventoryData);
      } else {
        searchIndexFailed = true;
        console.warn('Display specifications unavailable', displayModule.reason);
      }

      const search = {
        inventoryData, showFacetResults, setApprovedFacets,
        showNormalSearch: () => renderSearch(false, true),
        // A new search can cancel restoration while the facet files are loading.
        get restoredFacets() { return restored.facets; },
        restorePosition() {
          if (!searchTerm || !indexPromise || searchIndexReady || searchIndexFailed) restorePosition();
        },
        facetUnavailable() {
          facetsFailed = !facetsReady;
          facetsReady = true;
          if (!inventoryItems.length) refreshInventoryProducts();
          if (restored.facets?.family) renderSearch(true);
          if (!searchTerm) restorePosition();
        }
      };
      if (filtersModule.status === 'fulfilled') {
        clearFilters = filtersModule.value.clearSelection;
        await filtersModule.value.initializeFilters(search);
      } else {
        console.warn('Filter module unavailable', filtersModule.reason);
        $('specFacetsStatus').textContent = msg('규격 필터를 불러오지 못했습니다. 검색창에서 제품을 찾아보세요.',
          'Specification filters are unavailable. Please search by part number.');
        search.facetUnavailable();
      }
      startFeaturedAutoSlide();
    } catch (error) {
      inventoryLoadFailed = true;
      loaded = false;
      hideSourcingInquiry();
      console.error('Inventory load failed:', error);
      featuredTrack.innerHTML = `<p class="featured-loading">${msg('추천 제품을 불러오지 못했습니다.', 'Featured products could not be loaded.')}</p>`;
      summary.textContent = inventoryErrorMessage();
    }
  }
  productDetailContent.addEventListener('click', event => {
    if (!event.target.closest('#addQuoteItem')) return;
    const item = currentMatches.find(row => row.partNumber === selectedPartNumber);
    if (!item) return;
    const manufacturer = productMeta(item).manufacturer;
    const result = quoteList?.add(requestedPart(item), typeof manufacturer === 'string' ? manufacturer : '', relatedPart(item));
    updateQuoteListLink();
    quoteListStatus.textContent = (result?.status === 'added' || result?.status === 'duplicate')
      ? msg('견적 목록에 담았습니다.', 'Added to your quote list.')
      : result?.status === 'full'
        ? msg(`견적 목록에는 최대 ${quoteList.limit}개 품목을 담을 수 있습니다.`, `The quote list holds up to ${quoteList.limit} parts.`)
        : msg('목록에 담을 수 없습니다. 이 품목 견적 문의를 이용해 주세요.', 'Could not add this part. Use the individual quote link.');
  });
  keywordInput.addEventListener('input', () => {hideSourcingInquiry(); notifyDirectory('');});
  window.addEventListener('pageshow', updateQuoteListLink);
  updateQuoteListLink();
  results.addEventListener('click', event => {
    const button = event.target.closest('.product-row-button');
    if (!button || (event.detail && window.getSelection()?.containsNode(button, true) && !window.getSelection().isCollapsed)) return;
    selectedPartNumber = button.dataset.partNumber;
    detailOpen = true;
    results.querySelectorAll('.product-row-button').forEach(row => {
      const selected = row === button;
      row.setAttribute('aria-pressed', String(selected));
      row.closest('tr').classList.toggle('is-selected', selected);
    });
    renderProductDetail(currentMatches.find(item => item.partNumber === selectedPartNumber));
    rememberSearch();
    $('searchDetail').scrollTop = 0;
    if (narrowDetail.matches) {
      $('productDetailTitle').focus({preventScroll: true});
      $('searchDetail').scrollIntoView({block: 'start', behavior: 'instant'});
    }
  });
  $('closeSearchDetail').addEventListener('click', () => {
    detailOpen = false;
    workspace.classList.remove('has-open-detail');
    rememberSearch();
    [...results.querySelectorAll('.product-row-button')].find(button => button.dataset.partNumber === selectedPartNumber)?.focus({preventScroll: true});
    results.querySelector('.is-selected')?.scrollIntoView({block: 'center', behavior: 'instant'});
  });
  function movePage(increment) {
    currentPage += increment;
    selectedPartNumber = '';
    detailOpen = false;
    renderMatchedResults();
    if (document.activeElement?.disabled) (increment > 0 ? $('searchPrev') : $('searchNext')).focus();
  }
  $('searchPrev').addEventListener('click', () => movePage(-1));
  $('searchNext').addEventListener('click', () => movePage(1));
  $('searchPageSize').addEventListener('change', event => {
    pageSize = Number(event.target.value);
    currentPage = 1;
    selectedPartNumber = '';
    detailOpen = false;
    renderMatchedResults();
  });
  window.addEventListener('pagehide', rememberSearch);
  $('searchBtn').addEventListener('click', () => renderSearch());
  keywordInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) renderSearch();
  });
  $('featuredPrev').addEventListener('click', () => scrollFeatured(-1));
  $('featuredNext').addEventListener('click', () => scrollFeatured(1));
  featuredViewport.addEventListener('mouseenter', () => { featuredAutoPaused = true; });
  featuredViewport.addEventListener('mouseleave', () => { featuredAutoPaused = false; });
  featuredViewport.addEventListener('touchstart', () => { featuredAutoPaused = true; }, { passive: true });
  featuredViewport.addEventListener('touchend', () => { featuredAutoPaused = false; }, { passive: true });
  featuredViewport.addEventListener('focusin', () => { featuredAutoPaused = true; });
  featuredViewport.addEventListener('focusout', () => { featuredAutoPaused = false; });
  document.addEventListener('visibilitychange', () => { featuredAutoPaused = document.hidden; });
  window.addEventListener('maxgain:languagechange', () => {
    renderFeatured();
    updateQuoteListLink();
    if (facetSelection.family) renderMatchedResults();
    else renderSearch(true);
  });
  initialize();
})();
