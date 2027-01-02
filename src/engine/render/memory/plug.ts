import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'gpu-memory',
  name: 'Chip memory store',
  ticket: '244',
  verbs: [{
    name: 'chip-memory',
    words: '[status|owners|leaks|why|budget]',
    inputs: 'action?',
    actions: { status: [0, 0], owners: [0, 0], leaks: [0, 0], why: [0, 0], budget: [0, 0] },
    example: 'chip-memory status',
    help: 'Inspect unified chip store bytes by kind and owner, evictions, deduplication, and allocations that never let go.',
    answer: async ask => (await import('./inspect')).answerChipMemory(ask),
  }],
  fields: { open: async () => [(await import('./inspect')).chipMemoryField] },
  doctor: async () => (await import('./inspect')).checkChipMemory(),
  views: [
    { id: 'owners', label: 'Chip owners', sentence: 'Show bytes held on the chip by each owner and resource kind.', flat: true, onBare: { panel: 'chip-owners' } },
    { id: 'leaks', label: 'Unreleased chip holds', sentence: 'Flag stale pins and owners whose chip bytes keep growing without release.', flat: true, onBare: { panel: 'chip-leaks' } },
  ],
} satisfies Plug;
