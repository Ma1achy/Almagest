export interface Bands {
  channels: [um: number, weight: number][][]; z: number;

  widths?: readonly (number | null)[];
}

export const onLine = (b: Bands, c: number, um: number, most: number) => {
  const width = b.widths?.[c];
  return width != null && width <= most && b.channels[c]!.some(([at]) => Math.abs(Math.log(at / (um * (1 + b.z)))) <= width / 2);
};
