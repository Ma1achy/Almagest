// Which module a pass, a pipeline, a buffer or a compile belongs to. Until every kind is a folder of its own, names decide. A kind
// says it itself: anything called "ocean:..." belongs to `ocean`, and a kernel "ks_ocean" too, with no line here.

export interface Rule { test: RegExp; module: string; /** Work that comes now and then, by cause; it is counted apart from the steady frame. */ burst?: string }
export const RULES: readonly Rule[] = [
  { test: /vt-fill|vt-node|fill\.ts|VtFill|TreeFill/i, module: 'octree', burst: 'tree build' },
  { test: /closure (settle|march)|closure\.ts/i, module: 'kept tiles', burst: 'page build' },
  { test: /closure|ClosurePages|pages/i, module: 'kept tiles' },
  { test: /hii|region|crafted/i, module: 'nebula', burst: 'region build' },
  { test: /starlight/i, module: 'starlight', burst: 'light build' },
  { test: /gas[ -]map|vt gas|GasMaps|gas-compute/i, module: 'gas', burst: 'gas build' },
  { test: /bake|turb/i, module: 'noise', burst: 'bake' },
  { test: /body/i, module: 'planet' },
  { test: /layer.front|dust march|ks prep|\bks_|dust-volume|DustVolume|\bVt[A-Z]|VolumeHost|filter-dust|stellar (spectra|source)|\bvt\b/i, module: 'march' },
  { test: /lod[-_]?spawn|cs_spawn|cull|prefix|scatter|sort|raster|clear[-_]tiles|spill|splat/i, module: 'points' },
  { test: /field-?tiles|deep.?field|\bscene\b|sky|cells|filter-scene/i, module: 'sky' },
  { test: /telescope|psf|bright|pyramid|fft|focus/i, module: 'telescope' },
  { test: /film|halation|instant print/i, module: 'film' },
  { test: /auto-exposure|exposure|meter|\blook\b|LookPass/i, module: 'look' },
  { test: /compose|display|aces/i, module: 'display' },
];
const seen = new Map<string, { module: string; burst: string | null }>();
/** The parts of a name are asked in turn: the pipelines, the pass, the place in the code. */
export function belongs(...names: (string | undefined)[]): { module: string; burst: string | null } {
  const key = names.join('\n'), held = seen.get(key); if (held) return held;
  let out = { module: 'other', burst: null as string | null };
  for (const name of names) {
    if (!name) continue;
    const own = /^([a-z][a-z0-9-]*):/.exec(name)?.[1]; if (own) { out = { module: own, burst: / build\b/.test(name) ? `${own} build` : null }; break; }
    const rule = RULES.find(r => r.test.test(name)); if (rule) { out = { module: rule.module, burst: rule.burst ?? null }; break; }
  }
  seen.set(key, out); return out;
}
