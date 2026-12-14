const base = 'data/catalog-v2/';
let edition;
async function loadManifest() {
  const response = await fetch(base + 'catalog-parts.v2.json', {cache:'no-store'});
  if (!response.ok) throw Error('Catalog manifest ' + response.status);
  const manifest = await response.json();
  if (manifest.version !== 2) throw Error('Invalid catalog version');
  return manifest;
}
export function catalog() {
  return edition ??= loadManifest().catch(error => { edition = null; throw error; });
}
const cache = new Map();
export function shard(file) {
  if (!/^(display|facet)-[a-f0-9]{64}\.json$/.test(file)) throw Error('Invalid part file');
  if (!cache.has(file)) cache.set(file, (async () => {
    const response = await fetch(base + file);
    if (!response.ok) throw Error('Catalog file ' + response.status);
    const bytes = await response.arrayBuffer();
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    if (!file.includes(Array.from(hash, n => n.toString(16).padStart(2,'0')).join(''))) throw Error('Invalid catalog digest');
    return JSON.parse(new TextDecoder().decode(bytes));
  })().catch(error => { cache.delete(file); throw error; }));
  return cache.get(file);
}
export async function facets() {
  const {facet} = await catalog();
  const items = Object.create(null);
  for (const batch of await Promise.all(facet.files.map(shard))) {
    for (const [name, row] of Object.entries(batch)) {
      if (Object.hasOwn(items,name)) throw Error('Duplicate product');
      items[name] = row;
    }
  }
  if (Object.keys(items).length !== facet.count) throw Error('Incomplete search index');
  return {...facet.header, items};
}
