export interface Verb {
  name: string; words: string; help: string; example: string; on: string[]; bare: boolean; bareExample?: string; needs?: string;
  arguments: {word: string; type: string; unit?: string; optional: boolean}[]; actions?: string[]; devices?: Record<string,string[]>; options: Record<string, string>;
}
export interface Request { name: string; args: string[]; flags: Record<string, string> }
export const verbs: Verb[];
export const common: Record<string, string>;
export function wordsOf(line: string): string[];
export function nearest(word: string, choices: string[]): string;
export function asText(value: unknown): string;
export function usage(message: string): never;
export function parse(argv: string[]): Request;
export const onBare: Record<string, string[]>;
export const notOnBare: Record<string, string>;
