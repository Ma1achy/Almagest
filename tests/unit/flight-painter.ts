import { SCREEN, Shape, type FlatScene } from '../../src/engine/flat-scene';
import type { FlatRows } from '../../src/engine/flat-rows';
import { type FlatView, NEAR_M } from '../../src/engine/flat-view';
import { png } from '../../tools/observe/png';

const pinDepth = .5 / NEAR_M;

export function paintFlight(filename: string | undefined, scene: FlatScene, view: FlatView, web: Uint32Array<ArrayBuffer>[], count: number) {
  const v = view.rows.floats, w = Math.round(2 / v[3]!), h = Math.round(-2 / v[7]!);
  const rgb = new Uint8Array(w * h * 3), depths = new Float64Array(w * h);
  const put = (x: number, y: number, depth: number, ink: number) => {
    const i = Math.floor(x), j = Math.floor(y), k = i + w * j;
    if (i < 0 || j < 0 || i >= w || j >= h || depth < depths[k]!) return;
    depths[k] = depth;
    for (let c = 0; c < 3; c++) rgb[3*k+c] = ink >> (8*c) & 255;
  };
  function point(r: Pick<FlatRows, 'words' | 'floats'>, i: number) {
    const f = r.floats, id = r.words[i+7]!, a = id * 20;
    if (id === SCREEN) return { x: f[i]!, y: f[i+1]!, depth: Infinity };
    const d = (k: number) => f[i+k]! - v[a+k]! + (f[i+k+4]! - v[a+k+4]!);
    const dot = (o: number) => d(0)*v[a+o]! + d(1)*v[a+o+1]! + d(2)*v[a+o+2]!;
    const z = v[a+19]! - dot(16);
    if (z <= 0) return;
    return { x: w/2 + dot(8)*v[a+11]!/z, y: h/2 + dot(12)*v[a+11]!/z, depth: 1/(z*v[a+15]!) };
  }
  for (const r of [scene.patches, scene.lines]) {
    const line = r === scene.lines;
    for (let i = 0; i < r.count*8; i += line ? 16 : 24) {
      const a = point(r,i), b = point(r,i+8), ink = r.words[i+3]!;
      if (!a || !b) continue;
      if (line) {
        const n = Math.min(4*w, Math.max(1, Math.ceil(Math.hypot(a.x-b.x, a.y-b.y))));
        for (let j = 0; j <= n; j++) {
          const t = j/n;
          put(a.x+(b.x-a.x)*t, a.y+(b.y-a.y)*t, a.depth*(1-t)+b.depth*t, ink);
        }
        continue;
      }
      const c = point(r,i+16);
      if (!c) continue;
      const area = (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
      if (!area) continue;
      for (let y = Math.max(0, Math.floor(Math.min(a.y,b.y,c.y))); y < Math.min(h, Math.max(a.y,b.y,c.y)); y++)
        for (let x = Math.max(0, Math.floor(Math.min(a.x,b.x,c.x))); x < Math.min(w, Math.max(a.x,b.x,c.x)); x++) {
          const dx = x+.5-a.x, dy = y+.5-a.y;
          const s = (dx*(c.y-a.y)-dy*(c.x-a.x))/area, t = (dy*(b.x-a.x)-dx*(b.y-a.y))/area;
          if (s >= 0 && t >= 0 && s+t <= 1)
            put(x,y,a.depth === Infinity ? Infinity : (1-s-t)*a.depth + s*b.depth + t*c.depth,ink);
        }
    }
  }
  function marks(words: Uint32Array<ArrayBuffer>, n: number) {
    const floats = new Float32Array(words.buffer, words.byteOffset, words.length);
    for (let i = 0; i < n*12; i += 12) {
      const p = point({ words, floats },i);
      if (!p) continue;
      const r = Math.max(floats[i+8]!, floats[i+9]!, floats[i+11]!*v[11]!*p.depth)/2;
      for (let y = Math.max(0,Math.ceil(p.y-r-.5)); y < Math.min(h,p.y+r-.5); y++)
        for (let x = Math.max(0,Math.ceil(p.x-r-.5)); x < Math.min(w,p.x+r-.5); x++) {
          const dx = x+.5-p.x, dy = y+.5-p.y;
          const shape = words[i+10];
          if (shape === Shape.disc && dx*dx+dy*dy > r*r ||
            (shape === Shape.diamond || shape === Shape.pin) && Math.abs(dx)+Math.abs(dy)>r) continue;
          put(x,y,shape === Shape.pin ? pinDepth : p.depth,words[i+3]!);
        }
    }
  }
  for (const words of web) {
    const n = Math.min(count, words.length/12);
    marks(words,n);
    count -= n;
  }
  marks(scene.marks.words,scene.marks.count);
  const { words, floats, count: letters } = scene.letters;
  for (let i = 0; i < letters*16; i += 16) {
    const dot = floats[i+10]!, size = words[i+11]!;
    for (let y = 0; y < size >> 8; y++) for (let x = 0; x < (size & 255); x++) {
      if (!(words[i+12+(y>>2)]! & 1 << ((y&3)*8+x))) continue;
      for (let b = 0; b < dot; b++) for (let a = 0; a < dot; a++)
        put(floats[i+8]!+x*dot+a, floats[i+9]!+y*dot+b, Infinity, words[i+3]!);
    }
  }
  if (filename) png(filename,w,h,rgb);
  return {
    pixels: depths.reduce((n, d) => n + Number(d > 0 && d < Infinity), 0),
    pins: depths.reduce((n, d) => n + Number(d === pinDepth), 0),
  };
}
