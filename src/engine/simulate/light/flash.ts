// source: guide number 12 m at ISO 100, candela seconds from GN squared / (0.00585 ISO), xenon flash.
export const FLASH = { candelaS: 12 ** 2 / (0.00585 * 100), kelvin: 5600, hot: 0.75, edge: 1.17, seconds: 1 / 60 } as const;
