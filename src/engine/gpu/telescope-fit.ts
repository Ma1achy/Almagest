import type { Kernel } from '../camera/observe/psf';

// source: TENT in telescope-split.wgsl applied once on the way down and once on the way up.
// With either source parity, a separation of 2k, 2k-1 or 2k+1 reads three adjacent cells.
const weights = [[3,10,3], [1,6,9], [9,6,1]].map(row => row.map(x => x/32));
const offset = [0,1,-1];

export function fitPositive(kernel: Kernel, coarse: Kernel, core: number[], orbits: readonly (readonly [number,number])[]) {
  const { radius: r, flux } = coarse, side = 2*r+1;
  const count = orbits.map(([a,b]) => !b ? 1 : a === b || !a ? 4 : 8);
  const reach = orbits.at(-1)![1];
  const orbit = new Int32Array((reach+1)**2);
  orbits.forEach(([x,y],i) => orbit[x+(reach+1)*y] = orbit[y+(reach+1)*x] = i);
  const total = kernel.flux.reduce((s,v) => s+v, 0);
  if (!total) return 0;
  const mass = () => core.reduce((s,v,i) => s+v*count[i]!,0) + flux.reduce((s,v) => s+v,0);
  const native = kernel.radius, stride = 2*native+1;
  const direct = orbits.map(([x,y]) => y<=native ? kernel.flux[(native+y)*stride+native+x]! : 0);
  const exact = kernel.flux.every((v,i) => {
    const x = Math.abs(i%stride-native), y = Math.abs(Math.floor(i/stride)-native);
    return v === (x<=reach && y<=reach ? direct[orbit[x+(reach+1)*y]!]! : 0);
  });
  if (exact) {
    direct.forEach((v,i) => core[i] = v);
    flux.fill(0);
    return 0;
  }
  let norm = 0, error = 0;
  for (let pass = 0; pass < 2; pass++) {
    const scale = total / mass();
    for (let i = 0; i < core.length; i++) core[i]! *= scale;
    for (let i = 0; i < flux.length; i++) flux[i]! *= scale;
    for (let y = -1; y <= side; y++) for (let x = -1; x <= side; x++) {
      const l = Math.max(-1,-x), h = Math.min(1,side-1-x);
      const low = Math.max(-1,-y), high = Math.min(1,side-1-y);
      for (let j=0; j<3; j++) for (let i=0; i<3; i++) {
        const sx = 2*(x-r)+offset[i]!, sy = 2*(y-r)+offset[j]!;
        const dx = Math.abs(sx), dy = Math.abs(sy);
        const tap = dx <= reach && dy <= reach ? orbit[dx+(reach+1)*dy]! : -1;
        const wx = weights[i]!, wy = weights[j]!;
        let value = tap>=0 ? core[tap]! : 0;
        for (let b=low;b<=high;b++) for (let a=l;a<=h;a++) {
          value += flux[x+a+(y+b)*side]! * wx[a+1]! * wy[b+1]!;
        }
        if (!pass && value < 0) {
          if (tap>=0) { core[tap]! -= value; continue; }
          let best = 0, index = 0;
          for (let b=low;b<=high;b++) for (let a=l;a<=h;a++) {
            const influence = wx[a+1]! * wy[b+1]!;
            if (influence > best) { best = influence; index = x+a+(y+b)*side; }
          }
          flux[index]! -= value / best;
        }
        if (pass) {
          const want = dx<=native && dy<=native ? kernel.flux[sx+native+(sy+native)*stride]! : 0;
          const frequency = (i===0 ? 2 : 1)*(j===0 ? 2 : 1);
          error += frequency * (want-value)**2;
          norm += frequency * want**2;
        }
      }
    }
  }
  return Math.sqrt(error/norm);
}
