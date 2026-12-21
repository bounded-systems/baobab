// The Bounded Systems wide link-card lockup (OG / social, 1200 × 630), as a Graphic spec.
//
// Source: brand lockup/lockup-forest.svg and lockup-light.svg @ 9fe78c0 (copied to
// tests/fixtures/brand/). Both variants share one geometry; they differ only in how
// brand binds the roles, so they are ONE spec here.
//
// Not carried over, by design:
// - the full-bleed background <rect>. A ground is not one of the four paint roles; the
//   lockup is drawn on the embedding surface (or the raster export's background).
// - per-line fill-opacity (forest variant: label 0.72, body 0.85). Label and body both
//   paint `muted`; one role cannot hold two opacities.
//
// Text is live text set in a type style (text-ref), not outlined paths, as in the source.

import type { GraphicSpec } from "../src/graphic.ts";
import { mark } from "./mark.graphic.ts";

/**
 * LOCKUP GRID: one step = 1 canvas px of the 1200 × 630 OG canvas.
 *
 * NOT derived. The 4px space step does not hold the source layout (630, 195 and 262 are
 * not multiples of 4, nor 195 of 2), and the canvas size is the OG convention, not a token.
 * This value is a choice for Bobby's batch bless.
 */
export const LOCKUP_GRID = {
  unit: 1,
  basis:
    "choice for Bobby's batch bless: 1 px of the OG canvas; the 4px space step does not hold the source (not derived)",
} as const;

/** The wide lockup: mark at left, label / name / line of copy at right. */
export const lockup: GraphicSpec = {
  name: "lockup",
  title:
    "Bounded Systems — bounded authority for AI agents, drawn at the door.",
  grid: LOCKUP_GRID,
  box: [1200, 630],
  parts: [
    { kind: "graphic", name: "mark", spec: mark, x: 96, y: 195, size: 240 },
    {
      kind: "text",
      name: "label",
      paint: "muted",
      type: "label",
      x: 400,
      y: 262,
      size: 20,
      text: "BOUNDED SYSTEMS · BRAND",
    },
    {
      kind: "text",
      name: "name",
      paint: "ink",
      type: "title",
      x: 398,
      y: 346,
      size: 86,
      text: "Bounded Systems",
    },
    {
      kind: "text",
      name: "line",
      paint: "muted",
      type: "body",
      x: 400,
      y: 404,
      size: 30,
      text: "Bounded authority for AI agents — drawn at the door.",
    },
  ],
};
