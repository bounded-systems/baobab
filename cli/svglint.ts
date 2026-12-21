// Lint files and directories for SVG that bypasses Graphic.
//
//   deno run --allow-read cli/svglint.ts <path>...
//
// .html/.htm/.ts/.tsx/.js/.jsx/.mjs/.css  → raw svg tag, img with an .svg src, url() to an .svg
// .svg                                    → generator output only; no literal colour; paints are roles
// *.graphic.ts                            → also imported: every exported spec must prove
// Exits 1 on any finding.

import {
  isSpec,
  lintAsset,
  type LintFinding,
  lintSource,
  lintSpecs,
} from "../src/svglint.ts";

const SOURCE = /\.(?:html?|[cm]?[jt]sx?|css)$/;

async function* files(path: string): AsyncGenerator<string> {
  const info = await Deno.stat(path);
  if (info.isFile) {
    yield path;
    return;
  }
  const entries: string[] = [];
  for await (const e of Deno.readDir(path)) entries.push(e.name);
  for (const name of entries.sort()) yield* files(`${path}/${name}`);
}

/** Lint every file under `paths`. */
export async function lintPaths(paths: string[]): Promise<LintFinding[]> {
  const out: LintFinding[] = [];
  for (const root of paths) {
    for await (const file of files(root)) {
      if (file.endsWith(".svg")) {
        out.push(...lintAsset(file, await Deno.readTextFile(file)));
        continue;
      }
      if (!SOURCE.test(file)) continue;
      out.push(...lintSource(file, await Deno.readTextFile(file)));
      if (file.endsWith(".graphic.ts")) {
        const mod = await import(new URL(file, `file://${Deno.cwd()}/`).href);
        out.push(...lintSpecs(file, Object.values(mod).filter(isSpec)));
      }
    }
  }
  return out;
}

if (import.meta.main) {
  if (Deno.args.length === 0) {
    console.error("usage: svglint.ts <path>...");
    Deno.exit(2);
  }
  const findings = await lintPaths(Deno.args);
  for (const f of findings) {
    console.error(`${f.file}:${f.line}  ${f.rule}  ${f.message}`);
  }
  if (findings.length) Deno.exit(1);
  console.log(`svglint: clean (${Deno.args.join(" ")})`);
}
