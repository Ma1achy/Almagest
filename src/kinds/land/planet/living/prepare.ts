export const climateSector = () => 0;

// source: Node 22.14 on A2, 554 ms CPU for a private 4 to 8 grid solve on a cold hand.
export const preparation = {
  job: 'rehearse',
  plan: { estimateMs: 554, atRest: true, inPieces: true, readies: true, sector: climateSector },
} as const;
