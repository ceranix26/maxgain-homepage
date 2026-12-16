window.maxgainQuoteList = (() => {
    const key = 'maxgain-quote-list.v1';
    const limit = 20;
    // Keep invalid drafts intact, including misplaced commas, until the customer edits them.
    const normalizeQuantity = value => /^[1-9]\d{0,2}(,\d{3}){1,2}$/.test(value)
        ? value.replaceAll(',', '') : value;
    const validQuantity = value => /^[1-9]\d{0,8}$/.test(normalizeQuantity(value));
    const validText = (value, max) => typeof value === 'string' && value.length <= max && !/[\r\n]/.test(value);

    function read() {
        try {
            const rows = JSON.parse(sessionStorage.getItem(key) || '[]');
            return Array.isArray(rows) ? rows.filter(row => row &&
                validText(row.partNumber, 120) && row.partNumber.length &&
                validText(row.manufacturer, 120) &&
                (row.related == null || validText(row.related, 120)) && validText(row.quantity, 50)).slice(0, limit) : [];
        } catch {
            return [];
        }
    }

    function write(rows) {
        try {
            if (rows.length) sessionStorage.setItem(key, JSON.stringify(rows));
            else sessionStorage.removeItem(key);
            return true;
        } catch {
            return false;
        }
    }

    function add(partNumber, manufacturer, related = '') {
        const rows = read();
        const index = rows.findIndex(row => row.partNumber === partNumber && row.manufacturer === manufacturer);
        if (index >= 0) return { status: 'duplicate', index };
        if (rows.length === limit) return { status: 'full' };
        if (!validText(partNumber, 120) || !partNumber.length || !validText(manufacturer, 120) || !validText(related, 120)) {
            return { status: 'unavailable' };
        }
        const item = { partNumber, manufacturer, quantity: '' };
        if (related && related !== partNumber) item.related = related;
        return write([...rows, item]) ? { status: 'added', index: rows.length } : { status: 'unavailable' };
    }

    return { read, write, add, normalizeQuantity, validQuantity, limit };
})();
