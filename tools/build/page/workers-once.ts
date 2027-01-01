import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import type { Plugin, Rollup } from 'vite';

type Tree = { type?: string; [key: string]: unknown };
function* workersIn(tree: unknown): Generator<string> {
  if (Array.isArray(tree)) { for (const x of tree) yield* workersIn(x); return; }
  if (!tree || typeof tree !== 'object') return;
  const node = tree as Tree, name = (x: unknown) => (x as Tree | undefined)?.name;
  if (node.type === 'NewExpression' && name(node.callee) === 'Worker') {
    const [url] = node.arguments as Tree[];
    const [path] = url?.type === 'NewExpression' && name(url.callee) === 'URL' ? url.arguments as Tree[] : [];
    if (typeof path?.value === 'string' && path.value.startsWith('.')) yield path.value;
  }
  for (const x of Object.values(node)) yield* workersIn(x);
}

const TYPES = /\b(?:import|export)\s+type\s[^;'"]*?\sfrom\s+'[^']+'/g, ASKED = /\b(?:from|import)\s*\(?\s*'(\.[^'?]+)'/g, STARTED = /\bnew Worker\(\s*new URL\('(\.[^']+)'/g;
const fileOf = (path: string) => [path, path + '.ts', path + '/index.ts'].find(name => /\.\w+$/.test(name) && existsSync(name));

// source: OURS, a bundler holds all modules of a bundle until it is written, and a worker that is met on the way is bundled beside all that wait for it: page, address and crew together took more than 6 GB. So the workers are made before the page, each after those that it starts itself
export function innermostFirst(entries: readonly string[]): string[] {
  const texts = new Map<string, { asks: string[]; starts: string[] }>(), order: string[] = [], seen = new Set<string>();
  const read = (file: string) => {
    let had = texts.get(file);
    if (!had) {
      const text = readFileSync(file, 'utf8').replace(TYPES, ''), all = (pattern: RegExp) => [...text.matchAll(pattern)].flatMap(([, path]) => fileOf(resolve(dirname(file), path!)) ?? []);
      texts.set(file, had = { asks: all(ASKED).filter(name => name.endsWith('.ts') && !name.endsWith('.dev.ts')), starts: all(STARTED) });
    }
    return had;
  };
  const visit = (from: readonly string[]) => {
    const reached = new Set(from);
    for (const file of reached) for (const next of read(file).asks) reached.add(next);
    for (const file of reached) for (const worker of read(file).starts) if (!seen.has(worker)) {
      seen.add(worker);
      visit([worker]);
      order.push(worker);
    }
  };
  visit(entries);
  return order;
}
const scriptsIn = (html: string) => [...readFileSync(html, 'utf8').matchAll(/<script type="module" src="([^"]+)"/g)].map(([, path]) => resolve(dirname(html), path!.replace(/^\//, './')));

export function workersOnce(root: string) {
  const made = new Map<string, Promise<void>>(), waits = new Map<string, Set<string>>();
  let line: Promise<void> = Promise.resolve();
  const chain = (from: string, to: string, seen = new Set<string>()): string[] | undefined => {
    if (from === to) return [from];
    if (seen.has(from)) return;
    seen.add(from);
    for (const next of waits.get(from) ?? []) { const rest = chain(next, to, seen); if (rest) return [from, ...rest]; }
  };
  const bundled = (context: Pick<Rollup.PluginContext, 'load'>, file: string) => {
    let had = made.get(file);
    if (!had) made.set(file, had = context.load({ id: file + '?once' }).then(() => {   }));
    return had;
  };
  return (): Plugin => {
    let own = 'page';
    return {
      name: 'workers-once', apply: 'build',
      options({ input }) { if (typeof input === 'string' && !input.endsWith('.html')) own = input; },
      buildStart: { order: 'post', sequential: true, async handler({ input }) {
        if (own !== 'page') return;
        const pages = [input].flatMap(named => typeof named === 'string' ? named : Object.values(named)).filter(name => name.endsWith('.html'));
        for (const file of innermostFirst(pages.flatMap(scriptsIn))) await bundled(this, file);
      } },
      load(id) {
        if (!id.endsWith('?once')) return;
        const file = id.slice(0, -5);
        return `new Worker(new URL('./${file.slice(dirname(file).length + 1)}', import.meta.url), { type: 'module' });`;
      },
      async transform(code, id) {
        if (id.endsWith('?once') || !code.includes('new Worker')) return;
        for (const path of workersIn(this.parse(code))) {
          const file = resolve(dirname(id), path);
          if (file === own) continue;
          const round = chain(file, own);
          if (round) throw Error('Workers that start each other cannot be bundled: ' + [own, ...round].map(f => relative(root, f)).join(' -> '));
          waits.set(own, (waits.get(own) ?? new Set()).add(file));
          const bundle = () => bundled(this, file);
          if (own !== 'page') { await bundle(); continue; }
          const turn = line.then(bundle);
          line = turn.catch(() => {   });
          await turn;
        }
      },
    };
  };
}
