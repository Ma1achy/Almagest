import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'light-picture',
  name: 'Light picture',
  ticket: '223',
  reads: ['gas-levels', 'nebulae', 'light'],
  jobs: async () => [(await import('../volume/scene/jobs')).interstellarJobs],
  views: [
    { id: 'exact', label: 'Exact light', sentence: 'Trace every ray without reprojection for side-by-side comparison.', flat: true },
    { id: 'marched', label: 'Sky marched live', sentence: 'March the galaxies for every pixel instead of reading the kept sky.', flat: true },
    { id: 'plain', aliases: ['plain'], label: 'Light without a look', sentence: 'Show the light through a neutral film, without the look of the picture.', flat: true, alike: 'the picture is plain where no look is laid on it' },
    { id: 'signature', label: 'Signature look', sentence: 'Show the light in the signature look, at any distance.', flat: true },
    { id: 'eye', label: 'Natural eye', sentence: 'Show the light as an eye without limits sees it.', flat: true },
    { id: 'portrait', label: 'Hubble portrait', sentence: 'Show the light through F814W, F555W, F435W and F658N, each with its own curve.', flat: true },
  ],
  verbs: [{
    name: 'light-picture',
    calculates: true,
    words: 'status|waits|holds [watch|watched|arrive|arrived]',
    inputs: 'action count?',
    actions: { status: [0, 0], waits: [0, 0], holds: [0, 1] },
    example: 'light-picture status',
    help: 'Report live light picture timing, adaptive ray stride, reprojection and GPU matter upload bytes; waits fails when the chip stood idle most of the time while pixels lacked their first ray; holds names what the picture shown now is made of, and after holds watch counts every frame that lacks some of it; holds arrive begins before a jump, and holds arrived tells of each thing the frame, the time and the chip time at which it was first held and first shown.',
    answer: async ask => (await import('./verb')).lightPictureStatus(ask),
  }],
} satisfies Plug;
