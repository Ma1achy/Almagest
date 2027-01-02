import type ts from 'typescript';

export interface RecordRoot {
  readonly file: string;
  readonly name: string;
  readonly label?: string;
}

export interface UnreadOptions {
  readonly entries?: readonly string[];
  readonly roots?: readonly RecordRoot[];
  readonly debugFile?: (file: string) => boolean;
  readonly allFiles?: boolean;
}

export type FieldStatus = 'unread' | 'debug-only';

export interface UnreadFinding {
  readonly key: string;
  readonly status: FieldStatus;
  readonly debugAt?: readonly string[];
}

export interface UnreadListed {
  readonly key: string;
  readonly status: FieldStatus;
  readonly for: string;
}

export interface UnreadDiff {
  readonly fresh: readonly UnreadFinding[];
  readonly mended: readonly UnreadListed[];
  readonly changed: readonly { readonly key: string; readonly was: FieldStatus; readonly now: FieldStatus }[];
  readonly errors: readonly string[];
}

export declare const DEFAULT_ROOTS: readonly RecordRoot[];
export declare function isDebugFile(file: string): boolean;
export declare function writeUnread(list: readonly UnreadListed[]): string;
export declare function unreadFields(program: ts.Program, root: string, options?: UnreadOptions): UnreadFinding[];
export declare function against(list: readonly UnreadListed[], found: readonly UnreadFinding[]): UnreadDiff;
