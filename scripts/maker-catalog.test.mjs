import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read = name => readFileSync('data/maker-catalog/'+name,'utf8');
const records = id => JSON.parse(read(id+'.json'));
const index=records('index');
test('maker lists keep all published model IDs searchable and retain their source family',()=>{
  for(const [id,[name,count]] of Object.entries(index.makers)){
    const rows=records(id);
    assert.equal(new Set(rows.map(r=>r[0])).size,count,name);
    for(const [part,family,spec] of rows){
      assert.ok(part.trim() && part.length<=120 && family.trim() && typeof spec==='string',part);
      assert.ok(index.parts[part.toUpperCase()]?.includes(id),part);
    }
  }
  assert.equal(index.makers.itf[1],1148);
  assert.equal(index.makers.sl[1],142);
  assert.equal(records('pw').filter(r=>r[0]==='PG723').length,2);
  assert.match(records('su').find(r=>r[0]==='CDRH125NP-4R4NC')[2],/DCR typ .*16/);
  assert.ok(records('mt').some(r=>r[0]==='MHA2213SG101M'));
  assert.ok(records('vk').some(r=>r[0]==='AR06ATB4750'));
});
test('prefix search has ordered nonoverlapping segments and intact checksums',()=>{
  const targets=new Set(['0900AD54B2450001E','VPDD102W222K1GV001E']);
  for(const maker of ['jh','vkp']){
    let prev='';
    for(const [first,last,n,file] of records(maker)){
      assert.match(file,/^(?:jh|vkp)-[a-f0-9]{16}\.txt$/);
      const source=read(file);
      assert.ok(file.includes(createHash('sha256').update(source).digest('hex').slice(0,16)));
      const parts=source.trim().split('\n');
      assert.equal(n,parts.length);
      assert.equal(first,parts[0]);assert.equal(last,parts.at(-1));
      for(const p of parts){
        assert.ok(p>prev && /^[A-Z0-9.-]+$/.test(p),p);
        targets.delete(p);prev=p;
      }
    }
  }
  assert.equal(targets.size,0);
});
