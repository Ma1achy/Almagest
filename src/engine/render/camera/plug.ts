import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'lens-and-shutter', name: 'Camera', ticket: '212',
  verbs: [{
    name: 'camera', words: 'read|lens|film|exposure', inputs: 'action choice? size?',
    actions: { read: [0, 0], lens: [2, 2], film: [0, 0], exposure: [2, 2] },
    example: 'camera lens 50 24',
    help: 'Read the visit’s projection. Set lens framing with focal length and sensor short edge in millimetres. Exposure takes a digital camera preset and requested seconds. Film reports availability.',
    answer: async ask => (await import('./verb')).cameraVerb(ask),
  }],
} satisfies Plug;
