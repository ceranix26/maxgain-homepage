// Run from the repository root. Keep the homepage as the source of the static menu.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const home = readFileSync('index.html', 'utf8');
const fragment = pattern => home.match(pattern)[0].replaceAll('src="assets/', 'src="/assets/');
const top = fragment(/<header>[^]*?<\/header>/);
const side = fragment(/<aside id="makerPanel"[^]*?<\/aside>/);
const script = fragment(/<script src="assets\/js\/home\.js[^]*?<\/script>/);
const pages = [
  ...readdirSync('.').filter(file => file.endsWith('.html') && file !== 'index.html'),
  ...['applications', 'manufacturers', 'resources'].flatMap(dir =>
    readdirSync(dir, {recursive: true}).filter(file => file.endsWith('.html')).map(file => dir + '/' + file.replaceAll('\\', '/')))
];

for (const file of pages) {
  const source = readFileSync(file, 'utf8');
  const path = '/' + file.replace(/(?:index)?\.html$/, '');
  const section = path.split('/')[1];
  const maker = ['manufacturers', 'resources'].includes(section) && path.split('/')[2];
  const mark = (html, url) => html.replace('href="' + url + '"',
    'href="' + url + '" aria-current="' + (path === url ? 'page' : 'location') + '"');
  const header = top.replace(/<nav [^]*?<\/nav>/, nav => mark(nav, '/' + section));
  const panel = maker ? mark(side, '/manufacturers/' + maker) : side;
  const content = source.match(/<main\b[^]*?<\/main>(?:\s*<section class="cta">[^]*?<\/section>)?/);
  if (!content || !source.includes('<footer') || !source.includes('id="main-content"')) {
    throw Error('Unexpected template in ' + file);
  }
  const frame = [header, '    <div class="catalog-layout">', '        ' + panel,
    '        <div class="catalog-page">', '        ' + content[0],
    '        </div>', '    </div>', '    ' + script, '    '].join('\n');
  const next = source.replace(/<header>[^]*?(?=<footer)/, () => frame);
  if (!next.includes(panel) || !next.includes(content[0])) throw Error('Invalid layout in ' + file);
  if (source !== next) writeFileSync(file, next);
}
console.log('Updated navigation on ' + pages.length + ' subpages.');
