(() => {
    const { source, manufacturer, officialSearchLabel } = document.currentScript.dataset;
    const english = () => document.documentElement.lang === 'en';
    const message = (ko, en) => english() ? en : ko;
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
    const typeNames = new Map([
        ['Catalog', '카탈로그'], ['Catalog Index', '카탈로그 목록'], ['Datasheet', '데이터시트'],
        ['Application Note', '응용 자료'], ['Technical Guide', '기술 안내서'], ['Design Guide', '설계 안내서'],
        ['Design Tool', '설계 도구'], ['Designer Library', '설계 자료실'], ['Product Guide', '제품 안내서'],
        ['Product Page', '제품 정보'], ['Document', '문서']
    ]);
    const typeLabel = type => message(typeNames.get(type) || type, type);

    async function load(url) {
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const data = await response.json();
        const rows = Array.isArray(data) ? data : data.items;
        if (!Array.isArray(rows)) throw new Error('Invalid resource list');
        return rows;
    }

    // Use the same document lists as the detail pages. Keep the link on network errors.
    async function summarize(card) {
        const summary = card.querySelector('.resource-summary');
        try {
            const rows = await load(card.dataset.source);
            card.hidden = rows.length === 0;
            if (card.hidden) return;
            const counts = new Map();
            for (const { type = 'Document' } of rows) counts.set(type, (counts.get(type) || 0) + 1);
            const entries = [...counts].sort((a, b) => b[1] - a[1]);
            const total = card.querySelector('.resource-total');
            const render = () => {
                total.textContent = message('자료 ' + rows.length + '건', rows.length + (rows.length === 1 ? ' resource' : ' resources'));
                summary.replaceChildren(...entries.map(([type, count]) => {
                    const item = document.createElement('span');
                    item.textContent = typeLabel(type) + ' ' + count + message('건', '');
                    return item;
                }));
            };
            render();
            window.addEventListener('maxgain:languagechange', render);
        } catch {
            summary.dataset.ko = '자료 목록에서 확인해 주세요.';
            summary.dataset.en = 'Open the list to check available resources.';
            summary.textContent = message(summary.dataset.ko, summary.dataset.en);
        }
    }

    if (!source) {
        document.querySelectorAll('.resource-card[data-source]').forEach(summarize);
        return;
    }

    const list = document.getElementById('list');
    const query = document.getElementById('q');
    const type = document.getElementById('t');
    const intro = document.getElementById('resourceIntro');
    const count = document.getElementById('resourceCount');
    let documents;

    const normalize = value => value.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
    const synonyms = [
        ['저항기', 'resistor'], ['인덕터', 'inductor'], ['커패시터', '캐패시터', '콘덴서', 'capacitor'],
        ['증폭기', 'amplifier'], ['안테나', 'antenna'], ['필터', 'filter'], ['변압기', '트랜스포머', 'transformer'],
        ['데이터시트', '데이터 시트', '사양서', 'datasheet', 'data sheet'], ['카탈로그', 'catalog', 'catalogue']
    ];

    const isPdf = resource => /\.pdf(?:$|[?#])/i.test(resource.file) || /\bPDF\b/i.test(resource.buttonLabelEn);

    function searchIndex(resource) {
        const text = normalize([
            resource.manufacturer || manufacturer, resource.title, resource.titleEn, resource.type,
            typeNames.get(resource.type), resource.description, resource.descriptionEn,
            resource.buttonLabel, resource.buttonLabelEn,
            isPdf(resource) ? 'PDF' : resource.external ? '외부 웹페이지 External page' : ''
        ].join(' '));
        const terms = synonyms.filter(group => group.some(term => text.includes(term))).flat();
        return [text, ...terms].join(' ');
    }

    function buttonLabel(resource) {
        if (officialSearchLabel !== undefined && resource.title === 'Product Search' && resource.type === 'Product Guide') {
            return message('공식 제품 검색', 'Official product search');
        }
        return (english() ? resource.buttonLabelEn : resource.buttonLabel) || message('자료 보기', 'View resource');
    }

    function documentCard(resource) {
        const title = (english() && resource.titleEn) || resource.title || message('자료', 'Resource');
        const maker = resource.manufacturer || manufacturer;
        const format = isPdf(resource) ? 'PDF' : resource.external ? message('외부 웹페이지', 'External page') : '';
        const button = buttonLabel(resource);
        const label = [button.replace(' ↗', ''), maker, title, format, resource.external && message('새 탭', 'New tab')].filter(Boolean).join(' · ');
        return `
            <article class="doc-card">
                <div class="resource-meta">
                    <span>${escapeHtml(typeLabel(resource.type || 'Document'))}</span>
                    <span>${escapeHtml(format)}</span>
                </div>
                <h2>${escapeHtml(title)}</h2>
                <p>${escapeHtml((english() && resource.descriptionEn) || resource.description)}</p>
                <a class="btn btn-primary" href="${escapeHtml((english() && resource.fileEn) || resource.file || '#')}" aria-label="${escapeHtml(label)}"
                    ${resource.external ? 'target="_blank" rel="noopener noreferrer"' : ''}>${escapeHtml(button)}</a>
            </article>`;
    }

    function render() {
        if (!documents) return;
        const keyword = normalize(query.value);
        const rows = documents.filter(item => (!type.value || item.type === type.value) && item.index.includes(keyword));
        count.textContent = message('전체 ' + documents.length + '건 중 ' + rows.length + '건', rows.length + ' of ' + documents.length + ' resources');
        if (!rows.length) {
            const empty = !documents.length
                ? message('등록된 자료가 없습니다.', 'No resources are currently available.')
                : type.value
                    ? message('검색 조건에 맞는 자료가 없습니다. 자료 유형을 ‘전체’로 바꾸거나 다른 검색어를 입력해 보세요.', 'No matching resources. Select All or try another search term.')
                    : message('검색 조건에 맞는 자료가 없습니다. 다른 검색어를 입력해 보세요.', 'No matching resources. Try another search term.');
            list.innerHTML = '<div class="empty">' + empty + '</div>';
            return;
        }
        list.innerHTML = rows.map(documentCard).join('');
    }

    async function initialize() {
        try {
            const rows = await load(source);
            documents = rows.map(row => ({ ...row, index: searchIndex(row) }));
            if (intro) intro.hidden = documents.length === 0;
            const types = [...new Set(documents.map(resource => resource.type).filter(Boolean))].sort();
            for (const value of types) {
                const option = new Option(typeLabel(value), value);
                option.dataset.ko = typeNames.get(value) || value;
                option.dataset.en = value;
                type.add(option);
            }
            render();
        } catch {
            list.innerHTML = '<div class="empty" data-ko="자료 목록을 불러오지 못했습니다." data-en="Unable to load the resource list.">' +
                message('자료 목록을 불러오지 못했습니다.', 'Unable to load the resource list.') + '</div>';
        }
    }

    query.addEventListener('input', render);
    type.addEventListener('change', render);
    window.addEventListener('maxgain:languagechange', render);
    initialize();
})();
