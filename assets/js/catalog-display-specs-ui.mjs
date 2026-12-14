import { joinDisplaySpecs } from './catalog-display-specs-core.mjs?v=20261203-archive';
import { catalog, shard } from './catalog-parts.mjs?v=2';

function initialize() {
  const ready = window.__maxgainFacetSearchReady;
  if (!ready) return;
  document.removeEventListener('maxgain-facet-search-ready', initialize);
  const loaded = new Set();
  const joined = new Map();
  ready.installDetailLoader(async parts => {
    const {display} = await catalog();
    const files = new Set(parts.filter(p => Object.hasOwn(display.lookup,p)).map(p => display.files[display.lookup[p]]));
    const needed = [...files].filter(file => !loaded.has(file));
    if (!needed.length) return;
    for (const file of needed) {
      const items = await shard(file);
      const rows = joinDisplaySpecs(ready.inventoryData, {...display.header, items});
      for (const [key,value] of rows) joined.set(key,value);
      loaded.add(file);
    }
    ready.setDisplaySpecs(joined);
  });
}
document.addEventListener('maxgain-facet-search-ready', initialize);
initialize();
