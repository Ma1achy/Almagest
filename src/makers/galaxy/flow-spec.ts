export interface FlowSpec {
  piece: string;

  centre: readonly [number, number, number];

  seed: number;

  axis?: readonly [number, number, number];

  lengthPc?: number;

  lumLsun?: number;

  star?: number;

  dust?: number;
}
