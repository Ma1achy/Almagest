/** Vite plugin for a build that captures are made from: the dust march is handed over to paced.js, from the first frame on, and is whole without it.
 * In the page, paced.weight says how much finer than the app's own the steps of what is drawn next are. */
export const handMarch = () => ({ name: 'hand-march', enforce: 'pre', transform(code, id) {
  if (!id.split('?')[0].endsWith('/photometric/dust-volume.ts')) return
  const name = /export class (\w+)[^{]*\{/.exec(code)?.[1]; if (!name || !/\bksMarch\(/.test(code)) throw Error('hand-march: no ksMarch here')
  return { map: null, code: code + `
{ const C: any = ${name}, whole = C.prototype.ksMarch, keys = new WeakMap();
  C.prototype.ksMarch = function (p: any, bg: any, y0: number, rows: number, width: number, ...more: any[]) {
    const paced = (globalThis as any).paced; if (!paced?.on) return whole.call(this, p, bg, y0, rows, width, ...more);
    // Every march has times of its own: by what it writes, its kernels and its width. The page tables are those of now.
    let kinds = keys.get(bg); if (!kinds) keys.set(bg, kinds = new Map());
    const kind = Object.keys(more[0] ?? {}).join() + ':' + width; let key = kinds.get(kind); if (!key) kinds.set(kind, key = {});
    const vt = this.vt.bindGroup();
    paced.march(p, key, paced.weight ?? 1, y0, rows, (pass: any, y: number, n: number) => {
      const own = Object.hasOwn(this.vt, 'bindGroup') ? this.vt.bindGroup : null; this.vt.bindGroup = () => vt;
      try { whole.call(this, pass, bg, y, n, width, ...more); } finally { if (own) this.vt.bindGroup = own; else delete this.vt.bindGroup; }
    });
  }; }
` }
} })
