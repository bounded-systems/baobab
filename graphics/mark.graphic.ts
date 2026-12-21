// The Bounded Systems door mark, re-expressed as a Graphic spec.
//
// Source: brand mark/mark-forest.svg @ 9fe78c0 (copied to tests/fixtures/brand/).
// Geometry only; the paint is a role. brand binds `accent` to its forest token.

import type { GraphicSpec } from "../src/graphic.ts";

/**
 * MARK GRID: one step = 0.5 viewBox units (a 200 × 200 grid over the 100u box).
 *
 * NOT derived. The mark's 100u box is scale-free, so the 4px space scale and the rem type
 * scale have no honest relation to it. 0.5 is the coarsest step that holds every source
 * coordinate (19, 35, 42.5, 57.5, 65, 81), the 16u corner radius and the 6.5u stroke.
 * It does NOT hold the key's 2.6u corner radius, which snaps to 2.5u (5 steps).
 * This value is a choice for Bobby's batch bless.
 */
export const MARK_GRID = {
  unit: 0.5,
  basis:
    "choice for Bobby's batch bless: coarsest step holding the source mark (not derived)",
} as const;

/** The door mark: a rounded-square door outline with a gap at the threshold, and a key. */
export const mark: GraphicSpec = {
  name: "mark",
  title: "Bounded Systems",
  grid: MARK_GRID,
  box: [200, 200],
  strokes: { door: 13 },
  radii: { door: 32, key: 5 },
  parts: [
    {
      kind: "path",
      name: "door",
      paint: "accent",
      on: "stroke",
      stroke: "door",
      cap: "butt",
      join: "round",
      d: [
        ["M", 115, 162],
        ["L", 130, 162],
        ["A", "door", 0, 162, 130],
        ["L", 162, 70],
        ["A", "door", 0, 130, 38],
        ["L", 70, 38],
        ["A", "door", 0, 38, 70],
        ["L", 38, 130],
        ["A", "door", 0, 70, 162],
        ["L", 85, 162],
      ],
    },
    {
      kind: "rect",
      name: "key",
      paint: "accent",
      x: 88,
      y: 102,
      w: 24,
      h: 24,
      radius: "key",
    },
  ],
};
