(() => {
    const message = (ko, en) => document.documentElement.lang === 'en' ? en : ko;
    const form = document.getElementById('contactForm');
    const button = document.getElementById('submitBtn');
    const status = document.getElementById('formStatus');
    const kind = document.getElementById('type');
    const part = document.getElementById('part');
    const quantity = document.getElementById('quantity');
    const notes = document.getElementById('message');
    const review = document.getElementById('quoteReview');
    const list = document.getElementById('quoteItems');
    const reviewStatus = document.getElementById('quoteReviewStatus');
    const quoteList = window.maxgainQuoteList;
    const params = new URLSearchParams(location.search);
    const partNumber = params.get('partNumber');
    const quoteMode = params.get('mode') === 'quote';
    const source = params.get('source') || '';
    const group = (source.startsWith('/manufacturers/schott/') && document.documentElement.lang === 'en'
        && params.get('groupEn')) || params.get('group') || '';
    const manufacturerNames = {
        'johanson-technology': 'Johanson Technology', 'johanson-dielectrics': 'Johanson Dielectrics',
        'crystal-optech': 'Crystal-Optech', mentech: 'Mentech', viking: 'Viking',
        schott: 'SCHOTT', 'sjm-prewell': 'SJM Prewell', sumida: 'SUMIDA'
    };
    const manufacturerPath = source === '/manufacturers/schott'
        ? [source, 'schott']
        : /^\/manufacturers\/([a-z-]+)\/[a-z0-9-]+$/.exec(source);
    const productContext = !quoteMode && !partNumber &&
        ['product', 'quotation'].includes(params.get('mode')) &&
        manufacturerPath && Object.hasOwn(manufacturerNames, manufacturerPath[1]) &&
        group.trim() && group.length <= 120 && !/[\r\n]/.test(group)
        ? { source, group, manufacturer: manufacturerNames[manufacturerPath[1]] } : null;
    let rows = quoteMode ? quoteList?.read() || [] : [];
    let sending = false;
    let completed = false;

    function saveQuote() {
        const saved = quoteList?.write(rows);
        reviewStatus.textContent = saved ? '' :
            message('목록을 이 탭에 저장하지 못했습니다.', 'Could not save the list in this tab.');
    }

    function renderQuote() {
        document.getElementById('quoteEmpty').hidden = rows.length !== 0;
        list.replaceChildren();
        rows.forEach((item, index) => {
            const row = document.createElement('li');
            row.id = 'quote-item-' + (index + 1);
            row.className = 'quote-item';
            const info = document.createElement('div');
            info.className = 'quote-item-info';
            const name = document.createElement('strong');
            name.textContent = item.partNumber;
            info.append(name);
            if (item.manufacturer) {
                const manufacturer = document.createElement('small');
                manufacturer.textContent = item.manufacturer;
                info.append(manufacturer);
            }

            const label = document.createElement('label');
            label.textContent = message('수량 (필수)', 'Quantity (required)');
            const input = document.createElement('input');
            input.type = 'text';
            input.inputMode = 'numeric';
            input.maxLength = 9;
            input.pattern = '[1-9][0-9]{0,8}';
            input.required = true;
            input.value = item.quantity;
            input.setAttribute('aria-label', message(item.partNumber + ' 수량', item.partNumber + ' quantity'));
            input.addEventListener('input', () => {
                item.quantity = quoteList.validQuantity(input.value) ? input.value : '';
                saveQuote();
            });
            label.append(input);

            const remove = document.createElement('button');
            remove.className = 'btn btn-outline';
            remove.type = 'button';
            remove.textContent = message('삭제', 'Remove');
            remove.setAttribute('aria-label', message(item.partNumber + ' 삭제', 'Remove ' + item.partNumber));
            remove.addEventListener('click', () => {
                rows.splice(index, 1);
                saveQuote();
                renderQuote();
                (list.children[index]?.querySelector('input') || list.lastElementChild?.querySelector('input') ||
                    review.querySelector('a')).focus();
            });
            row.append(info, label, remove);
            list.append(row);
        });
        button.disabled = sending || completed || !rows.length;
    }

    if (quoteMode) {
        review.hidden = false;
        document.getElementById('singlePartField').hidden = part.disabled = true;
        document.getElementById('singleQuantityField').hidden = quantity.disabled = true;
        kind.value = 'quotation';
        kind.disabled = true;
        notes.required = false;
        const notesLabel = notes.labels[0];
        notesLabel.dataset.ko = '추가 요청 사항';
        notesLabel.dataset.en = 'Additional requests';
        notesLabel.textContent = message(notesLabel.dataset.ko, notesLabel.dataset.en);
        renderQuote();
        const id = location.hash.slice(1);
        if (/^quote-item-\d{1,2}$/.test(id)) {
            window.addEventListener('pageshow', () => {
                requestAnimationFrame(() => document.getElementById(id)?.querySelector('input')?.focus());
            }, { once: true });
        }
        window.addEventListener('maxgain:languagechange', () => {
            if (!sending && !completed) {
                reviewStatus.textContent = '';
                renderQuote();
            }
        });
        window.addEventListener('pageshow', event => {
            if (event.persisted && !sending && !completed) {
                rows = quoteList?.read() || [];
                renderQuote();
            }
        });
    } else if (productContext) {
        part.value = `${productContext.manufacturer} / ${productContext.group}`;
        if (params.get('mode') === 'quotation') kind.value = 'quotation';
        const link = document.getElementById('inquirySourceLink');
        link.href = productContext.source;
        link.textContent = part.value;
        document.getElementById('inquirySource').hidden = false;
    } else if (!partNumber && params.get('mode') === 'quotation') {
        kind.value = 'quotation';
    } else if (partNumber) {
        part.value = partNumber.slice(0, part.maxLength);
        if (params.get('mode') === 'sourcing') {
            kind.value = 'sourcing';
            part.required = true;
        } else if (!params.has('mode')) {
            kind.value = 'quotation';
            if (!location.hash && window.matchMedia('(max-width: 860px)').matches) {
                requestAnimationFrame(() => form.scrollIntoView({ block: 'start', behavior: 'instant' }));
            }
        }
    }

    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (sending || completed || !form.reportValidity()) return;
        if (quoteMode && (!rows.length || rows.some(row => !quoteList.validQuantity(row.quantity)))) return;

        const body = new FormData(form);
        if (productContext) {
            const contextLine = '열어본 제품 소개: ' + new URL(productContext.source, location.origin).href;
            body.set('message', notes.value + '\n\n' + contextLine);
        }
        if (quoteMode) {
            body.set('inquiry_type', 'quotation');
            const items = rows.map((item, index) => [
                (index + 1) + '. ' + item.partNumber, item.manufacturer, '수량 ' + item.quantity
            ].filter(Boolean).join(' / ')).join('\n');
            const details = '견적 품목\n' + items;
            body.set('message', notes.value.trim() ? details + '\n\n' + notes.value : details);
        }

        sending = true;
        button.disabled = true;
        if (quoteMode) review.disabled = true;
        const originalLabel = button.textContent;
        button.textContent = message('전송 중...', 'Sending...');
        status.className = 'form-status';
        status.textContent = '';

        try {
            const response = await fetch(form.action, {
                method: 'POST',
                body,
                headers: { Accept: 'application/json' }
            });
            if (!response.ok) throw new Error('Form submission failed');
            form.reset();
            if (quoteMode) {
                rows = [];
                completed = true;
                saveQuote();
                renderQuote();
            }
            status.className = 'form-status success';
            status.textContent = message(
                '문의를 접수했습니다. 확인 후 답변드리겠습니다.',
                'Your inquiry has been received. We will review it and reply.'
            );
        } catch (error) {
            console.error(error);
            status.className = 'form-status error';
            status.textContent = message(
                '문의 전송에 실패했습니다. 잠시 후 다시 시도하거나 sales@maxgain.co.kr로 문의해 주세요.',
                'Failed to send your inquiry. Please try again shortly or email sales@maxgain.co.kr.'
            );
        } finally {
            sending = false;
            if (quoteMode) review.disabled = false;
            button.disabled = completed || (quoteMode && !rows.length);
            button.textContent = originalLabel;
        }
    });
})();
