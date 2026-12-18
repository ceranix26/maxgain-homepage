const toggle = document.getElementById('makerToggle');
const panel = document.getElementById('makerPanel');
function showMakers(open) {
    toggle.setAttribute('aria-expanded', String(open));
    panel.classList.toggle('open', open);
}
toggle.addEventListener('click', () => showMakers(!panel.classList.contains('open')));
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel.classList.contains('open')) {
        showMakers(false);
        toggle.focus();
    }
});
window.matchMedia('(max-width:800px)').addEventListener('change', () => showMakers(false));
