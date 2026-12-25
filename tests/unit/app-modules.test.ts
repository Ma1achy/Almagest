import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const src = resolve(__dirname, '../../src');
const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.ts$/.test(f) && !/\.d\.ts$/.test(f)).map((f) => join(src, f));

/** What a file imports when it is loaded: no types, no import(). */
function loads(file: string): string[] {
  const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  const out: string[] = [];
  for (const m of text.matchAll(/^\s*(?:import|export)\s+(?!type\b)([^;'"]*?\bfrom\s*)?['"](\.[^'"?]+)['"]/gm)) {
    // `import { type A, type B } from` loads nothing.
    const names = /\{([^}]*)\}/.exec(m[1] ?? '')?.[1];
    if (names !== undefined && !/^\s*[\w$]+\s*,/.test(m[1]!) && names.split(',').filter((x) => x.trim()).every((x) => /^\s*type\s/.test(x)) && names.trim()) continue;
    const to = resolve(dirname(file), m[2]!), found = [to, `${to}.ts`, join(to, 'index.ts')].find((p) => existsSync(p) && statSync(p).isFile());
    if (found?.endsWith('.ts')) out.push(found);
  }
  return out;
}

/** Groups of files that load each other in a ring (Tarjan). */
function circles(): string[][] {
  const graph = new Map(files.map((f) => [f, loads(f)])), index = new Map<string, number>(), low = new Map<string, number>(), stack: string[] = [], on = new Set<string>(), out: string[][] = [];
  const visit = (f: string): void => {
    index.set(f, index.size); low.set(f, index.get(f)!); stack.push(f); on.add(f);
    for (const g of graph.get(f) ?? []) {
      if (!index.has(g)) { visit(g); low.set(f, Math.min(low.get(f)!, low.get(g)!)); } else if (on.has(g)) low.set(f, Math.min(low.get(f)!, index.get(g)!));
    }
    if (low.get(f) !== index.get(f)) return;
    const ring: string[] = [];
    let g: string;
    do { g = stack.pop()!; on.delete(g); ring.push(relative(src, g)); } while (g !== f);
    if (ring.length > 1) out.push(ring.sort());
  };
  for (const f of files) if (!index.has(f)) visit(f);
  return out.sort((a, b) => a[0]!.localeCompare(b[0]!));
}

describe('the app\'s modules', () => {
  // Rings that were there before this test. None may be added, and none may grow: a ring breaks the start-up when one of its files reads
  // another's constant while loading, which the type check does not see. Take an entry out when its ring is gone.
  const KNOWN = [
    ['photometric/physics/dust/field.ts', 'photometric/physics/dust/gamer.ts'],
    // The accepted look's gas field stands beside today's and needs the same arms.
    ['photometric/generator/accepted/gas-field.ts', 'photometric/physics/gas/feathers.ts', 'photometric/physics/gas/gas-field.ts', 'photometric/subsystems/galaxy-field.ts'],
  ];
  it('load each other in no new ring', () => {
    expect(circles().filter((ring) => !KNOWN.some((k) => ring.every((f) => k.includes(f))))).toEqual([]);
  });

  afterEach(() => { vi.unstubAllGlobals(); });
  // Each by itself: whichever file a page or a worker starts with, its imports must stand.
  it('load from the renderer\'s and every worker\'s entry', async () => {
    const workers = files.filter((f) => /worker\.ts$/.test(f));
    expect(workers.length).toBeGreaterThan(0);
    vi.stubGlobal('self', { postMessage() {}, addEventListener() {}, location: { href: 'http://localhost/' } });
    for (const f of [...workers, join(src, 'session/renderer-session.ts')]) {
      vi.resetModules();
      await expect(import(f), relative(src, f)).resolves.toBeDefined();
    }
  }, 120000);
});
