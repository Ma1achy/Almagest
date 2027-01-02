import type { Answer } from './answer';

export interface VisitTools {
  view(words: string, withinS?: number): Answer;
  layers(layers?: readonly string[]): Answer;
  debug(state?: string): Answer;
  levels(level?: string): Answer;
  without(levels: readonly string[]): Answer;
  doctor(address?: string, quick?: boolean): Answer;
  hold(withinS?: number): Answer;
  step(unit?: string, pass?: string): Answer;
  resume(): Answer;
  passes(): Answer;
  buffer(action: string, name: string, flags: Record<string, string>): Answer;
  texture(action: string, name: string | undefined, flags: Record<string, string>): Answer;
  travel(args: readonly string[], withinS: number, settle?: boolean, flags?: Readonly<Record<string, string>>): Answer;
  picture(withinS: number): Answer;
  pixel(args: readonly string[], flags: Readonly<Record<string, string>>): Answer;
  follow(where: { readonly at: readonly [number, number] } | { readonly name: string }): Answer;
  capture(args: readonly string[], flags: Readonly<Record<string, string>>): Answer;
  ground(args: readonly string[], flags: Readonly<Record<string, string>>): Answer;
  kinds(): Answer;
  dump(args: readonly string[], flags: Readonly<Record<string, string>>): Answer;
}
