import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'motion-render',
  name: 'Motion renderer',
  ticket: '95',
  reads: ['light'],
  picture: {
    host: 'body',
    open: (lease, take) => import('./pass.gpu').then(m => m.openMotionHost(lease, take)),
  },
  verbs: [{
    name: 'motion',
    calculates: true,
    words: 'proof [SCENARIO]|why [SCENARIO]|vectors [SCENARIO]|particles [SCENARIO]',
    inputs: 'action scenario?',
    actions: { proof: [0, 1], why: [0, 1], vectors: [0, 1], particles: [0, 1] },
    flags: {
      width: 'picture width in pixels',
      height: 'picture height in pixels',
      'shutter-s': 'shutter interval in seconds',
      'no-bones': 'flag',
      'no-cloth': 'flag',
      'no-water': 'flag',
      'no-pieces': 'flag',
      'no-particles': 'flag',
      'no-raster': 'flag',
      'no-shadows': 'flag',
      'no-blur': 'flag',
    },
    example: 'motion proof herd',
    help: 'Measure deterministic motion proofs, physical causes, per-pixel velocity vectors in px, and world-born particles.',
    answer: ask => import('./verb').then(m => m.answerMotionVerb(ask)),
  }],
  doctor: (ask, take?) => import('./doctor').then(m => m.motionRenderDoctor(ask, take)),
  views: [
    { order: 23.5, id: 'motion-vectors', label: 'Motion vectors', sentence: 'Show per-pixel velocity handed on to temporal rebuilding and shutter blur.', scale: 'Hue is direction, brightness is speed in px per frame', live: true, flat: true },
    { order: 24.5, id: 'motion-levels', label: 'Motion levels', sentence: 'Show screen-size motion LOD levels without freezing far crowds.', scale: 'Green full, amber coarse, blue mark', live: true, flat: true },
  ],
} satisfies Plug;
