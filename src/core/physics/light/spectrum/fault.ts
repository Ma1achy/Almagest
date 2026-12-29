export type LightFault =
  | {
      readonly kind: 'unattributed-power';
      readonly address: string;
      readonly bandId: string;
      readonly totalWatts: number;
      readonly partsWatts: number;
    }
  | {
      readonly kind: 'band-out-of-domain';
      readonly nuLoHz: number;
      readonly nuHiHz: number;
      readonly minHz: number;
      readonly maxHz: number;
      readonly why: string;
    }
  | {
      readonly kind: 'bad-band-range';
      readonly what: string;
      readonly lo: number;
      readonly hi: number;
    }
  | {
      readonly kind: 'invalid-address';
      readonly address: string;
      readonly why: string;
    }
  | {
      readonly kind: 'unknown-target';
      readonly address: string;
      readonly missing: string;
    }
  | {
      readonly kind: 'unphysical-parameter';
      readonly parameter: string;
      readonly value: number;
      readonly expected: string;
    }
  | {
      readonly kind: 'energy-unbalanced';
      readonly address: string;
      readonly wattsIn: number;
      readonly wattsOut: number;
    }
  | {
      readonly kind: 'silent-dark';
      readonly address: string;
      readonly bandId: string;
    }
  | {
      readonly kind: 'broken-partition';
      readonly address: string;
      readonly bandId: string;
      readonly sum: number;
    };
