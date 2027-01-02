import type ts from 'typescript';

export function patternOf(glob: string): RegExp;
export function filesOf(folder: string, glob: string | readonly string[]): string[];
export function globFiles(
  files: ReadonlyMap<string, string>,
  file: string,
  node: ts.Node,
): { paths: string[]; eager?: boolean } | undefined;
export function withFiles(text: string, path: string): string;
