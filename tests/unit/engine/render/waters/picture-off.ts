const FAR_M = 1e5, GRAZES = Math.sin(2 * Math.PI / 180), REACH_PX = 40;
// source: OURS, a picture is off at a pixel by the way to the nearest one where the sure march sees that depth; a depth within what one pixel spans there is right, by the nearer neighbour, so that an edge is not taken for a slope
export function offBy(sure: Float32Array, quick: Float32Array, rise: Float32Array, width: number) {
  const height = sure.length / width, far = (m: number) => m > 0 ? m : FAR_M, a = sure.map(far), b = quick.map(far);
  const spans = (i: number) => Math.min(...[i - width, i + width].filter(n => n >= 0 && n < a.length).map(n => Math.abs(a[i]! - a[n]!)));
  const right = a.map((m, i) => Math.max(0.05, 0.01 * Math.min(m, 1e4), spans(i)));
  let wet = 0, off = 0, grazing = 0, grazingOff = 0, lost = 0, through = 0, farOff = 0, worstM = 0, worstPx = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === FAR_M && b[i] === FAR_M) continue;
    wet++;
    const grazes = Math.abs(rise[i]!) < GRAZES;
    if (grazes) grazing++;
    const missM = Math.abs(a[i]! - b[i]!);
    if (a[i] === FAR_M || b[i] === FAR_M) lost++; else worstM = Math.max(worstM, missM);
    if (missM <= right[i]!) continue;
    let px = REACH_PX;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const n = y * width + x, away = Math.hypot(x - i % width, y - Math.floor(i / width));
      if (away < px && Math.abs(a[n]! - b[i]!) <= right[n]!) px = away;
    }
    worstPx = Math.max(worstPx, px);
    if (px > 4) farOff++;
    if (px > 1.5) { off++; if (b[i]! > a[i]!) through++; if (grazes) grazingOff++; }
  }
  return { wet, off, grazing, grazingOff, lost, through, farOff, worstM, worstPx };
}
