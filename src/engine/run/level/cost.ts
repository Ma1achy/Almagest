export interface SettlementCostReport {
  readonly itemsByLevel: Readonly<Record<string, number>>;
  readonly totalItems: number;
  readonly patchesEmitted: number;
  readonly linesEmitted: number;
  readonly marksEmitted: number;
  readonly estimatedBytesPerItem: number;
}

export type InfrastructureCostReport = SettlementCostReport;

export interface SpaceWorksCostReport {
  readonly itemsByLevel: Readonly<Record<string, number>>;
  readonly totalItems: number;
  readonly trianglesEmitted: number;
  readonly linesEmitted: number;
  readonly marksEmitted: number;
  readonly estimatedBytesPerItem: number;
}
