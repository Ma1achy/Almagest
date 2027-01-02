// source: OURS, a piece of work may say after its pass what it holds, beginning with a number, as `batchLabel` does: whoever counts or adds up passes does so by the name before that
export const passName = (label: string): string => label.split(/: (?=\d)/, 1)[0]!;
