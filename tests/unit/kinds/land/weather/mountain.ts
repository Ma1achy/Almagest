// source: Agnesi bell mountain, analytical lower boundary for a linear wave over an isolated ridge.
export function bellMountain(peakM: number) {
  return Float64Array.from({ length: 32 * 32 }, (_, i) => {
    const along = i % 32 - 16, across = Math.floor(i / 32) - 16;
    return peakM / (1 + along ** 2 + (across / 3) ** 2);
  });
}
