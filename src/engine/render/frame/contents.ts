export interface Contents {
  parts: string[];
  counts: Record<string, number>;
  radiusPx: Record<string, number>;
  dropped: Record<string, number>;
}
