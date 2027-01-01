import type { Listed } from './rules.mjs';
import type { Counts } from './slop/index.mjs';
import type { UnreadListed } from './unread/index.mjs';
export interface Group { reason: string; items: string[] }
export function mergedCounts(base: Counts, ours: Counts, theirs: Counts): Counts;
export function mergedEntries<T>(base: readonly T[], ours: readonly T[], theirs: readonly T[], nameOf: (entry: T) => string): T[];
export function mergedGroups(base: readonly Group[], ours: readonly Group[], theirs: readonly Group[]): Group[];
export function ruleName(entry: Listed): string;
export function writeRules(list: readonly Listed[]): string;
export function writeUnread(list: readonly UnreadListed[]): string;
export function writeCounts(counts: Counts): string;
export function settle(root: string): { settled: string[]; left: string[] };
