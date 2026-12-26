/** Words for the names of places on a world, from the names of cloud/names-and-search. */
const L = (s: string) => s.split(', ');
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
