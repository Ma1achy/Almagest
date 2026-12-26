/** Frames that must fail, and one that must not. */
export const PLANTED: Record<string, () => Promise<(i: number) => void> | ((i: number) => void)> = {
  clean: () => { const kept = new Float64Array(16); return i => { kept[i & 15] = i * 0.5; }; },
  leak: () => { const kept: object[] = []; return i => { kept.push({ i }); }; },
  garbage: () => { let last: unknown; return i => { last = [i, i + 1]; if (i < 0) console.log(last); }; },
};
