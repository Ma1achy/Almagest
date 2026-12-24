# Which steps of the shared look change the light's own colour

Finding: two steps do. The **5400 K white point** moves warm light towards grey and pale blue light towards stronger blue. The **colour step** (`chroma` 2.8 in
`looks.ts`, Signature) then raises the chroma of everything. Glare, stretch, contrast and local contrast hardly touch it.

Measured on one frame of the accretion disc, whose light is known (black bodies at the gas's temperature times the shift), with a port of the shared look
that agrees with an app frame to 0.8 of 255 levels on average, 23 at most. Chroma is Oklab chroma of the colour brought to luminance 1. "Black body" is the
nearest black body to the light that arrives.

| Place | Kelvin seen | Black body | Light | White point 5400 K | Glare | Colour step | Screen |
|---|---|---|---|---|---|---|---|
| Inner edge | 9299 | .053 | .055 | .085 | .086 | .126 | .101 |
| Middle | 3780 | .098 | .099 | .075 | .075 | .128 | .122 |
| Left side | 3478 | .116 | .116 | .093 | .093 | .156 | .141 |
| Top arc | 3157 | .137 | .137 | .116 | .115 | .181 | .155 |
| Foreground | 2426 | .195 | .196 | .179 | .173 | .239 | .190 |
| Outer gas | 2393 | .198 | .199 | .182 | .182 | .245 | .193 |

- The blue inner edge has almost twice the chroma of its light on screen (.101 against .055).
- White at 6500 K instead: inner edge .049 after the white point, .103 after the colour step, .085 on screen; middle .132; outer .199. The colour step alone
  still doubles the blue.
- Local contrast off: inner edge .110 on screen, middle .124. It is not the cause.
- White 6500 K, chroma 1, no chroma limit: inner .055, middle .097, left .112, arc .128, foreground .166, outer .171. This follows the light. The cost is
  that the look no longer strengthens the mild colours of starlight in galaxies, which is what the colour step is for.

These rows were made with the exposure meter that was on trial for the disc (faint .001, stretch up to 1000), not the one in the app. The meter changes
brightness, and the colour step depends a little on brightness, so the app's own numbers may differ slightly; that was not measured. Nothing in the app was
changed.
