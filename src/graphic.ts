// baobab — Graphic: every SVG is one generated abstraction.
//
//   spec (grid units + paint roles)  →  generate()  →  SVG with role hooks
//                                    →  graphic()   →  markup bound to a pinning's tokens
//
// A graphic is *structure*: shapes on a grid, each painted part naming a paint ROLE
// (ink · accent · muted · line), never a colour. baobab holds no values: a pinning
// (brand) owns the role → token map and the token values. The generator is pure and
// deterministic, so committed generated SVGs can be byte-checked for drift the same
// way tokens.css is, and a hand-edited SVG fails.

/** The closed set of paint roles a graphic part may name. Never a colour. */
export const PAINT_ROLES = ["ink", "accent", "muted", "line"] as const;

/** A paint role. A pinning binds each one to a colour token. */
export type PaintRole = typeof PAINT_ROLES[number];

/** `true` when `x` is one of {@link PAINT_ROLES}. */
export const isPaintRole = (x: unknown): x is PaintRole =>
  (PAINT_ROLES as readonly unknown[]).includes(x);

/**
 * The grid a spec is drawn on. Every coordinate, length, stroke width and radius in a
 * spec is an integer count of `unit`s; `unit` is the size of one grid step in output
 * (viewBox) units. `basis` records where the unit comes from — a derivation, or a
 * named choice awaiting a bless.
 */
export interface Grid {
  /** One grid step, in output viewBox units. */
  readonly unit: number;
  /** Why this unit: the derivation, or "a choice for Bobby's batch bless". */
  readonly basis: string;
}

/**
 * One path command, in grid units. Arcs name a radius token from the spec's `radii`
 * (circular arc, no rotation, small-arc) plus a sweep flag.
 */
export type PathCommand =
  | readonly ["M", number, number]
  | readonly ["L", number, number]
  | readonly ["A", string, 0 | 1, number, number];

interface PaintedPart {
  /** Part name; with the asset name it forms the stable node id `<asset>--<part>`. */
  readonly name: string;
  /** The paint role. Never a colour. */
  readonly paint: PaintRole;
}

/** A path, painted on its stroke or its fill. */
export interface PathPart extends PaintedPart {
  readonly kind: "path";
  readonly on: "stroke" | "fill";
  /** Stroke-width token name from the spec's `strokes` (required when `on: "stroke"`). */
  readonly stroke?: string;
  readonly cap?: "butt" | "round" | "square";
  readonly join?: "miter" | "round" | "bevel";
  readonly d: readonly PathCommand[];
}

/** A filled rectangle; `radius` names a token from the spec's `radii`. */
export interface RectPart extends PaintedPart {
  readonly kind: "rect";
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly radius?: string;
}

/** A filled circle; `r` names a token from the spec's `radii`. */
export interface CirclePart extends PaintedPart {
  readonly kind: "circle";
  readonly cx: number;
  readonly cy: number;
  readonly r: string;
}

/**
 * A text reference: live text set in a named type style. The style's family, weight and
 * tracking are type tokens the pinning binds (see {@link TypeTokenMap}); only the size
 * (grid units) and position are geometry. Text is NOT outlined — rendering depends on
 * the bound font being available.
 */
export interface TextPart extends PaintedPart {
  readonly kind: "text";
  readonly x: number;
  readonly y: number;
  /** Font size, in grid units. */
  readonly size: number;
  /** Type style name, e.g. `"label"`; bound by the pinning. */
  readonly type: string;
  readonly text: string;
}

/** Another graphic placed inside this one, scaled so its width is `size` grid units. */
export interface NestedPart {
  readonly kind: "graphic";
  readonly name: string;
  readonly spec: GraphicSpec;
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

/** Any part of a graphic. */
export type Part = PathPart | RectPart | CirclePart | TextPart | NestedPart;

/** A declarative graphic: shapes on a grid, painted by role. The source of truth. */
export interface GraphicSpec {
  /** Asset name (id-safe); the root of every node id. */
  readonly name: string;
  /** Default accessible name for the standalone asset. */
  readonly title: string;
  readonly grid: Grid;
  /** Canvas size, in grid units. */
  readonly box: readonly [number, number];
  /** Named stroke widths, in grid units. */
  readonly strokes?: Readonly<Record<string, number>>;
  /** Named radii, in grid units. */
  readonly radii?: Readonly<Record<string, number>>;
  readonly parts: readonly Part[];
}

// ---------------------------------------------------------------------------------
// Proofs: cheap structural checks a spec must pass before it may generate.

const ID = /^[a-z][a-z0-9-]*$/;

const COLOUR_FUNCTIONS =
  /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\s*\(/i;
const HEX_COLOUR = /#[0-9a-f]{3,8}\b/i;
// CSS named colours (CSS Color 4), plus system colours. A spec or asset names a role.
const NAMED_COLOURS = new Set(
  ("aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond " +
    "blue blueviolet brown burlywood cadetblue chartreuse chocolate coral " +
    "cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray " +
    "darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid " +
    "darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey " +
    "darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue " +
    "firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod " +
    "gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki " +
    "lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan " +
    "lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon " +
    "lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue " +
    "lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue " +
    "mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen " +
    "mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin " +
    "navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod " +
    "palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum " +
    "powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon " +
    "sandybrown seagreen seashell sienna silver skyblue slateblue slategray " +
    "slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet " +
    "wheat white whitesmoke yellow yellowgreen accentcolor accentcolortext " +
    "activetext buttonborder buttonface buttontext canvas canvastext field fieldtext " +
    "graytext highlight highlighttext linktext mark marktext selecteditem " +
    "selecteditemtext visitedtext").split(" "),
);

/**
 * Every literal colour in `value`: hex, a colour function, or a named/system colour
 * as a whole word. `currentColor`, `none`, `transparent` and `var(...)` are not colours.
 */
export function colourLiterals(value: string, named = true): string[] {
  const out: string[] = [];
  const hex = value.match(new RegExp(HEX_COLOUR, "gi"));
  if (hex) out.push(...hex);
  const fn = value.match(new RegExp(COLOUR_FUNCTIONS, "gi"));
  if (fn) out.push(...fn);
  if (!named) return out;
  for (const word of value.split(/[^A-Za-z]+/)) {
    if (NAMED_COLOURS.has(word.toLowerCase())) out.push(word);
  }
  return out;
}

const onGrid = (n: unknown): boolean => Number.isInteger(n);

// Spec fields that hold identifiers (names, token names, enums), never paint.
const IDENTIFIER_KEYS = new Set([
  "kind",
  "name",
  "on",
  "stroke",
  "cap",
  "join",
  "radius",
  "r",
  "type",
  "d",
]);

/**
 * Prove a spec: every coordinate/length is an integer number of grid steps, every
 * stroke width and radius is a named token of the spec, every paint is a role, ids
 * are stable and unique, and no string field (other than text content) carries a
 * literal colour. Returns the violations; `[]` means the spec is sound.
 */
export function proveSpec(spec: GraphicSpec, at = spec.name): string[] {
  const v: string[] = [];
  const bad = (msg: string) => v.push(`${at}: ${msg}`);

  if (!ID.test(spec.name)) bad(`asset name "${spec.name}" is not id-safe`);
  if (!(spec.grid.unit > 0) || !Number.isFinite(spec.grid.unit)) {
    bad(`grid unit must be a positive number`);
  }
  if (!spec.grid.basis.trim()) {
    bad(`grid basis must say where the unit comes from`);
  }
  for (const n of spec.box) {
    if (!onGrid(n) || n <= 0) bad(`box ${n} is not a positive grid count`);
  }
  for (
    const [kind, scale] of [["stroke", spec.strokes], ["radius", spec.radii]]
  ) {
    for (const [k, n] of Object.entries(scale ?? {})) {
      if (!ID.test(k)) bad(`${kind} token "${k}" is not id-safe`);
      if (!onGrid(n) || (n as number) <= 0) {
        bad(`${kind} token "${k}" = ${n} is not a positive grid count`);
      }
    }
  }
  const strokes = spec.strokes ?? {};
  const radii = spec.radii ?? {};
  const coord = (part: string, n: number) => {
    if (!onGrid(n)) bad(`${part}: ${n} is off the grid`);
  };
  const names = new Set<string>();

  for (const p of spec.parts) {
    const where = `${p.kind} "${p.name}"`;
    if (!ID.test(p.name)) bad(`${where}: part name is not id-safe`);
    if (names.has(p.name)) bad(`${where}: duplicate part name`);
    names.add(p.name);

    if (p.kind === "graphic") {
      for (const n of [p.x, p.y, p.size]) coord(where, n);
      v.push(...proveSpec(p.spec, `${at}/${p.name}`));
      continue;
    }
    if (!isPaintRole(p.paint)) {
      bad(
        `${where}: paint "${p.paint}" is not a role (${
          PAINT_ROLES.join(", ")
        })`,
      );
    }
    switch (p.kind) {
      case "path":
        if (p.on === "stroke" && !(p.stroke && p.stroke in strokes)) {
          bad(`${where}: stroke width must name a stroke token`);
        }
        if (p.on === "fill" && p.stroke !== undefined) {
          bad(`${where}: a fill-painted path takes no stroke`);
        }
        for (const c of p.d) {
          if (c[0] === "A") {
            if (!(c[1] in radii)) {
              bad(`${where}: arc radius "${c[1]}" is not a token`);
            }
            coord(where, c[3]);
            coord(where, c[4]);
          } else {
            coord(where, c[1]);
            coord(where, c[2]);
          }
        }
        break;
      case "rect":
        for (const n of [p.x, p.y, p.w, p.h]) coord(where, n);
        if (p.radius !== undefined && !(p.radius in radii)) {
          bad(`${where}: radius "${p.radius}" is not a token`);
        }
        break;
      case "circle":
        coord(where, p.cx);
        coord(where, p.cy);
        if (!(p.r in radii)) bad(`${where}: radius "${p.r}" is not a token`);
        break;
      case "text":
        for (const n of [p.x, p.y, p.size]) coord(where, n);
        if (!ID.test(p.type)) {
          bad(`${where}: type style "${p.type}" is not id-safe`);
        }
        break;
    }
  }

  // No literal colour anywhere a colour could hide. Text content is prose, not paint.
  // Identifier fields (id-safe names such as "mark") may coincide with a colour keyword,
  // so they are checked for hex and colour functions only; every other string, paint
  // included, is also checked for named colours.
  const walk = (x: unknown, key: string): void => {
    if (typeof x === "string") {
      if (key === "text") return;
      const found = colourLiterals(x, !IDENTIFIER_KEYS.has(key));
      if (found.length) bad(`literal colour ${found.join(", ")} in "${key}"`);
    } else if (Array.isArray(x)) x.forEach((y) => walk(y, key));
    else if (x && typeof x === "object") {
      for (const [k, y] of Object.entries(x)) {
        if (k === "spec" || k === "grid" || k === "title") continue; // nested specs prove themselves; basis/title are prose
        walk(y, k);
      }
    }
  };
  walk(spec.parts, "parts");
  return v;
}

// ---------------------------------------------------------------------------------
// Generator: spec → SVG. Pure and deterministic.

/** The CSS custom property a role's paint is read from. */
export const paintVar = (role: PaintRole): string => `--graphic-paint-${role}`;

/** The CSS custom property a type style's facet is read from. */
export const typeVar = (
  style: string,
  facet: "family" | "weight" | "tracking",
): string => `--graphic-type-${style}-${facet}`;

const fmt = (n: number): string => String(Math.round(n * 1e6) / 1e6);

/** Escape text for XML content and attribute values. */
export const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const paintStyle = (on: "fill" | "stroke", role: PaintRole) =>
  `${on}:var(${paintVar(role)}, currentColor)`;

function pathData(spec: GraphicSpec, d: readonly PathCommand[]): string {
  const u = spec.grid.unit;
  return d.map((c) => {
    if (c[0] === "A") {
      const r = fmt((spec.radii ?? {})[c[1]] * u);
      return `A${r} ${r} 0 0 ${c[2]} ${fmt(c[3] * u)} ${fmt(c[4] * u)}`;
    }
    return `${c[0]}${fmt(c[1] * u)} ${fmt(c[2] * u)}`;
  }).join(" ");
}

/** The roles a spec (and any nested spec) paints, in first-use order. */
export function rolesOf(spec: GraphicSpec): PaintRole[] {
  const out: PaintRole[] = [];
  for (const p of spec.parts) {
    const rs = p.kind === "graphic" ? rolesOf(p.spec) : [p.paint];
    for (const r of rs) if (!out.includes(r)) out.push(r);
  }
  return out;
}

/** The type styles a spec (and any nested spec) sets text in, in first-use order. */
export function typesOf(spec: GraphicSpec): string[] {
  const out: string[] = [];
  for (const p of spec.parts) {
    const ts = p.kind === "graphic"
      ? typesOf(p.spec)
      : p.kind === "text"
      ? [p.type]
      : [];
    for (const t of ts) if (!out.includes(t)) out.push(t);
  }
  return out;
}

/** Render a spec's parts (no root element), ids prefixed with `prefix`. */
export function renderParts(
  spec: GraphicSpec,
  prefix: string,
  indent = "  ",
): string {
  const u = spec.grid.unit;
  const lines: string[] = [];
  for (const p of spec.parts) {
    const id = `${prefix}--${p.name}`;
    switch (p.kind) {
      case "path": {
        const attrs = p.on === "stroke"
          ? ` stroke-width="${fmt((spec.strokes ?? {})[p.stroke!] * u)}"` +
            (p.cap ? ` stroke-linecap="${p.cap}"` : "") +
            (p.join ? ` stroke-linejoin="${p.join}"` : "")
          : "";
        lines.push(
          `${indent}<path id="${id}" data-paint="${p.paint}" d="${
            pathData(spec, p.d)
          }"${attrs} style="${paintStyle(p.on, p.paint)}"/>`,
        );
        break;
      }
      case "rect": {
        const rx = p.radius !== undefined
          ? ` rx="${fmt((spec.radii ?? {})[p.radius] * u)}"`
          : "";
        lines.push(
          `${indent}<rect id="${id}" data-paint="${p.paint}" x="${
            fmt(p.x * u)
          }" y="${fmt(p.y * u)}" width="${fmt(p.w * u)}" height="${
            fmt(p.h * u)
          }"${rx} style="${paintStyle("fill", p.paint)}"/>`,
        );
        break;
      }
      case "circle":
        lines.push(
          `${indent}<circle id="${id}" data-paint="${p.paint}" cx="${
            fmt(p.cx * u)
          }" cy="${fmt(p.cy * u)}" r="${
            fmt((spec.radii ?? {})[p.r] * u)
          }" style="${paintStyle("fill", p.paint)}"/>`,
        );
        break;
      case "text":
        lines.push(
          `${indent}<text id="${id}" data-paint="${p.paint}" data-type="${p.type}" x="${
            fmt(p.x * u)
          }" y="${fmt(p.y * u)}" font-size="${fmt(p.size * u)}" style="${
            paintStyle("fill", p.paint)
          };font-family:var(${typeVar(p.type, "family")});font-weight:var(${
            typeVar(p.type, "weight")
          });letter-spacing:var(${typeVar(p.type, "tracking")}, normal)">${
            esc(p.text)
          }</text>`,
        );
        break;
      case "graphic": {
        const inner = p.spec;
        const scale = (p.size * u) / (inner.box[0] * inner.grid.unit);
        lines.push(
          `${indent}<g id="${id}" transform="translate(${fmt(p.x * u)} ${
            fmt(p.y * u)
          }) scale(${fmt(scale)})">`,
          renderParts(inner, id, indent + "  "),
          `${indent}</g>`,
        );
        break;
      }
    }
  }
  return lines.join("\n");
}

/** The output viewBox of a spec, `"0 0 w h"` in output units. */
export const viewBox = (spec: GraphicSpec): string =>
  `0 0 ${fmt(spec.box[0] * spec.grid.unit)} ${
    fmt(spec.box[1] * spec.grid.unit)
  }`;

/**
 * Generate the standalone SVG asset for a spec. Pure and deterministic: the same spec
 * always yields the same bytes. Every painted part carries `data-paint="<role>"` and
 * reads its paint from `var(--graphic-paint-<role>, currentColor)`; node ids are
 * `<asset>--<part>`; the root is `role="img"` named by its `<title>`.
 *
 * Throws when the spec fails {@link proveSpec}.
 */
export function generate(spec: GraphicSpec): string {
  const v = proveSpec(spec);
  if (v.length) throw new Error(`spec does not prove:\n  ${v.join("\n  ")}`);
  const title = `${spec.name}--title`;
  return [
    `<svg data-graphic="${spec.name}" xmlns="http://www.w3.org/2000/svg" id="${spec.name}" viewBox="${
      viewBox(spec)
    }" fill="none" role="img" aria-labelledby="${title}">`,
    `  <title id="${title}">${esc(spec.title)}</title>`,
    renderParts(spec, spec.name),
    `</svg>`,
    ``,
  ].join("\n");
}

// ---------------------------------------------------------------------------------
// Graphic primitive: spec → markup bound to a pinning's tokens.

/** A reference to a token's CSS custom property, e.g. `"--color-forest"`. */
export type TokenRef = `--${string}`;

/** A pinning's role → token map. baobab ships this shape only; brand owns the values. */
export type RoleTokenMap = Readonly<Record<PaintRole, TokenRef>>;

/** A pinning's type-style → type-token map, for graphics that set text. */
export type TypeTokenMap = Readonly<
  Record<string, {
    readonly family: TokenRef;
    readonly weight: TokenRef;
    readonly tracking?: TokenRef;
  }>
>;

/** Options for {@link graphic}. */
export interface GraphicOptions {
  /** Rendered inline size, any CSS length (prefer a token, e.g. `var(--size-mark)`). */
  readonly size: string;
  /** Accessible name. Required unless `decorative`. */
  readonly label?: string;
  /** Purely decorative: `aria-hidden`, no title. */
  readonly decorative?: boolean;
  /** `inline` (full SVG), `use` (reference the generated asset), `mask` (one-role CSS mask). */
  readonly embed: "inline" | "use" | "mask";
  /** The pinning's role → token map. Only the roles the asset paints are read. */
  readonly roles: RoleTokenMap;
  /** The pinning's type-style map; required when the asset sets text. */
  readonly types?: TypeTokenMap;
  /** Instance id (default: the asset name); prefixes every node id. */
  readonly id?: string;
  /** `use` only: URL of the generated asset file (default: same document). */
  readonly src?: string;
}

/**
 * Forced-colors mapping for every Graphic. ink/line → CanvasText, muted → GrayText,
 * accent → AccentColor where supported, LinkText otherwise. `!important` so it beats
 * the per-instance role bindings in the inline `style`. Embedded automatically for
 * `inline` and `use`; a page using `mask` embeds must include it once.
 */
export const GRAPHIC_FORCED_COLORS_CSS: string =
  `@media (forced-colors: active){[data-graphic]{forced-color-adjust:none;` +
  `${paintVar("ink")}:CanvasText !important;${
    paintVar("accent")
  }:LinkText !important;` +
  `${paintVar("muted")}:GrayText !important;${
    paintVar("line")
  }:CanvasText !important}` +
  `@supports (color: AccentColor){[data-graphic]{${
    paintVar("accent")
  }:AccentColor !important}}}`;

function bindings(spec: GraphicSpec, o: GraphicOptions): string {
  const decls: string[] = [];
  for (const role of rolesOf(spec)) {
    const ref = o.roles[role];
    if (!ref) throw new Error(`no token bound for role "${role}"`);
    decls.push(`${paintVar(role)}:var(${ref})`);
  }
  for (const style of typesOf(spec)) {
    const t = o.types?.[style];
    if (!t) throw new Error(`no type tokens bound for type style "${style}"`);
    decls.push(`${typeVar(style, "family")}:var(${t.family})`);
    decls.push(`${typeVar(style, "weight")}:var(${t.weight})`);
    if (t.tracking) {
      decls.push(`${typeVar(style, "tracking")}:var(${t.tracking})`);
    }
  }
  return decls.join(";");
}

/**
 * Render a graphic as markup, its roles bound to a pinning's tokens.
 *
 * Labelled: `role="img"` + `<title>` + `aria-labelledby` (mask: `role="img"` +
 * `aria-label`). Decorative: `aria-hidden="true"`, no title. Exactly one of `label`
 * or `decorative` must be given.
 */
export function graphic(spec: GraphicSpec, o: GraphicOptions): string {
  const label = o.label?.trim();
  if (o.decorative && label) {
    throw new Error("a graphic is labelled or decorative, not both");
  }
  if (!o.decorative && !label) {
    throw new Error("a non-decorative graphic needs a label");
  }
  const v = proveSpec(spec);
  if (v.length) throw new Error(`spec does not prove:\n  ${v.join("\n  ")}`);

  const id = o.id ?? spec.name;
  if (!ID.test(id)) throw new Error(`instance id "${id}" is not id-safe`);
  const [w, h] = spec.box;
  const sizing = `width:${o.size};height:auto;aspect-ratio:${w} / ${h}`;
  const style = esc(`${sizing};${bindings(spec, o)}`);

  if (o.embed === "mask") {
    const roles = rolesOf(spec);
    if (roles.length !== 1 || typesOf(spec).length) {
      throw new Error("mask embeds need exactly one paint role and no text");
    }
    const uri = `data:image/svg+xml,${encodeURIComponent(generate(spec))}`
      .replace(/'/g, "%27");
    const mask = `url('${uri}') center / contain no-repeat`;
    const a11y = o.decorative
      ? `aria-hidden="true"`
      : `role="img" aria-label="${esc(label!)}"`;
    return `<span data-graphic="${spec.name}" data-embed="mask" id="${id}" ${a11y} style="${style};display:inline-block;background-color:var(${
      paintVar(roles[0])
    });-webkit-mask:${mask};mask:${mask}"></span>`;
  }

  const a11y = o.decorative
    ? `aria-hidden="true" focusable="false"`
    : `role="img" aria-labelledby="${id}--title"`;
  const title = o.decorative
    ? ""
    : `<title id="${id}--title">${esc(label!)}</title>`;
  const body = o.embed === "use"
    ? `<use href="${esc(o.src ?? "")}#${spec.name}"/>`
    : renderParts(spec, id, "");
  return `<svg data-graphic="${spec.name}" data-embed="${o.embed}" xmlns="http://www.w3.org/2000/svg" id="${id}" viewBox="${
    viewBox(spec)
  }" fill="none" ${a11y} style="${style}">${title}<style>${GRAPHIC_FORCED_COLORS_CSS}</style>${
    body.replace(/\n/g, "")
  }</svg>`;
}
