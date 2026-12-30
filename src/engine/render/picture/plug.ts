import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'light-picture',
  name: 'Light picture',
  ticket: '223',
  reads: ['gas-levels', 'nebulae', 'light'],
  jobs: async () => [(await import('../volume/scene/jobs')).interstellarJobs],
  views: [
    { id: 'exact', label: 'Exact light', sentence: 'Trace every ray without reprojection for side-by-side comparison.', flat: true },
    { id: 'plain', label: 'Light without a look', sentence: 'Show the light through a neutral film, without the look of the picture.', flat: true },
  ],
  verbs: [{
    name: 'light-picture',
    calculates: true,
    words: 'status',
    inputs: 'action',
    actions: { status: [0, 0] },
    example: 'light-picture status',
    help: 'Report live light picture timing, adaptive ray stride, reprojection and GPU matter upload bytes.',
    answer: async ask => (await import('./verb')).lightPictureStatus(ask),
  }],
} satisfies Plug;
