const base = 'data/catalog-v2/';
let edition;
async function catalogBytes(url, options) {
  // A connection switch may interrupt the response body as well as the request.
  async function read() {
    const response = await fetch(url, options);
    if (!response.ok) throw Error('Catalog file ' + response.status);
    return response.arrayBuffer();
  }
  try {
    return await read();
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    await new Promise(resolve => setTimeout(resolve, 250));
    return read();
  }
}

async function loadManifest() {
  const bytes = await catalogBytes(base + 'catalog-parts.v2.json', {cache: 'no-store'});
  const manifest = JSON.parse(new TextDecoder().decode(bytes));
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
    const bytes = await catalogBytes(base + file);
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
