/**
 * Tables of rows of four numbers (array<vec4f>), declared once: the rows by name, in order, and in each row its numbers by name. The writer, the byte
 * offsets of patches and the shader's row constants all follow from the declaration, so no offset is ever written by hand. (`rows.ts` does the same for
 * the packed rows of the things' pool.)
 */
/** A row's numbers by name, at most four; `name:u32` holds a whole number's bits. Or how many rows a part takes that is written as one run of numbers. */
export type RowShape = readonly string[] | number;
export type TableShape = Readonly<Record<string, RowShape>>;
type Plain<N extends string> = N extends `${infer A}:u32` ? A : N;
export type RowOf<R extends RowShape> = R extends readonly string[] ? { readonly [K in Plain<R[number]>]: number } : ArrayLike<number>;
export type TableOf<S extends TableShape> = { readonly [K in keyof S]: RowOf<S[K]> };

const rowsOf = (r: RowShape) => typeof r === 'number' ? r : 1;
const plain = (n: string) => n.replace(/:u32$/, '');
const constant = (n: string) => n.replace(/[A-Z]/g, c => `_${c}`).toUpperCase();
const told = new Set<string>(), tell = (lost: string) => { if (!told.has(lost)) { told.add(lost); console.error(lost); } };

export class Table<S extends TableShape = TableShape> {
  /** First row of each part, from the table's own first. */
  readonly at: { readonly [K in keyof S]: number };
  readonly rows: number;

  /** `prefix`: of the shader's constants. */
  constructor(readonly prefix: string, readonly shape: S) {
    const at: Record<string, number> = {}, seen = new Set<string>();
    let rows = 0;
    for (const [name, r] of Object.entries(shape)) {
      if (!/^[a-z][A-Za-z0-9]*$/.test(name)) throw new Error(`${prefix}: '${name}' is no name for a row`);
      if (seen.has(constant(name)) || name === 'rows') throw new Error(`${prefix}: the name '${name}' is taken`);
      seen.add(constant(name));
      if (typeof r === 'number' ? !(Number.isInteger(r) && r > 0) : !r.length || r.length > 4 || new Set(r.map(plain)).size < r.length) throw new Error(`${prefix}: row '${name}' does not hold one to four different numbers`);
      at[name] = rows; rows += rowsOf(r);
    }
    this.at = at as { [K in keyof S]: number }; this.rows = rows;
  }

  /** Where a part begins, or one of its numbers, in floats from the table's first. */
  float<K extends keyof S>(name: K, number?: keyof RowOf<S[K]> & string): number {
    const r = this.shape[name]!, i = number === undefined ? 0 : typeof r === 'number' ? -1 : r.map(plain).indexOf(number);
    if (i < 0) throw new Error(`${this.prefix}: row '${String(name)}' has no '${String(number)}'`);
    return 4 * this.at[name] + i;
  }
  /** The same in bytes, for a patch in the buffer; `row`: the table's own first row there. */
  byte<K extends keyof S>(row: number, name: K, number?: keyof RowOf<S[K]> & string): number { return 16 * row + 4 * this.float(name, number); }

  /** The whole table, when it is made. A missing value is an error here. */
  write<B extends ArrayBufferLike = ArrayBuffer>(values: TableOf<S>, out: Float32Array<B> = new Float32Array(4 * this.rows) as Float32Array<B>, row = 0): Float32Array<B> {
    for (const name of Object.keys(this.shape)) this.put(name, values[name], out, 4 * (row + this.at[name]!), lost => { throw new Error(lost); });
    return out;
  }
  /** Some rows of a table, into `out`: for one that is put together piece by piece, or in every frame. A missing value is told once, as in `patch`. */
  writeSome(values: { readonly [K in keyof S]?: RowOf<S[K]> }, out: Float32Array, row = 0): Float32Array {
    for (const name of Object.keys(values)) {
      if (!(name in this.shape)) throw new Error(`${this.prefix}: there is no row '${name}'`);
      this.put(name, values[name], out, 4 * (row + this.at[name]!), tell);
    }
    return out;
  }
  /** Rows that follow one another, for a patch while frames are drawn: a missing value is told once and written as 0, for a frame must not fail on it. */
  patch<K extends keyof S & string>(values: { readonly [P in K]: RowOf<S[P]> }): { first: K; data: Float32Array<ArrayBuffer> } {
    const names = Object.keys(this.shape).filter(n => n in values) as K[], first = names[0]!, last = names.at(-1)!;
    const from = this.at[first], data = new Float32Array(4 * (this.at[last] + rowsOf(this.shape[last]!) - from));
    if (names.reduce((a, n) => a + 4 * rowsOf(this.shape[n]!), 0) !== data.length) throw new Error(`${this.prefix}: ${names.join(', ')} do not follow one another`);
    for (const n of names) this.put(n, values[n], data, 4 * (this.at[n] - from), tell);
    return { first, data };
  }
  /** Some numbers of one row, in their order there, for a patch that must leave the others: where it goes and what. */
  part<K extends keyof S & string>(row: number, name: K, values: { readonly [N in keyof RowOf<S[K]>]?: number }): { byte: number; data: Float32Array<ArrayBuffer> } {
    const r = this.shape[name]!, all = typeof r === 'number' ? [] : r.map(plain), given = all.filter(n => n in values), first = all.indexOf(given[0]!);
    if (!given.length || given.length < Object.keys(values).length || given.some((n, i) => all[first + i] !== n)) throw new Error(`${this.prefix}: '${Object.keys(values).join(', ')}' do not follow one another in row '${name}'`);
    const whole = new Float32Array(4);
    this.put(name, { ...Object.fromEntries(all.map(n => [n, 0])), ...values }, whole, 0, () => {});
    return { byte: this.byte(row, name) + 4 * first, data: whole.slice(first, first + given.length) };
  }
  private put(name: string, value: unknown, out: Float32Array, o: number, lost: (what: string) => void) {
    const r = this.shape[name]!;
    if (value === undefined) { lost(`${this.prefix}: no value for row '${name}'`); return; }
    if (typeof r === 'number') {
      const run = value as ArrayLike<number>;
      if (run.length !== 4 * r) { lost(`${this.prefix}: '${name}' takes ${4 * r} numbers, not ${run.length}`); return; }
      // As words, so that whole numbers among them keep their bits.
      if (run instanceof Float32Array) new Uint32Array(out.buffer, out.byteOffset + 4 * o, run.length).set(new Uint32Array(run.buffer, run.byteOffset, run.length)); else out.set(run, o);
      return;
    }
    r.forEach((n, i) => {
      const v = (value as Record<string, number>)[plain(n)];
      if (v === undefined) lost(`${this.prefix}: no value for '${plain(n)}' in row '${name}'`);
      else if (n.endsWith(':u32')) new Uint32Array(out.buffer, out.byteOffset + 4 * (o + i), 1)[0] = v; else out[o + i] = v;
    });
  }

  /** The shader's constants: the first row of each part, with what it holds, and how many rows there are. */
  wgsl(): string {
    return [`const ${this.prefix}_ROWS: u32 = ${this.rows}u;`, ...Object.entries(this.shape).map(([name, r]) =>
      `const ${this.prefix}_${constant(name)}: u32 = ${this.at[name]}u;  // ${typeof r === 'number' ? `${r} row${r > 1 ? 's' : ''}` : r.map(plain).join(', ')}`)].join('\n');
  }
}

const marks = (prefix: string) => [`// rows of ${prefix}: written by tools/rows/write.mjs, do not edit`, `// end of the rows of ${prefix}\n`] as const;
/** `text` with the table's constants between its two marks. Each mark must stand there once. */
export function withRows(text: string, table: Table): string {
  const [from, to] = marks(table.prefix), a = text.split(from), b = text.split(to);
  if (a.length !== 2 || b.length !== 2 || a[0]!.length > b[0]!.length) throw new Error(`The marks of ${table.prefix} do not stand once each, in order`);
  return `${a[0]}${from}\n${table.wgsl()}\n${to}${b[1]}`;
}
