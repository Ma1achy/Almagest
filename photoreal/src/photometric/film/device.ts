import hardware from '../../../data/parts/cameras.json';
import media from '../../../data/parts/media.json';
import documents from '../../../data/devices/film.json';

export type FilmId = 'portra' | 'ektar' | 'trix' | 'cinestill' | 'instant';
export type Medium = typeof media[number];
type Hardware = typeof hardware[number];
type Port = 'SpectralRadiance' | 'FocalPlaneIrradiance' | 'FilteredIrradiance'
  | 'PhotonExposure' | 'Density' | 'ColourLinear' | 'DisplayEncoded';
const ports: Record<string, [Port, Port]> = {
  optics: ['SpectralRadiance', 'FocalPlaneIrradiance'],
  exposure: ['FilteredIrradiance', 'PhotonExposure'],
  medium: ['PhotonExposure', 'Density'],
  processing: ['Density', 'ColourLinear'],
  display: ['ColourLinear', 'DisplayEncoded'],
};

export function compileDevice(doc: typeof documents[number], parts: (Medium | Hardware)[] = [...hardware, ...media]) {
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
  const mono = stock.impl === 'photochemical_bw';
  if (reflection !== (chain[3]?.impl === 'reflection_view') ||
      reflection !== !body.bulb || lens.fRange![0]! < 0.5 ||
      lens.fRange![0]! > lens.fRange![1]! || stock.params.iso <= 0 ||
      stock.logSensitivity.length !== (mono ? 1 : 3)) throw Error('Incompatible camera or medium');
  for (const curve of [stock.hd, ...stock.logSensitivity]) {
    if (curve.length < 2 || curve.some((row, i) =>
      row.length !== (curve === stock.hd && !mono ? 4 : 2) || !row.every(Number.isFinite) ||
      (i && row[0]! <= curve[i-1]![0]!))) throw Error('Invalid film curve');
  }
  return {lens, body, stock, mono, reflection};
}

const devices = new Map(documents.map(doc => [doc.id, compileDevice(doc)]));
export function filmDevice(id: FilmId) {
  const device = devices.get(id);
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
  let norm = 0, sum = 0, moment = 0;
  for (let nm = curve[0]![0]!; nm <= curve.at(-1)![0]!; nm++) {
    const rest = nm / (1000 * (1+z));
    const j = gridUm.findIndex(v => v >= rest);
    if (j <= 0) continue;
    const t = (rest-gridUm[j-1]!)/(gridUm[j]!-gridUm[j-1]!);
    const w = 10**sample(curve, nm) / nm**2;
    weights[j-1]! += (1-t)*w;
    weights[j]! += t*w;
    norm += w * (555/nm)**3 * Math.expm1(a/555)/Math.expm1(a/nm);
    moment += rest*w;
    sum += w;
  }
  if (!(norm > 0)) throw Error('Film layer outside spectral library');
  return {weights: weights.map(w => w/norm), restUm: moment/sum};
}

export function effectiveSeconds(stock: Medium, seconds: number) {
  const {criticalS, p} = stock.params;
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

// Precompute one density-indexed texture of fluctuation samples, shared by
// all rolls. Each column keeps its random deviate through the whole wedge.
// This is the large-aperture limit, not a resolved silver micrograph.
export function grainTexture() {
  const width = 4096;
  const field = new Float32Array(width*grainTable.length*2);
  let state = 42613;
  const random = () => {
    state = (Math.imul(1664525,state)+1013904223) >>> 0;
    return (state+.5)/4294967296;
  };
  for (let x=0;x<width;x+=2) {
    const z = Math.sqrt(-2*Math.log(random()))*Math.cos(2*Math.PI*random());
    for (let y=0;y<grainTable.length;y++) {
      const i = 2*(y*width+x);
      field[i] = z*Math.max(.13,grainTable[y]!);
      field[i+1] = z*Math.max(.13,Math.sqrt(y/64));
      // Antithetic pairs avoid biasing the scanner black point.
      field[i+2] = -field[i]!;
      field[i+3] = -field[i+1]!;
    }
  }
  return field;
}
