// baobab — SVG linter: every SVG goes through Graphic.
//
// Over HTML / TS / CSS sources it fails on:
//   - a raw svg tag that is not Graphic or generator output (no `data-graphic`),
//   - an img element whose src is an .svg file,
//   - a CSS url() pointing at an .svg file (backgrounds, masks, …).
// (Comments and messages here avoid the literal tags so the linter passes on itself.)
// Over generated SVG assets and graphic specs it fails on any literal colour (hex,
// rgb/hsl/…, named) and on any paint that is not a role.

import {
  colourLiterals,
  type GraphicSpec,
  isPaintRole,
  PAINT_ROLES,
  proveSpec,
} from "./graphic.ts";

/** One lint violation. */
export interface LintFinding {
  file: string;
  line: number;
  rule:
    | "raw-svg"
    | "img-svg"
    | "url-svg"
    | "literal-colour"
    | "paint-not-role"
    | "unpainted-part"
    | "spec";
  message: string;
}

// The patterns are written so they never match their own source text.
const RAW_SVG = /<svg(?=[\s>/])(?![^>]*\sdata-graphic=)/gi;
const IMG_SVG = /<img\b[^>]*?\bsrc\s*=\s*["']?[^"'\s>]*\.svg\b/gi;
const URL_SVG = /url\(\s*["']?[^"')]*\.svg\b/gi;

const lineOf = (text: string, index: number): number =>
  text.slice(0, index).split("\n").length;

function scan(
  file: string,
  text: string,
  re: RegExp,
  rule: LintFinding["rule"],
  message: string,
): LintFinding[] {
  return [...text.matchAll(re)].map((m) => ({
    file,
    line: lineOf(text, m.index ?? 0),
    rule,
    message,
  }));
}

/** Lint HTML, TS/JS or CSS source text for SVG that bypasses Graphic. */
export function lintSource(file: string, text: string): LintFinding[] {
  return [
    ...scan(
      file,
      text,
      RAW_SVG,
      "raw-svg",
      "raw svg tag: render graphics with graphic() from a spec",
    ),
    ...scan(
      file,
      text,
      IMG_SVG,
      "img-svg",
      "img with an .svg src: use graphic() (embed inline/use/mask)",
    ),
    ...scan(
      file,
      text,
      URL_SVG,
      "url-svg",
      "url() to an .svg: use graphic() (embed mask for a one-role CSS mask)",
    ),
  ];
}

const PAINT_PROPS = /(?:^|[\s;"])(fill|stroke)\s*[:=]\s*"?([^;"]+)/g;

/**
 * Lint a generated SVG asset: it must be generator output (`data-graphic` root), carry
 * no literal colour in any attribute, and every painted part must name a role.
 */
export function lintAsset(file: string, text: string): LintFinding[] {
  const out: LintFinding[] = [];
  out.push(...scan(
    file,
    text,
    RAW_SVG,
    "raw-svg",
    "SVG asset is not generator output (no data-graphic): generate it from a spec",
  ));
  for (const m of text.matchAll(/<([a-z]+)\b([^>]*)>/gi)) {
    const [, tag, attrs] = m;
    const line = lineOf(text, m.index ?? 0);
    for (const a of attrs.matchAll(/([\w:-]+)="([^"]*)"/g)) {
      const [, name, value] = a;
      if (name === "id" || name.startsWith("aria-") || name === "data-type") {
        continue;
      }
      const found = colourLiterals(value, name !== "data-graphic");
      if (found.length) {
        out.push({
          file,
          line,
          rule: "literal-colour",
          message: `<${tag} ${name}>: literal colour ${found.join(", ")}`,
        });
      }
    }
    const paint = attrs.match(/\sdata-paint="([^"]*)"/)?.[1];
    if (paint !== undefined && !isPaintRole(paint)) {
      out.push({
        file,
        line,
        rule: "paint-not-role",
        message: `data-paint="${paint}" is not a role (${
          PAINT_ROLES.join(", ")
        })`,
      });
    }
    const painted = [...attrs.matchAll(PAINT_PROPS)].some(([, , v]) =>
      v.trim() !== "none"
    );
    if (painted && paint === undefined && tag !== "svg") {
      out.push({
        file,
        line,
        rule: "unpainted-part",
        message: `<${tag}> sets a paint without naming a role (data-paint)`,
      });
    }
  }
  return out;
}

/** Lint graphic specs (a module's exported specs): proofs, roles, no colours. */
export function lintSpecs(
  file: string,
  specs: readonly GraphicSpec[],
): LintFinding[] {
  return specs.flatMap((s) =>
    proveSpec(s).map((message) => ({
      file,
      line: 0,
      rule: /colour/.test(message)
        ? "literal-colour" as const
        : /not a role/.test(message)
        ? "paint-not-role" as const
        : "spec" as const,
      message,
    }))
  );
}

/** `true` when `x` looks like a {@link GraphicSpec}. */
export const isSpec = (x: unknown): x is GraphicSpec =>
  !!x && typeof x === "object" && "name" in x && "grid" in x && "parts" in x;
