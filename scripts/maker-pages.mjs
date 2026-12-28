// Build a static directory from the same manufacturer records used for keyword search.
// Keep catalog-only rows out of inventory and the approved facet index.
export function buildMakerPages({read, page, link, lang, e, crumbs, itemList, used, rows, origin, inventory}) {
  const base = '/parts/makers';
  const data = file => JSON.parse(read('data/maker-catalog/' + file + '.json'));
  const {makers} = data('index');
  const confirmed = {};
  const idFor = brand => Object.keys(makers).find(id=>makers[id][0]===brand)
    || ({'Sumida America Components Inc.':'su','Viking Tech':'vk'})[brand];
  for(const row of rows) {
    const id = idFor(row.manufacturer);
    if(!id)continue;
    for(const part of [row.canonicalPartNumber,...row.legacyPartNumbers]) {
      confirmed[part.toUpperCase()] = [id,row.status,row.canonicalPartNumber];
    }
  }
  const verified=JSON.parse(read('data/product-manufacturers.json')).items;
  for(const [p,v] of Object.entries(verified)){
    const id=idFor(v.manufacturer);
    if(id && v.confidence==='verified' && inventory.items[p] && !confirmed[p.toUpperCase()])
      confirmed[p.toUpperCase()]=[id,inventory.items[p].status,p];
  }
  const directory = [], detailPaths = {};
  const trail = [...crumbs,['제조사별 목록',base,'Manufacturer catalog']];
  for(const id of ['su','mt','pw','vk','itf','sl','co','sc','jt','jd']){
    const name=makers[id][0], items=data(id), sections=[];
    const path=base+'-'+id;
    const branch=[...trail,[name,path,name]];
    const byPart=new Map();
    for(const item of items){
      if(!byPart.has(item[0]))byPart.set(item[0],[]);
      byPart.get(item[0]).push(item);
    }
    const cards=[];
    for(const [p,variants] of byPart){
      const slug=p.toLowerCase(), record=confirmed[p.toUpperCase()];
      const search='/product-search?q='+encodeURIComponent(p);
      const contact='/contact?mode=product&partNumber='+encodeURIComponent(name+' '+p);
      const specs=variants.map(([,family,values])=>'<h2>'+e(family)+'</h2><ul>'+values.split(' · ').filter(Boolean).map(v=>'<li>'+e(v)+'</li>').join('')+'</ul>').join('');
      let target=search;
      if(record?.[0]===id && used.has(record[2].toLowerCase())) target='/parts/'+record[2].toLowerCase();
      else if(['su','pw','mt'].includes(id) && /^[a-z0-9][a-z0-9_.-]{2,80}$/.test(slug) &&
        variants.every(x=>x[2].split(' · ').length>=5) && !used.has(slug)){
        target='/parts/catalog-'+id+'-'+slug;
        const title=name+' '+p+' | '+variants[0][1]+' | MAXGAIN SYSTEMS';
        const desc=(name+' '+p+' · '+variants[0][2]).slice(0,150);
        const content='<h1>'+e(p)+'</h1><p>'+e(name)+'</p>'+specs+
          '<p>'+lang('제조사 공개 사양입니다. 재고와 납기는 별도로 문의해 주세요.','Manufacturer specifications. Contact us to confirm stock and lead time.')+'</p>'+
          '<div class="part-actions">'+link(contact,lang('제품 문의','Inquire'))+link(search,lang('품번 검색','Search this part'))+'</div>';
        page(target,title,desc,[...branch,[p,target,p]],content,[{'@type':'WebPage',url:origin+target,name:title,description:desc}]);
      }
      if(target!==search)detailPaths[id+':'+p]=target;
      cards.push([p,target,variants[0][1]]);
    }
    for(let j=0;j<cards.length;j+=100){
      const batch=cards.slice(j,j+100), chunk=path+'-'+(1+j/100);
      const label=batch[0][0]+' – '+batch.at(-1)[0];
      const title=name+' '+label;
      page(chunk,title+' | MAXGAIN SYSTEMS',title+' 제조사 카탈로그의 제품 정보와 문의 경로입니다.',[...branch,[label,chunk,label]],
        '<h1>'+e(title)+'</h1><div class="part-tags">'+batch.map(([p,url])=>link(url,e(p))).join('')+'</div>',[itemList(batch)]);
      sections.push([label,chunk]);
    }
    page(path,name+' 제품 목록 | MAXGAIN SYSTEMS',name+' 제품과 시리즈를 이름순으로 찾고 제품별 사양을 비교하세요.',branch,
      '<h1>'+e(name)+'</h1><p>'+lang('제품명 또는 품번 범위를 선택하세요.','Select a product name or part range.')+'</p>'+
      '<div class="part-tags">'+sections.map(([k,u])=>link(u,e(k))).join('')+'</div>',[itemList(sections)]);
    directory.push([name,path]);
  }
  page(base,'제조사별 제품 목록 | MAXGAIN SYSTEMS','취급 제조사별 공개 제품, 모델과 시리즈를 찾아보세요.',trail,
    '<h1>'+lang('제조사별 제품 목록','Manufacturer catalog')+'</h1><p>'+lang('제품명과 사양이 확인된 목록입니다. Johanson 공통 품번은 제품 검색에서 확인하세요.','Browse known products and series. Use product search for shared Johanson numbers.')+'</p>'+
    '<div class="part-tags">'+directory.map(([k,u])=>link(u,e(k))).join('')+'</div>',[itemList(directory)]);
  return {confirmed,detailPaths};
}
