import type ts from 'typescript';
import type { Place } from '../rules.mjs';
export const ASKED_NAME_SAYS: { 'asked-name': string };
export function askedNames(program: ts.Program, root: string): Place[];
