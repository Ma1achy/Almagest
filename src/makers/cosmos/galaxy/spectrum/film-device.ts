import * as det from '../../../../core/math/det';
import { relativeFrequencyWeight } from '../../../../core/physics/light/planck';
import { broken } from '../../../../core/result';
import { cineSeconds, imaxDocuments, imaxHardware, type ImaxId } from '../../../../../data/devices/imax';
import imax from '../../../../../data/parts/imax.json';
import catalogue from '../../../../../data/parts/catalogue.json';
import hardware from '../../../../../data/parts/cameras.json';
import media from '../../../../../data/parts/media.json';
import instant from '../../../../../data/parts/instant.json';
import documents from '../../../../../data/devices/film.json';

export type FilmId = ImaxId | 'cinestill_print' | 'portra_lab' | 'ektar_lab' | 'turquoise_lab' | 'purple_lab' | 'metropolis_lab'
  | 'prime1000' | 'portra' | 'ektar' | 'trix' | 'cinestill' | 'instant' | keyof typeof catalogue | keyof typeof instant.stocks
  | `rig:${string}`;
export interface Spread {streak?: number; shortfall?: number; rollerMm?: number; roller?: number; spots?: number;
  bubbles?: number; crystals?: number; unspread?: number[]; pressure?: number; blob?: number; mottle?: number; pull?: number}
export interface InstantChemistry {
  // source: CHEMISTRY.md §4, dye transfer times at 21 °C and activation energies in J/mol.
  tauS: number[]; delayS: number; clockS: number; dyeEa: number; timingEa: number; storageEa: number; pullS?: number;
  tempYield: number[]; tempShift?: number[];
  clearing?: {od: number[]; halfS: number[]; k?: number; fast?: number; fastS?: number};
  opacifierOD?: number; opacifierMinOD?: number; opacifierS?: number;
  white: number[]; flare: number; residual?: number[];
  crosstalk?: number[][]; tone?: number[]; trap?: {um: number; loss: number};
  spread?: Spread;
  aging?: {fade?: number[]; fog?: number; shortfall?: number; stain?: number[]; contrast?: number; bloom?: number;
    speed?: number[]; mottle?: number; opacifier?: number};
  // source: CHEMISTRY.md §4.7, reagent MTF [1+(2πfb)²]⁻⁰·⁷⁷ with b in µm.
  transferUm?: number; whiteUm?: number; veil?: number; veilUm?: number;
  heatFog?: number;
}
export interface Notch {edge: 'left'|'right'|'top'|'bottom'; atMm: number; widthMm: number; depthMm: number; shape?: 'v'|'square'}
export interface PrintGeometry {sizeMm: number[]; offsetMm: number[]; frames: Record<string, number[]>; texture?: number; raggedMm?: number; edge?: number[];
  notches?: Notch[]; codes?: EdgeCode; edgeFog?: number; liftoff?: number}
export interface EdgeCode {edge: Notch['edge']; pitchMm: number; diaMm: number; insetMm: number; rowGapMm: number; rows: number; fill: number}
export interface PickerInfo {label?: string; maker?: string; era?: (number|null)[]; format?: string; type?: string; frame?: string; cameras?: string[]; frames?: string[]}
export type Medium = Pick<typeof media[number],'id'|'kind'|'version'|'impl'|'in'|'out'|'hd'|'logSensitivity'|'source'> & PickerInfo & {
  params: Omit<typeof media[number]['params'],'halo'|'backingOD'> & {halo?:number[]; backingOD?:number};
  hdIlluminant?:string; base?: {mm:number;index:number;backing?:string};
  scan?: {opponent?: number; balance?: boolean; cineon?: boolean; black?: number; source?: string};
  chromogenic?: boolean;
  interimage?: {k: number[][]; source?: string};
  // Fuji 4th (cyan-sensitive) layer: a layer peaking near 520 nm that
  // releases development inhibitor into the red layer only, giving the
  // red record a negative lobe (Sasaki et al. 1989). Effective red
  // sensitivity = S_R - k S_CL in linear units, on the datasheet's common
  // log scale; the neutral reference is renormalised with it.
  fourthLayer?: {k: number; logSensitivity: number[][]; source?: string};
  ageing?: {kJPerMol?: number; source?: string};
  halation?: {
    order?: 'emulsion-first'|'base-first';
    source?: string
  }; nr?: number; cc?: (string|number)[][]; holder?: string; preserveCrossover?: boolean; grain?: number[][][]; times?: number[][]; transmission?: number[][];
  instant?: InstantChemistry; print?: PrintGeometry};
export interface Leak {family: string; strength: number; probability: number; idleS: number; kelvin: number; doseLuxS?: number; width?: number}
export type Hardware = typeof hardware[number] & {label?: string; maker?: string; lens?: string};
export type Stage = {kind:string; part:string};
export type FilmDocument = {id:string; version:number; stages:Stage[]};
type Port = 'SpectralRadiance' | 'FocalPlaneIrradiance' | 'FilteredIrradiance'
  | 'PhotonExposure' | 'Density' | 'ColourLinear' | 'DisplayEncoded';
const ports: Record<string, [Port, Port]> = {
  optics: ['SpectralRadiance', 'FocalPlaneIrradiance'],
  exposure: ['FilteredIrradiance', 'PhotonExposure'],
  medium: ['PhotonExposure', 'Density'],
  processing: ['Density', 'ColourLinear'],
  display: ['ColourLinear', 'DisplayEncoded'],
};

const overlay = (part: Medium): Medium => {
  const extras: Readonly<Record<string, Omit<Partial<Medium>, 'params'> & { params?: Partial<Medium['params']> }>> = instant.existing;
  const extra = extras[part.id];
  return extra ? {...part, ...extra, params: {...part.params, ...extra.params}, source: part.source+' '+extra.source} : part;
};
function instantStock(stock: typeof instant.stocks[keyof typeof instant.stocks]): Medium {
  if (!('print' in stock)) return stock;
  const { print } = stock;
  if (!('codes' in print)) return { ...stock, print };
  const { codes } = print;
  const { edge } = codes;
  if (edge !== 'left' && edge !== 'right' && edge !== 'top' && edge !== 'bottom') {
    return broken(`Invalid print edge in ${stock.id}`);
  }
  return { ...stock, print: { ...stock.print, codes: { ...codes, edge } } };
}

const instantStocks = Object.values(instant.stocks).map(instantStock);
export const library: (Medium | Hardware)[] = [...hardware, ...imaxHardware, imax.doubleX,
  ...(media as Medium[]).map(overlay), ...(Object.values(catalogue) as Medium[]).map(overlay), ...instantStocks];
export function compileDevice(doc: FilmDocument, parts: (Medium | Hardware)[] = library) {
  const registry = new Map(parts.map(part => [part.id, part]));
  if (registry.size !== parts.length || doc.version !== 1) broken('Invalid device library');
  let port: Port = 'SpectralRadiance';
  const chain = doc.stages.map(stage => {
    const part = registry.get(stage.part);
    const pair = ports[stage.kind];
    if (port === 'FocalPlaneIrradiance' && stage.kind === 'exposure') port = 'FilteredIrradiance';
    if (!part || !pair || part.version !== 1 || part.kind !== stage.kind ||
        port !== pair[0] || part.in !== port || part.out !== pair[1]) {
      broken(`Invalid ${stage.part} after ${port}`);
    }
    port = pair[1];
    return part;
  });
  if (chain.at(-1)?.out !== 'DisplayEncoded') broken('Incomplete film pipeline');
  const lens = (chain[0] as Hardware).params!;
  const body = (chain[1] as Hardware).params!;
  const stock = chain[2] as Medium;
  const reflection = stock.impl === 'instant_diffusion_transfer';
  const mono = stock.impl === 'photochemical_bw' || (reflection && stock.logSensitivity.length === 1);
  if (reflection !== (chain[3]?.impl === 'reflection_view') ||
      reflection !== !!body.instantBack || lens.fRange![0]! < 0.5 ||
      lens.fRange![0]! > lens.fRange![1]! || stock.params.iso <= 0 ||
      stock.logSensitivity.length !== (mono ? 1 : 3)) broken('Incompatible camera or medium');
  for (const curve of [stock.hd, ...stock.logSensitivity, ...(stock.fourthLayer ? [stock.fourthLayer.logSensitivity] : [])]) {
    if (curve.length < 2 || curve.some((row, i) =>
      row.length !== (curve === stock.hd && !mono ? 4 : 2) || !row.every(Number.isFinite) ||
      (i && row[0]! <= curve[i-1]![0]!))) broken('Invalid film curve');
  }
  const cine = chain[1]!.impl === 'rotary_shutter';
  return {lens, body, stock, mono, reflection, cine, print:chain[3]!.id === 'print2383',
    reader:(chain[3] as Hardware).params};
}
export type FilmDevice = ReturnType<typeof compileDevice>;

function calibrate(device: FilmDevice) {
  if (!device.cine) return device;
  // source: Kodak 5219 rem-jet bulletin (10 s: +1 stop, CC10R)
  if (device.stock.id==='vision3_500t_remjet') device.stock = {...device.stock,
    times:[[1,1],[20,10]],cc:[[1,''],[10,'CC10R']]};
  return device;
}

const devices = new Map<string,FilmDevice>(documents.map(doc => [doc.id, compileDevice(doc)]));
export const presetDocuments: FilmDocument[] = [...documents, ...imaxDocuments];
for (const doc of imaxDocuments) devices.set(doc.id,calibrate(compileDevice(doc)));
devices.get('cinestill')!.stock.grain = catalogue.vision3_500t_remjet.grain;
export const stockOptions: Record<string,string> = {};
const parts = new Map(library.map(part => [part.id, part]));
const instantDoc = documents.find(d=>d.id === 'instant')!;
export function cameraDocument(stockId: string): FilmDocument {
  const stock = parts.get(stockId) as Medium;
  const instantStock = stock.impl === 'instant_diffusion_transfer' || !!stock.instant;
  const doc = structuredClone(instantStock ? instantDoc : documents.find(d=>d.id === 'portra')!);
  doc.id = stock.id;
  doc.stages[2]!.part = stock.id;
  const id = stock.cameras?.[0];
  if (id) {
    const body = parts.get(id) as Hardware;
    if (body.lens) doc.stages[0]!.part = body.lens;
    doc.stages[1]!.part = body.id;
    doc.stages[3]!.part = stock.impl === 'instant_diffusion_transfer' ? 'print' : 'scan';
  }
  return doc;
}
for (const stock of [...Object.values(catalogue) as Medium[], ...instantStocks].map(overlay)) {
  const instantStock = stock.impl === 'instant_diffusion_transfer' || !!stock.instant;
  const doc = cameraDocument(stock.id);
  devices.set(doc.id,compileDevice(doc));
  presetDocuments.push(doc);
  const holder = 'holder' in stock && stock.holder === 'plate';
  const body = stock.cameras?.[0] ? parts.get(stock.cameras[0]) as Hardware : undefined;
  const camera = holder ? '36×24 plate gate · FD 50' : body?.label ?? (instantStock ? 'Polaroid' : 'AE-1');
  stockOptions[camera+' · '+stock.label+' (estimated)'] = stock.id;
}

export type Presentation = 'image' | 'print' | 'table';
export function viewExtentMm(stock: Medium, gateMm: number[], presentation: Presentation = 'image') {
  if (presentation === 'image' || !stock.print) return gateMm;
  const margin = presentation === 'table' ? 1.25 : 1;
  return stock.print.sizeMm.map(v => v*margin);
}

const rig = /^rig:([\w-]+)\.([\w-]+)\.([\w-]+)\.([\w-]+)$/;
export function filmDevice(id: FilmId) {
  let device = devices.get(id);
  const stages = !device && rig.exec(id);
  if (stages) {
    const kinds = ['optics','exposure','medium','processing'];
    const doc = {id, version:1, stages:[...kinds.map((kind,i)=>({kind,part:stages[i+1]!})),{kind:'display',part:'srgb'}]};
    device = calibrate(compileDevice(doc));
    devices.set(id,device);
  }
  if (!device) broken('Unknown film device');
  return device;
}

export function sample(rows: number[][], x: number, column = 1) {
  let i = 1;
  while (i < rows.length - 1 && x > rows[i]![0]!) i++;
  const a = rows[i-1]!, b = rows[i]!;
  const t = Math.max(0, Math.min(1, (x-a[0]!)/(b[0]!-a[0]!)));
  return a[column]! * (1-t) + b[column]! * t;
}

// source: a sensitivity is the response to energy, and dE = nu f_nu d ln(wavelength), so the response to even light per hertz is divided by the wavelength once
export function layerResponse(stock: Medium, channel: number) {
  const curve = stock.logSensitivity[channel] ?? stock.logSensitivity[0]!, fourth = channel === 0 && stock.logSensitivity.length === 3 ? stock.fourthLayer : undefined;
  const at = (rows: number[][], nm: number) => nm >= rows[0]![0]! && nm <= rows.at(-1)![0]! ? det.pow(10, sample(rows, nm)) : 0;
  const through = (nm: number) => stock.transmission?.length ? sample(stock.transmission, nm) : 1;
  const ends = [curve, ...fourth ? [fourth.logSensitivity] : []], from = Math.ceil(Math.min(...ends.map(rows => rows[0]![0]!))), to = Math.floor(Math.max(...ends.map(rows => rows.at(-1)![0]!)));
  const um: number[] = [], t: number[] = [];
  for (let nm = from; nm <= to; nm += 2) { um.push(nm / 1000); t.push((at(curve, nm) - (fourth ? fourth.k * at(fourth.logSensitivity, nm) : 0)) * through(nm) / nm); }
  const lnNorm = um.reduce((sum, x, i) => i ? sum + .5 * (t[i]! + t[i - 1]!) * det.log(x / um[i - 1]!) : 0, 0);
  return { um, t, lnNorm };
}

export function layerBasis(stock: Medium, channel: number, gridUm: number[], z: number) {
  const curve = stock.logSensitivity[channel] ?? stock.logSensitivity[0]!;
  const weights = new Float64Array(gridUm.length);
  const cl = channel === 0 && stock.logSensitivity.length === 3 ? stock.fourthLayer : undefined;
  const inside = (c: number[][], nm: number) => nm >= c[0]![0]! && nm <= c.at(-1)![0]!;
  const from = Math.min(curve[0]![0]!, cl?.logSensitivity[0]![0]! ?? Infinity);
  const to = Math.max(curve.at(-1)![0]!, cl?.logSensitivity.at(-1)![0]! ?? -Infinity);
  let norm = 0, sum = 0, moment = 0, sky = 0;
  for (let nm = from; nm <= to; nm++) {
    const rest = nm / (1000 * (1+z));
    const j = gridUm.findIndex(v => v >= rest);
    if (j <= 0) continue;
    const t = (rest-gridUm[j-1]!)/(gridUm[j]!-gridUm[j-1]!);
    const response = ((inside(curve,nm) ? det.pow10(sample(curve, nm)) : 0) -
      (cl && inside(cl.logSensitivity,nm) ? cl.k*det.pow10(sample(cl.logSensitivity, nm)) : 0)) / (nm * nm);
    const w = response * (stock.transmission?.length ? sample(stock.transmission,nm) : 1);
    weights[j-1]! += (1-t)*w;
    weights[j]! += t*w;
    const reference = relativeFrequencyWeight(nm / 1000, stock.params.kelvin);
    norm += response * reference;
    sky += w * reference;
    moment += rest*w;
    sum += w;
  }
  if (!(norm > 0 && sum > 0)) broken('Film layer outside spectral library');
  if (stock.hdIlluminant === 'daylight+W12') norm = sky;
  return {weights: weights.map(w => w/norm), restUm: moment/sum, transmission:sky/norm};
}

export function criticalRadiusUm(base: Medium['base']) {
  return base ? 2000*base.mm/Math.sqrt(det.whole(base.index, 2)-1) : 0;
}

export function effectiveSeconds(stock: Medium, seconds: number) {
  const {criticalS, p} = stock.params;
  if (stock.times?.length) {
    let t = .001, h = .001;
    for (const [actual, indicated] of stock.times) {
      if (seconds <= actual!) {
        const u = det.log(seconds/t)/det.log(actual!/t);
        return h*det.pow((indicated!/h), u);
      }
      t = actual!;
      h = indicated!;
    }
    return h*det.pow((seconds/t), p);
  }
  return seconds <= criticalS ? seconds : criticalS * det.pow((seconds/criticalS), p);
}

function covariance(d: number) {
  let integral = 0;
  for (let i = 0; i < 128; i++) {
    const x = (i + 0.5)/128;
    const overlap = 2*(det.acos(x) - x*Math.sqrt(1-x*x))/Math.PI;
    integral += x*det.expm1(Math.LN10*d*overlap);
  }
  return integral;
}
const unit = covariance(1);
export const grainTable = Float32Array.from({length: 129}, (_, i) => Math.sqrt(covariance(i/64)/unit));

export function grainTexture() {
  const field = new Float32Array((129+4096)*2);
  for (let y=0;y<grainTable.length;y++) {
    field[2*y] = Math.max(.13,grainTable[y]!);
    field[2*y+1] = Math.max(.13,Math.sqrt(y/64));
  }
  let state = 42613;
  const random = () => {
    state = (Math.imul(1664525,state)+1013904223) >>> 0;
    return (state+.5)/4294967296;
  };
  for (let x=129;x<129+4096;x+=2) {
    field[2*x] = Math.sqrt(-2*det.log(random()))*det.cos(2*Math.PI*random());
    field[2*x+2] = -field[2*x]!;
  }
  return field;
}

export function automaticSeconds(id: FilmId) {
  const {body,cine} = filmDevice(id);
  return cine ? cineSeconds : body.shutterS![1]!;
}

export function trackedSeconds(id: FilmId) {
  if (filmDevice(id).reflection) return 300000;
  const {stock,lens} = filmDevice(id);
  const target = 190000/stock.params.iso * det.whole((lens.fRange![0]!/1.8), 2);
  let lo = 1, hi = 360000;
  for (let i=0;i<24;i++) {
    const mid = (lo+hi)/2;
    if (effectiveSeconds(stock,mid) < target) lo = mid;
    else hi = mid;
  }
  return Math.round(hi);
}

export function layerFailure(stock:Medium, seconds:number) {
  const rows = stock.cc?.map(([t,label])=>{
    const code = String(label).replace('CC','');
    const d = code ? parseFloat(code)/100 : 0;
    const pass = code.endsWith('M') ? 'RB' : code.slice(-1);
    const gains = [...'RGB'].map(c=>pass.includes(c) ? 0 : d);
    const mean = gains.reduce((a,b)=>a+b)/3;
    return [det.log(Number(t)),...gains.map(x=>x-mean)];
  });
  if (!rows?.length) return [1,1,1];
  return [1,2,3].map(c=>det.pow10(sample(rows,det.log(seconds),c)));
}

export function reciprocityWarning(stock:Medium, seconds:number) {
  if (stock.nr && seconds>=stock.nr) return 'Not recommended from '+stock.nr+' s';
  const last = stock.times?.at(-1)?.[0] ?? stock.params.criticalS;
  return seconds>last ? 'Estimated beyond '+Number(last.toPrecision(3))+' s' : '';
}

export function filmStop(lens: {stops?: number[]; fRange?: number[]}, requested: number) {
  const stops = lens.stops;
  if (!stops) return requested;
  return stops.find((f,i) => i === stops.length-1 || requested*requested < f*stops[i+1]!)!;
}
