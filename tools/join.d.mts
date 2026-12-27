import type { Listed } from './rules.mjs';
export interface Results { ran: boolean; broken?: boolean; tests: ReadonlyMap<string, string> }
export type Verdict = { ok: true; red: number; always: string[] } | { ok: false; idle?: true; why: string };
export function outside(files: readonly string[], own: readonly string[]): string[];
export function readResults(report: unknown): Results;
export function redThenGreen(base: Results, branch: Results): Verdict;
export function addedBreaches(before: readonly Listed[], after: readonly Listed[], known: ReadonlySet<string>): Listed[];
