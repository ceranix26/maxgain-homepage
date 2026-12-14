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
  let restored = {};
  try { restored = JSON.parse(sessionStorage.getItem(searchStateKey)) || {}; } catch {}
  const params = new URLSearchParams(location.search);
  const linkedFamily = params.get('family');
  const linkedKeyword = params.get('q');
  const navigation = performance.getEntriesByType('navigation')[0]?.type;
  const returning = navigation === 'reload' || navigation === 'back_forward';
  const entryState = returning && (history.state?.productSearch ||
    (restored.url === location.href && restored));
  if (entryState) {
    restored = entryState;
  } else if (linkedKeyword !== null) {
    restored = { keyword: linkedKeyword.trim() };
  } else if (linkedFamily !== null) {
    restored = { facets: { family: linkedFamily } };
  }
  let pageSize = restored.pageSize === 50 ? 50 : 25;
  let currentPage = Number.isSafeInteger(restored.page) && restored.page > 0 ? restored.page : 1;
  let searchTerm = typeof restored.keyword === 'string' ? restored.keyword : '';
  let facetSelection = {};
  let detailOpen = restored.detailOpen === true;
  let inventoryDate = null;
  $('searchPageSize').value = String(pageSize);
  keywordInput.value = searchTerm;
  selectedPartNumber = typeof restored.selected === 'string' ? restored.selected : '';

  function rememberSearch() {
    if (!loaded) return;
    const state = {
      url: location.href, keyword: searchTerm, facets: facetSelection, pageSize, page: currentPage,
      selected: selectedPartNumber, detailOpen, top: window.scrollY
    };
    try { sessionStorage.setItem(searchStateKey, JSON.stringify(state)); } catch {}
    try { history.replaceState({ ...history.state, productSearch: state }, ''); } catch {}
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
      product.partNumbers.push(...(Array.isArray(partNumbers?.legacy) ? partNumbers.legacy : []));
      product.partNumbers.push(...(Array.isArray(partNumbers?.aliases) ? partNumbers.aliases : []));
      product.partNumbers.push(...(aliasesByPrimary.get(partNumberKey(declaredPrimary)) || []));
      product.partNumbers = [...new Map(product.partNumbers
        .filter(value => typeof value === 'string' && value.trim())
        .map(value => [partNumberKey(value), value.trim()])).values()];
      product.searchTerms = [...new Set(product.partNumbers.map(normalize))];
      product.normalized = normalize(declaredPrimary);
      product.status = product.stockEntries.some(entry => entry.status === 'in-stock')
        ? 'in-stock'
        : product.stockEntries.every(entry => entry.status === 'out-of-stock')
          ? 'out-of-stock'
          : 'unknown';
      product.stockLevel = product.stockEntries.find(entry => entry.status === 'in-stock' && entry.stockLevel)?.stockLevel || '';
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
  function setDisplaySpecs(joined) {
    if (!(joined instanceof Map)) throw new Error('Display specifications map required');
    displaySpecsByInventoryPart = joined;
    if (currentMatches.length) renderMatchedResults();
  }
  function specKey(label) {
    const key = String(label).toLowerCase().replace(/[^a-z0-9가-힣]+/g, ' ').trim();
    if (/^(size|case size|size for capacitors eia|크기)$/.test(key)) return 'size';
    if (/^(resistance|resistance value|저항값)$/.test(key)) return 'resistance';
    if (/^(capacitance|capacitance value|정전용량)$/.test(key)) return 'capacitance';
    if (/^(tolerance|허용오차|공차)$/.test(key)) return 'tolerance';
    if (/^(tcr|temperature coefficient|temp coefficient)$/.test(key)) return 'tcr';
    if (/^(rated power|power rating)$/.test(key)) return 'power';
    if (/^(voltage|rated voltage)$/.test(key)) return 'voltage';
    if (/^(operating temp range|operating temperature)$/.test(key)) return 'operating-temperature';
    if (/^(product subfamily|product family|family)$/.test(key)) return 'family';
    return key;
  }
  const specLabelsKo = {
    size: '크기', resistance: '저항값', capacitance: '정전용량', tolerance: '허용오차',
    'frequency range': '주파수 범위', tcr: '저항 온도계수',
    'dielectric temp coefficient': '유전체 온도 특성', voltage: '전압',
    power: '정격 전력', 'operating-temperature': '동작 온도', family: '제품군',
    series: '시리즈', termination: '종단 처리', packaging: '포장'
  };
  function formatSpecRows(rows, partNumber) {
    const order = ['size', 'resistance', 'capacitance', 'tolerance', 'frequency range', 'tcr', 'dielectric temp coefficient', 'power', 'voltage',
      'operating-temperature', 'family', 'series', 'termination', 'packaging'];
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
      const rank = row => order.includes(row.key) ? order.indexOf(row.key) : secondary.test(row.key) ? 100 : 30;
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
  let loadDisplay;
  function renderProductDetail(item) {
    quoteListStatus.textContent = '';
    workspace.classList.toggle('has-open-detail', Boolean(item) && detailOpen);
    if (!item) {
      productDetailContent.innerHTML = `<p>${msg('제품을 선택하면 상세 규격을 확인할 수 있습니다.', 'Select a product to view detailed specifications.')}</p>`;
      return;
    }
    if (loadDisplay) loadDisplay(item.inventoryPartNumbers).catch(error => console.error('Catalog detail unavailable', error));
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
      ['category', msg('카테고리', 'Category'), approved?.row.family || details?.category]
    ].filter(([, , value]) => typeof value === 'string' && value.trim());
    const legacyPartNumbers = Array.isArray(details?.partNumbers?.legacy)
      ? details.partNumbers.legacy.filter(value => typeof value === 'string' && value.trim())
      : [];
    if (legacyPartNumbers.length) {
      metadata.push(['legacy', msg('이전 품번', 'Legacy Part Number'), legacyPartNumbers.join(', ')]);
    }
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
        label: msg('공식 Datasheet', 'Official Datasheet')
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
        [msg('제품군', 'Product family'), approved.row.family],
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
    const candidateSpecHtml = { links: '', body: '' };
    if (candidateSpecList.length) {
      const names = [...new Set(candidateSpecList.flatMap(candidate => Object.keys(candidate.specs)))];
      const common = [], differing = [];
      names.forEach(name => {
        const values = candidateSpecList.map(candidate => candidate.specs[name]);
        const same = candidateSpecList.length > 1 && values.every(value => value !== undefined && String(value) === String(values[0]));
        if (same || candidateSpecList.length === 1) common.push([name, values[0]]);
        else differing.push(name);
      });
      candidateSpecHtml.body = (common.length ? `<h3 class="product-detail-subtitle">${msg('공통 규격', 'Common specifications')}</h3>${specRows(common)}` : '') +
        (differing.length ? `<h3 class="product-detail-subtitle">${msg('변경된 Part Number별 차이', 'Differences by Part Number')}</h3><div class="product-detail-diff"><table><thead><tr><th></th>${candidateSpecList.map(candidate => `<th>${esc(candidate.partNumber)}</th>`).join('')}</tr></thead><tbody>${differing.map(name => `<tr><th>${esc(name)}</th>${candidateSpecList.map(candidate => `<td>${esc(candidate.specs[name] ?? '-')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '');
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
    productDetailContent.innerHTML = `<div class="product-detail-overview${productImage ? ' has-product-image' : ''}"><div class="product-detail-overview-info"><div class="product-detail-part"><span>${msg('품번', 'Part Number')}</span><strong>${esc(item.partNumber)}</strong></div><div class="product-detail-stock"><span>${msg('재고 상태', 'Stock status')}</span>${stockBadge(item)}${inStock && item.stockLevel ? `<span class="stock-level">${esc(item.stockLevel)}</span>` : ''}</div>${inventoryDate ? `<small class="detail-stock-date">${msg('재고 기준', 'Stock as of')} ${esc(inventoryTimestamp())} (KST)</small>` : ''}</div>${productImage}</div>${metadata.length ? `<div class="product-detail-meta">${metadata.map(([, label, value]) => `<div class="product-detail-spec"><strong>${label}</strong><span>${esc(value.trim())}</span></div>`).join('')}</div>` : ''}<div class="quote-actions"><a class="detail-inquiry" href="/contact?partNumber=${encodeURIComponent(item.partNumber)}">${msg('이 품목 견적 문의', 'Request a quote for this part')}</a><button type="button" class="btn btn-outline" id="addQuoteItem">${msg('견적 목록에 담기', 'Add to quote list')}</button><a class="btn btn-outline quote-list-link" id="detailQuoteList" href="/contact?mode=quote" hidden></a></div>${candidateLinks.length ? `<div class="product-detail-documents product-detail-candidates"><h3>${msg('변경된 Part Number', 'Changed Part Number')}</h3>${candidateLinks.map(candidate => `<a href="${esc(candidate.url)}" target="_blank" rel="noopener noreferrer">${esc(candidate.partNumber)}${candidate.electrode ? ` (${candidate.electrode})` : ''}</a>`).join('')}${candidateSpecHtml.links}</div>` : ''}${approvedFacetHtml}${candidateSpecHtml.body}${specSections || candidateSpecHtml.body || approvedFacetHtml ? specSections : `<p class="product-detail-pending">${msg('표시할 규격 정보가 없습니다. 필요한 규격은 문의해 주세요.', 'No specifications are available to display. Contact us for the specifications you need.')}</p>`}${technicalDocuments.length ? `<div class="product-detail-documents"><h3>${msg('기술 자료', 'Technical Documents')}</h3>${technicalDocuments.map(document => `<a href="${esc(document.url)}" title="${esc(document.title)}" target="_blank" rel="noopener noreferrer">${document.label}</a>`).join('')}</div>` : ''}`;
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
    const category = approved?.row.family || (typeof details.category === 'string' ? details.category : '');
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
    const searchableManufacturer = approvedFacetForItem(item)?.row.manufacturer ||
      manufacturerMap[partNumberKey(item.partNumber)] || details.manufacturer || '';
    const specs = details.specs && typeof details.specs === 'object' && !Array.isArray(details.specs)
      ? Object.entries(details.specs).flatMap(([name, value]) => [name, value])
      : [];
    return [...item.searchTerms, searchableManufacturer, meta.category, ...specs, ...meta.itemGroupCodes];
  }
  function renderMatchedResults() {
    const total = currentMatches.length;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    currentPage = Math.min(currentPage, pageCount);
    const offset = (currentPage - 1) * pageSize;
    const visible = currentMatches.slice(offset, offset + pageSize);
    if (!visible.some(item => item.partNumber === selectedPartNumber)) {
      selectedPartNumber = total === 1 ? visible[0].partNumber : '';
      detailOpen = total === 1;
    }
    pageControls.hidden = !total;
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
    const records = visible.map(item => ({ item, meta: productMeta(item) }));
    const showItemGroup = records.some(({ meta }) => meta.itemGroupCodes.length);
    const headers = [msg('품번', 'Part Number'), msg('제조사', 'Manufacturer'),
      ...(showItemGroup ? [msg('품목그룹', 'Item group')] : []),
      msg('제품 정보', 'Product information'), msg('재고 상태', 'Availability')];
    results.innerHTML = `<table class="results-table"><thead><tr>${headers.map(header => `<th scope="col">${header}</th>`).join('')}</tr></thead><tbody>${records.map(({ item, meta }) => {
      const selectedRow = item.partNumber === selectedPartNumber;
      return `<tr class="${selectedRow ? 'is-selected' : ''}"><td><button class="product-row-button" type="button" data-part-number="${esc(item.partNumber)}" aria-pressed="${selectedRow}">${esc(item.partNumber)}</button></td><td class="result-manufacturer">${esc(meta.manufacturer || msg('정보 없음', 'Not listed'))}</td>${showItemGroup ? `<td class="result-category">${meta.itemGroupCodes.length ? meta.itemGroupCodes.map(esc).join(', ') : '—'}</td>` : ''}<td><span class="result-category">${esc(meta.category || '')}</span>${meta.category && meta.specSummary ? ' · ' : ''}<span class="result-spec-summary">${esc(meta.specSummary)}</span>${!meta.category && !meta.specSummary && !displaySpecsForItem(item) ? `<span class="result-spec-summary">${msg('제품 정보 미등록', 'Product information unavailable')}</span>` : ''}</td><td>${stockBadge(item)}</td></tr>`;
    }).join('')}</tbody></table>`;
    renderProductDetail(visible.find(item => item.partNumber === selectedPartNumber) || null);
  }
  function hideSourcingInquiry() {
    sourcingInquiry.hidden = true;
    sourcingInquiry.removeAttribute('href');
  }
  function updateQuoteListLink() {
    const count = quoteList?.read().length || 0;
    quoteListLink.hidden = !count;
    quoteListLink.textContent = msg(`견적 목록 (${count})`, `Quote list (${count})`);
    const detailLink = $('detailQuoteList');
    if (detailLink) {
      detailLink.hidden = !count;
      detailLink.textContent = quoteListLink.textContent;
    }
  }
  function showFacetResults(rows, conditions = {}, restore = false) {
    hideSourcingInquiry();
    searchTerm = keywordInput.value = '';
    facetSelection = { ...conditions };
    const exactInventoryKeys = new Set(rows.flatMap(row => row.inventoryPartNumbers));
    currentMatches = inventoryItems.filter(item => item.inventoryPartNumbers.some(part => exactInventoryKeys.has(part)));
    if (!restore) { currentPage = 1; selectedPartNumber = ''; detailOpen = false; }
    renderMatchedResults();
    if (!currentMatches.length) summary.textContent = msg('조건에 맞는 품목이 없습니다. 필터 조건을 바꿔 보세요.', 'No parts match. Try changing the filter criteria.');
    if (restore) restorePosition();
  }
  function renderSearch(preserveSelection = false) {
    hideSourcingInquiry();
    if (!preserveSelection) {
      searchTerm = keywordInput.value.trim();
      window.__maxgainFacetSearch?.onNormalSearch();
      facetSelection = {};
      restored = {};
      currentPage = 1;
      selectedPartNumber = '';
      detailOpen = false;
    }
    const raw = searchTerm, keyword = normalize(raw);
    if (!loaded || !keyword) {
      currentMatches = []; selectedPartNumber = ''; renderMatchedResults();
      summary.textContent = !loaded
        ? (inventoryLoadFailed ? inventoryErrorMessage() : msg('재고 정보를 불러오는 중입니다.', 'Loading inventory data.'))
        : msg(`검색 가능한 품목 ${inventoryItems.length.toLocaleString()}건`, `Search across ${inventoryItems.length.toLocaleString()} part numbers.`);
      return;
    }
    const exact = inventoryItems.filter(item => {
      if (item.searchTerms.includes(keyword)) return true;
      const facet = approvedFacetForItem(item);
      return facet && !facet.synthetic && normalize(facet.row.canonicalPartNumber) === keyword;
    });
    const partMatches = exact.length ? [] : inventoryItems.filter(item => item.searchTerms.some(term =>
      term.includes(keyword) && !(term.endsWith('-AEC') && normalize(term.slice(0, -4)) === keyword)
    ));
    const partMatchKeys = new Set(partMatches.map(item => partNumberKey(item.partNumber)));
    const specificationMatches = exact.length ? [] : inventoryItems.filter(item =>
      !partMatchKeys.has(partNumberKey(item.partNumber)) &&
      productSearchFields(item).some(value => normalize(value).includes(keyword))
    );
    currentMatches = exact.length ? exact : [...partMatches, ...specificationMatches]
      .sort((a, b) => {
        const rank = item => item.searchTerms.some(term => term.startsWith(keyword)) ? 0 :
          item.searchTerms.some(term => term.includes(keyword)) ? 1 : 2;
        return rank(a) - rank(b) || a.partNumber.localeCompare(b.partNumber);
      });
    if (!currentMatches.length) {
      selectedPartNumber = ''; renderMatchedResults();
      summary.textContent = msg('일치하는 품목이 없습니다. 검색어를 바꿔 보세요.', 'No matching parts. Try another search term.');
      if (raw.length <= 300) {
        sourcingInquiry.href = '/contact?' + new URLSearchParams({ mode: 'sourcing', partNumber: raw });
        sourcingInquiry.hidden = false;
      }
      results.innerHTML = ''; return;
    }
    renderMatchedResults();
  }
  function cardStep() { const card = featuredTrack.querySelector('.featured-card'); return card ? card.getBoundingClientRect().width + 16 : featuredViewport.clientWidth * .9; }
  function scrollFeatured(direction, count = 5) { featuredViewport.scrollBy({ left: direction * cardStep() * count, behavior: 'smooth' }); }
  function stopFeaturedAutoSlide() { if (featuredAutoTimer) { clearInterval(featuredAutoTimer); featuredAutoTimer = null; } }
  function startFeaturedAutoSlide() { stopFeaturedAutoSlide(); if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; featuredAutoTimer = setInterval(() => { if (featuredAutoPaused) return; const card = featuredTrack.querySelector('.featured-card'); if (!card) return; const step = cardStep(), maxScroll = featuredViewport.scrollWidth - featuredViewport.clientWidth; if (featuredViewport.scrollLeft >= maxScroll - step * .5) { featuredViewport.scrollTo({ left: 0, behavior: 'smooth' }); } else { featuredViewport.scrollBy({ left: step, behavior: 'smooth' }); } }, 4000); }
  function syncSearchAriaLabels() { document.querySelectorAll('[data-aria-ko][data-aria-en]').forEach(element => element.setAttribute('aria-label', lang() === 'en' ? element.dataset.ariaEn : element.dataset.ariaKo)); }
  async function initialize() {
    try {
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
        help.dataset.ko = '품번, 등록된 이전 품번, 제조사, 규격값, 품목그룹 코드로 검색할 수 있습니다.';
        help.dataset.en = 'Search by part number, registered previous part number, manufacturer, specification value, or item group code.';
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
      refreshInventoryProducts();
      window.__maxgainFacetSearchReady = { inventoryData, showFacetResults, setApprovedFacets, setDisplaySpecs, installDetailLoader(load) { loadDisplay=load; if(currentMatches.length) renderMatchedResults(); }, showNormalSearch: () => renderSearch(), restoredFacets: restored.facets, restorePosition, facetUnavailable() { renderSearch(true); restorePosition(); } };
      document.dispatchEvent(new Event('maxgain-facet-search-ready'));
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
    const result = quoteList?.add(item.partNumber, typeof manufacturer === 'string' ? manufacturer : '');
    if (result?.status === 'duplicate') {
      location.href = quoteListLink.href + '#quote-item-' + (result.index + 1);
      return;
    }
    updateQuoteListLink();
    quoteListStatus.textContent = result?.status === 'added'
      ? msg('견적 목록에 담았습니다.', 'Added to your quote list.')
      : result?.status === 'full'
        ? msg(`견적 목록에는 최대 ${quoteList.limit}개 품목을 담을 수 있습니다.`, `The quote list holds up to ${quoteList.limit} parts.`)
        : msg('목록에 담을 수 없습니다. 이 품목 견적 문의를 이용해 주세요.', 'Could not add this part. Use the individual quote link.');
  });
  keywordInput.addEventListener('input', hideSourcingInquiry);
  window.addEventListener('pageshow', updateQuoteListLink);
  window.addEventListener('maxgain:languagechange', updateQuoteListLink);
  updateQuoteListLink();
  results.addEventListener('click', event => {
    const button = event.target.closest('.product-row-button');
    if (!button) return;
    selectedPartNumber = button.dataset.partNumber;
    detailOpen = true;
    results.querySelectorAll('.product-row-button').forEach(row => {
      const selected = row === button;
      row.setAttribute('aria-pressed', String(selected));
      row.closest('tr').classList.toggle('is-selected', selected);
    });
    renderProductDetail(currentMatches.find(item => item.partNumber === selectedPartNumber));
    if (narrowDetail.matches) $('productDetailTitle').focus();
  });
  $('closeSearchDetail').addEventListener('click', () => {
    detailOpen = false;
    workspace.classList.remove('has-open-detail');
    [...results.querySelectorAll('.product-row-button')].find(button => button.dataset.partNumber === selectedPartNumber)?.focus();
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
  keywordInput.addEventListener('keydown', e => { if (e.key === 'Enter') renderSearch(); }); $('featuredPrev').addEventListener('click', () => scrollFeatured(-1)); $('featuredNext').addEventListener('click', () => scrollFeatured(1)); featuredViewport.addEventListener('mouseenter', () => { featuredAutoPaused = true; }); featuredViewport.addEventListener('mouseleave', () => { featuredAutoPaused = false; }); featuredViewport.addEventListener('touchstart', () => { featuredAutoPaused = true; }, { passive: true }); featuredViewport.addEventListener('touchend', () => { featuredAutoPaused = false; }, { passive: true }); featuredViewport.addEventListener('focusin', () => { featuredAutoPaused = true; }); featuredViewport.addEventListener('focusout', () => { featuredAutoPaused = false; }); document.addEventListener('visibilitychange', () => { featuredAutoPaused = document.hidden; }); syncSearchAriaLabels(); document.querySelectorAll('[data-lang]').forEach(button => button.addEventListener('click', () => setTimeout(() => { renderFeatured(); if (facetSelection.family && currentMatches.length) renderMatchedResults(); else if (!facetSelection.family) renderSearch(true); syncSearchAriaLabels(); }, 0))); initialize();
})();
