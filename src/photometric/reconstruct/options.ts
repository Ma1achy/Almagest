/** The stages that clean the picture (docs/reconstruction.md). All off is the raw picture. */
export interface ReconOptions {
  /** The dust march averaged by depth layers, in place of the 3 x 3 tent, moving and still, wherever a view marches whole rays. */
  layers: boolean;
  /** Its longest history in frames, how far a layer may slide within that, and how fast noise gives way to the neighbours (layers.ts). */
  length: number; slip: number; blur: number;
  /** In motion one texel in so many is marched in a frame (1, 4 or 8), and the share of texels marched besides where that does not serve (rays.ts). */
  one: number; spare: number;
  /** Average of the whole picture over frames, without point stars. */
  taa: boolean;
  /** Frames its average remembers in motion. */
  frames: number;
  /** Half-width of the range history is held to, in standard deviations of what is near. */
  box: number;
  /** Dust filter as a share of the step, moving and still alike, while a stage averages over frames. */
  filter: number;
}
export const RECON_DEFAULTS: ReconOptions = { layers: false, length: 32, slip: 0.6, blur: 2, one: 1, spare: 1 / 16, taa: false, frames: 8, box: 1.25, filter: 0.03 };

/** Options from a query value: 0 or 1 for every stage, or a JSON object. What is malformed, unknown, out of range or of another type keeps its default. */
export function reconOptions(q: string | null): ReconOptions {
  if (q === '1') return { ...RECON_DEFAULTS, layers: true, taa: true };
  if (!q || q === '0') return { ...RECON_DEFAULTS };
  let given: unknown;
  try { given = JSON.parse(q); } catch { return { ...RECON_DEFAULTS }; }
  if (typeof given !== 'object' || given === null || Array.isArray(given)) return { ...RECON_DEFAULTS };
  const known = Object.entries(given).filter(([k, x]) => Object.hasOwn(RECON_DEFAULTS, k)
    && typeof x === typeof RECON_DEFAULTS[k as keyof ReconOptions] && (typeof x !== 'number' || (x > 0 && Number.isFinite(x))));
  const o = { ...RECON_DEFAULTS, ...Object.fromEntries(known) };
  return [1, 4, 8].includes(o.one) && o.spare <= 1 ? o : { ...o, one: 1 };
}
