import type { Plug } from '../../../../../session/plug/contract';

export default {
  id: 'microlensing', name: 'Microlensing', ticket: '20',
  reads: ['lens', 'events'],
  gives: { events: { from: ['lens'], open: async take => (await import('./face')).skyEvents(take) } },
  verbs: [{
    name: 'microlens', calculates: true, words: 'survey|follow ADDRESS X Y Z FIELD DURATION [EVENT]',
    inputs: 'action address x:number y:number z:number field:number:sr duration:number:s event?',
    actions: { survey: [6, 6], follow: [7, 7] },
    flags: { 'lens-origin': 'x,y,z in universe parsecs' },
    example: 'microlens survey 10/273/448/247/0 0 0 1 0.0001 86400 --lens-origin 0,0,0',
    help: 'Find microlensing peaks in a field over a time span in seconds. Follow an event ID from that survey to read its magnification from one Einstein crossing time before the peak to one after.',
    answer: async ask => (await import('./verb')).microlensVerb(ask),
  }],
} satisfies Plug;
