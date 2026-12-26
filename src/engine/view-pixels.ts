export function lightPixels(planar: Float32Array, invalid: boolean) {
  const n = planar.length / 3, data = new Uint8ClampedArray(4*n);
  let minStops = Infinity, maxStops = -Infinity, nonFinite = 0, negative = 0;
  for (let i=0; i<n; i++) {
    const r = planar[i]!, g = planar[n+i]!, b = planar[2*n+i]!, peak = Math.max(r,g,b);
    if (!Number.isFinite(r+g+b)) { nonFinite++; data.set([255,0,255,255],4*i); }
    else if (Math.min(r,g,b) < 0) { negative++; data.set([255,255,0,255],4*i); }
    else {
      if (peak > 0) { const stops = Math.log2(peak); minStops = Math.min(minStops,stops); maxStops = Math.max(maxStops,stops); }
      data[4*i+3] = 255;
    }
  }
  if (!invalid) for (let i=0; i<n; i++) {
    const peak = Math.max(planar[i]!,planar[n+i]!,planar[2*n+i]!);
    if (peak > 0 && !data[i*4]) data.fill(255*(1+Math.log2(peak)-minStops)/(1+maxStops-minStops),4*i,4*i+3);
  }
  return {data, numbers:{minStops,maxStops,nonFinite,negative}};
}
