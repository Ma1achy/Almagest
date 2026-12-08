# 0113. The sky is drawn by depth

Status: Proposed

## Context

v21's deep field draws every background galaxy 1.4–4.6 units across whatever its depth, its foreground stars 16–42 px with a random spike angle each, and its companions 0.4–0.8 of the host at 3.4–4.6 units. Real fields differ: galaxies are mostly small and the farther ones smaller; stars follow a steep luminosity function (many faint, few bright) and every spike shares the telescope's angle; satellites are a tenth or so of their host's size.

## Decision

A flag `skyAuto` ("Natural deep field, stars and companions", 0 in the core, 1 on the page), applied in `ownCatalogue` (model tier, so both engines read the same picks and no shader changes):

- background size `0.6 + 3·u^2.2`, scaled by `1 − 0.35·depth` across the shell;
- star size `14·u^(-1/3)` capped at 90 (N(>F) ∝ F^-1.5 with flux ∝ size²) and a single spike angle (0);
- companions 0.2–0.5 of the host, 5–10 units out, stretched along the polar axis (×1.4 rather than ×0.7).

Draw counts and order are unchanged, so with the flag at 0 the catalogue is v21's, bit for bit.

## Not done

Choosing the drawing class by depth, thinning deep-field marks over the host's surface density, an axis-ratio floor for ellipticals and temperature tints for stars need kernel changes on both engines and stay open.
