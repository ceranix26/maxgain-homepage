// Run after npm run build:parts. Checks static output without contacting a crawler.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

if (!fs.existsSync('parts/sitemap.xml')) await import('./build-part-pages.mjs');
const host='https://www.maxgain.co.kr';
const read=path=>fs.readFileSync(path,'utf8');
test('sitemaps agree with static metadata, schema and internal catalog links',()=>{
  const paths=new Set(), titles=new Set(), links=new Map();
  let products=0;
  for(const file of ['sitemap.xml','parts/sitemap.xml']) {
    const xml=read(file);
    assert.ok(read('robots.txt').includes(host+'/'+file));
    for(const [,url] of xml.matchAll(/<loc>(.*?)<\/loc>/g)){
      const path=new URL(url).pathname;
      assert.equal(url,host+path);
      assert.ok(!paths.has(path),path);
      paths.add(path);
      const s=read(path.slice(1)+(path.endsWith('/')?'index':'')+'.html');
      const title=s.match(/<title[^>]*>(.+?)<\/title>/s)?.[1];
      assert.ok(title&&!titles.has(title),title);
      titles.add(title);
      assert.equal(s.match(/<h1[ >]/g)?.length,1,path);
      assert.ok(s.includes('rel="canonical" href="'+url+'"'),path);
      assert.ok(s.includes('property="og:url" content="'+url+'"'),path);
      assert.ok(/name="description" content="[^"]+"/.test(s),path);
      assert.ok(s.includes('property="og:image"')&&s.includes('name="twitter:card"'),path);
      const graph=JSON.parse(s.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
      assert.ok(graph.length);
      const product=graph.find(e=>e['@type']==='Product');
      if(product) {
        assert.equal(product.url,url);
        assert.ok(product.additionalProperty.length>=3 && product.mpn && product.brand.name);
        assert.ok(s.includes('<h1>'+product.mpn+'</h1>'));
        products++;
      }
      links.set(path,new Set([...s.matchAll(/<a\s[^>]*href="([^"]+)"/gi)].map(m=>new URL(m[1],url)).filter(u=>u.origin===host).map(u=>u.pathname)));
    }
  }
  const reached=new Set(['/']);
  for(const path of reached) for(const to of links.get(path)||[]) {
    if(to.startsWith('/parts/')) assert.ok(paths.has(to),to);
    if(paths.has(to)) reached.add(to);
  }
  assert.deepEqual([...paths].filter(u=>!reached.has(u)),[]);
  assert.ok(products>0);
  console.log({pages:paths.size,products,reachable:reached.size});
});
