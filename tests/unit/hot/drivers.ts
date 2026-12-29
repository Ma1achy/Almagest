/** One entry for every .hot file: what is made once, and then its frame. */
export const DRIVERS: Record<string, () => Promise<(i: number) => void> | ((i: number) => void)> = {};
