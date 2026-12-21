// The SVG linter: every SVG goes through Graphic.

import { assertEquals } from "@std/assert";
import { lintAsset, lintSource, lintSpecs } from "../src/svglint.ts";
import { generate, type GraphicSpec } from "../src/graphic.ts";
import { mark } from "../graphics/mark.graphic.ts";

const rules = (fs: { rule: string }[]) => fs.map((f) => f.rule);

Deno.test("flags a raw svg tag; Graphic output passes", () => {
  assertEquals(
    rules(lintSource("a.html", `<p><svg viewBox="0 0 1 1"></svg></p>`)),
    [
      "raw-svg",
    ],
  );
  assertEquals(
    rules(lintSource("a.ts", "const s = `<svg\n  viewBox='0 0 1 1'>`;")),
    [
      "raw-svg",
    ],
  );
  assertEquals(
    lintSource("a.html", `<svg data-graphic="mark" role="img"></svg>`),
    [],
  );
});

Deno.test("flags img with an .svg src and url() to an .svg", () => {
  assertEquals(
    rules(lintSource("a.html", `<img alt="" src="/mark.svg?v=2">`)),
    [
      "img-svg",
    ],
  );
  assertEquals(
    rules(lintSource("a.css", `.x { background: url("a/b.svg") }`)),
    [
      "url-svg",
    ],
  );
  assertEquals(rules(lintSource("a.css", `.x { mask: url(mark.svg#door) }`)), [
    "url-svg",
  ]);
  assertEquals(lintSource("a.html", `<img alt="x" src="/mark.png">`), []);
});

Deno.test("a generated asset is clean; brand's hand-made original is not", async () => {
  assertEquals(lintAsset("mark.svg", generate(mark)), []);
  const original = await Deno.readTextFile(
    "tests/fixtures/brand/mark-forest.svg",
  );
  assertEquals(
    [...new Set(rules(lintAsset("mark-forest.svg", original)))].sort(),
    ["literal-colour", "raw-svg", "unpainted-part"],
  );
});

Deno.test("an asset with a non-role paint or a named colour fails", () => {
  const svg = generate(mark)
    .replace('data-paint="accent"', 'data-paint="brand"')
    .replace("currentColor)", "rebeccapurple)");
  assertEquals(rules(lintAsset("m.svg", svg)).sort(), [
    "literal-colour",
    "paint-not-role",
  ]);
});

Deno.test("a spec with a literal colour or a non-role paint fails", () => {
  const bad: GraphicSpec = {
    ...mark,
    parts: [{
      kind: "rect",
      name: "key",
      paint: "white" as "ink",
      x: 0,
      y: 0,
      w: 1,
      h: 1,
    }],
  };
  assertEquals(rules(lintSpecs("bad.graphic.ts", [bad])), [
    "paint-not-role",
    "literal-colour",
  ]);
});
