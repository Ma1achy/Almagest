export function tileUniformWords(
  size: number,
  { width, height, tilePx }: { readonly width: number; readonly height: number; readonly tilePx: number },
  firstTile: number,
  tileBatch: number,
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(size);
  words.set([width, height, tilePx, firstTile, tileBatch]);
  return words;
}
