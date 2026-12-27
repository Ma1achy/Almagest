// The word lists, all written for this project. Short on purpose: what makes a plain name good
// is that it is true, so each list belongs to something one can see.
import type { WorldKind } from './place/where';
const L = (s: string) => s.split(', ');

/** Nebulae by the shape they have. Names of real nebulae are left out. */
export const NEBULA: Record<string, string[]> = {
  shell: L('Kettle, Bell Jar, Walnut, Paper Lamp, Gooseberry, Lampshade, Onion, Eggshell, Glass Float, Thimble'),
  pillars: L('Organ Pipes, Candle Row, Cypress, Chess Set, Chimney, Harbour Posts, Paintbrush, Old Teeth, Tall Ships'),
  wings: L('Moth, Open Book, Kite, Barn Door, Heron, Paper Dart, Swallowtail, Two Sails'),
  bowl: L('Teacup, Cradle, Coracle, Nest, Cupped Hand, Font, Ladle, Hollow'),
  arch: L('Viaduct, Harp, Horse Collar, Garden Gate, Sickle, Whale Rib, Handle, Footbridge'),
  cave: L('Bread Oven, Fox Den, Sea Cave, Porch, Lit Window, Hearth, Tunnel Mouth'),
  flower: L('Peony, Thistle, Poppy, Teasel, Foxglove, Cornflower, Marigold, Hollyhock'),
  veil: L('Net Curtain, Shawl, Gauze, Washing Line, Breath, Muslin, Wood Smoke, Bridal Train'),
  ring: L('Hoop, Napkin Ring, Bangle, Lifebelt, Curtain Ring, Barrel Hoop, Cartwheel Rim'),
  hourglass: L('Egg Timer, Dice Cup, Spindle, Corset, Cotton Reel, Candlestick, Two Bells'),
  disc: L('Penny, Drumhead, Shirt Button, Dinner Plate, Millstone, Lily Pad'),
  spiral: L('Bedspring, Fern Head, Watch Spring, Snail, Apple Peel, Corkscrew'),
  eye: L('Trout Eye, Porthole, Marble, Peephole, Bird Bath, Lens Cap'),
  threads: L('Loose Wool, Frayed Rope, Tumbleweed, Bird Nest, Unpicked Hem, Kelp'),
  web: L('Crochet, Fishing Net, Cracked Glaze, Lace Cuff, Trellis'),
  'broken ring': L('Broken Plate, Torc, Open Bracelet, Bitten Biscuit, Buckle'),
  river: L('Long Ditch, Ink River, Towpath, Mill Race, Slow Water'),
  finger: L('Crooked Finger, Chimney Sweep, Signpost, Bell Rope'),
  cloak: L('Old Coat, Dark Sail, Tent, Undertaker, Umbrella'),
  bird: L('Rook, Cormorant, Jackdaw, Grebe, Sleeping Crow'),
  globe: L('Plum, Cannonball, Inkwell, Sloe, Bowling Ball'),
};
export const NEBULA_HOW: Record<'large' | 'small' | 'hot' | 'cool' | 'old' | 'any', string[]> = { large: L('Great, Broad'), small: L('Little, Lesser'), hot: L('Blue, Bright'), cool: L('Red, Rusty, Amber'), old: L('Old, Faded, Worn'), any: L('Leaning, Lost, Winter, Quiet, Tilted, Far, Upper, Sunken, Crooked, Lonely, Hanging, Second') };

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

/** Landmarks of one world are all named from one theme, as mapmakers do. */
export const THEMES: Record<string, string[]> = {
  weaving: L('Selvedge, Heddle, Shuttle, Bobbin, Warp, Weft, Twill, Damask, Tassel, Gusset, Seersucker, Calico, Tweed, Hem, Bodkin, Loom, Gingham, Buttonhole, Spool, Corduroy, Felt, Fringe, Darning, Pleat'),
  knots: L('Bowline, Clove Hitch, Sheepshank, Reef Knot, Figure Eight, Marlin, Sheet Bend, Lanyard, Splice, Rolling Hitch, Cat Paw, Timber Hitch, Slipknot, Halyard, Cringle, Monkey Fist, Toggle, Whipping, Bight, Becket, Grommet, Trefoil, Carrick, Prusik'),
  bread: L('Bannock, Crumpet, Sourdough, Cob, Farl, Rye, Bloomer, Oatcake, Crust, Muffin, Stollen, Pretzel, Barmbrack, Teacake, Flatbread, Dumpling, Rusk, Soda, Knead, Leaven, Malt, Griddle, Scone, Baguette'),
  herbs: L('Tansy, Borage, Lovage, Hyssop, Feverfew, Comfrey, Chervil, Woodruff, Sorrel, Dill, Yarrow, Betony, Savory, Rue, Meadowsweet, Camomile, Tarragon, Marjoram, Caraway, Burnet, Vervain, Horehound, Mugwort, Pennyroyal'),
  music: L('Nocturne, Barcarolle, Reel, Hornpipe, Fugue, Madrigal, Rondo, Lullaby, Coda, Refrain, Descant, Quaver, Largo, Scherzo, Round, Shanty, Minuet, Overture, Crotchet, Drone, Canon, Jig, Plainsong, Encore'),
  smithing: L('Bellows, Tongs, Swage, Rivet, Horseshoe, Quench, Clinker, Hammerhead, Poker, Hinge, Latch, Ploughshare, Chisel, Rasp, Fuller, Slag, Temper, Nailbed, Hasp, Weld, Spur, Scythe, Trivet, Andiron'),
  weather: L('Drizzle, Haar, Squall, Thaw, Sleet, Mizzle, Gloaming, Rime, Sunbreak, Downpour, Doldrum, Hailstone, Zephyr, Mackerel, Overcast, Cloudburst, Dewfall, Monsoon, Black Ice, Breeze, Undertow, Lull, Fogbow, Cold Snap'),
  boats: L('Dinghy, Skiff, Wherry, Trawler, Punt, Ketch, Yawl, Barge, Lugger, Curragh, Tugboat, Ferry, Coble, Schooner, Raft, Sampan, Dhow, Pinnace, Cutter, Lighter, Smack, Catboat, Keelboat, Tender'),
  letters: L('Postscript, Margin, Envelope, Sealing Wax, Inkblot, Postmark, Quill, Footnote, Preface, Ledger, Blotter, Flyleaf, Chapter, Comma, Signature, Errata, Bookmark, Foolscap, Pamphlet, Almanac, Full Stop, Parcel, Vellum, Erratum Slip'),
  games: L('Hopscotch, Conker, Leapfrog, Skittle, Domino, Marble, Draughts, Kite, Tiddlywink, Cat Cradle, Blind Man, Quoits, Backgammon, Jackstraw, Spinning Top, Sardines, Gambit, Stalemate, Shuttlecock, Snap, Rounders, Hoopla, Forfeit, Pawn'),
  birds: L('Wren, Dunnock, Plover, Lapwing, Curlew, Siskin, Nightjar, Dipper, Wagtail, Fieldfare, Corncrake, Avocet, Goldcrest, Turnstone, Linnet, Bittern, Whimbrel, Redstart, Nuthatch, Ouzel, Sandpiper, Kestrel, Shrike, Teal'),
  kitchen: L('Colander, Ladle, Trivet, Saucepan, Whisk, Skillet, Rolling Pin, Teaspoon, Sieve, Larder, Breadboard, Cruet, Gravy Boat, Jam Jar, Mortar, Pestle, Casserole, Oven Glove, Toast Rack, Butter Dish, Nutcracker, Corkscrew, Steamer, Tea Cosy'),
  colours: L('Ochre, Umber, Madder, Verdigris, Woad, Saffron, Cinnabar, Slate, Indigo, Russet, Lampblack, Malachite, Sepia, Vermilion, Cobalt, Ash Grey, Bottle Green, Oxblood, Buff, Celadon, Puce, Rose Madder, Chalk, Gamboge'),
  trades: L('Cooper, Chandler, Fletcher, Wheelwright, Tinker, Roofer, Cartographer, Lamplighter, Glazier, Farrier, Cobbler, Drover, Ostler, Weaver, Ferryman, Stonemason, Beekeeper, Bookbinder, Saddler, Ropemaker, Clockmaker, Shepherd, Tanner, Cheesemonger'),
};
/** Words put before a theme's word when it has been used up, or to vary. */
export const SIDES = L('North, South, East, West, Upper, Lower, Far, Near, Long, Little');
