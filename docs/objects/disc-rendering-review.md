# How accretion discs are rendered: a review (23 Dec 2026)

Input to `disc-volume.md`. About 100 sources in five groups. The question: what makes a disc look like a glowing body, how is it done, what does it cost, where does it cheat, and what do we take.

**Reading levels.** TEXT = passages read in the paper's own words. FULL / PART = all or part of the page read through a text-extraction tool, so small details could be slightly off. ABSTRACT, SECONDHAND as they say. DERIVED = our arithmetic. **Pictures were not opened**: visual statements come from captions and prose. Numbers marked ✔ were opened a second time for this document because the build depends on them.

## 1. The answer in short

1. **The best film disc is a sculpted volume of density and colour, thin enough to see into, with procedural detail added near the camera and glare from a measured lens.** It has one temperature (4500 K) and its shifts were switched off. (James et al.)
2. **The best science-based look is knots that are born, sheared into arcs and die.** That look and the cure for endless winding are the same thing. (NASA/Schnittman; Lee & Gammie; Beckwith et al.)
3. **Almost all real-time discs are a plane or a thin slab with noise in (ln r, azimuth).** We found no published timing for a disc that is volumetric, sheared and scattering. Nearly nobody lights the disc with its own centre, and nobody describes shadows inside it. That is open ground, and the physics asks for it.
4. **Simulated discs are calm in the middle and violent at the skin.** Density varies by a factor of 2 at the midplane ✔ and by 10 each way at the photosphere ✔. An opaque disc is seen at its skin, so noise deep inside is wasted work.
5. **Structure is short-lived.** Lumps last about 0.3 orbit ✔ and lie about 9 to 17 degrees off the orbit direction ✔. Age and tilt are one number: tan(pitch) = 1/(3 pi x age in orbits) (DERIVED).
6. **Exposure and glare decide whether it reads as light.** Every good picture applies glare to unclipped light, then a curve that whitens highlights.

## 2. Film, agency and historic pictures

| Source | Draws and how | Why it looks good | Cost | Physically wrong | We take |
|---|---|---|---|---|---|
| James, von Tunzelmann, Franklin, Thorne 2015, *Lensing by spinning black holes… Interstellar*, arXiv 1502.03808 (TEXT for the disc parts) | Three discs: a painted plane; a volume of ~17 million cells of density and colour, mip-mapped, stepped one cell at a time at the two nearest mip levels; a close-up version that adds fractal texture finer than a cell | sculpted, marginally opaque gas; filtering by beam width; warm colour; veiling glare from a measured lens | 30 min to hours per 23 Mpixel frame on 10 cores; close-ups slowest | one temperature 4500 K; shifts and beaming off (frequency factors 1.5 and 0.4 would apply); spin cut to 0.6 | coarse field + procedural detail; footprint filtering; glare on linear light; shifts as separate switches |
| Same authors, *Wormhole*, 1502.03809 (FULL) | no disc; painted sky with bright layers and dark channels | dark lanes give depth | - | - | dark lanes matter as much as bright |
| Luminet 2015, 1503.08305 (TEXT) | critique of the film disc | - | - | says uniform brightness is impossible | keep the lopsided brightness |
| fxguide; CERN Courier; press (FULL) | production notes; no recipe for the gas | - | large farm | figures conflict with the paper | nothing more |
| Schnittman / NASA Goddard 2019 single disc (FULL page) | thin disc round a still hole; knots form, shear and fade | light and dark arcs, nested thin rings, one bright side | not stated | flat; how the knots were made is not published | born, sheared, dying knots |
| Schnittman & Powell 2021 paired discs (FULL page) | 2e8 + 1e8 solar masses, one red and one blue | colour says which disc the light came from | about a day on 2% of 129,000 cores | colours chosen for clarity | tint only when labelled |
| Schnittman & Powell 2024 plunge (FULL pages) | camera falls into a 4.3e6 hole with disc | speed brightens and whitens the view ahead | 5 days on 0.3% of the same machine | texture method not stated | aberration for a moving camera |
| Hurt / NASA "Black hole with accretion disk" (FULL page) | simplified optical model | ripples, bright inner edge | - | not relativistic tracing | - |
| Luminet 1979, told in Luminet 2019, 1902.11196 (TEXT) | flux of a Page-Thorne disc drawn as ink dots | smooth gradient to dark at the inner edge, one-sided crescent, thin second image | hours of IBM 7040, dots by hand | no colour, no structure | the light balance everything must keep |
| Fukue & Yokoyama 1988 (SECONDHAND) | first false colour by temperature | - | - | false colour | - |
| Marck 1989-96 (SECONDHAND via Luminet) | orbiting camera; disc made part-transparent on purpose | second image and stars show through | - | colour is arbitrary | transparency gives depth |
| Müller & Frauendiener 2012, 1206.4259 (PART) | thin disc from tables | - | 40 to 400 fps on 2008-2010 cards | no texture | a correctness target |
| Riazuelo 2015, 1511.06025 (PART) | stars and sky only | star blobs sized by brightness | - | no disc | bright stars drawn larger |
| Hamilton, Black Hole Flight Simulator (FULL page) | relativistic volume rendering inside and out, float output | - | private code | recipe not published | - |
| Davelaar, Bronzwaer et al. 2018, VR, 1811.08369 (FULL) | camera inside a simulated hot flow; four radio bands averaged as colours | seeing gas from within | 2000x1000, 8600 frames | invented colour, axisymmetric gas to avoid nausea | one colour map per band |

ESO/EHT films and planetarium shows: no account of how their discs were built was found.

## 3. Real-time and hobby work

| Source | Texture and volume | Edges | Colour and beaming | Glare and curve | Turning | Cost | Cheats or faults | Take |
|---|---|---|---|---|---|---|---|---|
| Bruneton 2020, 2010.08735 (TEXT) | plane; sum of long arcs on precessing orbits | alpha ramps over 20% | blackbody at shifted T, table | mip filters fitted to an eye-glare law | arcs orbit rigidly, never wind; earlier time per crossing | GTX 960 1080p: disc 0.7-1.9 ms, glare 1.1 ms | flat, no spin | arcs, retarded time, mip glare |
| Antonelli, *Starless* (FULL) | plane | - | temperature scaled to ~1e4 K | bloom "hardly sufficient" | - | 10-20 min per 1080p, CPU | says honest range clips to white | exposure is the hard part |
| J. Javier, WebGL write-up (FULL) | plane, fBm in (ln r, co-rotating azimuth) at 2-3 crossings | - | beaming exponent 3.3, clamped to 2:1 | bloom masked out of the shadow | two copies cross-faded every 20 s everywhere | 190-340 steps | clamped beaming, masked glare | cross-fade; count clipped pixels |
| Fable Kerr/Schwarzschild tutorials (FULL) | slab of sheared fractal noise, marched, step 0.085 in the slab | exponential fall | g^3, T ~ r^-3/4 | ACES | Kepler rate; winding not discussed | 300-380 steps | - | root-find thick hits, sum thin gas |
| adriwin06 fork docs (FULL) | log-normal density exp(sigma noise), sigma 0.4-1, clamped 20:1; 15% height variation; thick, slim, thin modes | Gaussian height | D^3 or a clamped "cinematic" law | AgX/ACES + bloom | not described | 28-600 steps | returning light by rule of thumb | log-normal density, varied height |
| J. Walker (FULL) | 64 steps in a slab; radial + Cartesian noise, 16 octaves each | - | ad hoc | - | - | 0.7 s per 4K sample | emission is art | mix streaks with round noise so it is not combed |
| shadcn accretion shader (FULL) | 96 steps, folded sines | - | fixed palette | whitened | winds | M2 Max: 1.7 ms at 1280x720 x0.75 (vendor's figure) | decorative | order of cost |
| Godot shader (FULL) | 200 steps, noise > 0.65 boosted | inner 0.15 fade | palette | - | rigid scroll | - | no shear | - |
| blackhole_renderer, Rust (FULL) | 400 steps, streaks | - | - | Reinhard | - | - | gas far inside the last orbit | - |
| i-geng ray marcher (FULL) | painted texture, feathered alpha | soft | none | 4-level bloom, subtle one kept | - | 6.5 h per frame on 10 cores | painted | keep glare subtle |
| Gargantua, three.js (PART) | thin slab, fBm | - | g^4 | mip bloom, ACES | - | - | banding where a grazing step jumps the slab; seam in the angle | clip steps to height; no angle seam |
| Anderson, Unity (README) | 3D noise | - | - | - | - | - | seam in the angle | - |
| oseiskar (FULL) | plane | - | CIE blackbody table | - | - | - | no texture | - |
| Blender: Sigma B, remake, v6 threads (FULL pages) | volume shader, scatter + emission | - | - | compositing | - | 37 min at 4K, laptop RTX 3070 | "very homogeneous" before variation was added | variation at every scale |
| Unity VFX, z4gon (FULL) | sprites | - | - | bloom | twirl | - | illustration | - |
| SpaceEngine notes (FULL + extract) | volumetric discs, low resolution then upscaled | - | - | spikes on the hottest spot | - | "huge" for thin gas | - | thin gas is the costly case |
| vaidikv 2D fake (FULL) | noise to the 6th power | - | - | - | - | - | flat | - |
| US 7724258 (PART) | flow-carried textures with timed resets | - | - | - | weight abs(sin pi t), faster resets where strain is larger | - | a patent: our method differs (squares sum to one, seeds per ring) but have it checked before release | - |

Refused, dead or unread: van Hoorn's tutorial, DNEG's PDF, two listings; Holloway not found.

## 4. Volume and noise craft

| Source | What it gives | We take |
|---|---|---|
| Schneider & Vos 2015, Horizon clouds (PART) | two-level march, detail erodes only edges; ~2 ms on PS4 | big steps outside, fine steps inside |
| Nubis deck (PART); Nubis Cubed 2023 (ABSTRACT) | density remaps, compressed distance fields | a height bound for skipping |
| Hillaire 2016, Frostbite (PART) | exact step integral for constant source; 0.8 ms at 720p on Xbox One | same integral |
| Toft, Bowles, Zimmermann 2016, 1609.05344 (FULL) | 8 jittered steps + history replace 128; jitter tripled cost through cache misses | keep baked textures small |
| Wrenninge et al. 2013, Oz (SECONDHAND) | octaves for many scatterings | not right for a self-lit slab |
| Unreal cloud docs (PART) | conservative density input | same |
| PBR book 4e (PART); Kettunen et al. 2021 (PART) | unbiased tracking; jittered march is biased slightly to too clear | truth check |
| Kulla & Fajardo 2012 (ABSTRACT) | equal-angle samples round a light | later, for gas near the disc |
| GPU Gems ch. 6, fire (PART); Nguyen, Fedkiw, Jensen 2002 (ABSTRACT + student account) | additive fire looks cheap; absorb too; adapt white to the flame | march emission with absorption |
| Heckel cloud write-up (PART) | half resolution + blue noise nearly identical | same |
| Lee & Gammie 2021, *inoisy*, 2011.07151 (PART/FULL) | disc = exp of a sheared Gaussian field; pitch 20 deg, ratio 10:1, one orbit (choices, not measurements) | the form of our field |
| Guan et al. 2009, 0901.0273 (FULL) | measured lengths; see section 5 | fine scale |
| Perlin & Neyret 2001 (page FULL, paper SECONDHAND) | rotating gradients look like plasma, moving in time like cloud | later option |
| Neyret 2003; Yu et al. 2009 (ABSTRACT) | advected textures regenerated by strain | patch life in local orbits |
| Vlachos 2010; Catlike Coding (PART) | two half-phase layers | but weights that sum to one lose half the variance in mid-fade: that is the pulse |
| Heitz & Neyret 2018 (SECONDHAND) | blend Gaussians by the square root of squared weights | squares sum to one |
| Wronski 2025, 2502.13945 (PART) | per-band blends avoid ghosts | - |
| Bridson 2007 (FULL); Kim et al. 2008 (ABSTRACT); Quilez (PART) | curl noise, added detail, warps; strong double warp looks marbled | one mild warp |
| Cameron, *gaseous-giganticus* (PART) | simulated bands | breaks "any time t" |
| Davis & El-Abd 2019, 1809.05134 (PART) | colour correction f 1.4-2, flux unchanged: B(fT)/f^4 | already in disc-elements |
| Kawabata & Limaye 2011 (PART) | H function: edge-on 0.34 of face-on | check |
| Heng et al. 2014 (PART) | two-stream | slanted-light formula |
| Spencer et al. 1995 (SECONDHAND); Ritschel 2009 (ABSTRACT); Talvala 2007 (ABSTRACT) | eye glare; its constants could not be confirmed | do not quote constants |
| Sandin 2014, 1406.5508 (PART) | telescope wings fall as r^-1.6 to r^-2.6 and hold 6.5 to 8%, up to 30% | glare 6 to 12%, slope -2 |
| LearnOpenGL bloom after Jimenez (PART) | no threshold, mip chain | same |
| Khronos Neutral, AgX in three.js, Narkowicz ACES (PART) | display curves | AgX-like shoulder |
| Espenak eclipse table (PART); CML fire thread (SECONDHAND) | prominence to outer corona is 12 stops; expose under the flame | say when the sky is lifted |
| Wolfe et al. 2021 (PART) | space-time blue noise | engine jitter |

## 5. What simulated discs look like

| Source | Setting | Numbers used here |
|---|---|---|
| Beckwith, Armitage, Simon 2011, 1105.1789 (PART ✔) | global MHD, H/R 0.07 | density 3 / 0.38 / 1 H long, wide, tall; magnetic 2 / 0.25 / 0.13 H (to 1/e^2); tilt 9 deg; times 0.05 orbit small to 0.5 orbit large. The abstract says 2.5 and 1.5 H for field and motion: unreconciled |
| Guan, Gammie et al. 2009 (FULL) | local boxes | field 0.32 / 0.05 / 0.05 H, tilt 15 deg |
| Davis, Stone, Pessah 2010 (FULL) | layered boxes | field tilt 15-18 deg; reversals every 6-10 orbits |
| Hirose, Krolik, Blaes 2009, 0809.1708 (FULL ✔) | radiation-dominated box | density exponential, scale 0.8 H; photospheres at 2.0 H (thermal) and 3.3 H (scattering); midplane contrast at most 2 |
| Blaes et al. 2011 (FULL) | same | light magnetised gas rises over 5-10 orbits |
| Blaes, Hirose, Krolik 2007, 0705.0314 (PART ✔) | same | photosphere density 10x above and below the mean; shock streaks 0.2 H wide at 3-4 H; dense gas in field-line troughs, light gas on crests |
| Davis et al. 2009 (PART) | light through those boxes | temperature varies less than density; clumps soften the spectrum 3-12% |
| Turner 2004; Turner et al. 2005 (FULL, PART) | radiation boxes, photon bubbles | light escapes through thin columns, up to 5x faster |
| Jiang, Stone, Davis 2014 corona; 2014, 2019 super-Eddington; Jiang et al. 2019 sub-Eddington; Jiang & Blaes 2020 (FULL) | global radiation MHD | photosphere 6 deg up at 7% and over 14 deg at 22%; three spiral shocks when very bright; outflow 0.1-0.4 c |
| Huang et al. 2023; Zhang et al. 2025, 2026; Lancova et al. 2026 (FULL/PART) | near Eddington | thin sheet in a magnetic envelope, or puffy with photosphere at 0.7-1.1 R |
| Schnittman, Krolik, Noble 2013, 1207.2693 (PART ✔) and 2016 (FULL) | H/r 0.06, light by Pandurata | photosphere height/r 0.11, 0.19, 0.31, 0.43, 0.55 at 1, 3, 10, 30, 100% of Eddington; corona's share of light 40, 29, 19, 13, 9% |
| Noble 2010; Penna 2010; Zhu 2012; Reynolds & Miller 2009 (FULL/PART) | inner edge | 3.5-17% extra light from inside; temperature nearly flat through the fall; turbulence stops near 7-8 r_g without spin |
| Schnittman, Krolik, Hawley 2006, astro-ph/0606615 (PART ✔) | lumps in a global run | 25 deg long, 0.3 r wide, 0.15 r tall; life 0.3 orbit |
| Shiokawa 2012; Porth 2019; Tchekhovskoy 2011; Avara 2016; Ripperda 2022 (FULL/PART) | hot and magnetically arrested | H/R 0.25-0.3; open spirals; flares that blow a gap |
| Liska 2019, 2021, 2022; Musoke 2023; Kaaz 2023; White 2019 (FULL/PART) | tilted, torn | 2-3 separate rings, streamers, two shocks half a turn apart |
| Ju, Stone, Zhu 2016, 2017 (PART) | fed by a companion | two arms, density step 1.5-3, pitch ~ 1/Mach |
| Zhu & Stone 2018; Hopkins et al. 2024 (PART) | strongly magnetised | gas high above the plane, H/R ~0.1; ragged to z ~ R |
| Andalman 2022; Curd 2021 (PART) | torn-apart star | lopsided, eccentric 0.6-0.9 |
| Dexter & Agol 2011 (FULL) | flickering zones fitted to quasars | temperature scatter 0.35-0.5 dex wanted by data, 0.1-0.2 in simulations |
| Conroy et al. 2026 (PART) | arrested-flow films | arms 44 deg open; light delay changes this by 2 deg |

Nobody prints the spread of ln(density) by height. Ours (0.12 at the midplane, 0.95 at the skin) is DERIVED from the quoted extremes taken as 2 to 3 sigma.

## 6. Science ray tracers

All carry I/nu^3, with j/nu^2 and alpha nu along the affine path. None of them invents structure: they read simulations.

| Code | Rays and step | Gas along the ray | Delay / polarisation | Reported cost |
|---|---|---|---|---|
| Pandurata (1302.3214, PART) | adaptive RK5 | finds tau = 1, sends out hardened blackbody, Monte Carlo corona | no / yes | - |
| grtrans (1602.03184, PART) | exact, uniform in 1/r | >= 400 points, stops at tau 10 | - / yes | 1% error at 400 |
| ipole (1712.03057, FULL) | second order | analytic step, safe at high depth | no / yes | 256^2 in 8.6 s, 20 cores |
| RAPTOR (1801.10452, PART) | harmonic sum of three limits | front to back, can stop early | yes, under 5% change / no | 105,000 rays/s on a GPU |
| Blacklight (2203.15963, PART) | RK5(4), then cut to a longest proper length | exact exponential | yes / yes | 3.4e5 samples/s/thread |
| BHOSS (1907.09196, SECONDHAND) | high order | polarised transfer | - / yes | - |
| GYOTO (1109.4769, FULL) | adaptive RK4 | formal solution | - | 1000^2 in 15 min, one core |
| Odyssey (1601.02063, FULL) | RK5 on a GPU | with the ray | no | 1024^2 in 26 s, GTX 780 Ti |
| GRay (1303.5057, FULL) | RK4 | rays first | no | ~1 ns per ray-step |
| KERTAP (1505.02714, FULL) | RK5, events | surface only | - / yes | 500^2 in 45 min |
| Coport (2407.10431, PART) | tolerance only | one covariant equation | - / yes | - |
| AART (2211.07469, FULL) | exact, midplane crossings | sum of g^3 S; doubles resolution per image order | yes / no | - |
| Mahakala (2304.03804, FULL) | r/50 | linear | no | - |
| PATOKA (2202.11721, PART) | uses ipole | empties magnetised zones | no / yes | - |
| geokerr (0903.0620, FULL) | exact elliptic | points in 1/r or cos | - | 5-500x faster than stepping |
| Skylight (2206.06429, FULL) | tolerance 1e-8 | Monte Carlo or camera | - | - |

**Taken:** few large ray steps with many cheap gas samples between; optical depth in the gas's own frame; exact exponential update; stop at depth 7 to 10; field read at each sample's own earlier time, which costs nothing when the field is a formula.

## 7. Techniques ranked

Looks and truth out of 5 are judgements. Cost is per gas sample or per pixel.

| Technique | Looks | Truth | Cost | Verdict |
|---|---|---|---|---|
| March density with emission and absorption, source set by depth | 5 | 5 | samples x noise | **use** |
| Log-normal density from sheared, finite-life Gaussian patches | 5 | 4 | 2-4 patches x octaves | **use** |
| Glare on linear light, then a whitening curve | 5 | 5 | ~1 ms, exists | **use** |
| Contrast growing with height | 4 | 5 | free | **use** |
| Local heating varied, more light through thin columns | 4 | 4 | free, same noise | **use** |
| Baked light grid: depth above, shadow to the centre | 5 | 4 | small 3D texture | **use** |
| Disc lit by its own centre | 5 | 4 | one 2D table | **use**; nobody else found doing it properly |
| Filaments where two fields cross zero | 4 | 3 | one more field | use above the skin |
| Voxel disc by hand | 5 | 1 | memory | no: not procedural |
| Rigid orbiting arcs | 3 | 2 | per arc | only for a few long-lived arcs |
| Plane with texture | 2 | 2 | cheapest | far view only |
| Copying a simulation snapshot | 4 | 5 | large files, one state | no |
| Cloud lighting tricks | 3 | 1 | - | no: wrong material |
| Clamped beaming, one colour | 3 | 1 | - | no: pick a hole that is warm for real |

## 8. Ten things the best pictures have and ours do not

| # | Missing | Plan |
|---|---|---|
| 1 | **A skin with relief.** Ours is a sheet or a drum | marched density; photosphere falls where depth reaches 1; H from simulations |
| 2 | **Short sheared arcs at many scales.** Ours has long grooves, or round puffs | patches in (ln r, azimuth, height), life about 1 local orbit, 8 octaves |
| 3 | **Dark lanes as well as bright** | log-normal contrast 0.95 at the skin; dim skin over bright body |
| 4 | **Light from inside.** Bright gas shines through and between dark gas | source grows with depth; more flux through thin columns |
| 5 | **Real colour change** from white to amber to red | a 1e10 solar mass hole: computed 22,000 K down to 2,000 K inside 130 r_g |
| 6 | **Strong one-sided brightness** that still keeps detail | same hole; exposure set by the disc, no clamp |
| 7 | **The bright centre lighting the outer gas** | traced table of self-light x shadow grid |
| 8 | **Soft ends.** No rim, no cut at the last orbit | falling column inside; outside, light fades by itself as gas cools |
| 9 | **Glare that belongs to the source** | r^-2 wings, 6 to 12% of the light, on linear values |
| 10 | **Haze and loops above the disc** | exponential magnetised skin, filaments, thin scattering gas |

## 9. Build plan

1. Gas velocity, shifts and delay behind one interface, tested against the existing thin disc.
2. Turbulence field, tested for constant mean and variance at any time.
3. March with the depth-dependent source; the smooth case must return the tested flat-disc answer.
4. Baked depth and shadow; traced self-light.
5. Looks: at least five rounds on the 1e10 hole, each judged against section 8, then other masses, rates, spins, a companion-fed disc and a torn-apart star.
6. Steps against error, then the engine form.

## 10. Not verified

How NASA's knots were made; the film's glare width and exact opacity; ESO and planetarium methods; eye-glare constants; any count of visible streaks; photosphere roughness; density contrast in hot flows; any timing on our kind of machine. Photosphere heights use different definitions between papers.
