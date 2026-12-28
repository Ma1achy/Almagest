interface Cell<T> {
  i: number;
  j: number;
  seed: number;
  spacingM: number;
  value: T;
}

export class Neighbours<T> {
  // source: Fins.solid and Hoodoos.solid visit three columns in each of three rows.
  private readonly cells: Cell<T>[] = new Array(9);

  constructor(private readonly make: (i: number, j: number, seed: number, spacingM: number) => T) {}

  at(i: number, j: number, seed: number, spacingM: number): T {
    const index = ((j % 3 + 3) % 3) * 3 + (i % 3 + 3) % 3;
    const had = this.cells[index];
    if (had && had.i === i && had.j === j && had.seed === seed && had.spacingM === spacingM) return had.value;
    const value = this.make(i, j, seed, spacingM);
    this.cells[index] = { i, j, seed, spacingM, value };
    return value;
  }
}
