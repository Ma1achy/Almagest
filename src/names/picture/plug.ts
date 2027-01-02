import type { ToolPlug as Plug } from '../../session/plug/cards';

export default {
  id: 'doors',
  name: 'Pictures and doors',
  ticket: 'doors',
  reads: ['changes', 'facts', 'doors'],
  doctor: async ask => (await import('./doors/face')).doorsDoctor(ask),
  gives: {
    doors: {
      from: ['changes'],
      open: async (take, universe) => (await import('./doors/face')).doorsFace(take, universe),
    },
  },
  fields: {
    science: 'generation',
    open: () => import('./doors/fields').then(m => m.doorFields),
  },
  world: { when: {}, open: async () => (await import('./doors/view.dev')).doorsMarksView() },
  views: [{
    id: 'marks',
    label: 'Door marks',
    sentence: 'Show hidden watermark tile period and alpha stego block grid for this viewport.',
    scale: 'Blue for watermark tiles, green for alpha blocks',
  }],
  verbs: [{
    name: 'picture',
    words: '[status|take|open|album|link|print|why|check|overlay] [value...]',
    inputs: 'action? value?',
    actions: { status: [0, 0], take: [0], open: [1, 1], album: [0], link: [0, 1], print: [0], why: [0, 1], check: [0, 1], overlay: [0, 1] },
    options: ['size'],
    flags: { design: 'edge|edge-white|wide|qr|stamp|plate|corner|lcd', base: 'URL prefix for links and QR codes', hidden: 'yes|no to keep hidden marks', mode: 'whole|core link size' },
    help: 'Take, inspect, print, link or open pictures that carry their place, date and changes, or manage the album',
    example: 'picture link',
    answer: ask => import('./doors/verb').then(m => m.pictureAsked(ask)),
  }],
} satisfies Plug;
