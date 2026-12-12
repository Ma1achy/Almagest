import {it, expect} from 'vitest';
import documents from '../../data/devices/film.json';
import {compileDevice, filmDevice, sample, effectiveSeconds, grainTable, layerBasis} from '../../src/photometric/film/device';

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
