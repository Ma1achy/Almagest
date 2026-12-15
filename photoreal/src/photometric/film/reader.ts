import spectra from '../../../data/parts/reader.json';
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
  fp100c_negative:'unmasked'
};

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
