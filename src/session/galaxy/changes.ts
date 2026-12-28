import { lightFor, stellarBudget } from '../../makers/cosmos/galaxy/physics/galaxy-model';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { galaxyAddrKey } from '../../names/change/address';
import type { ChangeValue, UniverseChanges } from '../../names/change/updates';
import type { GalaxyAt } from '../../universe/address/index';

type Params = ProceduralGalaxyParams;
const LIGHT = 'intrinsicLum1e6LsunR', HELD = ['bulge', 'gasFraction', 'knots', 'quenchRadius', 'seed'];
export const NOT_CHANGES: ReadonlySet<string> = new Set(['seed', 'qualityTier', 'nStellar', 'nDustEmit', 'mTime', 'stellarTimeMyr']);
const plain = (v: unknown): v is ChangeValue => typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean';

export function holdingMass(p: Params, id: string, first: number, work: () => void): void {
  if (p.ages || !(p.intrinsicLum1e6LsunR > 0) || !HELD.includes(id)) { work(); return; }
  const mass = stellarBudget(p).stellarMass, before = p.intrinsicLum1e6LsunR;
  work();
  const now = lightFor(p, mass) / 1e6;
  if (now > 0) p.intrinsicLum1e6LsunR = Math.abs(now / first - 1) < 1e-6 ? first : Math.abs(now / before - 1) < 1e-6 ? before : now;
}

export interface GalaxyHost {
  readonly params: Params;
  readonly changes: UniverseChanges;
  galaxyAt(): GalaxyAt;
}

export class GalaxyChanges {
  private readonly known = new Map<string, { seeded: Params; laid: Set<string> }>();
  constructor(private readonly host: GalaxyHost) {}
  private of(galaxy: GalaxyAt, store = this.host.changes) { return this.known.get(store.key + '\0' + galaxyAddrKey(galaxy)); }

  seeded(galaxy: GalaxyAt = this.host.galaxyAt()): Params | undefined { return this.of(galaxy)?.seeded; }
  remember(galaxy: GalaxyAt, seeded: Params): void {
    const key = this.host.changes.key + '\0' + galaxyAddrKey(galaxy), was = this.known.get(key);
    this.known.set(key, { seeded: structuredClone(seeded), laid: was?.laid ?? new Set() });
  }
  given(): void { this.remember(this.host.galaxyAt(), this.host.params); this.lay(); }

  lay(params: Params = this.host.params, galaxy: GalaxyAt = this.host.galaxyAt()): boolean {
    const known = this.of(galaxy);
    if (!known) return false;
    const edits = this.host.changes.galaxyEdits(galaxy) ?? {};
    for (const k of Object.keys(edits)) known.laid.add(k);
    let moved = false;
    for (const k of [...known.laid].sort((a, b) => Number(a === LIGHT) - Number(b === LIGHT))) {
      const to: unknown = Object.hasOwn(edits, k) ? edits[k] : Reflect.get(known.seeded, k);
      if (Reflect.get(params, k) === to) continue;
      holdingMass(params, k, known.seeded.intrinsicLum1e6LsunR, () => { if (to === undefined) Reflect.deleteProperty(params, k); else Reflect.set(params, k, to); });
      moved = true;
    }
    return moved;
  }

  change(work: () => void, drag = false, follows: readonly string[] = []): void {
    const galaxy = this.host.galaxyAt(), before: Params = { ...this.host.params };
    work();
    const known = this.of(galaxy), after = this.host.params;
    if (galaxyAddrKey(this.host.galaxyAt()) !== galaxyAddrKey(galaxy)) return;
    const store = this.host.changes, seeded = known?.seeded ?? before;
    if (!known) this.remember(galaxy, before);
    store.transaction(() => {
      for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const v: unknown = Reflect.get(after, k), was: unknown = Reflect.get(seeded, k);
        if (Reflect.get(before, k) === v || NOT_CHANGES.has(k) || follows.includes(k)) continue;
        const had = store.galaxyEdits(galaxy)?.[k] !== undefined;
        if (v === undefined) store.unset({ galaxy }, k); else if (plain(v)) store.set({ galaxy }, k, v, plain(was) ? was : undefined);
        if (had || store.galaxyEdits(galaxy)?.[k] !== undefined) this.of(galaxy)!.laid.add(k);
      }
    }, drag);
  }
}
