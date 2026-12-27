import type { WebCell, WebTree } from './web-tree';

export function webMarkAddress(tree: WebTree, cell: WebCell, row: number) {
  const { node } = cell;
  if (cell.resolved || !node.closedMarks!.summaries.length) return tree.addressOf(tree.galaxiesOf(cell)[row]!);
  if (row < node.top.length) return tree.addressOf(node.top[row]!);
  const mark = node.closedMarks!.summaries[row - node.top.length]!;
  if (mark.count !== 1) return;
  const number = tree.galaxiesOf(cell).find(g => !node.topSet!.has(g) && tree.subIndexIn(node, g) === mark.subIdx);
  if (number !== undefined) return tree.addressOf(number);
}
