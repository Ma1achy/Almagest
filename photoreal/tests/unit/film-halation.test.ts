import {it, expect} from 'vitest';
import {filmDevice, haloReturn, haloMatrix, type FilmId} from '../../src/photometric/film/device';
import {filmParameters} from '../../src/photometric/film/parameters';

// Forward fit of CineStill 800T against isolated clipped sources in 66
// night scans (tools/film/halo.py on scans and on bench --halation discs
// with matched core size; numbers in media.json halation.source). Real red
// excess (cores >= 0.1 mm) holds ~0.8 to 0.25 mm from the core edge, then
// 0.44 at 0.35, 0.12 at 0.5 and 0.04 at 0.7 mm; beyond 0.7 mm the excess is
// neutral lens glare, not halation.
const frame = {id:'cinestill' as FilmId,cdPerUnit:1,skyCd:0,seconds:1/60,fNumber:2.8,
  automatic:false,tracking:true,crop:1,frame:0};

it('derives the unbacked return from total internal reflection in the base', () => {
  const {stock} = filmDevice('cinestill');
  const n = stock.base!.index, rf = ((n-1)/(n+1))**2;
  const trapped = 1-(1-rf)/(n*n);
  expect(trapped).toBeCloseTo(.5606,3);
  const back = haloReturn(stock);
  // Fresnel alone (the old estimate) cannot reach the measured fringe.
  expect(back[0]!).toBeGreaterThan(4*rf);
  expect(back[0]!).toBeCloseTo(.22,2);
  // The matched sodium, red and green signals constrain both directions.
  // Returned green must excite red more strongly than green.
  const M = haloMatrix(stock);
  expect(M[1]![0]!/M[0]![0]!).toBeGreaterThan(.12);
  expect(M[1]![0]!/M[0]![0]!).toBeLessThan(.25);
  expect(M[1]![1]!/M[0]![0]!).toBeLessThan(.02);
  expect(M[0]![1]!).toBeGreaterThan(4*M[1]![1]!);
  expect(M.flat().every(v=>v>=0)).toBe(true);
  expect(back[2]!/back[0]!).toBeLessThan(.02);
  expect(stock.params.halo.map((h,i)=>Math.abs(h-back[i]!)<1e-3*back[0]!)).toEqual([true,true,true]);
});

it('rejects invalid measured returns', () => {
  const {stock} = filmDevice('cinestill');
  for (const greenToRed of [-.01,NaN,Infinity]) {
    expect(() => haloMatrix({...stock,halation:{...stock.halation,greenToRed}})).toThrow();
  }
});

it('puts the halo energy where the measured fringe is', () => {
  const data = filmParameters(frame,64,64);
  const critical = data[8*4+3]!;          // µm
  expect(critical/1000).toBeCloseTo(.232,2);
  // Energy-weighted mean midpoint radius of the lobes, in mm on film.
  let w = 0, r = 0, inside = 0, far = 0;
  for (let i=0;i<5;i++) {
    const [weight,outer,inner] = [0,1,2].map(k=>data[(1008+i)*4+k]!) as [number,number,number];
    const mid = critical*outer*(1+inner)/2/1000;
    w += weight; r += weight*mid;
    if (outer<=1) inside += weight;
    if (inner*outer*critical/1000>.5) far += weight;
  }
  expect(w).toBeCloseTo(1,3);
  expect(r/w).toBeGreaterThan(.25);
  expect(r/w).toBeLessThan(.4);
  // Little energy inside the critical ring, and little beyond 0.5 mm.
  expect(inside).toBeLessThan(.06);
  expect(far).toBeLessThan(.05);
});

const supports = ['cinestill','phoenix_200','phoenix_ii_200','switch_azure','harman_red','hie'] as FilmId[];

it.each(supports)('scales the ring and exponential skirt with the support on %s', id => {
  const cfg = filmParameters({...frame,id},64,64);
  const base = filmDevice(id).stock.base!;
  expect(cfg[35]).toBeCloseTo(2000*base.mm/Math.sqrt(base.index**2-1),3);
  const lobes = Array.from({length:5},(_,i) => {
    const offset = 4*(1008+i);
    const weight = cfg[offset]!, outer = cfg[offset+1]!, inner = outer*cfg[offset+2]!;
    expect(weight).toBeGreaterThan(0);
    expect(inner).toBeLessThan(outer);
    return {weight,outer,inner};
  });
  const ring = lobes[0]!;
  expect((ring.inner+ring.outer)/2).toBeCloseTo(1,5);
  expect(ring.weight).toBeGreaterThan(.5);
  expect(lobes.reduce((sum,l)=>sum+l.weight,0)).toBeCloseTo(1,6);
  let last = 1;
  const remaining = (r:number) => (r+.55)*Math.exp((1-r)/.55);
  for (const l of lobes.slice(1)) {
    expect(l.inner).toBeCloseTo(last,5);
    expect(l.weight/(1-ring.weight)).toBeCloseTo((remaining(last)-remaining(l.outer))/(remaining(1)-remaining(4)),5);
    last = l.outer;
  }
  expect(last).toBeCloseTo(4);
});

it('keeps backed stocks far below the unbacked return', () => {
  const unbacked = haloReturn(filmDevice('cinestill').stock)[0]!;
  for (const id of ['portra','ektar','portra_800','vision3_500t_remjet','gold_200'] as FilmId[]) {
    expect(haloReturn(filmDevice(id).stock)[0]!).toBeLessThan(unbacked/50);
  }
});

it('leaves uniform fields of any colour unchanged by the return matrix', () => {
  for (const id of [...supports,'portra'] as FilmId[]) {
    const cfg = filmParameters({id, cdPerUnit: 1, skyCd: 0, crop: 1, frame: 1, stackCount: 1, automatic: false, tracking: false, seconds: 1/60, fNumber: 4} as any, 64, 64);
    const row = (i: number) => Array.from(cfg).slice(4*i, 4*i+3) as number[];
    for (const i of [0,1,2]) {
      expect(row(1017+i).every(x => x >= 0)).toBe(true);
    }
    for (const e of [[1,0,0],[0,1,0],[0,0,1],[.3,.8,.1]]) {
      const out = [0,1,2].map(i => [row(1014+i), row(1017+i)].reduce((s, r) => s+r.reduce((a, v, j) => a+v*e[j]!, 0), 0));
      out.forEach((v, i) => {
        expect(v).toBeCloseTo(e[i]!, 6);
        expect(Math.max(v, e[i]!/(1+cfg[32+i]!))).toBeCloseTo(e[i]!, 6);
      });
    }
  }
});
