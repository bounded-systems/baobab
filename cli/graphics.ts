// Generate graphic assets from their specs, or check committed ones for drift.
//
//   deno run --allow-read --allow-write cli/graphics.ts <registry.ts> <out-dir>
//   deno run --allow-read cli/graphics.ts --check <registry.ts> <out-dir>
//
// <registry.ts> exports `assets: GraphicSpec[]`. Each asset is written to
// <out-dir>/<name>.svg. With --check nothing is written: every asset is regenerated in
// memory and byte-compared with the committed file, so a hand-edited SVG fails (the same
// discipline as a tokens.css drift check). Exits 1 on drift, a missing file, or a stray
// .svg in <out-dir> that no spec generates.
//
// A committed asset may carry a C2PA manifest (Content Credentials, embedded per C2PA 2.2
// A.3.3 as svg/metadata/c2pa:manifest). The check strips it before the byte compare, so a
// signed asset still equals its generator output: stripManifest(sign(x)) === x. Whether the
// manifest itself verifies is the c2pa check's job, not this one.

import { generate, type GraphicSpec } from "../src/graphic.ts";

const MANIFEST_EL =
  /<metadata><c2pa:manifest>[A-Za-z0-9+/=\s]*<\/c2pa:manifest><\/metadata>/;
const MANIFEST_NS = ' xmlns:c2pa="http://c2pa.org/manifest"';

/** The generator's bytes: `svg` with an embedded C2PA manifest and its namespace removed. */
export function stripManifest(svg: string): string {
  return svg.replace(MANIFEST_EL, "").replace(MANIFEST_NS, "");
}

/** One asset's drift status. */
export interface Drift {
  file: string;
  status: "ok" | "changed" | "missing" | "stray";
}

/** Regenerate every asset and compare against `outDir` (or write it when `write`). */
export async function run(
  assets: readonly GraphicSpec[],
  outDir: string,
  write: boolean,
): Promise<Drift[]> {
  const out: Drift[] = [];
  const expected = new Set<string>();
  if (write) await Deno.mkdir(outDir, { recursive: true });
  for (const spec of assets) {
    const file = `${outDir}/${spec.name}.svg`;
    expected.add(`${spec.name}.svg`);
    const svg = generate(spec);
    if (write) {
      await Deno.writeTextFile(file, svg);
      out.push({ file, status: "ok" });
      continue;
    }
    let committed: string | undefined;
    try {
      committed = await Deno.readTextFile(file);
    } catch {
      committed = undefined;
    }
    out.push({
      file,
      status: committed === undefined
        ? "missing"
        : stripManifest(committed) === svg
        ? "ok"
        : "changed",
    });
  }
  if (!write) {
    for await (const e of Deno.readDir(outDir)) {
      if (e.isFile && e.name.endsWith(".svg") && !expected.has(e.name)) {
        out.push({ file: `${outDir}/${e.name}`, status: "stray" });
      }
    }
  }
  return out;
}

if (import.meta.main) {
  const args = [...Deno.args];
  const check = args.includes("--check");
  const [registry, outDir] = args.filter((a) => a !== "--check");
  if (!registry || !outDir) {
    console.error("usage: graphics.ts [--check] <registry.ts> <out-dir>");
    Deno.exit(2);
  }
  const url = new URL(registry, `file://${Deno.cwd()}/`).href;
  const { assets } = await import(url) as { assets: readonly GraphicSpec[] };
  const results = await run(assets, outDir, !check);
  let failed = false;
  for (const r of results) {
    if (r.status !== "ok") failed = true;
    console.log(
      `${r.status === "ok" ? "ok     " : r.status.padEnd(7)} ${r.file}`,
    );
  }
  if (failed) {
    console.error(
      "graphics: generated SVGs drifted from their specs — regenerate with `deno task graphics`; never hand-edit generated SVGs",
    );
    Deno.exit(1);
  }
}
