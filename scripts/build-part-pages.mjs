import {buildMakerPages} from './maker-pages.mjs';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {joinApprovedFacets,extraFilters,specKeys} from '../assets/js/spec-facets-core.mjs';
import {enrich} from '../assets/js/verified-filters.mjs';
import {familyLabel} from '../assets/js/product-keywords.mjs';
import {groupFamilies} from '../assets/js/spec-family-groups.mjs';
import {guides} from './parts-guides.mjs';

if (process.argv.includes('--ci') && process.env.WORKERS_CI!=='1') process.exit(0);
const origin='https://www.maxgain.co.kr';
const read=f=>fs.readFileSync(f,'utf8');
const manifest=JSON.parse(read('data/catalog-v2/catalog-parts.v2.json'));
const inventory=JSON.parse(read('data/inventory-status.json'));
function shard(file) {
  if(!/^(facet|display)-[a-f0-9]{64}\.json$/.test(file)) throw Error('Invalid shard');
  const raw=read('data/catalog-v2/'+file);
  if(!file.includes(createHash('sha256').update(raw).digest('hex'))) throw Error('Invalid digest');
  return JSON.parse(raw);
}
const index={...manifest.facet.header,items:Object.assign({},...manifest.facet.files.map(shard))};
if(Object.keys(index.items).length!==manifest.facet.count) throw Error('Incomplete facets');
const {rows}=joinApprovedFacets(inventory,index,{expectedKind:'approved-catalog'});
await enrich(rows,index,manifest,shard);
const groupOf=new Map();
for(const group of groupFamilies([...new Set(rows.map(r=>r.family))].map(value=>({value})))) {
  for(const {value} of group.options) groupOf.set(value,Math.min(group.index,6)+(group.index===8?1:0));
}
const e=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const lang=(k,en)=>'<span data-ko="'+e(k)+'" data-en="'+e(en)+'">'+e(k)+'</span>';
const link=(href,label)=>'<a href="'+e(href)+'">'+label+'</a>';
const template=read('manufacturers/schott.html');
const header=template.slice(template.indexOf('<body'),template.indexOf('<main ')).replaceAll(/ aria-current="[^"]*"/g,'')
  .replace('href="/product-search"','href="/product-search" aria-current="location"');
const footer=template.slice(template.indexOf('<script src="/assets/js/home.js')).replace(/<script[^>]*maker-directory[.]mjs[^>]*><\/script>/,'');
if(!header.includes('makerPanel')||!footer.includes('site-footer')) throw Error('Check catalog layout');
const labels={size:['크기','Size'],tolerance:['허용오차','Tolerance'],frequency:['주파수 범위','Frequency range'],...extraFilters};
const output=new Map();
const partsUrl='/parts/';
const crumbs=[['홈','/','Home'],['품번별 사양',partsUrl,'Parts']];
function page(path,title,description,trail,content,entities=[]) {
  if(output.has(path)) throw Error('Address collision '+path);
  const url=origin+path, img=origin+'/assets/images/hero-supplychain.jpg';
  const graph=[{'@type':'BreadcrumbList',itemListElement:trail.map(([name,u],i)=>({'@type':'ListItem',position:i+1,name,item:origin+u}))},...entities];
  const meta={'og:type':'website','og:locale':'ko_KR','og:site_name':'MAXGAIN SYSTEMS','og:title':title,'og:description':description,'og:url':url,'og:image':img};
  const html=['<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>'+e(title)+'</title><meta name="description" content="'+e(description)+'"><link rel="canonical" href="'+e(url)+'">',
    ...Object.entries(meta).map(([k,v])=>'<meta property="'+k+'" content="'+e(v)+'">'),
    '<meta name="twitter:card" content="summary_large_image">',
    '<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@graph':graph}).replaceAll('<','\\u003c')+'</script>',
    ...['style','catalog-shell','catalog-pages','part-directory'].map(css=>'<link rel="stylesheet" href="/assets/css/'+css+'.css?v=parts1">'),
    '</head>',header,'<main id="main-content" class="part-directory" tabindex="-1"><div class="container">',
    '<nav class="part-trail">'+trail.slice(0,-1).map(([k,u,en])=>link(u,lang(k,en))).join(' › ')+'</nav>',
    content,'</div></main></div></div>',footer].join('\n');
  output.set(path,html);
}
const groups=guides.map(()=>[]);
const used=new Set();
for (const r of rows) {
  const id=r.canonicalPartNumber;
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{1,95}$/.test(id)) continue;
  const specs=[];
  for(const key of specKeys) {
    if(!r[key]||key==='span'||key==='voltageType'&&r[key]==='—') continue;
    const [ko,en]=key==='value'?(r.value.endsWith(':F')?['정전용량','Capacitance']:['저항값','Resistance']):labels[key];
    specs.push([ko,en,r[key+'Label']]);
  }
  if(specs.length<3 || !(r.value||r.power||r.inductance||r.impedance||r.frequency||r.current||r.positions||r.supplyVoltage)) continue;
  const slug=id.toLowerCase();
  if(used.has(slug))throw Error('Duplicate product slug '+slug);
  used.add(slug);
  groups[groupOf.get(r.family)].push({...r,specs,path:partsUrl+slug});
}
const faq=([slug,k,en,q,a,qe,ae])=>'<details open><summary>'+lang(q,qe)+'</summary><p>'+lang(a,ae)+'</p></details>';
const groupLink=i=>link(partsUrl+guides[i][0],lang(guides[i][1],guides[i][2]));
const itemList=items=>({'@type':'ItemList',itemListElement:items.map(([name,path],i)=>({'@type':'ListItem',position:i+1,name,url:origin+path}))});
page(partsUrl,'전자부품 품번별 사양·기술 FAQ | MAXGAIN SYSTEMS','전자부품의 용량, 전압, 전류와 단위를 비교하고 제조사 품번별 사양과 재고를 확인하세요.',crumbs,
  '<h1>'+lang('품번별 사양 및 기술 FAQ','Part specifications and FAQs')+'</h1><p>'+lang('주요 사양이 확인된 품번을 모았습니다. 목록에 없는 부품은 제품 검색에서 확인하세요.','Browse parts with verified specifications. For other parts use Product Search.')+' '+link('/product-search',lang('제품 검색','Product search'))+'</p>'+
  link('/parts/makers',lang('제조사별 제품 목록','Manufacturer catalog'))+'<div class="part-groups">'+guides.map((_,i)=>groupLink(i)).join('')+'</div><h2>'+lang('사양을 비교할 때 자주 묻는 질문','Specification FAQs')+'</h2>'+guides.map(faq).join(''),
  [itemList(guides.map(([slug,k])=>[k,partsUrl+slug]))]);
const byFamily=new Map();
for (const r of rows) {
  const i=groupOf.get(r.family);
  if(!byFamily.has(i))byFamily.set(i,new Set());
  byFamily.get(i).add(r.family);
}
for(const [i,list] of groups.entries()){
  const g=guides[i], [slug,k,en]=g, url=partsUrl+slug;
  const trail=[...crumbs,[k,url,en]];
  const families=[...byFamily.get(i)].sort();
  const familyLinks=families.map(f=>link('/product-search?family='+encodeURIComponent(f),lang(familyLabel(f,false),familyLabel(f,true)))).join('');
  list.sort((a,b)=>a.manufacturer.localeCompare(b.manufacturer)||a.family.localeCompare(b.family)||a.canonicalPartNumber.localeCompare(b.canonicalPartNumber));
  const chunks=Array.from({length:Math.max(1,Math.ceil(list.length/72))},(_,n)=>list.slice(n*72,(n+1)*72));
  const to=n=>n?url+'-'+(n+1):url;
  for (const [n,chunk] of chunks.entries()){
    const pageNo=n?' · '+(n+1):'';
    const pages=chunks.length>1?'<nav class="part-pager">'+chunks.map((_,j)=>j===n?'<strong aria-current="page">'+(j+1)+'</strong>':link(to(j),j+1)).join('')+'</nav>':'';
    const cards=chunk.map(r=>link(r.path,'<b>'+e(r.canonicalPartNumber)+'</b><small>'+e(r.manufacturer)+' · '+e(r.specs.slice(0,3).map(s=>s[2]).join(' / '))+'</small>')).join('');
    page(to(n),k+' 품번 및 규격'+pageNo+' | MAXGAIN SYSTEMS',k+'의 품번별 사양과 제조사를 확인하세요. '+g[2]+' '+(n+1)+' / '+chunks.length+' · '+g[3],
      n?[...trail,[String(n+1),to(n)]]:trail,
      '<h1>'+lang(k,en)+pageNo+'</h1>'+faq(g)+'<h2>'+lang('규격으로 찾기','Filter by specification')+'</h2><div class="part-tags">'+familyLinks+'</div>'+
      (chunk.length?'<h2>'+lang('품번별 사양','Specifications by part')+'</h2>'+pages+'<div class="part-groups">'+cards+'</div>'+pages:''),
      [itemList(chunk.length?chunk.map(r=>[r.canonicalPartNumber,r.path]):families.map(f=>[f,'/product-search?family='+encodeURIComponent(f)]))]);
  }
  for(const [idx,r] of list.entries()){
    const id=r.canonicalPartNumber, maker=r.manufacturer;
    const ko=familyLabel(r.family,false), eng=familyLabel(r.family,true);
    const summary=r.specs.slice(0,5).map(([a,,v])=>a+' '+v).join(', ');
    const search='/product-search?q='+encodeURIComponent(id);
    const legacy=r.legacyPartNumbers.join(', ');
    const title=id+' | '+maker+' '+ko+' | MAXGAIN SYSTEMS';
    const desc=maker+' '+id+' '+ko+' 사양. '+summary+'. 재고 확인 및 견적 문의.';
    const specs=r.specs.map(([a,b,v])=>'<div><dt>'+lang(a,b)+'</dt><dd>'+e(v)+'</dd></div>').join('');
    const related=list.filter(p=>p.family===r.family && p.manufacturer===maker);
    const offset=related.indexOf(r);
    const others=related.slice(offset+1).concat(related.slice(0,offset)).slice(0,4);
    const otherLinks=others.map(o=>link(o.path,e(o.canonicalPartNumber))).join('');
    const source=index.items[id].facets.family.evidence[0].sourceUrl;
    const sourceLink=new URL(source).hostname==='api.digikey.com' ? '' : link(source,lang('사양 출처 확인','Reference source'))+' · ';
    const stock=r.status==='in-stock'?lang('재고 있음','In stock'):r.status==='out-of-stock'?lang('재고 없음','Out of stock'):lang('재고 확인 필요','Check availability');
    const date=inventory.baseDate.replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3');
    const product={'@type':'Product',name:id,mpn:id,brand:{'@type':'Brand',name:maker},category:ko,url:origin+r.path,
      additionalProperty:r.specs.map(([name,,value])=>({'@type':'PropertyValue',name,value}))};
    const content='<p class="part-maker">'+e(maker)+' · '+lang(ko,eng)+'</p><h1>'+e(id)+'</h1>'+
      (legacy?'<p>'+lang('이전 품번','Legacy')+' · '+e(legacy)+'</p>':'')+
      '<dl class="part-specs">'+specs+'</dl>'+
      '<p><strong>'+stock+'</strong> · '+e(date)+' '+lang('기준','KST')+'<br>'+lang('공급 가능 수량과 납기는 견적 시 확인합니다.','Available quantity and lead time are confirmed at quotation.')+'</p>'+
      '<div class="part-actions">'+link(search,lang('재고 및 상세 정보','Stock and details'))+link('/contact?partNumber='+encodeURIComponent(id),lang('견적 문의','Request a quote'))+'</div>'+
      '<p>'+sourceLink+link('/product-search?family='+encodeURIComponent(r.family),lang('같은 제품군 검색','Search this family'))+'</p>'+
      (others.length?'<h2>'+lang('같은 제조사·제품군의 다른 품번','More from this manufacturer and family')+'</h2><div class="part-tags">'+otherLinks+'</div>':'');
    page(r.path,title,desc,[...trail,[id,r.path]],content,[product]);
  }
}
const directory=buildMakerPages({read,page,link,lang,e,crumbs,itemList,used,rows,origin,inventory});
// On a clean build, catalog and inventory timestamps come from their own feeds.
const catalogDate=manifest.facet.header.generatedAt.slice(0,10);
const inventoryDate=inventory.baseDate.replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3');
const modified=[catalogDate,inventoryDate,'2026-12-26'].sort().at(-1);
const xml=paths=>'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+paths.map(path=>'  <url><loc>'+origin+path+'</loc><lastmod>'+modified+'</lastmod></url>').join('\n')+'\n</urlset>\n';
if(output.size>15000||used.size<1)throw Error('Review page count');
fs.mkdirSync('parts',{recursive:true});
for(const [path,html] of output) fs.writeFileSync(path.slice(1)+(path===partsUrl?'index':'')+'.html',html);
fs.writeFileSync('parts/maker-links.json',JSON.stringify(directory));
fs.writeFileSync('parts/sitemap.xml',xml([...output.keys()]));
console.log('Approved part pages',used.size,'Total pages',output.size,'Groups',groups.map(g=>g.length));
