(() => {
    const message = (ko, en) => document.documentElement.lang === 'en' ? en : ko;
    const form = document.getElementById('contactForm');
    const button = document.getElementById('submitBtn');
    const status = document.getElementById('formStatus');
    const partNumber = new URLSearchParams(location.search).get('partNumber');

    if (partNumber) document.getElementById('part').value = partNumber.slice(0, 300);

    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (!form.reportValidity()) return;

        button.disabled = true;
        const originalLabel = button.textContent;
        button.textContent = message('전송 중...', 'Sending...');
        status.className = 'form-status';
        status.textContent = '';

        try {
            const response = await fetch(form.action, {
                method: 'POST',
                body: new FormData(form),
                headers: { Accept: 'application/json' }
            });
            if (!response.ok) throw new Error('Form submission failed');
            form.reset();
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
            button.disabled = false;
            button.textContent = originalLabel;
        }
    });
})();
