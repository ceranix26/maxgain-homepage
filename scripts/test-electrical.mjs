import test from 'node:test';
import assert from 'node:assert/strict';
import {electrical,compareElectrical,rangeWidth} from '../assets/js/electrical.mjs';
import {applySelection,getStepOptions,reviewedOptions,restoreFilters} from '../assets/js/spec-facets-core.mjs';
import {createKeywordMatcher} from '../assets/js/product-keywords.mjs';
import {enrich} from '../assets/js/verified-filters.mjs';
import {reviews} from '../assets/js/reviewed-fields.mjs';

const spec=(label,raw_value)=>({label,raw_value,review_status:'APPROVED'});
const asRow=(family,specs)=>({family,...reviewedOptions(specs,family)});
for (const [key,expected,inputs] of [
  ['power','100 mW',['1/10W','0.1W','100mW']],
  ['power','62.5 mW',['1/16W','0.0625 W']],
  ['inductance','2.2 µH',['2200nH','2.2uH','2.2µH','2.2μH','0.0022mH']],
  ['voltage','1000 V',['1000000mV','1 kV','1000Vdc']],
  ['current','200 mA',['.2A','0.20 A','200mA']],
  ['listedCurrent','-3.7 A',['-3.7A','-3700 mA']],
  ['dcr','11.4 mΩ Max',['11.4m옴최대','0.0114 Ohms Max']],
  ['loss','1.4 dB',['1.4dB','1.400 dB']]
]) test(key+' normalizes to '+expected,()=>{
  for(const input of inputs) assert.equal(electrical(key,input),expected);
});
test('reject malformed, unknown, mixed units and invalid fractions',()=>{
  for(const v of [null,'','0/0W','1/0W','1/3W','0..5W','-1W','NaN','1W 2W','1W @ 50°C']) assert.equal(electrical('power',v),'');
  assert.equal(electrical('loss','1.4dBm'),'');
  assert.notEqual(electrical('dcr','1mΩ'),electrical('dcr','1MΩ'));
  assert.equal(new Set(['Max','Min','Typ',''].map(q=>electrical('dcr','1Ω '+q))).size,4);
});
test('measurement frequency is independent from impedance magnitude',()=>{
  const family='페라이트 비드';
  const rows=['600Ω @ 100 MHz','0.6 kΩ @ 0.1 GHz','600Ω @ 1GHz','600Ω'].map(v=>asRow(family,[spec('Impedance',v)]));
  rows.push(asRow(family,[spec('Impedance','600 Ohms'),spec('Frequency','100000 kHz')]));
  assert.equal(applySelection(rows,restoreFilters({family,impedance:'600 Ω @ 100 MHz'},rows)).length,3);
  assert.equal(applySelection(rows,{family,impedance:'600 Ω'}).length,5);
  assert.equal(asRow(family,[spec('Impedance','600Ω @ 1GHz'),spec('Frequency','100MHz')]).testFrequency,undefined);
  assert.equal(rows[3].testFrequency,undefined);
});
test('voltage provenance, explicit types and contradictions',()=>{
  const family='MLCC';
  const rows=['1kV','1000 VDC','1000VAC'].map(v=>asRow(family,[spec('Rated Voltage',v)]));
  assert.equal(applySelection(rows,restoreFilters({family,voltage:'1kV'},rows)).length,3);
  assert.equal(applySelection(rows,restoreFilters({family,voltage:'1kVDC'},rows)).length,1);
  assert.equal(reviewedOptions([spec('Voltage','25')],family,'Unknown').voltage,undefined);
  assert.equal(reviewedOptions([spec('Voltage','25')],family,'Johanson Technology').voltage,'25 V');
  assert.equal(reviewedOptions([spec('Voltage','1VAC'),spec('Voltage','1VDC')]).voltage,undefined);
});
test('old spans stay distinct from specified bandwidth',()=>{
  const family='RF Filter';
  assert.equal(rangeWidth('0.1','0.3'),'0.2 MHz');
  const rows=[{family,span:'26 MHz',spanLabel:'26 MHz'}];
  assert.deepEqual(restoreFilters({family,bandwidth:'26 MHz'},rows),{family,span:'26 MHz'});
  assert.equal(asRow(family,[spec('Frequency','27MHz ~ 1.05GHz')]).testFrequency,'27 MHz – 1050 MHz');
});
test('unavailable or incompatible link conditions remain visible and return zero',()=>{
  const family='MLCC';
  const rows=[{family,voltage:'1000 V',size:'EIA-inch:1206'},{family,voltage:'50 V',size:'EIA-inch:0402'}];
  for (const voltage of ['1000 V','obsolete']) {
    const selected=restoreFilters({family,voltage,size:'EIA-inch:0402'},rows);
    assert.equal(selected.voltage,voltage);
    assert.equal(applySelection(rows,selected).length,0);
  }
});
test('numeric ordering, keyword equivalents and legacy power links',()=>{
  const family='박막 저항기 - SMD';
  const rows=['1W','1/10W','100mW','1/4W'].map(v=>asRow(family,[spec('Rated Power',v)]));
  assert.deepEqual(getStepOptions(rows,{family}).power.map(o=>o.value),['100 mW','250 mW','1 W']);
  assert.equal(applySelection(rows,restoreFilters({family,power:'1/10W'},rows)).length,2);
  assert.equal(rows.filter(r=>createKeywordMatcher('0.1W')([],r)).length,2);
  assert.equal(compareElectrical('10 mA','1 A'),-1);
});
test('current types, TCR and limits stay independent',()=>{
  const r=reviewedOptions([spec('Current','5A'),spec('Current Rating','8.2A'),spec('Saturation Current','11A')]);
  assert.deepEqual([r.listedCurrent,r.current,r.saturation],['5 A','8.2 A','11 A']);
  assert.equal(new Set(['±100','≦±100','-200～+400','100ppm'].map(v=>reviewedOptions([spec('TCR',v)]).tcr)).size,4);
});
test('a changed review never inherits the old cross-review',async()=>{
  const id=Object.keys(reviews)[0];
  const row={canonicalPartNumber:id};
  await enrich([row],{items:{[id]:{revision:'new'}}},{display:{files:['changed'],lookup:{[id]:0}}},()=>assert.fail());
  assert.deepEqual(row,{canonicalPartNumber:id});
});
