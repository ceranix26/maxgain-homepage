import { joinDisplaySpecs } from './catalog-display-specs-core.mjs?v=20261203-archive';
import { catalog, shard } from './catalog-parts.mjs?v=ux-20261216';

export function createDisplayLoader(inventoryData) {
  // Keep exact part lookups small. A non-exact search needs a complete, stable
  // index, independent of which individual products were viewed earlier.
  const files = new Map();
  const joined = new Map();
  function load(display, file) {
    if (!files.has(file)) {
      files.set(file, shard(file).then(items => {
        const rows = joinDisplaySpecs(inventoryData, {...display.header, items});
        for (const [key, value] of rows) joined.set(key, value);
      }).catch(error => { files.delete(file); throw error; }));
    }
    return files.get(file);
  }
  return async parts => {
    const {display} = await catalog();
    const needed = parts
      ? new Set(parts.filter(p => Object.hasOwn(display.lookup, p)).map(p => display.files[display.lookup[p]]))
      : display.files;
    // Limit concurrent requests on mobile, including first visits with an empty cache.
    const pending = [...needed].values();
    async function worker() {
      for (const file of pending) await load(display, file);
    }
    // Settle every outstanding request before a retry can reuse this file cache.
    const outcomes = await Promise.allSettled(Array.from({length: 4}, worker));
    const failed = outcomes.find(outcome => outcome.status === 'rejected');
    if (failed) throw failed.reason;
    return joined;
  };
}
