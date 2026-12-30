import type { MarkView, ViewCard } from '../../../../core/plugs/views';

export function marksOf(card: ViewCard, id: string): MarkView | undefined {
  if (card.marks) {
    const { fromWorld, ...marks } = card.marks;
    return { ...marks, ...fromWorld && { world: id } };
  }
  return card.channel ? { channel: card.channel } : undefined;
}
