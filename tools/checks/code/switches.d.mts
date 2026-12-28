import type ts from 'typescript';
import type { Place } from '../rules.mjs';
export const SWITCH_SAYS: { switch: string };
export function openSwitches(program: ts.Program, root: string): Place[];
export function programOf(root: string): ts.Program;
