import type { ToolPlug as Plug } from '../../../../../session/plug/cards';

export default {
  id: 'giant-fall',
  name: 'Falling into a giant',
  ticket: 'giant-descent',
  reads: ['planet', 'interior'],
  verbs: [{
    name: 'fall', calculates: true, words: '[ADDRESS] [LAT LON] [BAR]', inputs: 'address? latitude?:number:deg longitude?:number:deg pressure?:number:bar',
    example: 'fall 10/273/448/247/0>11/0/0/0/39>A6 20 40',
    help: 'Fall into a giant: decks by pressure, the cloud at a pressure from the map seen from orbit, wind in m/s, light by colour as a share and in W/m², sight in m, warmth in K, depth in m and the seconds of the fall, down to where no solid holds. With a pressure in bar, read that level alone.',
    answer: async ask => (await import('./verb')).fallAsked(ask),
  }],
  doctor: async ({ address, moment }, take) => {
    if (!take || address === null) return undefined;
    const { fallHealth } = await import('./health');
    return fallHealth(address, moment, take);
  },
} satisfies Plug;
