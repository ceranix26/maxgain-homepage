import {files,reviews} from './reviewed-fields.mjs?v=20261224';
import {catalog,shard} from './catalog-parts.mjs?v=ux-20261216';
import {canonicalDecimal} from './spec-facets-core.mjs?v=20261224';
import {electrical} from './electrical.mjs?v=20261224';

async function digest(value) {
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash), n=>n.toString(16).padStart(2,'0')).join('');
}

// Only reviewed pairs may supply missing fields. Never reassign evidence to
// another version. Recheck the exact record when a sibling changes its shard.
export async function enrich(rows,index,manifest,read=shard) {
  const {display}=manifest || await catalog();
  const pending=rows.filter(row=>Object.hasOwn(reviews,row.canonicalPartNumber));
  const queue=new Map();
  for (const row of pending) {
    const part=row.canonicalPartNumber;
    const file=display.files[display.lookup[part]];
    if (!file) continue;
    if (!queue.has(file)) queue.set(file,[]);
    queue.get(file).push(row);
  }
  const jobs=queue.entries();
  async function worker(){
    for (const [file,group] of jobs) {
      try {
        await Promise.all(group.map(async row=>{
          const part=row.canonicalPartNumber;
          const [facetHash,displayHash,slot,fields]=reviews[part];
          if (await digest(index.items[part])!==facetHash) return;
          if (file!==files[slot]) {
            const record=(await read(file))[part];
            if (!record || await digest(record)!==displayHash) return;
          }
          for (const [key,raw] of Object.entries(fields)) {
            if (row[key]) continue;
            let value=raw, label=raw;
            if (key==='power') value=label=electrical(key,raw);
            if (key==='size') label=raw.split(':')[1]+' (metric)';
            if (key==='tolerance') label='+80% / -20%';
            if (key==='value') {
              value=canonicalDecimal(raw.slice(0,-2)+'e-12')+':F';
              label=raw.replace('pF',' pF');
            }
            row[key]=value;
            row[key+'Label']=label;
          }
        }));
      } catch(error) { console.warn('Reviewed fields unavailable',error); }
    }
  }
  await Promise.all([worker(),worker(),worker(),worker()]);
}
