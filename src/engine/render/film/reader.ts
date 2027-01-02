import { broken } from '../../../core/result';
import spectra from '../../../../data/parts/reader.json';
import status from '../../../../data/parts/densitometry.json';
import {sample, type Medium} from '../../../makers/cosmos/galaxy/spectrum/film-device';
import { FILM_SLOT, isReversalMedium, writeSlot } from './layout';

// source: Kodak H-1-2383 p4 Status A (ECP-2D, ~0.05 log H)
const printHD = [
  [-1,.03,.05,.10],[-.25,.03,.06,.16],[0,.05,.10,.34],[.25,.11,.28,.71],
  [.5,.29,.67,1.51],[.75,.64,1.47,2.65],[1,1.38,2.55,3.52],
  [1.25,2.49,3.48,3.94],[1.5,3.42,3.93,4.05],[1.75,3.96,4.06,4.08],[2,4.08,4.08,4.08]
];
const aliases: Record<string,keyof typeof spectra> = {
  portra:'portra_400',ektar:'ektar_100',cinestill:'vision3_500t_remjet',
  phoenix_200:'unmasked',phoenix_ii_200:'unmasked',harman_red:'unmasked',switch_azure:'unmasked',
  purple:'gold_200',metropolis:'gold_200',turquoise:'gold_200',
  // source: ESTIMATE, nearest Fujicolor sibling dye spectra
  pro_160ns:'pro_400h',cinestill_50d:'vision3_50d_remjet',superia_200:'superia_xtra_400',natura_1600:'superia_xtra_400',
  fp100c_negative:'unmasked',
  eterna_250d:'vision3_250d_remjet',eterna_500t:'vision3_500t_remjet',eterna_vivid_500:'vision3_500t_remjet',
  agfa_vista_200:'fujicolor_c200',agfa_vista_400:'superia_xtra_400',vista_plus_200:'fujicolor_c200',vista_plus_400:'superia_xtra_400',
  pro_image_100:'gold_200'
};

interface DyeTableFormat {
  readonly swapCyanMagenta?: boolean;
  readonly normalizeCyanRow?: number;
  readonly normalizeMagentaRow?: number;
  readonly supportFromHd?: boolean;
}

const DYE_TABLE_FORMATS: Partial<Record<keyof typeof spectra, DyeTableFormat>> = {
  kodachrome_64: { swapCyanMagenta: true, normalizeCyanRow: 25, normalizeMagentaRow: 14 },
  unmasked: { supportFromHd: true },
};

function dyeRow(stock: Medium, name: keyof typeof spectra, i: number) {
  const rows = spectra[name], row = rows[i]!;
  const format = DYE_TABLE_FORMATS[name];
  const [r,g,b,base,...weights] = row;
  const support = format?.supportFromHd
    ? sample([[450,stock.hd[0]![3]!],[540,stock.hd[0]![2]!],[650,stock.hd[0]![1]!]],400+10*i)
    : base!;
  const cyan = format?.swapCyanMagenta ? g! / rows[format.normalizeCyanRow!]![1]! : r!;
  const magenta = format?.swapCyanMagenta ? r! / rows[format.normalizeMagentaRow!]![0]! : g!;
  return { cyan, magenta, yellow: b!, support, weights };
}

export function scanGrey(stock:Medium, hd = analyticalHD(stock)) {
  const name = aliases[stock.id] ?? stock.id as keyof typeof spectra;
  const rows = spectra[name];
  if (!rows) return undefined;
  const x = Math.log10(8.125/stock.params.iso);
  const slide = isReversalMedium(stock);
  const dyes = [1,2,3].map(c=>sample(hd,x,c)-(slide ? 0 : sample(hd,-5,c)));
  const clear=[0,0,0], signal=[0,0,0];
  rows.forEach((_, i) => {
    const { cyan, magenta, yellow, support, weights } = dyeRow(stock, name, i);
    const d = support+cyan*dyes[0]!+magenta*dyes[1]!+yellow*dyes[2]!;
    weights.forEach((w,k)=>{ clear[k]! += w*10**-support; signal[k]! += w*10**-d; });
  });
  if (signal.some(v => !(v > 0))) return undefined;
  if (!slide && clear.some(v => !(v > 0))) return undefined;
  return slide ? signal : clear.map((c,k)=>Math.log10(c/signal[k]!));
}

export function configureReader(data:Float32Array, stock:Medium, print:boolean) {
  const name = aliases[stock.id] ?? stock.id as keyof typeof spectra;
  const rows = spectra[name];
  if (!rows) broken('Missing dye basis for '+stock.id);
  const clear = [0,0,0];
  rows.forEach((_, i) => {
    const { cyan, magenta, yellow, support, weights } = dyeRow(stock, name, i);
    writeSlot(data, FILM_SLOT.dyeBasisStart + i, cyan, magenta, yellow, support);
    writeSlot(data, FILM_SLOT.dyeWeightsStart + i, ...weights);
    weights.forEach((w,k)=>clear[k]! += w*10**-support);
  });
  writeSlot(data, FILM_SLOT.readerClear, ...clear, +print);
  if (print) for(let i=0;i<=128;i++) {
    const net = i/64-.25;
    writeSlot(data, FILM_SLOT.printLutStart + i, ...[.8,.53,.27].map((light,c)=>10**-sample(printHD,light+.56-net,c+1)));
  }
}

// source: configureReader dye density table, 400–700 nm at 10 nm intervals
export function dyeBasis(stock:Medium) {
  const name = aliases[stock.id] ?? stock.id as keyof typeof spectra;
  const rows = spectra[name];
  if (!rows) return undefined;
  return rows.map((_, i) => {
    const { cyan, magenta, yellow } = dyeRow(stock, name, i);
    return [cyan, magenta, yellow];
  });
}

// source: ANSI/ISO 5-3 Status A/M integral-to-analytical density
function product(t:{from:number,log:number[],slopes:number[]}, nm:number) {
  const last = t.from+10*(t.log.length-1);
  const log = nm<t.from ? t.log[0]!-t.slopes[0]!*(t.from-nm)
    : nm>last ? t.log.at(-1)!+t.slopes[1]!*(nm-last)
    : sample(t.log.map((v,i)=>[t.from+10*i,v]),nm);
  return 10**(log-5);
}
function statusProducts(stock:Medium) {
  const table = status[isReversalMedium(stock) ? 'A' : 'M'];
  return (['R','G','B'] as const).map(c=>Array.from({length:31},(_,i)=>product(table[c],400+10*i)));
}
export function statusRead(stock:Medium, a:number[]) {
  const dyes = dyeBasis(stock)!;
  return statusProducts(stock).map(p=>{
    const total = p.reduce((s,v)=>s+v,0);
    return -Math.log10(dyes.reduce((s,row,i)=>s+p[i]!*10**-(row[0]!*a[0]!+row[1]!*a[1]!+row[2]!*a[2]!),0)/total);
  });
}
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
