# Steampunk kit

- `src/` holds the systems: pure functions first (`train`, `gears`, `pipes`, `clock`, `walker`, `engine`), then the models they build. No system may import from `site/`.
- Every motion is a closed function of time or of a shaft angle. Do not keep state from frame to frame: scenes are scrubbed, reversed and photographed.
- A new machine needs a test of its mechanics (link lengths, tooth contact, ratios, clearance), not only that it builds.
- Materials are named by role (`brass`, `iron`, `paint`…) in `src/styles.ts`. Never put a colour in a machine. All four styles have to look right.
- Machines call `settle` when they are built, so that everything that stands still is one mesh per material. Name each node that moves and list it there.
- `bun run check`, then `bunx asset-kit all`. Look at the pictures in `dist/shots`, in all four styles: `bunx asset-kit shots engine --query style=drowned`.
- `scripts/finishes.py` and `scripts/parts.ts` make the raw material archive. Publish a changed archive as a new `parts-v<N>` release and pin its SHA-256 in `kit.config.ts`. Never replace a published archive.
