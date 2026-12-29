# app

Start-up of the page.

- `interface.ts` puts the interface on the page before there is an engine. It stays when the engine fails.
- `boot.ts` makes the session, starts the frame loop and joins the two.
- `viewer-api.ts` is `window.__galaxyViewer`, which tests and tools use.
- `record.ts` writes down a minute of use (`?record`) and offers it as a file.
- `debug-faults.ts` makes errors on purpose, to test recovery.
