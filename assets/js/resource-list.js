(() => {
    const { source, manufacturer, officialSearchLabel } = document.currentScript.dataset;
    const list = document.getElementById('list');
    const query = document.getElementById('q');
    const type = document.getElementById('t');
    const intro = document.getElementById('resourceIntro');
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
    const english = () => document.documentElement.lang === 'en';
    const message = (ko, en) => english() ? en : ko;
    let documents = [];

    function buttonLabel(resource) {
        if (english() && resource.buttonLabelEn) return resource.buttonLabelEn;
        if (officialSearchLabel !== undefined && resource.title === 'Product Search' && resource.type === 'Product Guide') {
            return message('공식 제품 검색', 'Official product search');
        }
        return resource.buttonLabel || message('자료 보기', 'View Resource');
    }

    function render() {
        const keyword = query.value.trim().toLowerCase();
        const rows = documents.filter(resource =>
            (!type.value || resource.type === type.value) &&
            (!keyword || [resource.title, resource.titleEn, resource.type, resource.description, resource.descriptionEn].join(' ').toLowerCase().includes(keyword))
        );
        if (!rows.length) {
            list.innerHTML = `<div class="empty">${documents.length
                ? message('조건에 맞는 자료가 없습니다. 검색어나 자료 유형을 바꿔 보세요.', 'No resources match your filters. Try a different search term or resource type.')
                : message('등록된 자료가 없습니다.', 'No resources are currently available.')}</div>`;
            return;
        }
        list.innerHTML = rows.map(resource => `
            <article class="doc-card">
                <span class="kicker">${escapeHtml(resource.manufacturer || manufacturer)}</span>
                <h3>${escapeHtml((english() && resource.titleEn) || resource.title || 'Resource')}</h3>
                <p>${escapeHtml((english() && resource.descriptionEn) || resource.description || '')}</p>
                <div><span class="type">${escapeHtml(resource.type || 'Document')}</span></div>
                <p><a class="btn btn-primary" href="${escapeHtml((english() && resource.fileEn) || resource.file || '#')}"
                    ${resource.external ? 'target="_blank" rel="noopener noreferrer"' : ''}>${escapeHtml(buttonLabel(resource))}</a></p>
            </article>`).join('');
    }

    async function initialize() {
        try {
            const response = await fetch(source, { cache: 'no-store' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            documents = Array.isArray(data) ? data : (data.items || []);
            if (intro) intro.hidden = documents.length === 0;
            const types = [...new Set(documents.map(resource => resource.type).filter(Boolean))].sort();
            type.innerHTML = '<option value="">All</option>' +
                types.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('');
            render();
        } catch (error) {
            console.error(error);
            list.innerHTML = `<div class="empty">${message('자료 목록을 불러오지 못했습니다.', 'Unable to load the resource list.')}</div>`;
        }
    }

    query.addEventListener('input', render);
    type.addEventListener('change', render);
    window.addEventListener('maxgain:languagechange', render);
    initialize();
})();
