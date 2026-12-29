// The word lists, all written for this project. Short on purpose: what makes a plain name good
// is that it is true, so each list belongs to something one can see.
import type { WorldKind } from './where';
const L = (s: string) => s.split(', ');

/** Worlds by what they are. */
export const WORLD: Record<WorldKind, string[]> = {
  'lava world': L('Forge, Anvil, Kiln, Crucible, Grate, Live Coal, Branding Iron, Furnace Door'),
  'rock world': L('Knuckle, Flint, Whetstone, Doorstep, Old Tooth, Cobble, Gatepost, Shin, Paperweight, Hard Cheese'),
  'cloud world': L('Laundry, Pressure Cooker, Fogged Glass, Samovar, Boiler Room, Thistledown, Fogbank, Haze, Dandelion, Feather Bed'),
  'small world': L('Biscuit, Saddle, Sandpiper, Parchment, Terracotta, Rust Bucket, Crumb, Farthing, Acorn, Cork'),
  'ocean world': L('Rockpool, Deep End, Raindrop, Long Wave, Water Jug, Landfall, High Tide, Wet Slate, Kingfisher, Bluebottle'),
  'ice world': L('Cold Comfort, Hoarfrost, Candle End, North Room, Windowpane, Long Night, White Bread, Snow Goose, Last Post, Pale Door'),
  'ice giant': L('Slow Bell, Duck Egg, Blue Hour, Harebell, Deep Breath, Whale Song'),
  'gas giant': L('Old Thunder, Big Drum, Grandfather, Bandstand, Heavyweight, Bass Note, Great Marble, Hereward'),
  'hot giant': L('Candle Moth, Frying Pan, Singed Wing, Too Close, Firewalker'),
};
export const RINGED = L('Hat Brim, Ruff, Carousel, Cake Stand, Spinning Plate, Wide Collar, Roulette, Cartwheel');
export const MOON = L('Button, Crumb, Farthing, Pip, Bead, Acorn, Cork, Lentil, Peppercorn, Whistle, Pearl Barley, Tag, Splinter, Sixpence, Cufflink, Hiccup, Shuttlecock, Conker, Tealight, Limpet');
