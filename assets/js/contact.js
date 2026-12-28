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

    function queryText(key, limit) {
        const value = params.get(key) || '';
        return value.length <= limit && !/[\r\n]/.test(value) ? value.trim() : '';
    }

    const mode = params.get('mode');
    const quoteMode = mode === 'quote';
    const partNumber = queryText('partNumber', part.maxLength);
    const requirements = mode === 'sourcing' ? queryText('requirements', part.maxLength) : '';
    const related = partNumber && !requirements ? queryText('related', 120) : '';
    const relatedPart = document.getElementById('relatedPart');
    const productLink = document.getElementById('inquirySourceLink');
    const quoteHint = document.getElementById('quoteHint');
    const source = params.get('source') || '';
    const group = queryText('group', 120);
    const groupEn = queryText('groupEn', 120) || group;
    const manufacturerNames = {
        'johanson-technology': 'Johanson Technology', 'johanson-dielectrics': 'Johanson Dielectrics',
        'crystal-optech': 'Crystal-Optech', mentech: 'Mentech', viking: 'Viking',
        schott: 'SCHOTT', 'sjm-prewell': 'SJM Prewell', sumida: 'SUMIDA',
        itf: 'ITF', sanland: 'SANLAND'
    };
    const manufacturerPath = /^\/manufacturers\/([a-z-]+)(?:\/([a-z0-9-]+))?$/.exec(source);
    const manufacturer = !partNumber && ['product', 'quotation'].includes(mode) &&
        manufacturerPath && Object.hasOwn(manufacturerNames, manufacturerPath[1])
        ? manufacturerNames[manufacturerPath[1]] : '';
    let rows = quoteMode ? quoteList?.read() || [] : [];
    let sending = false;
    let completed = false;

    function saveQuote() {
        const saved = quoteList?.write(rows);
        reviewStatus.textContent = saved ? '' :
            message('목록을 이 탭에 저장하지 못했습니다.', 'Could not save the list in this tab.');
    }

    function showError(input) {
        let error = document.getElementById(input.id + '-error');
        if (input.validity.valid) {
            error?.remove();
            input.removeAttribute('aria-invalid');
            input.removeAttribute('aria-errormessage');
            return;
        }

        if (!error) {
            error = document.createElement('small');
            error.id = input.id + '-error';
            error.className = 'field-error';
            error.setAttribute('role', 'alert');
            input.closest('.field, .quote-item-quantity').append(error);
            input.setAttribute('aria-invalid', 'true');
            input.setAttribute('aria-errormessage', error.id);
        }
        let text = message('필수 항목입니다.', 'This field is required.');
        if (input.validity.customError) text = input.validationMessage;
        else if (input.validity.typeMismatch) text = message('이메일 주소를 확인해 주세요.', 'Check your email address.');
        else if (input.type === 'checkbox') text = message('문의하려면 동의가 필요합니다.', 'Consent is required to send your inquiry.');
        if (error.textContent !== text) error.textContent = text;
    }

    function checkQuantity(input) {
        let problem = '';
        if (input.value && !quoteList.validQuantity(input.value)) {
            const misplacedComma = input.value.includes(',') && quoteList.validQuantity(input.value.replaceAll(',', ''));
            problem = misplacedComma
                ? message('쉼표는 세 자리마다 넣어 주세요. 예) 1000 또는 1,000', 'Group digits in threes. Example: 1000 or 1,000.')
                : message('1부터 999,999,999까지 정수로 입력하세요. 예) 1000', 'Enter a whole number from 1 to 999,999,999. Example: 1000.');
        }
        input.setCustomValidity(problem);
        if (problem || input.hasAttribute('aria-invalid')) showError(input);
    }

    function checkRequired(input) {
        if (input.type === 'text' || input.type === 'textarea') {
            input.setCustomValidity(input.required && input.value && !input.value.trim()
                ? message('공백만 입력할 수 없습니다.', 'Enter more than just spaces.') : '');
        }
        if (input.hasAttribute('aria-invalid')) showError(input);
    }

    form.addEventListener('invalid', event => showError(event.target), true);
    form.addEventListener('input', event => {
        if (!list.contains(event.target) && event.target !== quantity) checkRequired(event.target);
    });
    form.addEventListener('focusout', event => {
        const input = event.target;
        if (input.willValidate && !input.validity.valid) showError(input);
    });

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
            name.textContent = item.related ? message('요청 품번 ', 'Requested part ') + item.partNumber : item.partNumber;
            info.append(name);
            if (item.manufacturer) {
                const manufacturer = document.createElement('small');
                manufacturer.textContent = item.manufacturer;
                info.append(manufacturer);
            }

            if (item.related) {
                const reference = document.createElement('small');
                reference.textContent = message('연결된 품번 ', 'Related part ') + item.related;
                info.append(reference);
            }

            const field = document.createElement('div');
            field.className = 'quote-item-quantity';
            const label = document.createElement('label');
            label.textContent = message('수량 *', 'Quantity *');
            const input = document.createElement('input');
            label.htmlFor = input.id = row.id + '-quantity';
            input.type = 'text';
            input.inputMode = 'numeric';
            input.maxLength = 50;
            input.required = true;
            input.value = item.quantity;
            input.setAttribute('aria-label', message(item.partNumber + ' 수량', item.partNumber + ' quantity'));
            input.addEventListener('input', () => {
                item.quantity = quoteList.normalizeQuantity(input.value);
                saveQuote();
                checkQuantity(input);
            });
            input.addEventListener('blur', () => { input.value = item.quantity; });
            field.append(label, input);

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
            row.append(info, field, remove);
            list.append(row);
            checkQuantity(input);
        });
        button.disabled = sending || completed || !rows.length;
    }

    function updateRequirements() {
        const sourcing = kind.value === 'sourcing';
        part.required = sourcing;
        relatedPart.hidden = !related || related === partNumber || part.value !== partNumber;
        relatedPart.textContent = relatedPart.hidden ? '' : message('연결된 품번 ', 'Related part ') + related;
        if (relatedPart.hidden) part.removeAttribute('aria-describedby');
        else part.setAttribute('aria-describedby', relatedPart.id);
        if (sourcing) {
            part.labels[0].textContent = message('필요한 사양 또는 품번 *', 'Required specifications or part number *');
        } else if (!relatedPart.hidden) {
            part.labels[0].textContent = message('요청 품번', 'Requested part number');
        } else {
            part.labels[0].textContent = message('제조사 / 품번 / 필요한 사양', 'Manufacturer / part number / specifications');
        }

        // Preserve general inquiries without a quantity. A complete quote can supply its own message.
        const hasRequest = part.value.trim() && part.value.trim() !== productLink.textContent;
        // In a single quote preserve free-form estimates, but flag malformed grouped numbers.
        if (quoteList && kind.value === 'quotation' && /^[0-9,]+$/.test(quantity.value) && quantity.value.includes(',')) {
            checkQuantity(quantity);
        } else {
            quantity.setCustomValidity('');
            if (quantity.hasAttribute('aria-invalid')) showError(quantity);
        }
        const singleQuote = kind.value === 'quotation' && hasRequest && quoteList?.validQuantity(quantity.value);
        quoteHint.hidden = quoteMode || kind.value !== 'quotation' || !!singleQuote;
        if (quoteHint.hidden) notes.removeAttribute('aria-describedby');
        else notes.setAttribute('aria-describedby', quoteHint.id);
        notes.required = !quoteMode && !singleQuote;
        notes.labels[0].textContent = notes.required
            ? message('문의 내용 *', 'Message *')
            : message('추가 요청 사항 (선택)', 'Additional requests (optional)');
        checkRequired(part);
        checkRequired(notes);
    }

    if (quoteMode) {
        review.hidden = false;
        document.getElementById('singlePartField').hidden = part.disabled = true;
        document.getElementById('singleQuantityField').hidden = quantity.disabled = true;
        kind.value = 'quotation';
        kind.disabled = true;
        kind.required = false;
        kind.labels[0].dataset.ko = '문의 유형';
        kind.labels[0].dataset.en = 'Inquiry type';
        kind.labels[0].textContent = message('문의 유형', 'Inquiry type');
        renderQuote();
        const id = location.hash.slice(1);
        if (/^quote-item-\d{1,2}$/.test(id)) {
            window.addEventListener('pageshow', () => {
                requestAnimationFrame(() => document.getElementById(id)?.querySelector('input')?.focus());
            }, { once: true });
        }
        window.addEventListener('maxgain:languagechange', () => {
            if (!sending && !completed) {
                renderQuote();
            }
        });
        window.addEventListener('pageshow', event => {
            if (event.persisted && !sending && !completed) {
                rows = quoteList?.read() || [];
                renderQuote();
            }
        });
    } else if (manufacturer) {
        if (mode === 'quotation') kind.value = 'quotation';
        productLink.href = source;
        let edited = false;
        part.addEventListener('input', () => { edited = true; });
        document.getElementById('inquirySource').hidden = false;
        const syncProduct = () => {
            const family = manufacturerPath[2] && message(group, groupEn);
            const label = family ? manufacturer + ' / ' + family : manufacturer;
            if (!edited && part.value === productLink.textContent) part.value = label;
            productLink.textContent = label;
        };
        syncProduct();
        window.addEventListener('maxgain:languagechange', syncProduct);
    } else if (mode === 'sourcing') {
        part.value = requirements || partNumber;
        kind.value = 'sourcing';
    } else if (partNumber || mode === 'quotation') {
        part.value = partNumber;
        if (!mode || mode === 'quotation') kind.value = 'quotation';
    }

    if (!location.hash && (quoteMode || part.value || kind.value) && window.matchMedia('(max-width: 860px)').matches) {
        requestAnimationFrame(() => document.querySelector('.contact-form-card h2').scrollIntoView({
            block: 'start', behavior: 'instant'
        }));
    }
    kind.addEventListener('change', updateRequirements);
    part.addEventListener('input', updateRequirements);
    quantity.addEventListener('input', updateRequirements);
    quantity.addEventListener('blur', () => {
        if (quoteList) quantity.value = quoteList.normalizeQuantity(quantity.value);
    });
    window.addEventListener('pageshow', updateRequirements);
    window.addEventListener('maxgain:languagechange', () => {
        updateRequirements();
        form.querySelectorAll('.form-grid [aria-invalid="true"]').forEach(checkRequired);
    });
    updateRequirements();

    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (sending || completed) return;
        updateRequirements();
        if (!form.reportValidity()) return;
        if (quoteMode && (!rows.length || rows.some(row => !quoteList.validQuantity(row.quantity)))) return;

        const body = new FormData(form);
        if (quoteMode) {
            body.set('inquiry_type', 'quotation');
            const items = rows.map((item, index) => [
                (index + 1) + '. ' + (item.related ? '요청 품번 ' : '') + item.partNumber,
                item.related && '연결된 품번 ' + item.related, item.manufacturer,
                '수량 ' + quoteList.normalizeQuantity(item.quantity)
            ].filter(Boolean).join(' / ')).join('\n');
            const details = '견적 품목\n' + items;
            body.set('message', notes.value.trim() ? details + '\n\n' + notes.value : details);
        } else {
            const count = quoteList?.normalizeQuantity(quantity.value) ?? quantity.value;
            body.set('quantity', count);
            const lines = [];
            if (notes.value.trim()) lines.push(notes.value);
            if (!relatedPart.hidden) {
                lines.push('요청 품번 ' + part.value + ' / 연결된 품번 ' + related + (count ? ' / 수량 ' + count : ''));
            } else if (!lines.length) {
                lines.push('견적 요청: ' + part.value + ' / 수량 ' + count);
            }
            if (manufacturer) lines.push('관련 페이지: ' + new URL(source, location.origin).href);
            body.set('message', lines.join('\n\n'));
        }

        sending = true;
        button.disabled = true;
        if (quoteMode) review.disabled = true;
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
            if (!quoteMode) updateRequirements();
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
            button.textContent = message(button.dataset.ko, button.dataset.en);
        }
    });
})();
