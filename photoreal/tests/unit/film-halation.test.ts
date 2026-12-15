import {it, expect} from 'vitest';
import {filmDevice, haloReturn, type FilmId} from '../../src/photometric/film/device';
import {filmParameters} from '../../src/photometric/film/parameters';

// Forward fit of CineStill 800T against 56 isolated clipped sources in 66
// night scans (tools/film/halo.py; numbers in media.json halation.source).
// Real fringe: peaks at 0.3 mm from the core, half red excess by 0.4 mm,
// gone by 0.8 mm; G/R of the excess 0.34-0.40 beyond 0.2 mm.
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
  expect(back[0]!).toBeCloseTo(.2,2);
  expect(back[1]!/back[0]!).toBeGreaterThan(.15);
  expect(back[1]!/back[0]!).toBeLessThan(.4);
  expect(back[2]!/back[0]!).toBeLessThan(.02);
  expect(stock.params.halo.map((h,i)=>Math.abs(h-back[i]!)<1e-3*back[0]!)).toEqual([true,true,true]);
});

it('puts the halo energy where the measured fringe is', () => {
  const data = filmParameters(frame,64,64);
  const critical = data[8*4+3]!;          // µm
  expect(critical/1000).toBeCloseTo(.232,2);
  // Energy-weighted mean outer radius of the lobes, in mm on film.
  let w = 0, r = 0, inside = 0, far = 0;
  for (let i=0;i<5;i++) {
    const [weight,outer,inner] = [0,1,2].map(k=>data[(1008+i)*4+k]!) as [number,number,number];
    const mid = critical*outer*(1+inner)/2/1000;
    w += weight; r += weight*mid;
    if (outer*critical/1000<.25) inside += weight;
    if (inner*outer*critical/1000>.5) far += weight;
  }
  expect(w).toBeCloseTo(1,3);
  expect(r/w).toBeGreaterThan(.25);
  expect(r/w).toBeLessThan(.4);
  // Little energy inside the critical ring, and little beyond 0.5 mm.
  expect(inside).toBeLessThan(.06);
  expect(far).toBeLessThan(.05);
});

it('keeps backed stocks far below the unbacked return', () => {
  const unbacked = haloReturn(filmDevice('cinestill').stock)[0]!;
  for (const id of ['portra','ektar','portra_800','vision3_500t_remjet','gold_200'] as FilmId[]) {
    expect(haloReturn(filmDevice(id).stock)[0]!).toBeLessThan(unbacked/50);
  }
});
