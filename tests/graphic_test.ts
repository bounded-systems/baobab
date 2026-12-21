// Graphic: spec → generated SVG → bound markup, with the cheap proofs as gates.
//
//   - every coordinate is on the grid, every stroke width is a token, every paint is a role
//   - the generator is deterministic and the committed SVGs match it byte for byte
//   - a labelled Graphic blesses clean through lone (via address())

import {
  assert,
  assertEquals,
  assertMatch,
  assertNotMatch,
  assertThrows,
} from "@std/assert";
import {
  address,
  generate,
  graphic,
  type GraphicSpec,
  PAINT_ROLES,
  proveSpec,
  type RoleTokenMap,
  type Tokens,
  type TypeTokenMap,
} from "../src/mod.ts";
import { lintAsset } from "../src/svglint.ts";
import { run, stripManifest } from "../cli/graphics.ts";
import { assets } from "../graphics/assets.ts";
import { mark } from "../graphics/mark.graphic.ts";
import { lockup } from "../graphics/lockup.graphic.ts";

// TEST FIXTURE ONLY — a toy role → token map. baobab ships the map's shape, never its
// values; brand owns the real map. These token names are placeholders.
const TOY_ROLES: RoleTokenMap = {
  ink: "--toy-ink",
  accent: "--toy-accent",
  muted: "--toy-muted",
  line: "--toy-line",
};
const TOY_TYPES: TypeTokenMap = {
  label: {
    family: "--toy-mono",
    weight: "--toy-w500",
    tracking: "--toy-track",
  },
  title: { family: "--toy-display", weight: "--toy-w600" },
  body: { family: "--toy-display", weight: "--toy-w400" },
};

const attrs = (svg: string, name: string): string[] =>
  [...svg.matchAll(new RegExp(`\\s${name}="([^"]*)"`, "g"))].map((m) => m[1]);
const numbers = (s: string): number[] =>
  (s.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);

// --- proofs ----------------------------------------------------------------------

Deno.test("every registered spec proves", () => {
  for (const spec of assets) assertEquals(proveSpec(spec), [], spec.name);
});

Deno.test("proof: every output coordinate of the mark is on its grid", () => {
  const svg = generate(mark);
  const u = mark.grid.unit;
  const values = [
    ...attrs(svg, "d").flatMap(numbers),
    ...["x", "y", "width", "height", "rx", "stroke-width"].flatMap((a) =>
      attrs(svg, a).map(Number)
    ),
  ];
  assert(values.length > 20);
  for (const n of values) {
    assert(Number.isInteger(n / u), `${n} is not a multiple of ${u}`);
  }
});

Deno.test("proof: every stroke width in the output is a stroke token", () => {
  for (const spec of [mark, lockup]) {
    const svg = generate(spec);
    const tokens = Object.values(mark.strokes ?? {}).map((n) =>
      n * mark.grid.unit
    );
    for (const w of attrs(svg, "stroke-width").map(Number)) {
      assert(
        tokens.includes(w),
        `${spec.name}: stroke-width ${w} is not a token`,
      );
    }
  }
});

Deno.test("proof: every paint is a role, every painted part names one, no literal colours", () => {
  for (const spec of [mark, lockup]) {
    const svg = generate(spec);
    const paints = attrs(svg, "data-paint");
    assert(paints.length > 0);
    for (const p of paints) {
      assert((PAINT_ROLES as readonly string[]).includes(p));
    }
    assertEquals(lintAsset(`${spec.name}.svg`, svg), []);
  }
});

Deno.test("proof: off-grid coordinates, untokened strokes and colour paints fail", () => {
  const bad: GraphicSpec = {
    ...mark,
    parts: [
      { ...mark.parts[0], stroke: "hairline" } as GraphicSpec["parts"][number],
      {
        kind: "rect",
        name: "k",
        paint: "#0C5A42" as "ink",
        x: 1.5,
        y: 0,
        w: 1,
        h: 1,
      },
      {
        kind: "circle",
        name: "c",
        paint: "line",
        cx: 0,
        cy: 0,
        r: "rgb(0,0,0)",
      },
    ],
  };
  const v = proveSpec(bad).join("\n");
  assertMatch(v, /stroke width must name a stroke token/);
  assertMatch(v, /1\.5 is off the grid/);
  assertMatch(v, /paint "#0C5A42" is not a role/);
  assertMatch(v, /literal colour rgb\(/);
  assertThrows(() => generate(bad), Error, "spec does not prove");
});

// --- generator ---------------------------------------------------------------------

Deno.test("generator is deterministic with stable node ids", () => {
  assertEquals(generate(mark), generate(mark));
  const svg = generate(lockup);
  assertEquals(attrs(svg, "id"), [
    "lockup",
    "lockup--title",
    "lockup--mark",
    "lockup--mark--door",
    "lockup--mark--key",
    "lockup--label",
    "lockup--name",
    "lockup--line",
  ]);
  assertMatch(svg, /role="img" aria-labelledby="lockup--title"/);
});

Deno.test("--check: committed generated SVGs match their specs", async () => {
  const results = await run(assets, "graphics/generated", false);
  assertEquals(results.map((r) => r.status), assets.map(() => "ok"));
});

Deno.test("--check: a hand-edited generated SVG fails", async () => {
  const dir = await Deno.makeTempDir();
  try {
    await run(assets, dir, true);
    const file = `${dir}/mark.svg`;
    const svg = await Deno.readTextFile(file);
    await Deno.writeTextFile(file, svg.replace('rx="2.5"', 'rx="2.6"'));
    await Deno.writeTextFile(`${dir}/stray.svg`, svg);
    const status = Object.fromEntries(
      (await run(assets, dir, false)).map((
        r,
      ) => [r.file.slice(dir.length + 1), r.status]),
    );
    assertEquals(status, {
      "mark.svg": "changed",
      "lockup.svg": "ok",
      "stray.svg": "stray",
    });
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

// A real C2PA-signed mark (c2patool 0.27.4, a throwaway TEST ONLY cert; no key committed),
// manifest embedded per C2PA 2.2 A.3.3. Regenerate it with the c2pa lane if the mark changes.
const SIGNED_MARK = await Deno.readTextFile(
  new URL("./fixtures/c2pa/mark.signed.svg", import.meta.url),
);

Deno.test("--check: stripManifest(signed) is the generator's exact bytes", () => {
  assert(SIGNED_MARK.includes("<c2pa:manifest>"));
  assertEquals(stripManifest(SIGNED_MARK), generate(mark));
});

Deno.test("--check: a signed asset passes; a signed then edited asset fails", async () => {
  const dir = await Deno.makeTempDir();
  try {
    await run(assets, dir, true);
    const file = `${dir}/mark.svg`;
    await Deno.writeTextFile(file, SIGNED_MARK);
    assertEquals(
      (await run(assets, dir, false)).map((r) => r.status),
      ["ok", "ok"],
    );
    await Deno.writeTextFile(file, SIGNED_MARK.replace('rx="2.5"', 'rx="2.6"'));
    const status = (await run(assets, dir, false)).find((r) => r.file === file);
    assertEquals(status?.status, "changed");
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

// --- graphic() primitive -----------------------------------------------------------

Deno.test("graphic(): a labelled inline Graphic blesses clean through lone", async () => {
  const a = await address(
    TOY_ROLES as unknown as Tokens,
    (t) =>
      graphic(mark, {
        size: "var(--toy-size)",
        label: "Bounded Systems",
        embed: "inline",
        roles: t as unknown as RoleTokenMap,
      }),
    {},
    "svg",
  );
  assert(a.blessed, JSON.stringify(a.findings));
  assertEquals(
    a.used,
    { accent: "--toy-accent" },
    "only painted roles are read",
  );
  assertMatch(a.rendered, /role="img" aria-labelledby="mark--title"/);
  assertMatch(a.rendered, /<title id="mark--title">Bounded Systems<\/title>/);
  assertMatch(a.rendered, /--graphic-paint-accent:var\(--toy-accent\)/);
});

Deno.test("graphic(): labelled use and lockup embeds bless clean", async () => {
  for (
    const render of [
      () =>
        graphic(mark, {
          size: "2rem",
          label: "Bounded Systems",
          embed: "use",
          src: "/mark.svg",
          roles: TOY_ROLES,
        }),
      () =>
        graphic(lockup, {
          size: "100%",
          label: "Bounded Systems",
          embed: "inline",
          roles: TOY_ROLES,
          types: TOY_TYPES,
        }),
    ]
  ) {
    const a = await address({}, render, {}, "svg");
    assert(a.blessed, JSON.stringify(a.findings));
  }
});

Deno.test("graphic(): decorative is aria-hidden with no title or role", () => {
  const html = graphic(mark, {
    size: "1rem",
    decorative: true,
    embed: "inline",
    roles: TOY_ROLES,
  });
  assertMatch(html, /aria-hidden="true"/);
  assertNotMatch(html, /<title|role="img"|aria-labelledby/);
});

Deno.test("graphic(): forced-colors maps every role to a system colour", () => {
  const html = graphic(mark, {
    size: "1rem",
    label: "x",
    embed: "inline",
    roles: TOY_ROLES,
  });
  assertMatch(html, /@media \(forced-colors: active\)/);
  for (
    const [role, sys] of [
      ["ink", "CanvasText"],
      ["accent", "LinkText"],
      ["muted", "GrayText"],
      ["line", "CanvasText"],
    ]
  ) {
    assertMatch(html, new RegExp(`--graphic-paint-${role}:${sys} !important`));
  }
  assertMatch(
    html,
    /@supports \(color: AccentColor\)\{\[data-graphic\]\{--graphic-paint-accent:AccentColor !important\}\}/,
  );
});

Deno.test("graphic(): mask embeds a one-role asset and refuses multi-role or text", async () => {
  const html = graphic(mark, {
    size: "1rem",
    label: "Bounded Systems",
    embed: "mask",
    roles: TOY_ROLES,
  });
  assertMatch(html, /^<span data-graphic="mark" data-embed="mask"/);
  assertMatch(html, /mask:url\('data:image\/svg\+xml,/);
  assertMatch(html, /background-color:var\(--graphic-paint-accent\)/);
  assert((await address({}, () => html, {}, "span")).blessed);
  assertThrows(
    () =>
      graphic(lockup, {
        size: "1rem",
        label: "x",
        embed: "mask",
        roles: TOY_ROLES,
        types: TOY_TYPES,
      }),
    Error,
    "exactly one paint role",
  );
});

Deno.test("graphic(): label xor decorative; text needs type bindings", () => {
  const base = { size: "1rem", embed: "inline" as const, roles: TOY_ROLES };
  assertThrows(() => graphic(mark, base), Error, "needs a label");
  assertThrows(
    () => graphic(mark, { ...base, label: "x", decorative: true }),
    Error,
    "not both",
  );
  assertThrows(
    () => graphic(lockup, { ...base, label: "x" }),
    Error,
    'no type tokens bound for type style "label"',
  );
});
