// The interface on a page whose engine draws nothing, in a software browser, for made fingers and pointers (pointer.mjs, fingers.mjs).
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** What a browser page is served: `root` is the folder of the sources, `entry` what starts there. */
export async function madePage(root = '.', entry = 'tests/pointer/page.ts') {
  const { outputFiles } = await build({ absWorkingDir: resolve(root), entryPoints: [entry], bundle: true, write: false, format: 'esm', target: 'es2022', loader: { '.wgsl': 'text' }, external: ['node:*'], define: { __ALMAGEST_BUILD_SOURCE__: '"pointer test"', 'import.meta.env': '{}', 'import.meta.glob': 'noFiles' }, banner: { js: 'const noFiles = () => ({});' }, logLevel: 'error',
    plugins: [{ name: 'raw', setup(b) { b.onResolve({ filter: /\?/ }, a => ({ path: join(a.resolveDir, a.path), namespace: 'raw' })); b.onLoad({ filter: /.*/, namespace: 'raw' }, a => /\?raw$/.test(a.path) ? { contents: readFileSync(a.path.slice(0, -4), 'utf8'), loader: 'text' } : { contents: 'export default ""', loader: 'js' }); b.onResolve({ filter: /^node:/ }, a => ({ path: a.path, namespace: 'node' })); b.onLoad({ filter: /.*/, namespace: 'node' }, () => ({ contents: 'export const deflateSync = x => x;', loader: 'js' })); } }] });
  const meta = /<meta name="viewport"[^>]*>/.exec(readFileSync(join(root, 'index.html'), 'utf8'))?.[0] ?? '';
  const html = `<!doctype html>${meta}<style>${readFileSync(join(root, 'src/style.css'), 'utf8')}</style><main id="viewport-root"><canvas id="galaxy-canvas"></canvas></main><script type="module" src="/page.js"></script>`;
  return async page => {
    const faults = []; page.on('pageerror', e => faults.push(e.stack?.split('\n').slice(0, 4).join(' | ') ?? e.message));
    await page.route('**/*', r => r.fulfill(r.request().url().endsWith('page.js') ? { contentType: 'text/javascript', body: outputFiles[0].text } : { contentType: 'text/html', body: html }));
    await page.goto('http://127.0.0.1:9/'); await page.waitForFunction(() => window.__interface?.digicam.engine && window.eye, null, { timeout: 20000 }).catch(e => { console.log(faults.join('\n')); throw e; });
    return faults;
  };
}
/** Several fingers on the glass, each with a number of its own, as a phone tells of them. */
export async function handOf(page) {
  const cdp = await page.context().newCDPSession(page), down = new Map(), points = () => [...down].map(([id, [x, y]]) => ({ id, x, y }));
  const say = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const self = {
    down: async (id, x, y) => { down.set(id, [x, y]); await say('touchStart', points()); },
    /** All these go to their places together, in `n` parts. */
    move: async (to, n = 8) => { const from = new Map([...down].map(([i, p]) => [i, [...p]])); for (let k = 1; k <= n; k++) { for (const [i, [x, y]] of Object.entries(to)) { const [a, b] = from.get(+i); down.set(+i, [a + (x - a) * k / n, b + (y - b) * k / n]); } await say('touchMove', points()); await page.waitForTimeout(8); } },
    up: async id => { down.delete(id); await say('touchEnd', points()); },
    /** The system takes the glass away: a call, the edge of the screen. */ lost: async () => { down.clear(); await say('touchCancel', []); },
    tap: async (x, y) => { await self.down(9, x, y); await self.up(9); },
  };
  return self;
}
