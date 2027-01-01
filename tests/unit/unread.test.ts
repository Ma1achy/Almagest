import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { programOf } from '../../tools/checks/code/switches.mjs';
import { against, unreadFields, writeUnread, type RecordRoot, type UnreadFinding } from '../../tools/checks/unread/index.mjs';

function checkProject(files: Record<string, string>, roots: readonly RecordRoot[] = [{ file: 'src/record.ts', name: 'World' }]): UnreadFinding[] {
  const root = mkdtempSync(join(tmpdir(), 'unread-'));
  try {
    writeFileSync(join(root, 'tsconfig.json'), JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        lib: ['ES2022', 'DOM'],
        strict: true,
        noEmit: true,
        types: [],
      },
    }));
    for (const [rel, text] of Object.entries(files)) {
      const full = join(root, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, text);
    }
    return unreadFields(programOf(root), root, { entries: ['src/app/main.ts'], roots });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('unread record field check on synthetic projects', () => {
  it('distinguishes read, write-only, dead-code, passed-whole, namesake, destructured, mapped, and spread fields', () => {
    const found = checkProject({
      'src/record.ts': `
        export interface Inner { used: number; forgotten: number }
        export interface Hidden { a: number; b: number }
        export interface Other { jet: number }
        export interface World {
          directRead: number;
          onlyWritten: number;
          deadFileRead: number;
          deadFunctionRead: number;
          passedWhole: number;
          jet: number;
          destructured: number;
          paramDestructured: number;
          assignDestructured: number;
          omittedByUnderscore: number;
          viaSpread: number;
          unreadInSpread: number;
          viaPick: number;
          viaOmit: number;
          unreadInOmit: number;
          viaStructural: number;
          inner: Inner;
          hidden?: Hidden;
        }
      `,
      'src/dead-file.ts': `
        import type { World } from './record';
        export function neverImported(w: World) { return w.deadFileRead; }
      `,
      'src/helpers.ts': `
        import type { World, Other } from './record';
        type Picked = Pick<World, 'viaPick'>;
        type Omitted = Omit<World, 'onlyWritten'>;
        interface Like { viaStructural: number }

        export function passWhole(w: World): World {
          JSON.stringify(w);
          return w;
        }
        export function writeOnly(w: World) {
          w.onlyWritten = 42;
        }
        export function readOther(o: Other) {
          return o.jet;
        }
        export function readParam({ paramDestructured }: World) {
          return paramDestructured;
        }
        export function readPicked(p: Picked) {
          return p.viaPick;
        }
        export function readOmitted(o: Omitted) {
          return o.viaOmit;
        }
        export function readLike(l: Like) {
          return l.viaStructural;
        }
        export function neverCalled(w: World) {
          return w.deadFunctionRead;
        }
      `,
      'src/app/main.ts': `
        import type { World, Other } from '../record';
        import { passWhole, writeOnly, readOther, readParam, readPicked, readOmitted, readLike } from '../helpers';

        export function run(w: World, other: Other) {
          const kept = passWhole(w);
          writeOnly(kept);
          const otherJet = readOther(other);
          const a = kept.directRead;
          const { destructured, omittedByUnderscore: _, ...rest } = kept;
          const spread = { ...rest, extra: 1 };
          const b = spread.viaSpread;
          const c = readParam(kept);
          let d = 0;
          ({ assignDestructured: d } = kept);
          const e = readPicked(kept);
          const f = readOmitted(kept);
          const g = readLike(kept);
          const h = kept.inner.used;
          return otherJet + a + destructured + b + c + d + e + f + g + h;
        }
        run(null as unknown as World, { jet: 1 });
      `,
    });

    expect(found).toEqual([
      { key: 'World.deadFileRead', status: 'unread' },
      { key: 'World.deadFunctionRead', status: 'unread' },
      { key: 'World.hidden', status: 'unread' },
      { key: 'World.inner.forgotten', status: 'unread' },
      { key: 'World.jet', status: 'unread' },
      { key: 'World.omittedByUnderscore', status: 'unread' },
      { key: 'World.onlyWritten', status: 'unread' },
      { key: 'World.passedWhole', status: 'unread' },
      { key: 'World.unreadInOmit', status: 'unread' },
      { key: 'World.unreadInSpread', status: 'unread' },
    ]);
  });

  it('separates debug-only reads from page reads and follows launched workers but not unlaunched ones', () => {
    const found = checkProject({
      'src/record.ts': `
        export interface World {
          inPage: number;
          inWorker: number;
          inIdleWorker: number;
          inDevFile: number;
          inDebugFile: number;
          inBoth: number;
        }
      `,
      'src/work.worker.ts': `
        import type { World } from './record';
        self.onmessage = (e: MessageEvent<World>) => {
          postMessage(e.data.inWorker);
        };
      `,
      'src/idle.worker.ts': `
        import type { World } from './record';
        self.onmessage = (e: MessageEvent<World>) => {
          postMessage(e.data.inIdleWorker);
        };
      `,
      'src/panel.dev.ts': `
        import type { World } from './record';
        export function inspect(w: World) {
          return w.inDevFile + w.inBoth;
        }
      `,
      'src/debug.ts': `
        import type { World } from './record';
        export function overlay(w: World) {
          return w.inDebugFile;
        }
      `,
      'src/app/main.ts': `
        import type { World } from '../record';
        import { overlay } from '../debug';
        new Worker(new URL('../work.worker.ts', import.meta.url));
        const world = {} as World;
        console.log(world.inPage, world.inBoth, overlay(world));
        void import('../panel.dev').then(({ inspect }) => inspect(world));
      `,
    });

    expect(found).toEqual([
      { key: 'World.inDebugFile', status: 'debug-only', debugAt: ['src/debug.ts:4'] },
      { key: 'World.inDevFile', status: 'debug-only', debugAt: ['src/panel.dev.ts:4'] },
      { key: 'World.inIdleWorker', status: 'unread' },
    ]);
  });

  it('tracks spreads through contextual return types without marking unread siblings', () => {
    const found = checkProject({
      'src/record.ts': `
        export interface Shell { years: number; speed: number; unused: number }
        export interface Body { id: string; shell?: Shell }
        export interface ShellLook { years: number; speed: number; unused: number; power: number }
        export interface Sphere { id: string; shell?: ShellLook }
      `,
      'src/draw.ts': `
        import type { Sphere } from './record';
        export function draw(spheres: Sphere[]) {
          return spheres.reduce((sum, s) => sum + s.id.length + (s.shell ? s.shell.years * s.shell.speed + s.shell.power : 0), 0);
        }
      `,
      'src/app/main.ts': `
        import type { Body, Sphere } from '../record';
        import { draw } from '../draw';
        function make(bodies: Body[]): Sphere[] {
          const spheres: Sphere[] = bodies.map(b => {
            if (b.id === 'plain') return { id: b.id };
            return { id: b.id, ...(b.shell ? { shell: { ...b.shell, power: 1 } } : {}) };
          });
          return spheres;
        }
        const run = { draw };
        run.draw(make([]));
      `,
    }, [
      { file: 'src/record.ts', name: 'Body' },
      { file: 'src/record.ts', name: 'Sphere' },
    ]);

    expect(found).toEqual([
      { key: 'Body.shell.unused', status: 'unread' },
      { key: 'Sphere.shell.unused', status: 'unread' },
    ]);
  });

  it('catches unread primitive branches of mixed unions and reads behind always-nullish parameters', () => {
    const found = checkProject({
      'src/record.ts': `
        export interface Disc { radius: number; blur?: number }
        export interface Flow { speed: number }
        export interface World {
          disc: Disc | 'boiled' | 'belt';
          handled: Disc | 'plume';
        }
      `,
      'src/draw.ts': `
        import type { Disc, Flow } from './record';
        export function pack(d: Disc, flow: Flow | null) {
          return [d.radius, ...(flow ? [d.blur ?? 0, flow.speed] : [0, 0])];
        }
      `,
      'src/app/main.ts': `
        import type { World } from '../record';
        import { pack } from '../draw';
        function render(w: World) {
          if (typeof w.disc !== 'string') {
            pack(w.disc, null);
          }
          if (typeof w.handled === 'string') {
            console.log(w.handled);
          } else {
            console.log(w.handled.radius);
          }
        }
        render({} as World);
      `,
    });

    expect(found).toEqual([
      { key: 'World.disc as text', status: 'unread' },
      { key: 'World.disc.blur', status: 'unread' },
    ]);
  });

  it('enforces the shrinking baseline list and requires a purpose for each entry', () => {
    const a = { key: 'Sphere.a', status: 'unread' as const, for: 'tilt of the inner ring' };
    const b = { key: 'Sphere.b', status: 'debug-only' as const, for: 'planet magnetic dipole' };
    expect(against([a, b], [{ key: 'Sphere.a', status: 'unread' }, { key: 'Sphere.b', status: 'debug-only' }])).toEqual({
      fresh: [], mended: [], changed: [], errors: [],
    });
    expect(against([a], [{ key: 'Sphere.a', status: 'unread' }, { key: 'Sphere.c', status: 'unread' }]).fresh).toEqual([
      { key: 'Sphere.c', status: 'unread' },
    ]);
    expect(against([a, b], [{ key: 'Sphere.a', status: 'unread' }]).mended).toEqual([b]);
    expect(against([a], [{ key: 'Sphere.a', status: 'debug-only' }]).changed).toEqual([
      { key: 'Sphere.a', was: 'unread', now: 'debug-only' },
    ]);
    expect(against([{ key: 'Sphere.a', status: 'unread', for: '' }], []).errors).toHaveLength(1);
    expect(JSON.parse(writeUnread([b, a]))).toEqual([a, b]);
  });

  it('keeps tools/checks/unread/unread.json sorted, annotated, and canonical', () => {
    const raw = readFileSync('tools/checks/unread/unread.json', 'utf8');
    const list = JSON.parse(raw) as { key: string; status: 'unread' | 'debug-only'; for: string }[];
    expect(list.length).toBeGreaterThan(0);
    expect(against(list, list)).toEqual({ fresh: [], mended: [], changed: [], errors: [] });
    expect(writeUnread(list)).toBe(raw);
  });
});
