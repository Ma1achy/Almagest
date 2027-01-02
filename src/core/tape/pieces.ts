interface Watch { begin(what: string): void; part(what: string, ms: number): void }

let here: Watch | undefined;
// source: OURS, a page that nobody measures loads only these two calls, and pieces-watch.ts comes with the command that asks for it
export const holdPieces = (watch: Watch): void => { here = watch; };
export const pieceBegins = (what: string): void => { here?.begin(what); };
export const piecePart = (what: string, ms: number): void => { here?.part(what, ms); };
