import { dirname, relative, resolve } from 'node:path';
import type { Plugin } from 'vite';

type Tree = { type?: string; [key: string]: unknown };
/** The files that this code starts workers from, as `new Worker(new URL('./x.ts', import.meta.url))`. */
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

/**
 * Vite bundles a worker for everyone who names it until the first bundle is done, so that several copies of the largest graphs are open at once.
 * Here the first who names one has it bundled, by a module that does nothing else, and the others wait for that. The page's own workers go one after
 * another, each with those that it starts; a worker's own never stand in that line, so nobody in it waits for one behind.
 */
export function workersOnce(root: string) {
  const made = new Map<string, Promise<void>>(), waits = new Map<string, Set<string>>();
  let line: Promise<void> = Promise.resolve();
  const chain = (from: string, to: string, seen = new Set<string>()): string[] | undefined => {
    if (from === to) return [from];
    if (seen.has(from)) return;
    seen.add(from);
    for (const next of waits.get(from) ?? []) { const rest = chain(next, to, seen); if (rest) return [from, ...rest]; }
  };
  /** One for the page and one for each worker's own bundle. */
  return (): Plugin => {
    let own = 'page';
    return {
      name: 'workers-once', apply: 'build',
      options({ input }) { if (typeof input === 'string') own = input; },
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
          const bundle = () => {
            let had = made.get(file);
            if (!had) made.set(file, had = this.load({ id: file + '?once' }).then(() => { /* What it gives would keep this whole bundle in memory. */ }));
            return had;
          };
          if (own !== 'page') { await bundle(); continue; }
          const turn = line.then(bundle);
          line = turn.catch(() => { /* Whoever asked has it. */ });
          await turn;
        }
      },
    };
  };
}
