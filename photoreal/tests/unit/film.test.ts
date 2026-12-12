import {it, expect} from 'vitest';
import documents from '../../data/devices/film.json';
import {compileDevice, filmDevice, sample, effectiveSeconds, grainTable, layerBasis} from '../../src/photometric/film/device';
import {filmParameters,transfer} from '../../src/photometric/film/parameters';
import {compileBandLut} from '../../src/photometric/spectra';
import {makeDefaultObs} from '../../src/session/defaults';

it('requires a complete, ordered transmission or reflection chain', () => {
  const doc = structuredClone(documents[0]!);
  doc.stages[3]!.part = 'print';
  expect(() => compileDevice(doc)).toThrow();
  doc.stages.splice(3, 1);
  expect(() => compileDevice(doc)).toThrow();
  doc.stages.pop();
  expect(() => compileDevice(doc)).toThrow();
});

it('reaches nominal speed and the ISO 6 contrast point', () => {
  for (const id of ['portra','ektar','cinestill','trix'] as const) {
    const {stock, mono} = filmDevice(id);
    const x = Math.log10((mono ? .8 : Math.SQRT2)/stock.params.iso);
    const net = (x: number) => sample(stock.hd,x) - sample(stock.hd,-5);
    expect(net(x)).toBeCloseTo(mono ? .1 : .15, 3);
    if (mono) expect(net(x+1.3)-net(x)).toBeCloseTo(.8, 3);
  }
});

it('matches F-4017 time compensation to within a sixth of a stop', () => {
  for (const [i,t] of [2,50,1200].entries()) {
    const effective = effectiveSeconds(filmDevice('trix').stock,t);
    expect(Math.abs(Math.log2(effective/10**i)/.72)).toBeLessThan(1/6);
  }
  expect(grainTable[64]).toBe(1);
});

it('integrates one reference lux second on each layer', () => {
  const grid = Array.from({length:501}, (_,i) => (250+i)/1000);
  for (const id of ['portra','ektar','cinestill','trix','instant'] as const) {
    const {stock} = filmDevice(id);
    const a = 14387769/stock.params.kelvin;
    for (let c=0;c<3;c++) {
      const {weights} = layerBasis(stock,c,grid,0);
      const h = weights.reduce((sum,w,i) => sum + w*(555/(250+i))**3 *
        Math.expm1(a/555)/Math.expm1(a/(250+i)),0);
      expect(h).toBeCloseTo(1,6);
    }
  }
});


it('compiles film responses independently of the selected telescope filters', () => {
  const obs = {...makeDefaultObs(),presentMode:1 as const,filmDevice:'portra' as const};
  const first = compileBandLut(obs);
  const second = compileBandLut({...obs,surveyPreset:'custom_lambda',halphaNarrowbandWeight:100});
  expect(first.lut).toEqual(second.lut);
  expect(first.lut.every(Number.isFinite)).toBe(true);
  expect(compileBandLut({...obs,filmDevice:'trix'}).kExt[0]).not.toBe(first.kExt[0]);
  const [r,g,b] = compileBandLut({...obs,filmDevice:'trix'}).kExt;
  expect([r,b]).toEqual([g,g]);
});

it('uses a fixed SX-70 aperture and refuses impossible AE-1 settings', () => {
  const frame = {id:'instant' as const,cdPerUnit:1,skyCd:0,seconds:5,fNumber:1.4,
    automatic:true,tracking:false,crop:1,frame:0};
  const data = filmParameters(frame,1000,1000);
  expect(data[2]).toBe(79);
  expect(data[8]).toBe(8);
  expect(filmParameters(frame,1000,500)[2]).toBe(79);
  const bulb = filmParameters({...frame,id:'portra',fNumber:2.8},1000,1000);
  expect(bulb[2]).toBe(24);
  expect(bulb[10]).toBe(0);
  expect(() => filmParameters({...frame,id:'portra'},1000,1000)).toThrow();
});

it('finishes transfer at room temperature, with opposite cold and warm casts', () => {
  const cold = transfer(13,15), warm = transfer(28,15);
  expect(cold[0]!).toBeGreaterThan(cold[2]!);
  expect(warm[0]!).toBeLessThan(warm[2]!);
  expect(transfer(21,15)[0]).toBeGreaterThan(.99);
  expect(transfer(21,0)[3]).toBe(1);
});
