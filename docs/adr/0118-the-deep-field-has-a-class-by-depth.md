# 0118. The deep field has a class by depth

Status: Proposed

## Context

ADR 0113 sized the sky as a real one is. What the galaxies are still came from v21's flat pick over every drawing, whatever the depth; ellipticals drawn as flat discs went to hair-thin lines edge-on (a floor of 0.12); the deep field ran undimmed behind the host's own bright disc; and foreground stars were all the one ink.

## Decision

Under `skyAuto` (0 in the core, 1 on the page):

- **Class by depth** (`ownCatalogue`, model tier). Each `whole` drawing is a spiral (spiral, barred, flocculent, edge-on), smooth or irregular (irregular, chain, merger, disturbed, plus the `env` and `companions` sheets); `arms` drawings are spirals. A galaxy at depth t ∈ [0, 1] across the shell is a spiral with weight 0.55 − 0.4t, smooth with 0.30 − 0.2t, irregular with the rest. The class takes v21's own item draw; the pick within it one appended draw, so every other draw is where it was.
- **A floor under the ellipticals' width.** Smooth drawings carry `SMOOTH_FLAG` (bit 30) in the item words and are laid on the plate at least 0.5 as wide as long (`orient`'s floor, 0.12 otherwise), in both engines.
- **Thinning at the host.** A galaxy at plate distance d from the host's projected centre is kept with probability 0.15 + 0.85 (d / (3.2·scale))², up to 1; which go is an integer hash of its number (`hashUnit`, exact in f32 and u32), so the cut does not move with the view. `SkyDesc.thin` (the sky uniform's former `pad0`) holds the extent; 0 is off.
- **Foreground star tints.** Each star takes a ramp tint 2–10, a power law that favours the cool end, in the sprite's alpha as a dot does (alpha + 2·tint, ADR 0091); word 6 of the catalogue entry. Stars of the colour plate take the ramp's inks, the other plates their one ink.

With the flag at 0 the item words, culls and alphas are v21's.

## Not done

A per-pixel dimming by the host's real surface density (the thinning is by plate distance); the class of the `env` sheet's drawings is a guess from the sheet, not a measured type.
