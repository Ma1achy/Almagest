import { cineSeconds, imaxDocuments, imaxHardware, type ImaxId } from '../../../data/devices/imax';
import imax from '../../../data/parts/imax.json';
import catalogue from '../../../data/parts/catalogue.json';
import hardware from '../../../data/parts/cameras.json';
import media from '../../../data/parts/media.json';
import instant from '../../../data/parts/instant.json';
import documents from '../../../data/devices/film.json';

export type FilmId = ImaxId | 'cinestill_print' | 'portra_lab' | 'ektar_lab' | 'turquoise_lab' | 'purple_lab' | 'metropolis_lab'
  | 'prime1000' | 'portra' | 'ektar' | 'trix' | 'cinestill' | 'instant' | keyof typeof catalogue | keyof typeof instant.stocks
  | `rig:${string}`;
// Reagent spread between rollers. rollerMm is the roller circumference
// (a dirt speck repeats at that pitch); pressure lines run across the
// spread; blob is reagent bunched at the trap; pull scales streaks with
// an uneven peel-apart pull. Bodies and processors may override any key.
export interface Spread {streak?: number; shortfall?: number; rollerMm?: number; roller?: number; spots?: number;
  bubbles?: number; crystals?: number; unspread?: number[]; pressure?: number; blob?: number; mottle?: number; pull?: number}
// Diffusion-transfer chemistry and print. Every instant type is data in
// this one model (see data/parts/instant.json and data/devices/README.md).
export interface InstantChemistry {
  // Development kinetics (CHEMISTRY.md §4): dye transfer time constants per
  // dye (cyan, magenta, yellow; s at 21 °C, nominal reagent), onset delay,
  // pH-clock time scale a0, dye-diffusion, timing-layer and storage activation
  // energies (J/mol), and for peel-apart the nominal pull time that the
  // H&D curve was measured at.
  tauS: number[]; delayS: number; clockS: number; dyeEa: number; timingEa: number; storageEa: number; pullS?: number;
  tempYield: number[]; tempShift?: number[];
  // Opacifier veil (integral films): reflection density per channel that
  // clears as a sigmoid of time (half-times at 21 °C, exponent k), with an
  // optional fast clearing-layer share and time.
  clearing?: {od: number[]; halfS: number[]; k?: number; fast?: number; fastS?: number};
  // Opacifier transmission density over time for fog after ejection:
  // O(t) = min + (od - min)/(1 + (t/s)^6).
  opacifierOD?: number; opacifierMinOD?: number; opacifierS?: number;
  white: number[]; flare: number; residual?: number[];
  crosstalk?: number[][]; tone?: number[]; trap?: {um: number; loss: number};
  spread?: Spread;
  aging?: {fade?: number[]; fog?: number; shortfall?: number; stain?: number[]; contrast?: number; bloom?: number;
    speed?: number[]; mottle?: number; opacifier?: number};
  // Lateral dye diffusion through the reagent, MTF [1+(2πfb)²]^-0.77 with
  // b in µm (CHEMISTRY.md §4.7); white-layer blur (σ µm) and the
  // front-sheet veil (share, σ µm). Integral and peel-apart prints have no
  // base halation.
  transferUm?: number; whiteUm?: number; veil?: number; veilUm?: number;
  // Receiver fog per °C above 24 °C.
  heatFog?: number;
}
// Physical print: overall size, image window and its centre offset from
// the print centre (mm, +y down), border reflectance per frame edition,
// border texture and the ragged reagent edge of peel-apart prints.
// Negatives use the same geometry: frames hold extra border density over
// the clear base, edgeFog the reagent-front line, liftoff the number of
// torn flecks, and notches the edge code cut into the sheet.
export interface Notch {edge: 'left'|'right'|'top'|'bottom'; atMm: number; widthMm: number; depthMm: number; shape?: 'v'|'square'}
export interface PrintGeometry {sizeMm: number[]; offsetMm: number[]; frames: Record<string, number[]>; texture?: number; raggedMm?: number; edge?: number[];
  notches?: Notch[]; codes?: EdgeCode; edgeFog?: number; liftoff?: number}
/** Rows of punched code holes along one edge of a sheet. */
export interface EdgeCode {edge: Notch['edge']; pitchMm: number; diaMm: number; insetMm: number; rowGapMm: number; rows: number; fill: number}
export interface PickerInfo {label?: string; maker?: string; era?: (number|null)[]; format?: string; type?: string; frame?: string; cameras?: string[]; frames?: string[]}
export type Medium = Pick<typeof media[number],'id'|'kind'|'version'|'impl'|'in'|'out'|'params'|'hd'|'logSensitivity'|'source'> & PickerInfo & {hdIlluminant?:string; base?: {mm:number;index:number;backing?:string};
  // Scanner film term and chroma response; Cineon black for ECN-2.
  scan?: {opponent?: number; balance?: boolean; cineon?: boolean; black?: number; source?: string};
  // Dye-image monochrome (XP2): grain follows dye clouds, not silver.
  chromogenic?: boolean;
  // DIR-coupler interimage: k[i][j] is the inhibition of layer i by
  // development in layer j (density per density). Neutral exposures are
  // unchanged, so datasheet (neutral) curves remain exact.
  interimage?: {k: number[][]; source?: string};
  // Fuji 4th (cyan-sensitive) layer: a layer peaking near 520 nm that
  // releases development inhibitor into the red layer only, giving the
  // red record a negative lobe (Sasaki et al. 1989). Effective red
  // sensitivity = S_R - k S_CL in linear units, on the datasheet's common
  // log scale; the neutral reference is renormalised with it.
  fourthLayer?: {k: number; logSensitivity: number[][]; source?: string};
  // Raw-stock ageing overrides (data/parts/ageing.json holds class values).
  ageing?: {kJPerMol?: number; source?: string};
  // Support-return lobes and pressure-plate share (see defaultLobes).
  // emulsion: fraction of each layer's exposure carried diffusely to the
  // base and re-absorbed by that layer on return (unbacked); backingOD:
  // anti-halation density crossed twice. With both, the return is
  // derived from the base index instead of params.halo.
  halation?: {lobes?: number[][]; plate?: number; emulsion?: number[]; backingOD?: number[]; source?: string}; nr?: number; cc?: (string|number)[][]; holder?: string; preserveCrossover?: boolean; grain?: number[][][]; times?: number[][]; transmission?: number[][];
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

// Instant overlays add chemistry and picker metadata to the four
// instant parts that predate instant.json, without editing those files.
const overlay = (part: Medium): Medium => {
  const extra = (instant.existing as unknown as Record<string,Omit<Partial<Medium>,"params"> & {params?: Partial<Medium["params"]>}>)[part.id];
  return extra ? {...part, ...extra, params: {...part.params, ...extra.params}, source: part.source+' '+extra.source} : part;
};
const instantStocks = Object.values(instant.stocks) as unknown as Medium[];
export const library: (Medium | Hardware)[] = [...hardware, ...imaxHardware, imax.doubleX,
  ...(media as Medium[]).map(overlay), ...(Object.values(catalogue) as Medium[]).map(overlay), ...instantStocks];
export function compileDevice(doc: FilmDocument, parts: (Medium | Hardware)[] = library) {
  const registry = new Map(parts.map(part => [part.id, part]));
  if (registry.size !== parts.length || doc.version !== 1) throw Error('Invalid device library');
  let port: Port = 'SpectralRadiance';
  const chain = doc.stages.map(stage => {
    const part = registry.get(stage.part);
    const pair = ports[stage.kind];
    // In the absence of a separate filter the emulsion defines the spectral basis.
    if (port === 'FocalPlaneIrradiance' && stage.kind === 'exposure') port = 'FilteredIrradiance';
    if (!part || !pair || part.version !== 1 || part.kind !== stage.kind ||
        port !== pair[0] || part.in !== port || part.out !== pair[1]) {
      throw Error(`Invalid ${stage.part} after ${port}`);
    }
    port = pair[1];
    return part;
  });
  if (chain.at(-1)?.out !== 'DisplayEncoded') throw Error('Incomplete film pipeline');
  const lens = (chain[0] as Hardware).params!;
  const body = (chain[1] as Hardware).params!;
  const stock = chain[2] as Medium;
  const reflection = stock.impl === 'instant_diffusion_transfer';
  const mono = stock.impl === 'photochemical_bw' || (reflection && stock.logSensitivity.length === 1);
  if (reflection !== (chain[3]?.impl === 'reflection_view') ||
      reflection !== !!body.instantBack || lens.fRange![0]! < 0.5 ||
      lens.fRange![0]! > lens.fRange![1]! || stock.params.iso <= 0 ||
      stock.logSensitivity.length !== (mono ? 1 : 3)) throw Error('Incompatible camera or medium');
  for (const curve of [stock.hd, ...stock.logSensitivity, ...(stock.fourthLayer ? [stock.fourthLayer.logSensitivity] : [])]) {
    if (curve.length < 2 || curve.some((row, i) =>
      row.length !== (curve === stock.hd && !mono ? 4 : 2) || !row.every(Number.isFinite) ||
      (i && row[0]! <= curve[i-1]![0]!))) throw Error('Invalid film curve');
  }
  // Motion-picture bodies take cine apertures; the 2383 stage prints instead of scanning.
  const cine = chain[1]!.impl === 'rotary_shutter';
  return {lens, body, stock, mono, reflection, cine, print:chain[3]!.id === 'print2383',
    reader:(chain[3] as Hardware).params};
}
export type FilmDevice = ReturnType<typeof compileDevice>;

// Calibrations that belong to a body, not to the emulsion alone. The
// still-camera catalogue stays independent of the IMAX bulletin readings.
function calibrate(device: FilmDevice) {
  if (!device.cine) return device;
  // Legacy rem-jet 5219 bulletin, 10 s indicated: +1 stop and CC10R.
  if (device.stock.id==='vision3_500t_remjet') device.stock = {...device.stock,
    times:[[1,1],[20,10]],cc:[[1,''],[10,'CC10R']]};
  const id=device.stock.id;
  if (id==='vision3_250d_remjet' || id==='vision3_50d_remjet') {
    const grain=imax.daylightGrain[id];
    device.stock={...device.stock,grain,source:device.stock.source+' IMAX override: '+imax.grainSource};
  }
  return device;
}

// The ECN-2 proxy has very different channel variances. Preserve them
// instead of treating the red trace as the whole 800T emulsion.
const devices = new Map<string,FilmDevice>(documents.map(doc => [doc.id, compileDevice(doc)]));
// Named devices are parameter sets over the same stages. Swapping a stage
// recompiles a composed document; nothing here branches on a device id.
export const presetDocuments: FilmDocument[] = [...documents, ...imaxDocuments];
for (const doc of imaxDocuments) devices.set(doc.id,calibrate(compileDevice(doc)));
// Shared with every later composition that loads this emulsion.
devices.get('cinestill')!.stock.grain = catalogue.vision3_500t_remjet.grain;
// Reuse the AE-1 document with a different cassette. Instant stocks name
// their compatible bodies; the first is the default camera.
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

// Area shown in the viewport: the exposed gate, the whole print, or the
// print lying on a table with a margin around it.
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
  if (!device) throw Error('Unknown film device');
  return device;
}

export function sample(rows: number[][], x: number, column = 1) {
  let i = 1;
  while (i < rows.length - 1 && x > rows[i]![0]!) i++;
  const a = rows[i-1]!, b = rows[i]!;
  const t = Math.max(0, Math.min(1, (x-a[0]!)/(b[0]!-a[0]!)));
  return a[column]! * (1-t) + b[column]! * t;
}

// The renderer tabulates Fν. Convert to energy per nm and divide by the
// response to a reference Planck spectrum normalised at visual peak (555 nm).
export function layerBasis(stock: Medium, channel: number, gridUm: number[], z: number) {
  const curve = stock.logSensitivity[channel] ?? stock.logSensitivity[0]!;
  const weights = new Float64Array(gridUm.length);
  const a = 14387769 / stock.params.kelvin;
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
    const response = ((inside(curve,nm) ? 10**sample(curve, nm) : 0) -
      (cl && inside(cl.logSensitivity,nm) ? cl.k*10**sample(cl.logSensitivity, nm) : 0)) / nm**2;
    const w = response * (stock.transmission?.length ? sample(stock.transmission,nm) : 1);
    weights[j-1]! += (1-t)*w;
    weights[j]! += t*w;
    const reference = (555/nm)**3 * Math.expm1(a/555)/Math.expm1(a/nm);
    norm += response * reference;
    sky += w * reference;
    moment += rest*w;
    sum += w;
  }
  if (!(norm > 0 && sum > 0)) throw Error('Film layer outside spectral library');
  // Kodak AS-77 pp. 1,3,10 and TI-2323: AR-5 aerial speed assumes
  // daylight through No.12. Use that working illuminant for both sides
  // of the exposure ratio. An unfiltered reference includes a large blue
  // lobe on the IR record which cannot reach the film in this camera.
  if (stock.hdIlluminant === 'daylight+W12') norm = sky;
  return {weights: weights.map(w => w/norm), restUm: moment/sum, transmission:sky/norm};
}

// Diffuse light in a base of index n: all of it beyond the critical angle
// (1 - 1/n² of a Lambertian flux) is totally internally reflected at the
// back surface; the escaping 1/n² is Fresnel-reflected at normal
// incidence (R ≈ 4 %). Rem-jet or AH dye is crossed twice.
export function haloReturn(stock: Medium) {
  const h = stock.halation;
  if (!h?.emulsion || !stock.base) return stock.params.halo;
  const n = stock.base.index, fresnel = ((n-1)/(n+1))**2;
  const trapped = 1-(1-fresnel)/(n*n);
  return h.emulsion.map((e,c)=>e*trapped*10**(-2*(h.backingOD?.[c] ?? 0)));
}

export function effectiveSeconds(stock: Medium, seconds: number) {
  const {criticalS, p} = stock.params;
  // Invert manufacturer correction pairs in log time. Continue with
  // the estimated exponent from the last calibrated point.
  if (stock.times?.length) {
    let t = .001, h = .001;
    for (const [actual, indicated] of stock.times) {
      if (seconds <= actual!) {
        const u = Math.log(seconds/t)/Math.log(actual!/t);
        return h*(indicated!/h)**u;
      }
      t = actual!;
      h = indicated!;
    }
    return h*(seconds/t)**p;
  }
  return seconds <= criticalS ? seconds : criticalS * (seconds/criticalS)**p;
}

// Integral of the Boolean disc covariance in units of r². Precompute
// density-dependent granularity once, normalising to the 48 µm measurement.
function covariance(d: number) {
  let integral = 0;
  for (let i = 0; i < 128; i++) {
    const x = (i + 0.5)/128;
    const overlap = 2*(Math.acos(x) - x*Math.sqrt(1-x*x))/Math.PI;
    integral += x*Math.expm1(Math.LN10*d*overlap);
  }
  return integral;
}
const unit = covariance(1);
export const grainTable = Float32Array.from({length: 129}, (_, i) => Math.sqrt(covariance(i/64)/unit));

// Density envelopes followed by a common antithetic Gaussian table.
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
    field[2*x] = Math.sqrt(-2*Math.log(random()))*Math.cos(2*Math.PI*random());
    field[2*x+2] = -field[2*x]!;
  }
  return field;
}

// Seed Auto within the unmodified shutter range, including previews.
// The GPU solves the final time from the scene. Tracked manual presets
// below may require bulb or a modified shutter.
export function automaticSeconds(id: FilmId) {
  const {body,cine} = filmDevice(id);
  return cine ? cineSeconds : body.shutterS![1]!;
}

export function trackedSeconds(id: FilmId) {
  if (filmDevice(id).reflection) return 300000;
  const {stock,lens} = filmDevice(id);
  // Scaled from the f/1.8 standard lens at full aperture.
  const target = 190000/stock.params.iso * (lens.fRange![0]!/1.8)**2;
  let lo = 1, hi = 360000;
  for (let i=0;i<24;i++) {
    const mid = (lo+hi)/2;
    if (effectiveSeconds(stock,mid) < target) lo = mid;
    else hi = mid;
  }
  return Math.round(hi);
}

// A CC10R filter removes .10 D of green and blue. The *unfiltered*
// exposure therefore has the opposite imbalance. Remove the mean log
// gain since the tabulated time factor already sets the overall loss.
export function layerFailure(stock:Medium, seconds:number) {
  const rows = stock.cc?.map(([t,label])=>{
    const code = String(label).replace('CC','');
    const d = code ? parseFloat(code)/100 : 0;
    const pass = code.endsWith('M') ? 'RB' : code.slice(-1);
    const gains = [...'RGB'].map(c=>pass.includes(c) ? 0 : d);
    const mean = gains.reduce((a,b)=>a+b)/3;
    return [Math.log(Number(t)),...gains.map(x=>x-mean)];
  });
  if (!rows?.length) return [1,1,1];
  return [1,2,3].map(c=>10**sample(rows,Math.log(seconds),c));
}

export function reciprocityWarning(stock:Medium, seconds:number) {
  if (stock.nr && seconds>=stock.nr) return 'Not recommended from '+stock.nr+' s';
  const last = stock.times?.at(-1)?.[0] ?? stock.params.criticalS;
  return seconds>last ? 'Estimated beyond '+Number(last.toPrecision(3))+' s' : '';
}

// Nearest aperture in exposure stops. Geometric midpoints are halfway in EV.
export function filmStop(lens: {stops?: number[]; fRange?: number[]}, requested: number) {
  const stops = lens.stops;
  if (!stops) return requested;
  return stops.find((f,i) => i === stops.length-1 || requested*requested < f*stops[i+1]!)!;
}
