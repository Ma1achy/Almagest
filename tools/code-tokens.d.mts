export interface CommentSpan {
  start: number;
  end: number;
  block: boolean;
}
export interface RustLexItem {
  comment: boolean;
  block?: boolean;
  start: number;
  end: number;
  text: string;
}
export function lexRust(text: string): RustLexItem[];
export function commentSpansOf(file: string, text: string): CommentSpan[];
export function tokensOf(file: string, text: string): string[];
export function proveSameTokens(file: string, before: string, after: string): number;
