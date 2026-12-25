/** Vite plugin for a build that captures are made from: every march is handed over to paced.js, from the first frame on, and is whole without it.
 * In the page, paced.weight says how much finer than the app's own the steps of what is drawn next are. */
const DUST = name => `
{ const C: any = ${name}, keys = new WeakMap();
  for (const method of ['ksMarch', 'mainMarch']) { const whole = C.prototype[method]; if (!whole) continue;
    C.prototype[method] = function (p: any, bg: any, y0: number, rows: number, width: number, ...more: any[]) {
      const paced = (globalThis as any).paced; if (!paced?.on) return whole.call(this, p, bg, y0, rows, width, ...more);
      // Every march has times of its own: by what it writes, its kernels and its width. The page tables are those of now.
      let kinds = keys.get(bg); if (!kinds) keys.set(bg, kinds = new Map());
      const kind = method + ':' + Object.keys(more[0] ?? {}).join() + ':' + width; let key = kinds.get(kind); if (!key) kinds.set(kind, key = {});
      const vt = this.vt.bindGroup();
      paced.march(p, key, paced.weight ?? 1, y0, rows, (pass: any, y: number, n: number) => {
        const own = Object.hasOwn(this.vt, 'bindGroup') ? this.vt.bindGroup : null; this.vt.bindGroup = () => vt;
        try { whole.call(this, pass, bg, y, n, width, ...more); } finally { if (own) this.vt.bindGroup = own; else delete this.vt.bindGroup; }
      });
    }; } }
`
const PAGES = name => `
{ const C: any = ${name}, whole = C.prototype.marchRows, keys = new WeakMap();
  C.prototype.marchRows = function (p: any, pipe: any, y0: number, rows: number, width: number, draw: any) {
    const paced = (globalThis as any).paced; if (!paced?.on) return whole.call(this, p, pipe, y0, rows, width, draw);
    let kinds = keys.get(pipe); if (!kinds) keys.set(pipe, kinds = new Map()); let key = kinds.get(width); if (!key) kinds.set(width, key = {});
    paced.march(p, key, paced.weight ?? 1, y0, rows, draw);
  }; }
`
const FILES = [['/photometric/dust-volume.ts', ['ksMarch', 'mainMarch'], DUST], ['/photometric/volume/closure.ts', ['marchRows'], PAGES], ['/photometric/volume/far-sky.ts', ['marchRows'], PAGES]]
export const handMarch = () => ({ name: 'hand-march', enforce: 'pre', transform(code, id) {
  const [f, methods, add] = FILES.find(([f]) => id.split('?')[0].endsWith(f)) ?? []; if (!add) return
  // An older build may have fewer of these. A march that is not handed over is never drawn whole: paced.js ends the job (its `marches`).
  const absent = methods.filter(m => !new RegExp(`\\b${m}\\(`).test(code)); if (absent.length) console.log(`hand-march: no ${absent.join(', ')} in ${f}, so not handed over`)
  if (absent.includes(methods[0])) return
  const at = code.search(new RegExp(`(private )?${methods[0]}\\(\\w+: GPUComputePassEncoder`)), name = [...code.slice(0, at).matchAll(/export class (\w+)[^{]*\{/g)].at(-1)?.[1]; if (!name) throw Error('hand-march: no class around ' + methods[0])
  return { map: null, code: code + add(name) }
} })
