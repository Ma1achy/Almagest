import spectra from '../../../data/parts/reader.json';
import status from '../../../data/parts/densitometry.json';
import {sample, type Medium} from './device';

// H-1-2383 p4 Status A, ECP-2D. Manual readings at ~0.05 log H
// precision. Printer lights place a common 0.56 net negative at D=.75.
const printHD = [
  [-1,.03,.05,.10],[-.25,.03,.06,.16],[0,.05,.10,.34],[.25,.11,.28,.71],
  [.5,.29,.67,1.51],[.75,.64,1.47,2.65],[1,1.38,2.55,3.52],
  [1.25,2.49,3.48,3.94],[1.5,3.42,3.93,4.05],[1.75,3.96,4.06,4.08],[2,4.08,4.08,4.08]
];
const aliases: Record<string,keyof typeof spectra> = {
  portra:'portra_400',ektar:'ektar_100',cinestill:'vision3_500t_remjet',
  phoenix_200:'unmasked',phoenix_ii_200:'unmasked',harman_red:'unmasked',switch_azure:'unmasked',
  purple:'gold_200',metropolis:'gold_200',turquoise:'gold_200',
  // Dye spectra not published separately: nearest Fujicolor sibling.
  pro_160ns:'pro_400h',cinestill_50d:'vision3_50d_remjet',superia_200:'superia_xtra_400',natura_1600:'superia_xtra_400',
  fp100c_negative:'unmasked',
  eterna_250d:'vision3_250d_remjet',eterna_500t:'vision3_500t_remjet',eterna_vivid_500:'vision3_500t_remjet',
  agfa_vista_200:'fujicolor_c200',agfa_vista_400:'superia_xtra_400',vista_plus_200:'fujicolor_c200',vista_plus_400:'superia_xtra_400',
  pro_image_100:'gold_200'
};

// Scanner film term. A lab scanner is set up per emulsion (film channel
// setup, or an IT8 profile for slides) so that a grey card exposed at box
// speed under the stock's rated illuminant reproduces grey. Return the
// reader's net density of that card per channel (negatives), or the
// transmitted signal per channel (slides).
export function scanGrey(stock:Medium, hd = analyticalHD(stock)) {
  const name = aliases[stock.id] ?? stock.id as keyof typeof spectra;
  const rows = spectra[name];
  if (!rows) return undefined;
  const x = Math.log10(8.125/stock.params.iso);
  // Slides are read on absolute density; negatives net of the mask.
  const slide = stock.impl === 'photochemical_reversal';
  const dyes = [1,2,3].map(c=>sample(hd,x,c)-(slide ? 0 : sample(hd,-5,c)));
  const clear=[0,0,0], signal=[0,0,0];
  const k14 = name==='kodachrome_64';
  rows.forEach((row,i)=>{
    const [r,g,b,base,...weights] = row;
    const support = name==='unmasked'
      ? sample([[450,stock.hd[0]![3]!],[540,stock.hd[0]![2]!],[650,stock.hd[0]![1]!]],400+10*i)
      : base!;
    const cyan = k14 ? g!/rows[25]![1]! : r!;
    const magenta = k14 ? r!/rows[14]![0]! : g!;
    const d = support+cyan*dyes[0]!+magenta*dyes[1]!+b!*dyes[2]!;
    weights.forEach((w,k)=>{ clear[k]! += w*10**-support; signal[k]! += w*10**-d; });
  });
  return slide ? signal : clear.map((c,k)=>Math.log10(c/signal[k]!));
}

export function configureReader(data:Float32Array, stock:Medium, print:boolean) {
  const name = aliases[stock.id] ?? stock.id as keyof typeof spectra;
  const rows = spectra[name];
  if (!rows) throw Error('Missing dye basis for '+stock.id);
  // The K-14 table labels the 540 nm peak cyan and the 650 nm peak
  // magenta. Undo the importer's off-band normalization after swapping
  // the traces. Retain this stock's measured shapes and D55 weights.
  const k14 = name==='kodachrome_64';
  const clear = [0,0,0];
  rows.forEach((row,i)=>{
    const [r,g,b,base,...weights] = row;
    const support = name==='unmasked'
      ? sample([[450,stock.hd[0]![3]!],[540,stock.hd[0]![2]!],[650,stock.hd[0]![1]!]],400+10*i)
      : base!;
    const cyan = k14 ? g!/rows[25]![1]! : r!;
    const magenta = k14 ? r!/rows[14]![0]! : g!;
    data.set([cyan,magenta,b!,support],4*(273+i));
    data.set(weights,4*(304+i));
    weights.forEach((w,k)=>clear[k]! += w*10**-support);
  });
  data.set([...clear,+print],4*335);
  if (print) for(let i=0;i<=128;i++) {
    const net = i/64-.25;
    data.set([.8,.53,.27].map((light,c)=>10**-sample(printHD,light+.56-net,c+1)),4*(336+i));
  }
}

// The same dye spectra configureReader loads: cyan, magenta and yellow
// densities at 400–700 nm in 10 nm steps. Silver and instant images have none.
export function dyeBasis(stock:Medium) {
  const name = aliases[stock.id] ?? stock.id as keyof typeof spectra;
  const rows = spectra[name];
  if (!rows) return undefined;
  const k14 = name==='kodachrome_64';
  return rows.map(([r,g,b])=>k14 ? [g!/rows[25]![1]!,r!/rows[14]![0]!,b!] : [r!,g!,b!]);
}

// Datasheet curves are integral densities: Status A for reversal, Status
// M for negatives (ANSI/ISO 5-3). Each read includes the other dyes'
// unwanted absorption, so they are not dye amounts. Convert each neutral
// row to analytical amounts with the inverse of the dyes' own Status
// matrix (unit peak density); the stack then reads back the datasheet.
function product(t:{from:number,log:number[],slopes:number[]}, nm:number) {
  const last = t.from+10*(t.log.length-1);
  const log = nm<t.from ? t.log[0]!-t.slopes[0]!*(t.from-nm)
    : nm>last ? t.log.at(-1)!+t.slopes[1]!*(nm-last)
    : sample(t.log.map((v,i)=>[t.from+10*i,v]),nm);
  return 10**(log-5);
}
function statusProducts(stock:Medium) {
  const table = status[stock.impl==='photochemical_reversal' ? 'A' : 'M'];
  return (['R','G','B'] as const).map(c=>Array.from({length:31},(_,i)=>product(table[c],400+10*i)));
}
// Status densities of a stack of dye amounts a (cyan, magenta, yellow).
export function statusRead(stock:Medium, a:number[]) {
  const dyes = dyeBasis(stock)!;
  return statusProducts(stock).map(p=>{
    const total = p.reduce((s,v)=>s+v,0);
    return -Math.log10(dyes.reduce((s,row,i)=>s+p[i]!*10**-(row[0]!*a[0]!+row[1]!*a[1]!+row[2]!*a[2]!),0)/total);
  });
}
// Unit-amount Status matrix: m[c][j] is channel c's read of dye j alone.
export function statusMatrix(stock:Medium) {
  if (!dyeBasis(stock)) return undefined;
  return [0,1,2].map(c=>[0,1,2].map(j=>statusRead(stock,[0,1,2].map(k=>+(k===j)))[c]!));
}
function invert(m:number[][]) {
  const [[a,b,c],[d,e,f],[g,h,i]] = m as [number[],number[],number[]];
  const A=e!*i!-f!*h!, B=f!*g!-d!*i!, C=d!*h!-e!*g!, det=a!*A+b!*B+c!*C;
  return [[A,c!*h!-b!*i!,b!*f!-c!*e!],[B,a!*i!-c!*g!,c!*d!-a!*f!],[C,b!*g!-a!*h!,a!*e!-b!*d!]].map(r=>r.map(v=>v/det));
}
const analytical = new WeakMap<Medium,number[][]>();
export function analyticalHD(stock:Medium) {
  const m = stock.hd[0]?.length===4 ? statusMatrix(stock) : undefined;
  if (!m) return stock.hd;
  let hd = analytical.get(stock);
  if (!hd) {
    // Status reads are not linear in amount over a broad band: start from
    // the unit-amount inverse and refine each row with Newton steps.
    const k = invert(m);
    hd = stock.hd.map(([x,...d])=>{
      let a = k.map(r=>r.reduce((s,v,j)=>s+v*d[j]!,0));
      for (let n=0;n<6;n++) {
        const r = statusRead(stock,a);
        const J = invert([0,1,2].map(c=>[0,1,2].map(j=>(statusRead(stock,a.map((v,i)=>v+(i===j ? 1e-4 : 0)))[c]!-r[c]!)/1e-4)));
        a = a.map((v,i)=>v-J[i]!.reduce((s,w,c)=>s+w*(r[c]!-d[c]!),0));
      }
      return [x!,...a];
    });
    analytical.set(stock,hd);
  }
  return hd;
}
