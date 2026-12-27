export type CommentKind = 'source' | 'credit' | 'marker' | 'unsure' | 'out';
export interface ScannedComment {
  file: string;
  line: number;
  endLine: number;
  start: number;
  end: number;
  block: boolean;
  ownLine: boolean;
  text: string;
  kind: CommentKind;
  why: string;
}
export const COMMENT_SAYS: string;
export const KNOWN_SEARCHED: string[];
export function searchedTexts(root?: string): Set<string>;
export function lexRust(text: string): Array<{ comment: boolean; block?: boolean; start: number; end: number; text: string }>;
export function scanFile(file: string, text: string, searched?: ReadonlySet<string>): ScannedComment[];
export function tokensOf(file: string, text: string): string[];
export function proveSameTokens(file: string, before: string, after: string): number;
export function takeOutText(file: string, text: string, searched?: ReadonlySet<string>): {
  text: string;
  removed: number;
  kept: number;
  unsure: ScannedComment[];
  tokenCount: number;
};
export function isWrittenFile(relPath: string, text: string): boolean;
export function collectSourceFiles(targets: readonly string[], root?: string, includeWritten?: boolean): string[];
export function summarize(comments: readonly ScannedComment[]): {
  counts: Record<'total' | CommentKind, number>;
  byExt: Record<'ts' | 'wgsl' | 'rs', Record<'total' | CommentKind, number>>;
  unsureReasons: Record<string, number>;
};
