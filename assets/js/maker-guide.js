(() => {
  const form = document.querySelector('.guide-filters');
  const { keyword, category, low, high } = form.elements;
  const collator = new Intl.Collator('en', { numeric: true });
  const groups = [...document.querySelectorAll('.guide-group')].map(group => {
    const table = group.querySelector('table');
    const type = group.querySelector('h3')?.textContent;
    const entries = [...table.tBodies[0].rows].map(row => {
      const values = [...row.cells].map(cell => cell.textContent.trim());
      return {
        row, values, type: type || values[1],
        text: [type, ...values].join(' ').toLowerCase(),
        frequencies: low ? values[2].split('/').map(Number) : []
      };
    });
    const headers = [...table.tHead.rows[0].cells];
    headers.forEach((header, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.append(header.firstElementChild);
      header.append(button);
      button.addEventListener('click', () => {
        const asc = header.getAttribute('aria-sort') !== 'ascending';
        headers.forEach(h => h.removeAttribute('aria-sort'));
        header.setAttribute('aria-sort', asc ? 'ascending' : 'descending');
        const numeric = index && entries.every(({values}) => /^(?:[-−+]?\d|—|-)/.test(values[index]));
        const number = value => parseFloat(value.replace('−', '-'));
        entries.sort((a,b) => {
          const x = a.values[index], y = b.values[index];
          if (numeric && Number.isNaN(number(x)) !== Number.isNaN(number(y))) return Number.isNaN(number(x)) ? 1 : -1;
          return (asc ? 1 : -1) * ((numeric && number(x) - number(y)) || collator.compare(x,y));
        });
        table.tBodies[0].append(...entries.map(entry => entry.row));
        table.parentElement.scrollTop = 0;
      });
    });
    return { group, entries, scroll: table.parentElement };
  });
  const total = groups.reduce((sum,g) => sum + g.entries.length, 0);
  function filter() {
    const terms = keyword.value.trim().toLowerCase().split(/\s+/);
    const min = low?.value ? low.valueAsNumber : 0;
    const max = high?.value ? high.valueAsNumber : Infinity;
    let count = 0;
    for (const { group, entries, scroll } of groups) {
      let visible = 0;
      for (const item of entries) {
        const show = (!category?.value || item.type === category.value)
          && (!low || item.frequencies.some(n => min <= n && n <= max))
          && terms.every(term => item.text.includes(term));
        item.row.hidden = !show;
        if (show) visible++;
      }
      group.hidden = !visible;
      scroll.scrollTop = 0;
      count += visible;
    }
    form.querySelector('output').value = count + ' / ' + total;
    document.querySelector('.guide-empty').hidden = count !== 0;
  }
  form.hidden = false;
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', filter);
  form.addEventListener('reset', () => requestAnimationFrame(filter));
  window.addEventListener('pageshow', filter);
  filter();
})();
