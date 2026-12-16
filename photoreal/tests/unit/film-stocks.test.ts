import {it, expect} from 'vitest';
import {filmDevice, sample, stockOptions, type FilmId} from '../../src/photometric/film/device';
import {filmParameters, grainSeed} from '../../src/photometric/film/parameters';
import {scanGrey} from '../../src/photometric/film/reader';
import catalogue from '../../data/parts/catalogue.json';

const frame = {id:'portra' as FilmId,cdPerUnit:1,skyCd:0,seconds:1/100,fNumber:4,
  automatic:false,tracking:true,crop:1,frame:714};
const ids = ['portra','ektar','trix','cinestill',...Object.values(stockOptions)] as FilmId[];

it('isolates the stock template from frame writes and alternate readers', () => {
  const scan = {...frame,id:'cinestill' as FilmId};
  const first = filmParameters(scan,320,211);
  const snapshot = first.slice();
  first.fill(NaN);
  const print = filmParameters({...scan,id:'cinestill_print',automatic:true},640,480);
  expect(print[335*4+3]).toBe(1);
  expect(snapshot[335*4+3]).toBe(0);
  expect(filmParameters(scan,320,211)).toEqual(snapshot);
});

it('keeps still grain fixed and draws new grain for each sequence exposure', () => {
  const still = filmParameters(frame,64,64)[9*4+3];
  expect(still).toBe(714);
  expect(filmParameters({...frame,exposure:0},64,64)[9*4+3]).toBe(714);
  const seeds = new Set([1,2,3,4,5,6,7,8].map(e=>filmParameters({...frame,exposure:e},64,64)[9*4+3]));
  expect(seeds.size).toBe(8);
  for (const s of seeds) expect(s!).toBeLessThan(2**24);
  // Deterministic: the same exposure index always gives the same field.
  expect(grainSeed(714,3)).toBe(grainSeed(714,3));
});

it('holds per-stock behaviour in data, not in stock-id branches', () => {
  const portra = filmParameters(frame,64,64), ektar = filmParameters({...frame,id:'ektar'},64,64);
  expect(portra[787*4+2]).toBeCloseTo(.67,6);
  expect(filmParameters({...frame,id:'gold_200'},64,64)[787*4+2]).toBeCloseTo(.67,6);
  expect(filmParameters({...frame,id:'cinestill_print'},64,64)[787*4+2]).toBe(1);
  expect(ektar[787*4+2]).toBeCloseTo(.67,6);
  expect(filmParameters({...frame,id:'cinestill'},64,64)[467*4+2]).toBe(1);
  expect(portra[467*4+2]).toBe(0);
  expect(filmParameters({...frame,id:'vision3_500t_remjet'},64,64)[787*4+3]).toBe(1);
  expect(filmDevice('ilford_xp2_super' as FilmId).stock.chromogenic).toBe(true);
  // Scanner black point on the base: 800T night scans read neutral blacks.
  expect(filmParameters({...frame,id:'cinestill'},64,64)[1005*4]).toBe(1);
  expect(portra[1005*4]).toBe(0);
  expect(filmParameters({...frame,id:'cinestill_print'},64,64)[1005*4]).toBe(0);
});

it('balances each colour negative scan on its own box-speed grey card', () => {
  for (const id of ids) {
    const {stock,mono,reflection,lens} = filmDevice(id);
    if (mono || reflection || stock.impl!=='photochemical_negative' || stock.scan?.balance===false) continue;
    // Pack and large-format bodies stop down further than f/4.
    const data = filmParameters({...frame,id,fNumber:Math.max(frame.fNumber,lens.fRange![0]!)},64,64);
    const grey = scanGrey(stock)!;
    expect(data[1004*4+3]).toBe(1);
    // Centred on the common printer grey, offsets equal the card's cast.
    const centre = [0,1,2].map(c=>data[1004*4+c]!);
    expect((centre[0]!+centre[1]!+centre[2]!)/3).toBeCloseTo(.59,5);
    expect(centre[0]!-centre[1]!).toBeCloseTo(grey[0]!-grey[1]!,5);
  }
  // Slides: IT8-style diagonal gain that maps the card's transmitted
  // signal to grey about its geometric mean.
  for (const id of ['velvia_50','provia_100f','ektachrome_e100'] as FilmId[]) {
    const data = filmParameters({...frame,id},64,64), s = scanGrey(filmDevice(id).stock)!;
    expect(data[1004*4+3]).toBe(2);
    const out = [0,1,2].map(c=>data[1004*4+c]!*s[c]!);
    expect(out[0]!/out[1]!).toBeCloseTo(1,5);
    expect(out[2]!/out[1]!).toBeCloseTo(1,5);
  }
  // Lab readers and the ECP print keep their own fitted printer points.
  expect(filmParameters({...frame,id:'portra_lab'},64,64)[1004*4+3]).toBe(0);
  expect(filmParameters({...frame,id:'cinestill_print'},64,64)[1004*4+3]).toBe(0);
});

// Mirror of the shader's interimage term (log-exposure shift) on the uploaded H&D table.
function develop(data: Float32Array, logH: number[]) {
  const x = logH.map(v=>Math.min(256,Math.max(0,(v+5)*32)));
  const table = (index: number, j: number) => {
    const i = Math.min(255,Math.floor(index));
    return data[(16+i)*4+j]!*(1-(index-i))+data[(17+i)*4+j]!*(index-i);
  };
  return [0,1,2].map(k=>{
    let xk = x[k]!;
    if (data[1000*4+3]!>0) {
      let shift = 0;
      for (let j=0;j<3;j++) shift += data[(1000+k)*4+j]!*(table(x[k]!,j)-table(x[j]!,j));
      xk = Math.min(256,Math.max(0,xk+32*shift/data[1003*4+k]!));
    }
    return table(xk,k);
  });
}

it('leaves neutral exposures on the datasheet curves and raises separation gamma', () => {
  for (const id of ids) {
    const {stock} = filmDevice(id);
    if (!stock.interimage) continue;
    const data = filmParameters({...frame,id},64,64);
    expect(data[1000*4+3]).toBe(1);
    for (const logH of [-3,-2,-1.5,-1,0]) {
      const d = develop(data,[logH,logH,logH]);
      for (let c=0;c<3;c++) expect(d[c]!).toBeCloseTo(sample(stock.hd,logH,c+1),4);
    }
    // Separation exposure: one layer varies, the others are held at the
    // grey dose. The varying layer's gamma must exceed its neutral gamma
    // by the row sum of its inhibition coefficients (to first order).
    const grey = Math.log10(8.125/stock.params.iso);
    for (let c=0;c<3;c++) {
      const at = (dx: number) => develop(data,[0,1,2].map(j=>j===c ? grey+dx : grey))[c]!;
      const separation = (at(.15)-at(-.15))/.3;
      const neutral = (sample(stock.hd,grey+.15,c+1)-sample(stock.hd,grey-.15,c+1))/.3;
      const k = stock.interimage.k[c]!;
      const expected = [0,1,2].reduce((s,j)=>s+(j===c ? 0 : k[j]!*
        (sample(stock.hd,grey+.15,j+1)-sample(stock.hd,grey-.15,j+1))/.3),0);
      expect(Math.sign(stock.impl==='photochemical_reversal' ? -separation : separation)).toBe(1);
      // First-order in k; allow 10 % for curvature at strong (Velvia) settings.
      expect(Math.abs(separation-neutral-expected)).toBeLessThan(.1*Math.abs(expected)+.01);
      // Never leaves the measured curve: no density below the stock's Dmin.
      const far = develop(data,[0,1,2].map(j=>j===c ? grey-2 : grey+1.5))[c]!;
      const dmin = Math.min(...stock.hd.map(r=>r[c+1]!));
      expect(far).toBeGreaterThanOrEqual(dmin-1e-4);
    }
  }
  // Every coefficient is a physical inhibition: non-negative and bounded.
  for (const s of Object.values(catalogue) as {interimage?: {k:number[][]}}[]) {
    for (const row of s.interimage?.k ?? []) for (const v of row) expect(v>=0 && v<.6).toBe(true);
  }
});
