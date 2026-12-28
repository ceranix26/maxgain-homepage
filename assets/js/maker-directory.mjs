const host = document.querySelector('#maker-directory');
const code = host.dataset.maker;
const isSearch = !code;
const root = '/data/maker-catalog/';
const cache = new Map();
const paths = {itf:'itf',sl:'sanland',mt:'mentech',pw:'sjm-prewell',su:'sumida',co:'crystal-optech',
  sc:'schott',vk:'viking',jt:'johanson-technology',jd:'johanson-dielectrics'};
const names = {itf:'ITF',sl:'SANLAND',mt:'Mentech',pw:'SJM Prewell',su:'Sumida',co:'Crystal-Optech',
  sc:'SCHOTT',vk:'Viking',jt:'Johanson Technology',jd:'Johanson Dielectrics',jh:'Johanson'};
const lang = (ko,en) => document.documentElement.lang === 'en' ? en : ko;
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const qty = n => n.toLocaleString('en-US');
const norm = s => s.toUpperCase().replace(/[µμΜ]/g,'U').replace(/[ΩΩ]/g,'OHM').replace(/\s/g,'');
function load(file) {
  if (!cache.has(file)) cache.set(file,fetch(root+file).then(async response => {
    if (!response.ok) throw Error(file);
    if (file.endsWith('.txt')) {
      const text = await response.text();
      if (!/^[A-Z0-9.\n-]+$/.test(text)) throw Error(file);
      return text.trim().split('\n');
    }
    return response.json();
  }).catch(e => { cache.delete(file); throw e; }));
  return cache.get(file);
}
const initial = new URL(location.href).searchParams;
let query = isSearch ? (initial.get('q') || '') : initial.get('model') || '';
let maker = code || '', family = '', page = 0, size = 10, epoch = 0, stockOnly = false;
let inventory = new Map(), catalogReady = false;
let linked;
function links() {
  return linked ||= fetch('/parts/maker-links.json',{cache:'no-cache'}).then(r=>{
    if(!r.ok)throw Error('links');
    return r.json();
  }).catch(()=>({confirmed:{},detailPaths:{}}));
}
const fields = {
  vk:[['TCR (ppm /℃)','TCR (ppm /°C)'],['DCR (Ω) max.','DCR max (Ω)'],['IDC (A)','IDC (A)']],
  sl:[['Gain (dB)','Gain (dB)'],['Typical Gain (dB)','Typical gain (dB)'],['Supply (V DC)','Supply (V DC)']],
  su:[['L (µH)','L (µH)'],['Isat typ @20°C (A)','Isat typ @20°C (A)'],['Irms typ (A)','Irms typ (A)'],['DCR typ (mΩ)','DCR typ (mΩ)']],
  mt:[['L (µH)','L (µH)'],['DCR Max(mΩ)','DCR Max(mΩ)'],['Isat(A)','Isat(A)'],['Irms(A)','Irms(A)']],
  pw:[['Gain (dB)','Gain (dB)'],['NF (dB)','NF (dB)'],['OIP3 (dBm)','OIP3 (dBm)']],
  itf:[['주파수 (MHz)','Frequency (MHz)'],['삽입손실 (dB)','Insertion loss (dB)'],['BW3 (MHz)','BW3 (MHz)'],['BW40 (MHz)','BW40 (MHz)'],['BW (MHz)','Bandwidth (MHz)']]
};
let measure='',min='',max='';
function accepts(spec) {
  if (!measure || (!min && !max)) return true;
  return spec.split(' · ').some(segment=>{
    if(!segment.startsWith(measure+' ') && !segment.startsWith(measure+':'))return false;
    const value=segment.slice(measure.length).replace(/^:?\s*/,'').split('±')[0].trim();
    return value.split('/').some(v=>/^-?\d+(\.\d+)?$/.test(v) && (!min||Number(v)>=Number(min)) && (!max||Number(v)<=Number(max)));
  });
}
function englishSpec(s) {
  if(/[가-힣]/.test(s) && s.endsWith('니다.'))return 'See the product guide for application details.';
  for(const [k,e] of Object.entries({'종류':'Type','주파수':'Frequency','삽입손실':'Insertion loss','지연':'Delay','패키지':'Package','외형 치수':'Dimensions','특징':'Features'}))s=s.replaceAll(k,e);
  return s;
}
function controls() {
  const options = Object.entries(names).filter(([id])=>id!=='jh').map(([id,name])=>'<option value="'+id+'" '+(id===maker?'selected':'')+'>'+name+'</option>').join('');
  host.innerHTML = `<div class="md-head"><h2>${lang('제조사 제품 목록','Manufacturer catalog')}</h2>
    <a href="/contact?mode=quote" class="md-basket"></a></div>
    <form class="md-controls">
    ${isSearch?'<select name="brand" aria-label="'+lang('제조사','Manufacturer')+'"><option value="">'+lang('전체 제조사','All manufacturers')+'</option>'+options+'</select>':''}
    <input aria-label="${lang('목록 검색','Search catalog')}" name="model" type="search" maxlength="120" value="${esc(query)}" placeholder="${lang('품번 앞자리 또는 검색어','Part prefix or keyword')}">
    <select name="family" hidden aria-label="${lang('제품군','Family')}"></select>
    <button type="submit">${lang('목록 검색','Find')}</button><button type="reset">${lang('초기화','Reset')}</button>
    <div class="md-measures"></div></form>
    <div class="md-info" role="status"></div><div class="md-results"></div><div class="md-pages"></div>`;
  basket();
}
function basket(){
  const link=host.querySelector('.md-basket');
  const n=window.maxgainQuoteList?.read().length || 0;
  link.hidden=!n;link.textContent=lang('견적 목록','Quote list')+' ('+n+')';
}
function measures(){
  const box=host.querySelector('.md-measures');
  box.hidden=!fields[maker];
  if(box.hidden)return;
  box.innerHTML='<select name="metric" aria-label="'+lang('규격','Specification')+'"><option value="">'+lang('규격 범위 선택','Select specification')+'</option>'+
    fields[maker].map(([k,e])=>'<option value="'+k+'" '+(measure===k?'selected':'')+'>'+lang(k,e)+'</option>').join('')+'</select>'+
    ['min','max'].map((key,i)=>'<input type="number" step="any" name="'+key+'" value="'+esc(i?max:min)+'" placeholder="'+(i?lang('최대','Max'):lang('최소','Min'))+'" aria-label="'+(i?lang('최대','Max'):lang('최소','Min'))+'" '+(measure?'':'disabled')+'>').join('');
}
function ticker(){host.querySelector('.md-info').textContent=lang('제품 목록을 확인하고 있습니다.','Loading catalog…');}
function selectFamily(list) {
  const select=host.querySelector('[name=family]');
  select.hidden=list.length<2;
  select.innerHTML='<option value="">'+lang('전체 제품군','All families')+'</option>'+list.map(k=>'<option value="'+esc(k)+'">'+esc(k)+'</option>').join('');
  select.value=family;
}
function boundary(list,value) {
  let l=0,r=list.length;
  while(l<r){const c=(l+r)>>1;if(list[c]<value)l=c+1;else r=c;}
  return l;
}
async function range(id,term) {
  const blocks=await load(id+'.json');
  const slices=[];
  let count=0;
  for (const [first,last,n,file] of blocks) {
    if(term>last || term+'\uffff'<first) continue;
    let start=0,end=n;
    if(term && !(first.startsWith(term)&&last.startsWith(term))){
      const list=await load(file);
      if(list.length!==n)throw Error(file);
      start=boundary(list,term);end=boundary(list,term+'\uffff');
    }
    if(end>start){slices.push({offset:count,start,end,file});count+=end-start;}
  }
  return {count,async read(from,to){
    const parts=[];
    for (const s of slices) {
      if(from>=s.offset+s.end-s.start || to<=s.offset)continue;
      const list=await load(s.file);
      parts.push(...list.slice(s.start+Math.max(0,from-s.offset),Math.min(s.end,s.start+to-s.offset)));
    }
    return parts.map(p=>[id==='vkp'?'vk':id,p,id==='jh'?lang('공통 품번 · 제조사 확인 필요','Shared index · confirm brand'):lang('제품 품번','Part number'),'']);
  }};
}
async function render(){
  const run=++epoch;
  if(isSearch && (!catalogReady || stockOnly)){host.hidden=true;return;}
  host.hidden=false;
  const info=host.querySelector('.md-info'),results=host.querySelector('.md-results'),pager=host.querySelector('.md-pages');
  results.replaceChildren();pager.replaceChildren();ticker();
  try {
    const [index,details]=await Promise.all([load('index.json'),links()]);
    const key=norm(query);
    const selected=maker || Object.keys(paths).find(k=>norm(names[k])===key);
    const common=key==='JOHANSON';
    if(!maker&&selected&&isSearch){
      maker=selected;
      host.querySelector('[name=brand]').value=maker;
      measures();
    }
    const search=(selected && key===norm(names[selected])) || common ? '' : key;
    const terms=search ? query.trim().split(/\s+/).map(norm):[];
    let keys=selected?[selected]:common?['jt','jd']:Object.keys(paths);
    const ids=Object.hasOwn(index.parts,search)?index.parts[search]:null;
    if(!selected&&!common&&ids?.length)keys=ids;
    // Full-length Johanson IDs can be checked directly against their sorted segment.
    if(!selected&&!ids?.length&&/^[A-Z0-9]{15,20}$/.test(search) &&
       !Object.keys(index.parts).some(p=>norm(p).includes(search)))keys=[];
    const datasets=await Promise.all(keys.map(async id=>(await load(id+'.json')).map(row=>[id,...row])));
    if(run!==epoch)return;
    const all=datasets.flat();
    const stockRank=([id,p])=>{
      const match=details.confirmed[p.toUpperCase()];
      return match?.[0]===id && match[1]==='in-stock'?1:0;
    };
    const types=selected?[...new Set(all.map(x=>x[2]))].sort():[];
    selectFamily(types);
    const rows=all.filter(([id,p,k,s])=>(!family||k===family)&&accepts(s)&&
      (!terms.length||terms.every(t=>norm([p,k,s,names[id]].join(' ')).includes(t))||norm(index.aliases?.[search]||'')===norm(p)));
    const exact=([id,p])=>norm(p)===search || norm(p)===norm(index.aliases?.[search]||'');
    rows.sort((a,b)=>Number(exact(b))-Number(exact(a)) || Number(b[1].toUpperCase().startsWith(search))-Number(a[1].toUpperCase().startsWith(search))||stockRank(b)-stockRank(a)||a[1].localeCompare(b[1]));
    const indexes=[];
    if(!family && !measure && (!search||/^[A-Z0-9.-]+$/.test(search)) && !rows.some(exact)){
      if(!selected||['jt','jd'].includes(selected))indexes.push('jh');
      if(!common&&(!selected||selected==='vk'))indexes.push('vkp');
    }
    const extras=await Promise.all(indexes.map(key=>range(key,search)));
    if(run!==epoch)return;
    const total=extras.reduce((n,x)=>n+x.count,rows.length);
    page=Math.min(page,Math.max(0,Math.ceil(total/size)-1));
    const start=page*size,end=start+size;
    const visible=rows.slice(start,end);
    let offset=rows.length;
    for(const extra of extras){
      if(end>offset&&start<offset+extra.count)visible.push(...await extra.read(Math.max(0,start-offset),end-offset));
      offset+=extra.count;
    }
    if(run!==epoch)return;
    const hasResult=total>0;
    const shared=extras.map((x,i)=>x.count?' · '+(indexes[i]==='jh'?lang('Johanson 공통 ','Shared Johanson '):'Viking ')+qty(x.count):'').join('');
    info.textContent=hasResult?lang('목록 ','Listings ')+qty(total)+shared+lang('  |  재고와 납기는 문의해 주세요.','  |  Inquire for availability and lead time.'):lang('목록에 일치하는 제품이 없습니다. 조건을 줄여 보세요.','No matches. Try fewer filters.');
    if (isSearch) {
      const recovery=document.getElementById('searchRecovery');
      if(recovery&&!document.getElementById('results').children.length&&hasResult&&query){
        recovery.hidden=true;
        document.getElementById('searchSummary').textContent=lang('재고 목록에 일치하는 품번이 없습니다. 아래 제조사 목록을 확인하세요.','No inventory match. See the catalog below.');
      }
    }
    for(const [id,p,k,s,route] of visible) {
      const block=document.createElement('article');
      const verified=details.confirmed[p.toUpperCase()];
      const stock=inventory.get(p.toUpperCase()) || (verified && {brand:names[verified[0]],status:verified[1]});
      const match=stock && [names[id], id==='vk'?'Viking Tech':names[id],id==='su'?'Sumida America Components Inc.':names[id]].includes(stock.brand);
      const label=match?(stock.status==='in-stock'?lang('재고 있음','In stock'):stock.status==='out-of-stock'?lang('재고 없음','Out of stock'):lang('확인 필요','Check stock')):lang('공급 문의','Inquire');
      const caption=k==='Approved'?lang('승인 사양','Verified specs'):k==='Custom'?lang('주문형','Custom'):k;
      const url=details.detailPaths[id+':'+p] || (route?'/manufacturers/'+paths[id]+'/'+route:match?'/product-search?q='+encodeURIComponent(p):'');
      block.innerHTML=`<div><strong>${esc(p)}</strong><small>${esc(names[id])} · ${esc(caption)}</small></div>
        <div class="md-spec">${esc((s && lang(s,englishSpec(s)))||lang('품번 기준으로 상세 사양을 문의해 주세요.','Ask for specifications by part number.'))}</div>
        <div class="md-tools">${url?'<a class="md-detail" href="'+url+'">'+lang('상세 보기','Details')+'</a>':''}
        <a href="/contact?mode=product&amp;partNumber=${encodeURIComponent(names[id]+' '+p)}">${label}</a>
        <button type="button" data-add="${esc(p)}" data-brand="${id}">${lang('견적 담기','Add to quote')}</button></div>`;
      results.append(block);
    }
    if(total>0)pager.innerHTML=`<button data-step="-1" ${page===0?'disabled':''}>${lang('이전','Prev')}</button>
      <span>${qty(page+1)} / ${qty(Math.ceil(total/size))}</span>
      <button data-step="1" ${end>=total?'disabled':''}>${lang('다음','Next')}</button>
      <select name="size" aria-label="${lang('표시 수','Page size')}">${[10,25,50,100].map(n=>'<option '+(size===n?'selected':'')+'>'+n+'</option>').join('')}</select>`;
  }catch(error){
    if(run===epoch)info.textContent=lang('제품 목록을 불러오지 못했습니다. 다시 검색해 주세요.','Catalog unavailable. Please retry.');
    console.warn('Manufacturer catalog',error);
  }
}
function apply() {
  const f=host.querySelector('form').elements;
  query=f.model.value.trim();family=f.family.value;
  min=f.min?.value||'';max=f.max?.value||'';
  page=0;
  if(!isSearch){
    const url=new URL(location.href);
    if(query)url.searchParams.set('model',query);else url.searchParams.delete('model');
    history.replaceState(history.state,'',url);
  }
  render();
}
function reset(value=''){
  query=value;maker=code||'';family=measure=min=max='';page=0;
  controls();measures();render();
}
host.addEventListener('submit',e=>{e.preventDefault();apply();});
host.addEventListener('reset',e=>{
  e.preventDefault();
  if(!isSearch){const url=new URL(location.href);url.searchParams.delete('model');history.replaceState(history.state,'',url);}
  reset();
});
host.addEventListener('change',e=>{
  const {name,value}=e.target;
  if(name==='brand'){
    if(names[maker] && norm(query)===norm(names[maker])){query='';host.querySelector('[name=model]').value='';}
    maker=value;family=measure=min=max='';page=0;
    measures();render();
  }else if(name==='metric'){
    measure=value;min=max='';measures();apply();
  }else if(name==='family')apply();
  else if(name==='size'){size=+value;page=0;render();}
});
host.addEventListener('click',e=>{
  const btn=e.target.closest('button');
  if(!btn)return;
  if(btn.dataset.step){
    page+=Number(btn.dataset.step);render();host.scrollIntoView({block:'start'});
  }else if(btn.dataset.add){
    const result=window.maxgainQuoteList?.add(btn.dataset.add,names[btn.dataset.brand]);
    const ok=['added','duplicate'].includes(result?.status);
    btn.textContent=ok?lang('담김','Added'):lang('개별 문의 이용','Inquire directly');
    btn.disabled=ok;basket();
    window.dispatchEvent(new Event('maxgain:quotechange'));
  }
});
window.addEventListener('maxgain:languagechange',()=>{
  if(isSearch&&host.hidden)return;
  controls();measures();render();
});
window.addEventListener('pageshow',basket);
controls();measures();
if(isSearch){
  window.addEventListener('maxgain:catalogquery',({detail})=>{
    inventory=detail.inventory;stockOnly=detail.stockOnly;
    if (catalogReady && detail.term && detail.term===query && !stockOnly && !host.hidden) {
      render();
      return;
    }
    catalogReady=!!detail.term;
    reset(detail.term);
  });
  if(host.catalogQuery)window.dispatchEvent(new CustomEvent('maxgain:catalogquery',{detail:host.catalogQuery}));
  else if(query){catalogReady=true;render();}
}else{
  const open=()=>{catalogReady=true;render();};
  if(query)open();
  else {
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(x=>x.isIntersecting)){observer.disconnect();open();}
    });
    observer.observe(host);
  }
}
