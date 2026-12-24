// Decimal shifts only. Keys do not depend on the selected interface language.
const prefixes = {p:-12, n:-9, 'µ':-6, m:-3, '':0, k:3, M:6, G:9};
const base = {voltage:'V', power:'W', inductance:'H', current:'A', saturation:'A',
  listedCurrent:'A', dcr:'Ω', impedance:'Ω', testFrequency:'Hz', bandwidth:'Hz',
  span:'Hz', loss:'dB', valueF:'F', valueR:'Ω'};
const format = {H:['','m','µ','n','p'], F:['','m','µ','n','p'], W:['','m','µ'],
  A:['','m','µ'], Hz:['M','k',''], 'Ω':['','m','µ']};

function parse(raw) {
  if (typeof raw !== 'string' || raw.length > 90) return;
  const text = raw.trim().replace(/[uμ](?=[HFA])/g,'µ').replace(/옴|ohms?/ig,'Ω')
    .replace(/최대/g,'Max').replace(/최소/g,'Min').replace(/대표값/g,'Typ');
  const match = /^(\d+\/\d+|\d*\.?\d+)\s*([pnµmkMG]?)(Hz|[HVWAFΩ]|dB)\s*([AaDd][Cc]|Max|Min|Typ)?$/.exec(text);
  if (!match) return;
  let [,number,prefix,unit,qualifier=''] = match;
  if (qualifier && (unit==='V' ? !/^[AD]C$/i.test(qualifier) : !/^(Max|Min|Typ)$/.test(qualifier))) return;
  if (unit==='dB' && prefix) return;
  let exp = prefixes[prefix];
  if (number.includes('/')) {
    if (!['W','Ω'].includes(unit)) return;
    let [a,b] = number.split('/').map(BigInt);
    if (!b) return;
    for (const factor of [2n,5n]) while (b%factor===0n) {
      b/=factor;
      a*=10n/factor;
      exp--;
    }
    if (b!==1n) return;
    number=String(a);
  }
  exp -= number.split('.')[1]?.length || 0;
  const digits = number.replace('.','').replace(/^0+/,'') || '0';
  return {digits,exp,unit,qualifier:unit==='V' ? qualifier.toUpperCase() : qualifier};
}

function decimal({digits,exp}, shift=0) {
  if (digits==='0') return '0';
  const point=digits.length+exp-shift;
  if (point>=digits.length) return digits.padEnd(point,'0');
  const full = point<=0 ? '0.'+'0'.repeat(-point)+digits : digits.slice(0,point)+'.'+digits.slice(point);
  return full.replace(/0+$/,'').replace(/\.$/,'');
}

export function electrical(key, raw) {
  if (key==='listedCurrent' && raw?.startsWith('-')) {
    const abs=electrical('current',raw.slice(1));
    return abs ? '-'+abs : '';
  }
  const q=parse(raw);
  if (!q || base[key]!==q.unit) return '';
  const units = key==='impedance' ? [''] : format[q.unit] || [''];
  const magnitude=q.digits.length-1+q.exp;
  const prefix=q.digits==='0' ? '' : units.find(p=>magnitude>=prefixes[p]) ?? units.at(-1);
  return decimal(q,prefixes[prefix])+' '+prefix+q.unit+(q.qualifier && key!=='voltage' ? ' '+q.qualifier : '');
}

export function compareElectrical(a,b) {
  const x=parse(a.replace(/^-/,' ')), y=parse(b.replace(/^-/,' '));
  if (!x || !y || x.unit!==y.unit) return null;
  const places=Math.min(x.exp,y.exp);
  const d=(a.startsWith('-')?-1n:1n)*BigInt(x.digits)*10n**BigInt(x.exp-places)-(b.startsWith('-')?-1n:1n)*BigInt(y.digits)*10n**BigInt(y.exp-places);
  return d<0n ? -1 : d>0n ? 1 : null;
}

export function rangeWidth(min,max) {
  const a=parse(min+' MHz'), b=parse(max+' MHz');
  if (!a || !b) return '';
  const exp=Math.min(a.exp,b.exp);
  const diff=BigInt(b.digits)*10n**BigInt(b.exp-exp)-BigInt(a.digits)*10n**BigInt(a.exp-exp);
  return diff>0n ? decimal({digits:String(diff),exp},6)+' MHz' : '';
}

export function conditions(values, family) {
  const kinds=new Set(), freqs=new Set();
  for (const label of ['Voltage','Rated Voltage']) for (const v of values.get(label)||[]) {
    if (parse(v)?.qualifier) kinds.add(parse(v).qualifier);
  }
  const out={};
  if (kinds.size===1) out.voltageType=[...kinds][0];
  if (kinds.size>1) out.conflictingVoltage=true;
  if (family==='페라이트 비드' || values.has('Impedance')) {
    for (const v of values.get('Impedance')||[]) {
      const [,f,...rest]=v.split('@');
      if (f!==undefined) freqs.add(rest.length ? '' : electrical('testFrequency',f));
    }
    for (const f of values.get('Frequency')||[]) freqs.add(electrical('testFrequency',f));
    out.measurement=freqs.size===1 ? [...freqs][0] : '';
  }
  return out;
}

export function electricalSelection(raw) {
  const q=parse(raw);
  if (!q) return;
  const key={W:'power',H:'inductance',V:'voltage'}[q.unit];
  if (!key) return;
  const value=electrical(key,raw);
  return key==='voltage' && q.qualifier ? {voltage:value,voltageType:q.qualifier} : {[key]:value};
}

export function electricalQuery(raw) {
  const filters=electricalSelection(raw);
  if (!filters) return;
  const entries=Object.entries(filters);
  return row=>row && entries.every(([key,value])=>row[key]===value);
}
