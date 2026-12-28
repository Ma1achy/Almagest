import { heldFile, loadMakerFile, type WasmCore } from '../../../core/loading/wasm';

// source: cloud/ground-close door
export const OTHERS = {
  titan: 4000, europa: 4000, io: 9000, 'river-bed': 300, shingle: 500, pavement: 3000,
  clay: 900, salt: 6000, karst: 700, honeycomb: 400, columns: 3000, tor: 900, glacier: 900,
  snow: 1200, obsidian: 320, slate: 280, cinder: 120, 'scree-middle': 260,
  'kinds-a': 40, 'kinds-b': 40, minerals: 10, 'lava cinder': 120,
} as const;
export type Other = keyof typeof OTHERS;

// source: cloud/rivers-lakes, makers/land/local-ground/rivers/src/door.rs (extent, m)
export const RIVERS = {
  'river gravel': 700, 'river torrent': 700, 'river lowland': 700, 'river flood': 700,
  'river braided': 5000, 'river peat': 700, 'river dry': 700, 'river frozen': 700,
  'lake trough': 6000, 'lake tarn': 6000, 'lake salt': 9000, 'lake crater': 5000,
  'lake pond': 700, 'lake bog': 700, 'falls plunge': 700, 'falls curtain': 700,
  'falls cascade': 700, 'falls stepped': 700, 'river titan': 3000, 'river mars': 700,
  'river hot': 700, 'river canyon': 5000, 'river marsh': 1500, 'river delta': 900000,
  'river planet': 900000, 'river planet low': 900000, 'river planet hand': 900000,
  'river planet drone': 900000, 'river planet plane': 900000,
  'river planet high': 900000, 'river planet orbit': 900000,
} as const;
export type River = keyof typeof RIVERS;

export interface Core {
  memory: WebAssembly.Memory;
  at(): number;
  size(): number;
  room(n: number): number;
  about(maker: number): number | void;
  base(maker: number, n: number): number | void;
  ground(maker: number, n: number, sample: number): number | void;
  land?(bytes: number): number;
  bank?(maker: number, n: number): number | void;
  level?(maker: number, n: number): number | void;
  bed?(maker: number, n: number, sample: number): number | void;
  water?(maker: number): number | void;
  flow?(maker: number): number | void;
  wide?(maker: number, n: number, sideM: number): number | void;
  waves?(maker: number): number | void;
  lace?(): number | void;
  beaten?(maker: number): number | void;
  fall?(maker: number, n: number, seconds: number): number | void;
  look?(maker: number, n: number, sample: number, seconds: number, care: number): number | void;
  net?(maker: number, n: number, x: number, y: number, step: number, seconds: number): number | void;
  hand?(maker: number): number | void;
  pieces(maker: number, l: number, x0: number, y0: number, x1: number, y1: number): number | void;
  skin(maker: number, shape: number, n: number, across: number): number | void;
  cast?(maker: number, shape: number, cells: number): number | void;
  things?(): number | void;
  bunches?(what: number, shape: number, size: number): number | void;
  made?(what: number, number: number, level: number): number | void;
  walls?(maker?: number): number | void;
  wall?(...numbers: number[]): number | void;
  tufts?(x0: number, y0: number, x1: number, y1: number, thin: number): number | void;
}

// source: cloud/rivers-lakes course.ts via makers/land/local-ground/rivers/src/planet.rs
const RIVER_LAND = heldFile('planet river', () => new URL('./rivers/planet.bin', import.meta.url));

export function withLand(core: WasmCore<Core>): WasmCore<Core> {
  const fed = new WeakSet<Core>();
  const feed = (c: Core): Core => {
    if (!fed.has(c)) {
      const b = new Uint8Array(RIVER_LAND.loaded());
      const at = c.room(Math.ceil(b.length / 4));
      new Uint8Array(c.memory.buffer, at, b.length).set(b);
      loadMakerFile('planet river', b.length, c.land!(b.length));
      fed.add(c);
    }
    return c;
  };
  return {
    version: core.version,
    drop: core.drop,
    own: () => feed(core.own()),
    here: on => {
      const a = core.here(on);
      const b = RIVER_LAND.here(on);
      return a && b;
    },
    soon: async () => {
      const [program, land] = await Promise.all([core.soon(), RIVER_LAND.soon()]);
      return program.ok ? land : program;
    },
    ask: f => core.ask(c => f(feed(c))),
  };
}
