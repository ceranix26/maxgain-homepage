// Run from the repository root after changing the shared subpage navigation.
// Static links and skip targets work before JS loads. The homepage uses its own template.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const menu = [
  ['/about', '회사소개', 'About'],
  ['/manufacturers', '제조사', 'Manufacturers'],
  ['/product-search', '제품 검색', 'Product Search'],
  ['/resources', '자료실', 'Resources'],
  ['/contact', '문의', 'Contact']
];
const policies = [['/privacy', '개인정보처리방침', 'Privacy Policy'], ['/terms', '이용약관', 'Terms of Use']];
const logo = '/assets/images/maxgain-logo.png';
const pages = [
  ...readdirSync('.').filter(file => file.endsWith('.html') && file !== 'index.html'),
  ...['applications', 'manufacturers', 'resources'].flatMap(dir =>
    readdirSync(dir, {recursive: true}).filter(file => file.endsWith('.html')).map(file => dir + '/' + file.replaceAll('\\', '/')))
];

for (const file of pages) {
  const path = '/' + file.replace(/(?:index)?\.html$/, '');
  function link([url, ko, en]) {
    const current = path === url ? ' class="active" aria-current="page"' :
      path.startsWith(url + '/') ? ' class="active" aria-current="location"' : '';
    return `<a href="${url}"${current} data-ko="${ko}" data-en="${en}">${ko}</a>`;
  }
  const header = `<a class="skip-content" href="#main-content" data-ko="본문으로 건너뛰기" data-en="Skip to content">본문으로 건너뛰기</a>
    <header class="header">
        <div class="container nav">
            <a class="brand" href="/"><img src="${logo}" alt="MAXGAIN SYSTEMS"></a>
            <button class="menu-btn" type="button" aria-label="메뉴 열기" aria-controls="site-navigation" aria-expanded="false">☰</button>
            <nav class="nav-links" id="site-navigation" aria-label="주 메뉴" data-aria-ko="주 메뉴" data-aria-en="Main menu">
                ${menu.map(link).join('\n                ')}
                <div class="lang">
                    <button type="button" class="active" data-lang="ko" lang="ko" aria-label="한국어">KO</button>
                    <button type="button" data-lang="en" lang="en" aria-label="English">EN</button>
                </div>
            </nav>
        </div>
    </header>`;
  const footer = `<footer class="site-footer">
        <div class="container">
            <div class="footer-grid">
                <div>
                    <img class="footer-logo" src="${logo}" alt="MAXGAIN SYSTEMS">
                    <p data-ko="전자부품 유통 · 글로벌 소싱 · 대체품 및 단종품 대응" data-en="Electronic component distribution, global sourcing and support for alternative and obsolete parts">전자부품 유통 · 글로벌 소싱 · 대체품 및 단종품 대응</p>
                </div>
                <div>
                    <h2 class="footer-title" data-ko="바로가기" data-en="Quick links">바로가기</h2>
                    <ul class="footer-links">
                        ${menu.map(entry => `<li>${link(entry)}</li>`).join('\n                        ')}
                    </ul>
                </div>
                <div>
                    <h2 class="footer-title" data-ko="연락처" data-en="Contact">연락처</h2>
                    <ul class="footer-links">
                        <li><a href="mailto:sales@maxgain.co.kr">sales@maxgain.co.kr</a></li>
                        <li><a href="tel:+8224303927" data-ko="전화 02-430-3927" data-en="Tel. +82 2 430 3927">전화 02-430-3927</a></li>
                        <li data-ko="팩스 02-430-3928" data-en="Fax +82 2 430 3928">팩스 02-430-3928</li>
                        <li data-ko="서울 구로구 경인로53길 15, 업무A동 508호" data-en="Room 508, Building A, 15 Gyeongin-ro 53-gil, Guro-gu, Seoul">서울 구로구 경인로53길 15, 업무A동 508호</li>
                    </ul>
                </div>
            </div>
            <div class="legal">
                <span>© 2026 MAXGAIN SYSTEMS. All rights reserved.</span>
                <span>${policies.map(link).join(' · ')}</span>
            </div>
        </div>
    </footer>`;
  const source = readFileSync(file, 'utf8');
  const html = source
    .replace(/(?:<a class="skip-content"[^>]*>.*?<\/a>\s*)?<header class="header">[\s\S]*?<\/header>/, header)
    .replace(/<footer(?: class="site-footer")?>[\s\S]*?<\/footer>/, footer)
    .replace('<main>', '<main id="main-content" tabindex="-1">');
  if (!html.includes(header) || !html.includes(footer) || !html.includes('id="main-content"')) {
    throw Error(`Unexpected template in ${file}`);
  }
  if (source !== html) writeFileSync(file, html);
}
console.log(`Checked navigation and footer on ${pages.length} subpages.`);
