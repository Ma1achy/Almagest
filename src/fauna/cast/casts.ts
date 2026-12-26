/** The casts of cloud/dinosaurs and of cloud/animals-2 (pelts: beasts with hair; those of deer wait). `pull`: of their world, m/s2. Written by tools/fauna/casts.mjs. */
export interface Cast { pull: number; imagined?: true; pelts?: true; text: string }
export const CASTS: Readonly<Record<string, Cast>> = {
 "fern-coast": {
  "pull": 9.81,
  "text": "# 110 million years ago. An armoured one among the ferns it eats\nplace fern-coast\ncamera size=1600,900\nview spp 14\nanimal near kind=borealopelta at=22.4,38.2 yaw=152 seed=3 go=.7,2.2\nbend near neck1,neck2 -8 0 0\nbend near head -12 4 0\nanimal far kind=borealopelta at=34,49 yaw=196 seed=9 go=.7,1.2 size=.94\n"
 },
 "flier": {
  "pull": 9.81,
  "text": "# 66 million years ago. The great flier over the river meadow, seen from below\nplace hell-creek\ncamera eye=-3.2,37.7,2.4 look=9.0,43.4,7.0 over=0 size=1600,900 fov=50\nview spp 14\nview sun 262 24\nanimal a kind=quetzalcoatlus rest=1 at=14.5,45.2,7.2 yaw=238 seed=3\nbend a root 0 0 16\n"
 },
 "glide": {
  "pull": 9.81,
  "text": "# and in its glide, sinking half a metre a second\ncamera aim=a,trunk2 off=1.55,-1.25,-.62 shift=-.03,0,0 fov=44 size=960,540\nview sun 318 24\nview spp 5\nview cloud .4\nview shaded 1\nanimal a kind=microraptor:glide rest=1 move=6,-.5 at=0,0,9 seed=2 fine=1.4 coarse=1.2\nsway a humerus 3 4 0 .9 .1\nsway a ulna,hand 2 3 0 .9 .25\nsway a tail* .5 0 0 1.7 .3\nsway a neck* .6 .9 0 2.3 .6\n"
 },
 "hell-creek": {
  "pull": 9.81,
  "text": "# 66 million years ago. Evening on the fern flat by the river: horned ones cross, a hunter waits by the trees\nplace hell-creek\ncamera size=1600,900\nview spp 14\nview sun 262 17\nanimal near kind=triceratops at=11.5,40.5 yaw=152 seed=4 go=.9,2.6\nanimal calf kind=triceratops at=9.3,42.6 yaw=172 seed=12 go=.9,1.1 size=.44\nanimal second kind=triceratops at=15.6,53.4 yaw=128 seed=9 go=.6,1.9 size=.93 coarse=1.2\nbend second head 0 14 0\nanimal third kind=triceratops at=28.5,37.5 yaw=160 seed=21 go=.9,1.4 coarse=1.4\nanimal rex kind=tyrannosaurus at=34.4,55.6 yaw=164 seed=3 go=.6,1.3 coarse=1.2\nbend rex trunk1,trunk2 -4 0 0\n"
 },
 "herd": {
  "pull": 9.81,
  "text": "# Edmontosaurus on the move over dry ground, low sun behind their dust\ncamera eye=9,-19,1.7 look=9,0,2.0 fov=52 size=960,540\nview sun 62 7\nview spp 5\nview haze .5\nview fog .030 .2 1.5\nview cloud .3\nview shaded 1\nanimal a kind=edmontosaurus at=1,0 go=1.5,2 seed=2 fine=1.6 coarse=1.5\nanimal b kind=edmontosaurus at=-6,3.4 go=1.5,1.1 seed=5 size=.93 fine=1.8 coarse=1.6\nanimal c kind=edmontosaurus at=7.5,4.6 go=1.5,2.9 seed=7 size=1.04 fine=1.8 coarse=1.6\nanimal d kind=edmontosaurus at=-2.5,8 go=1.5,1.7 seed=9 size=.97 fine=2 coarse=1.8\nanimal e kind=edmontosaurus at=13.5,1.2 go=1.5,.6 seed=11 size=.62 age=.45 fine=1.8 coarse=1.5\nanimal f kind=edmontosaurus at=4,12.5 go=1.5,2.3 seed=13 fine=2 coarse=1.8\nanimal g kind=edmontosaurus at=-12,6 go=1.5,.2 seed=15 size=.9 fine=2 coarse=1.8\n"
 },
 "inland-sea": {
  "pull": 9.81,
  "text": "# 80 million years ago. A long-necked sea reptile takes breath\nplace inland-sea\ncamera size=1600,900\nview spp 14\nanimal a kind=elasmosaurus rest=1 at=17.5,2.4,30.02 yaw=112 seed=3\nbend a neck1,neck2,neck3 .6 1 0\nbend a neck9,neck10,neck11 2.5 2 0\nanimal b kind=elasmosaurus rest=1 at=44,21,29.95 yaw=112 seed=6 size=.9\n"
 },
 "jehol-lake": {
  "pull": 9.81,
  "text": "# 120 million years ago. A four-winged glider crosses from tree to tree over the lake shore\nplace jehol-lake\ncamera eye=8,-6,1.8 look=8.52,-5.13,1.98 over=0 fov=40 size=1600,900\nview spp 12\nview sun 262 26\nanimal glider kind=microraptor:glide rest=1 at=8.9,-4.55,2.22 yaw=291 seed=2\nbend glider root 0 0 22\n"
 },
 "jurassic-plain": {
  "pull": 9.81,
  "text": "# 151 million years ago. Long-necks at the river trees, one of them wading, a plated one on the near bank\nplace jurassic-plain\ncamera size=1600,900\nview spp 14\nview sun 150 20\nanimal big kind=brachiosaurus at=49.6,15.8 yaw=138 seed=2 go=0,1 coarse=1.2\nanimal other kind=brachiosaurus at=74,33 yaw=98 seed=5 go=1,2 size=.9 coarse=1.6\nanimal plated kind=stegosaurus at=31,31 yaw=292 seed=3 go=.8,2.2\n"
 },
 "last-day": {
  "pull": 9.81,
  "text": "# Two and a half minutes after the stone fell, 3100 km off: Hell Creek in the late afternoon, looking south-east over the river\nplace hell-creek-south\ncamera eye=2.6,23.6,1.5 look=3.15,22.76,1.68 size=1600,900 fov=58\nview spp 12\nview sun 142 17\nanimal near kind=triceratops at=8.2,17.6 yaw=168 seed=4 go=0,1\nbend near neck1,neck2,neck3 7 0 0\nbend near head 10 0 0\nanimal calf kind=triceratops at=11.0,17.8 yaw=200 seed=12 go=0,1.4 size=.42\nanimal duck kind=edmontosaurus at=11,3 yaw=62 seed=6 go=0,1 coarse=1.3\n"
 },
 "nest-film": {
  "pull": 9.81,
  "text": "# The nest tended: the mother lowers her head to the bowl and lifts it again; three hatchlings look up\nplace nesting-ground\ncamera eye=-1.9,56.4,2.3 look=4.4,62.3,.95 fov=50 size=960,540\nview spp 5\nview sun 232 16\nanimal mother kind=edmontosaurus at=7.4,63.8 yaw=199 go=0,1 seed=6 fine=1.4 coarse=1.4\nbend mother neck1,neck2,neck3 -17 0 0\nbend mother neck4,neck5,neck6,neck7 -13 -3 0\nsway mother neck1,neck2,neck3,neck4,neck5 3.2 0 0 5 0\nsway mother head 6 3 0 2.5 .2\nsway mother jaw -5 0 0 .9 0\nsway mother tail1,tail2,tail3,tail4 0 1.6 0 4 .3\nanimal chick kind=edmontosaurus age=0 size=.085 at=2.62,60.75,.02 yaw=70 go=0,1 seed=11\nsway chick neck1,neck2,neck3 5 6 0 1.6 .1\nanimal chickb kind=edmontosaurus age=0 size=.085 at=3.45,61.25,.02 yaw=190 go=0,2 seed=12\nsway chickb neck1,neck2,neck3 6 -7 0 1.3 .5\nanimal chickc kind=edmontosaurus age=0 size=.08 at=3.0,60.45,.05 yaw=140 go=0,1.2 seed=13\nsway chickc neck1,neck2,neck3 4 8 0 2.1 .7\nnest at=3.0,61.0 r=.95 high=.26 eggs=17 egg=.075,.058 seed=3 straw=300\n"
 },
 "nest": {
  "pull": 9.81,
  "text": "# A duck-billed mother at her nest; the bowl, the eggs in rings and the rotting plants for warmth are known from Maiasaura (source 30); for Edmontosaurus itself no nest is known\nplace nesting-ground\ncamera eye=-1.9,56.4,2.3 look=4.4,62.3,.75 fov=50 size=1600,900\nview sun 232 16\nanimal mother kind=edmontosaurus at=8.0,64.2 yaw=197 go=0,1 seed=6\nbend mother neck1,neck2,neck3 -16 0 0\nbend mother neck4,neck5,neck6,neck7 -15 -4 0\nbend mother head -16 0 0\nanimal chick kind=edmontosaurus age=0 size=.085 at=2.62,60.75,.02 yaw=70 go=0,1 seed=11\nanimal chickb kind=edmontosaurus age=0 size=.085 at=3.45,61.25,.02 yaw=190 go=0,2 seed=12\nanimal chickc kind=edmontosaurus age=0 size=.08 at=3.0,60.45,.05 yaw=140 go=.35,1.2 seed=13\nnest at=3.0,61.0 r=.95 high=.26 eggs=17 egg=.075,.058 seed=3 straw=300\n"
 },
 "old-rock": {
  "pull": 9.81,
  "text": "# Today. River sand of 67 million years ago, turned to stone: a hunter's trail with one long step over a small bowl, and a horned one weathering out beside it\nplace old-rock\ncamera eye=3.0,-5.6,1.95 look=11.5,2.2,.3 size=1600,900 fov=58\nview spp 14\nview sun 128 12\nanimal found kind=triceratops bones=1 rest=1 at=13.4,6.4,-1.98 yaw=163 seed=4 tone=.36,.26,.17\nbend found neck1,neck2 14 10 0\n"
 },
 "ossar-hall": {
  "pull": 5.6,
  "imagined": true,
  "text": "# The hall of those before: a ring walked round once; in its court stands a bridge-necked giant of an older age\nplace ossar-town\ncamera eye=-18.4,29.0,1.7 look=-25.9,40.6,2.5 size=1600,900 fov=70\nview spp 12\nview sun 285 52\nanimal giant kind=spanneck bones=1 rest=1 seed=3 size=.8 at=-21.4,38.1 yaw=160\nanimal hunter kind=twintail bones=1 rest=1 seed=4 size=.95 at=-27.0,52.4 yaw=186\nanimal teacher kind=ossar rest=1 seed=5 at=-23.6,36.2 yaw=118\nbend teacher neck1,neck2 10 0 0\nbend teacher head 14 0 0\nbend teacher arma.r 70 0 0\nbend teacher armb.r 60 0 0\nanimal pupil kind=ossar rest=1 seed=22 size=.5 at=-25.4,36.3 yaw=95\nbend pupil neck1,neck2,neck3 8 0 0\nbend pupil head 18 0 0\nanimal pupilb kind=ossar rest=1 seed=25 size=.56 at=-22.0,36.0 yaw=140\nbend pupilb neck2 6 10 0\n"
 },
 "ossar-town": {
  "pull": 5.6,
  "imagined": true,
  "text": "# A yard of the Ossar towards evening: two sit on their heels with their tails over the saddles, one works with four hands, a young one watches, one comes home through the trees\nplace ossar-town\ncamera eye=5.6,21.2,1.55 look=2.6,28.4,1.05 size=1600,900 fov=52\nview spp 12\nview sun 205 21\nanimal maker kind=ossar rest=1 seed=3 at=4.84,28.3,-.42 yaw=204\nbend maker hinda 48 0 0\nbend maker hindb -74 0 0\nbend maker hindc 12 0 0\nbend maker hindd 14 0 0\nbend maker arma 26 0 0\nbend maker armb 42 0 0\nbend maker finea 6 0 0\nbend maker fineb 22 0 0\nbend maker neck4,neck5,neck6 -16 0 0\nbend maker head -22 0 0\nanimal old kind=ossar rest=1 seed=11 at=3.25,29.35,-.42 yaw=274 size=1.02 tone=.9\nbend old hinda 48 0 0\nbend old hindb -74 0 0\nbend old hindc 12 0 0\nbend old hindd 14 0 0\nbend old neck2,neck3 0 -9 0\nbend old head -6 -14 0\nanimal young kind=ossar rest=1 seed=21 size=.55 at=3.3,27.0 yaw=30\nbend young neck5,neck6 8 0 0\nbend young arma 30 0 0\nanimal comer kind=ossar seed=8 go=.9,1.35 at=1.7,24.3 yaw=35\nbend comer arma 30 0 0\nbend comer armb 50 0 0\n"
 },
 "run": {
  "pull": 9.81,
  "text": "# Microraptor at a run\ncamera aim=a,trunk2 steady=1 off=.35,-1.25,.12 shift=-.03,0,-.05 fov=42 size=960,540\nview sun 318 20\nview spp 5\nview shaded 1\nanimal a kind=microraptor go=1.9,2 seed=2 fine=1.4 coarse=1.2\n"
 },
 "scale-elsewhere": {
  "pull": 5.6,
  "imagined": true,
  "text": "# The six imagined ones and a person of 1.75 m at one scale. INVENTED\ncamera eye=0,-900,40 look=0,0,5.6 fov=3.45 size=3200,1240\nview sun 292 38\nview haze 0\nview cloud 0\nview shaded 1\nview spp 12\nanimal tallwalker kind=tallwalker rest=1 at=-22,8 coarse=1.6\nanimal spanneck kind=spanneck rest=1 at=-6.5,8 coarse=1.6\nanimal twintail kind=twintail rest=1 at=15.4,8 coarse=1.4\nanimal kilnback kind=kilnback rest=1 at=21.5,-4 coarse=1.4\nanimal reedhorn kind=reedhorn rest=1 at=8.6,-4 coarse=1.4\nanimal ossar kind=ossar rest=1 at=-10,-4 coarse=1\nanimal person kind=person rest=1 at=-6.5,-4 coarse=1\n"
 },
 "scale": {
  "pull": 9.81,
  "text": "# Nine animals and a person of 1.75 m at one scale, seen from far off through a long lens. The flying one and the swimming one are no dinosaurs\ncamera eye=0,-900,40 look=0,0,4.6 fov=3.45 size=3200,1240\nview sun 292 38\nview haze 0\nview cloud 0\nview shaded 1\nview spp 12\nanimal brachiosaurus kind=brachiosaurus rest=1 at=-12,20 coarse=1.6\nanimal edmontosaurus kind=edmontosaurus rest=1 at=-20.5,2 coarse=1.6\nanimal quetzalcoatlus kind=quetzalcoatlus rest=1 at=8,20,6.6 yaw=318 coarse=1.6\nanimal tyrannosaurus kind=tyrannosaurus rest=1 at=17,20 coarse=1.6\nanimal elasmosaurus kind=elasmosaurus rest=1 at=16,20,8.6 coarse=1.6\nanimal triceratops kind=triceratops rest=1 at=-8.5,2 yaw=-14 coarse=1.6\nanimal stegosaurus kind=stegosaurus rest=1 at=2.5,2 coarse=1.6\nanimal borealopelta kind=borealopelta rest=1 at=14,2 coarse=1.6\nanimal person kind=person rest=1 at=8.6,2 coarse=1\nanimal microraptor kind=microraptor rest=1 at=10.3,2 coarse=1\nbend quetzalcoatlus root 0 0 24\n"
 },
 "w30-kilnback": {
  "pull": 7,
  "imagined": true,
  "text": "# Kilnbacks stand with their fins edge on to the sun. INVENTED, world w30\nplace w30-stones\ncamera size=1600,900 fov=46\nview spp 14\nview sun 292 26\nanimal near kind=kilnback at=7.6,8.6 yaw=172 seed=3 go=.7,2.2\nanimal b kind=kilnback at=12.5,21.5 yaw=140 seed=7 go=.8,1.2 size=.95\nbend b neck1,neck2 -14 0 0\nbend b head -12 0 0\n"
 },
 "w34-reedhorn": {
  "pull": 5.6,
  "imagined": true,
  "text": "# Reedhorns call along the wood's edge. INVENTED, world w34\nplace w34-river\ncamera size=1600,900 fov=46\nview spp 14\nview sun 262 15\nanimal near kind=reedhorn at=27.6,46.4 yaw=162 seed=3 go=0,1\nbend near neck3,neck4,neck5 7 0 0\nanimal b kind=reedhorn at=31.5,53.5 yaw=140 seed=6 go=.8,2.1\nanimal c kind=reedhorn at=36.5,51.0 yaw=262 seed=7 go=0,2 size=.95\nanimal young kind=reedhorn at=27.0,51.5 yaw=190 seed=8 go=.9,1.4 size=.5\nbend b neck2,neck3,neck4 0 16 0\n"
 },
 "w34-spanneck": {
  "pull": 5.6,
  "imagined": true,
  "text": "# Spannecks cross the fern flat; a tallwalker behind them feeds in the crowns. INVENTED, world w34\nplace w34-river\ncamera size=1600,900 fov=58\nview spp 14\nview sun 262 19\nanimal near kind=spanneck at=52,59 yaw=146 seed=3 go=1.0,2.2 coarse=1.2\nanimal small kind=spanneck at=37,57 yaw=142 seed=9 go=1.0,1.2 size=.42 coarse=1.2\nbend near neck8,neck9,neck10 0 -9 0\n"
 },
 "w34-tallwalker": {
  "pull": 5.6,
  "imagined": true,
  "text": "# Tallwalkers at the edge of the wood. INVENTED, world w34\nplace w34-river\ncamera size=1600,900 fov=62\nview spp 14\nview sun 262 24\nanimal near kind=tallwalker at=54,64 yaw=140 seed=3 go=1.6,2.2 coarse=1.2\nanimal far kind=tallwalker at=74,92 yaw=95 seed=8 go=1.4,3.1 coarse=1.6 size=.95\nanimal herd kind=reedhorn at=36.5,58.5 yaw=160 seed=2 go=.9,1.2\n"
 },
 "w34-twintail": {
  "pull": 5.6,
  "imagined": true,
  "text": "# A twintail turns after a reedhorn, its tails thrown apart. INVENTED, world w34\nplace w34-river\ncamera size=1600,900 fov=46\nview spp 14\nview sun 262 17\nanimal hunter kind=twintail at=27.0,46.6 yaw=66 seed=3 go=5.0,1.7\nanimal prey kind=reedhorn at=37,60 yaw=120 seed=5 go=5.0,1.3\n"
 },
 "walk": {
  "pull": 9.81,
  "text": "# Tyrannosaurus at its easy walk (1.28 m/s, source 8): the camera goes along\ncamera aim=rex,trunk3 steady=1 off=3,-15,-.9 shift=-.8,0,-.9 fov=42 size=960,540\nview sun 318 16\nview spp 5\nview haze .3\nview cloud .35\nview shaded 1\nanimal rex kind=tyrannosaurus go=1.28,2 seed=3 fine=1.25 coarse=1.3\nsway rex jaw -2.5 0 0 3.1 .2\nsway rex neck6,neck7 1.4 2.2 0 4.6 .4\n"
 },
 "horse-face": {
  "pull": 9.81,
  "pelts": true,
  "text": "camera aim=horse,eye.r off=.75,-1.25,.10 shift=.03,.05,-.03 fov=30 size=1600,1000\nview sun 300 24\nview spp 24\nview cloud .2\nanimal horse kind=horse pose=horse-stand seed=4 cond=-.1 budget=1.8\n"
 },
 "horse-trot": {
  "pull": 9.81,
  "pelts": true,
  "text": "# A mare trots past; muscle and skin work under a short coat\ncamera off=.5,-5.2,.25 fov=36 size=960,540\nview sun 305 22\nview spp 10\nview cloud .2\nview shaded 1\nanimal mare kind=horse pose=rest seed=4 at=0,0 budget=.9 mass=520\nact 0 speed=3.6\n"
 },
 "horse": {
  "pull": 9.81,
  "pelts": true,
  "text": "camera eye=1.6,-4.6,1.55 look=.18,0,1.12 fov=38 size=1600,1000\nview sun 300 24\nview spp 24\nview cloud .2\nanimal horse kind=horse pose=horse-stand seed=4 cond=-.1 budget=1.8\n"
 },
 "horses": {
  "pull": 9.81,
  "pelts": true,
  "text": "# Wild horses on the steppe toward evening. The near mare has heard something; her foal stands behind her, another grazes on.\nland out/steppe.land\ncamera eye=-1.2,-1.0,1.25 look=-5.4,-4.4,1.25 fov=40 size=1600,1000\nview sun 118 9\nview spp 24\nview cloud .35\nview haze .16\nview rad 4\nview soft .5\nview shaded 1\nanimal mare kind=horse pose=horse-alert seed=4 cond=.1 at=-5.0,-4.6 yaw=152 budget=1.6\nanimal grazer kind=horse go=0,6 graze=1 seed=9 cond=.2 at=-9.9,-3.9 yaw=70 budget=.9 mass=520\nanimal foal kind=horse age=.22 pose=horse-stand seed=12 at=-6.3,-7.0 yaw=-20 budget=.9\n"
 },
 "wolf-face": {
  "pull": 9.81,
  "pelts": true,
  "text": "camera aim=wolf,eye.r off=.55,-.80,.06 shift=.03,.05,-.03 fov=26 size=1600,1000\nview sun 300 20\nview spp 24\nview cloud .2\nanimal wolf kind=wolf male=1 winter=1 pose=wolf-stand seed=5 budget=1.8\n"
 },
 "wolf-walk": {
  "pull": 9.81,
  "pelts": true,
  "text": "camera off=.4,-2.5,.18 fov=36 size=960,540\nview sun 305 20\nview spp 10\nview cloud .2\nview shaded 1\nanimal wolf kind=wolf male=1 winter=1 pose=rest seed=5 at=0,0 budget=.9 mass=38\nact 0 speed=1.2\n"
 },
 "wolf": {
  "pull": 9.81,
  "pelts": true,
  "text": "camera eye=.85,-2.9,.95 look=.12,0,.50 fov=32 size=1600,1000\nview sun 300 20\nview spp 24\nview cloud .2\nanimal wolf kind=wolf male=1 winter=1 pose=wolf-stand seed=5 budget=1.8\n"
 },
 "wolves": {
  "pull": 9.81,
  "pelts": true,
  "text": "# Three wolves on a scent in the winter wood\nland out/winter.land\ncamera eye=35.03,2.53,.78 look=29.9,-.34,.42 fov=46 size=1600,1000\nview sun 95 16\nview snow .95\nview spp 24\nview cloud .15\nview haze .14\nview rad 4\nview soft .5\nview shaded 1\nanimal nose kind=wolf male=1 winter=1 pose=wolf-sniff seed=5 at=31.58,-0.10 yaw=-28 budget=1.6 dust=.05 sink=.05\nanimal eye kind=wolf winter=1 pose=wolf-look seed=11 at=29.40,0.49 yaw=-8 budget=1.3 sink=.05\nanimal third kind=wolf male=1 winter=1 go=2.3,5.1 seed=23 at=28.43,-3.24 yaw=5 budget=.9 mass=38 sink=.05\n"
 },
 "near-tyrannosaurus": {
  "pull": 9.81,
  "text": "camera aim=a,head off=2.192,-1.974,.25 shift=0,0,0 fov=50 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=tyrannosaurus seed=3 rest=1 fine=.7\n"
 },
 "near-brachiosaurus": {
  "pull": 9.81,
  "text": "camera aim=a,head off=1.816,-2.325,.25 shift=0,0,0 fov=46 size=1600,1000\nview sun 318 26\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=brachiosaurus seed=3 rest=1 fine=.7\n"
 },
 "near-triceratops": {
  "pull": 9.81,
  "text": "camera aim=a,head off=1.974,-2.192,.25 shift=0,0,0 fov=50 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=triceratops seed=3 rest=1 fine=.7\n"
 },
 "near-edmontosaurus": {
  "pull": 9.81,
  "text": "camera aim=a,head off=1.896,-2.260,.25 shift=0,0,0 fov=50 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=edmontosaurus seed=3 rest=1 fine=.7\n"
 },
 "near-stegosaurus": {
  "pull": 9.81,
  "text": "camera aim=a,trunk3 off=1.692,-2.416,.25 shift=0,0,0 fov=74 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=stegosaurus seed=3 rest=1 fine=.7\n"
 },
 "near-borealopelta": {
  "pull": 9.81,
  "text": "camera aim=a,trunk4 off=1.200,-2.695,.25 shift=0,0,0 fov=70 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=borealopelta seed=3 go=.7,2.2 fine=.7\n"
 },
 "near-microraptor": {
  "pull": 9.81,
  "text": "camera aim=a,trunk2 off=1.385,-2.605,.25 shift=0,0,0 fov=17 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=microraptor seed=3 rest=1 fine=.7\n"
 },
 "near-quetzalcoatlus": {
  "pull": 9.81,
  "text": "camera aim=a,head off=1.563,-2.502,.2 shift=.2,0,0 fov=50 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=quetzalcoatlus seed=3 rest=1 fine=.7\n"
 },
 "near-elasmosaurus": {
  "pull": 9.81,
  "text": "camera aim=a,head off=1.816,-2.325,.35 shift=-.25,0,0 fov=34 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=elasmosaurus seed=3 rest=1 fine=.7\n"
 },
 "near-spanneck": {
  "pull": 5.6,
  "imagined": true,
  "text": "camera aim=a,head off=1.563,-2.502,.25 shift=0,0,0 fov=50 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=spanneck seed=3 rest=1 fine=.7\n"
 },
 "near-twintail": {
  "pull": 5.6,
  "imagined": true,
  "text": "camera aim=a,trunk4 off=1.816,-2.325,.25 shift=.4,0,.1 fov=74 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=twintail seed=3 rest=1 fine=.7\n"
 },
 "near-kilnback": {
  "pull": 7,
  "imagined": true,
  "text": "camera aim=a,trunk5 off=1.816,-2.325,.25 shift=-.2,0,.4 fov=76 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=kilnback seed=3 rest=1 fine=.7\n"
 },
 "near-reedhorn": {
  "pull": 5.6,
  "imagined": true,
  "text": "camera aim=a,head off=1.475,-2.555,.25 shift=-.3,0,.1 fov=56 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=reedhorn seed=3 rest=1 fine=.7\n"
 },
 "near-tallwalker": {
  "pull": 5.6,
  "imagined": true,
  "text": "camera aim=a,head off=1.563,-2.502,.25 shift=0,0,0 fov=50 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=tallwalker seed=3 rest=1 fine=.7\n"
 },
 "near-ossar": {
  "pull": 5.6,
  "imagined": true,
  "text": "camera aim=a,trunk4 off=1.650,-2.446,.25 shift=0,0,0 fov=44 size=1600,1000\nview sun 300 24\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=ossar seed=3 rest=1 fine=.7\n"
 }
};
