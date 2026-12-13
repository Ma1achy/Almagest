# Safari WebGPU checks

The Safari project uses the installed macOS browser through SafariDriver.
The iPhone WebKit project still runs Playwright's WebKit at a phone viewport.
Neither project runs iOS Safari.

Run the photoreal build and `npm run test:parity`. To require the installed
browser on a configured Mac, run
`REQUIRE_SAFARI=1 npm run test:parity -- --project=Safari`.
The runner makes no settings changes. By default it skips a missing driver,
disabled remote automation or a timeout connecting to the browser. Once a
session starts, WebGPU failures fail the test.

The test reads the picker at runtime, including film entries with similar
names. It starts each choice from a fresh page to isolate changes to camera
distance, filters and exposure. It copies the WebGPU drawable before
presentation, excluding the inspector. It measures two-dimensional variation
inside 16 × 16 regions because a frame of large flat blocks can have high
global contrast. It also checks the cumulative count of non-finite values
seen by the renderer's CPU sanitiser and samples film density before encoding.

## Reproducing the large squares

Select JWST stars + PAHs and then Human eye. Compare the angular scale in
the footer with the native angle of a 5 µm receptor behind a 17 mm lens,
about 60.7 arcseconds. At 0.161 arcseconds per display pixel one receptor
covers about 377 pixels on each axis. The detector deliberately repeats
its integrated charge and noise at every address in that footprint.
The raster dispatch uses 16 × 16 tiles with four 16 × 4 strips.

Switching to the eye from a distant orbit now approaches the pivot while
preserving its projected scale. A direct switch back restores the original
distance. The eye uses visible broad bands, and its short exposure can
show substantial noise. No browser-specific sampling policy is involved.
