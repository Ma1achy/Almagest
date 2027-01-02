import type { Tape } from './record.dev';

type Writer = Readonly<Pick<Tape, 'draw' | 'step'>>;
let writer: Writer | undefined;
export { writer as tape };
export function writeTo(next: Writer | undefined) { writer = next; }
