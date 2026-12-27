export type WhiteTorch = { lumens: number; degrees: number; kelvin: number };
export type Torch = WhiteTorch | { watts: number; um: number; degrees: number };
