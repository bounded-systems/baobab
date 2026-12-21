// Visual diff: brand's original SVGs vs the generated Graphic, rasterized alike.
//
//   nix shell nixpkgs#resvg -c deno run --allow-read --allow-write --allow-run \
//     graphics/visual-diff.ts <out-dir> [--fonts-dir <dir>]...
//
// Each case binds the generated asset's role hooks to the colours the original used,
// rasterizes both with resvg at the same width, and compares RGBA pixels. Prints the max
// and mean per-channel difference and the count of differing pixels. Any difference is
// reported, never accepted here: a human looks at the PNG pair.

import { type PaintRole, paintVar, typeVar } from "../src/graphic.ts";

/** Literal values to bind the generator's hooks to, for rasterizing only. */
export interface RasterBinding {
  paint: Partial<Record<PaintRole, string>>;
  type?: Record<string, { family: string; weight: string; tracking?: string }>;
  /** The ground the original drew as a full-bleed rect; resvg --background. */
  ground?: string;
}

/** Replace the generator's CSS hooks with literals (resvg does not resolve var()). */
export function bindForRaster(svg: string, b: RasterBinding): string {
  let out = svg;
  for (const [role, value] of Object.entries(b.paint)) {
    out = out.replaceAll(
      `var(${paintVar(role as PaintRole)}, currentColor)`,
      value,
    );
  }
  for (const [style, t] of Object.entries(b.type ?? {})) {
    out = out.replaceAll(`var(${typeVar(style, "family")})`, t.family)
      .replaceAll(`var(${typeVar(style, "weight")})`, t.weight)
      .replaceAll(
        `var(${typeVar(style, "tracking")}, normal)`,
        t.tracking ?? "normal",
      );
  }
  if (out.includes("var(--graphic-")) {
    throw new Error("unbound graphic hook left");
  }
  return out;
}

// --- minimal PNG decoder (8-bit RGBA, non-interlaced: what resvg writes) -----------

async function inflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(
    new DecompressionStream("deflate"),
  );
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Decode an 8-bit RGBA PNG into `{ width, height, pixels }`. */
export async function decodePng(
  bytes: Uint8Array,
): Promise<{ width: number; height: number; pixels: Uint8Array }> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;
  let width = 0, height = 0;
  const idat: Uint8Array[] = [];
  while (pos < bytes.length) {
    const len = view.getUint32(pos);
    const type = new TextDecoder().decode(bytes.subarray(pos + 4, pos + 8));
    const body = bytes.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = view.getUint32(pos + 8);
      height = view.getUint32(pos + 12);
      const [depth, colour, , , interlace] = body.subarray(8, 13);
      if (depth !== 8 || colour !== 6 || interlace !== 0) {
        throw new Error(`unsupported PNG (depth ${depth}, colour ${colour})`);
      }
    } else if (type === "IDAT") idat.push(body);
    pos += 12 + len;
  }
  const raw = await inflate(
    new Uint8Array(await new Blob(idat.map((c) => c.slice())).arrayBuffer()),
  );
  const stride = width * 4;
  const px = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? px[y * stride + x - 4] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? px[(y - 1) * stride + x - 4] : 0;
      let v = src[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[y * stride + x] = v & 0xff;
    }
  }
  return { width, height, pixels: px };
}

/** Per-channel difference stats between two equal-size RGBA rasters. */
export function compare(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) throw new Error("raster sizes differ");
  let max = 0, sum = 0, differing = 0;
  for (let i = 0; i < a.length; i += 4) {
    let px = 0;
    for (let k = 0; k < 4; k++) {
      const d = Math.abs(a[i + k] - b[i + k]);
      sum += d;
      if (d > px) px = d;
    }
    if (px > max) max = px;
    if (px > 0) differing++;
  }
  return { max, mean: sum / a.length, differing, pixels: a.length / 4 };
}

async function rasterize(
  svgPath: string,
  pngPath: string,
  width: number,
  fontsDirs: string[],
  background?: string,
): Promise<void> {
  const args = [
    "-w",
    String(width),
    ...fontsDirs.flatMap((d) => ["--use-fonts-dir", d]),
  ];
  if (background) args.push("--background", background);
  const { code, stderr } = await new Deno.Command("resvg", {
    args: [...args, svgPath, pngPath],
  }).output();
  if (code !== 0) throw new Error(new TextDecoder().decode(stderr));
}

const MONO = "IBM Plex Mono, monospace";
const DISPLAY = "Space Grotesk, sans-serif";

/** The migration cases: original fixture, generated asset, binding to its colours. */
export const CASES: {
  name: string;
  original: string;
  generated: string;
  width: number;
  bind: RasterBinding;
}[] = [
  {
    name: "mark-forest",
    original: "tests/fixtures/brand/mark-forest.svg",
    generated: "graphics/generated/mark.svg",
    width: 1024,
    bind: { paint: { accent: "#0C5A42" } },
  },
  {
    name: "lockup-forest",
    original: "tests/fixtures/brand/lockup-forest.svg",
    generated: "graphics/generated/lockup.svg",
    width: 1200,
    bind: {
      ground: "#0C5A42",
      // The source paints label at white 0.72 and body at white 0.85; `muted` is one role,
      // bound here to the body's value.
      paint: {
        accent: "#FFFFFF",
        ink: "#FFFFFF",
        muted: "rgba(255,255,255,0.85)",
      },
      type: {
        label: { family: MONO, weight: "500", tracking: "2.8px" },
        title: { family: DISPLAY, weight: "600", tracking: "-2.15px" },
        body: { family: DISPLAY, weight: "400" },
      },
    },
  },
  {
    name: "lockup-light",
    original: "tests/fixtures/brand/lockup-light.svg",
    generated: "graphics/generated/lockup.svg",
    width: 1200,
    bind: {
      ground: "#EDEAE1",
      // The source paints label #6E7C73 and body #5C6B63; `muted` is bound to the body's.
      paint: { accent: "#0C5A42", ink: "#16221C", muted: "#5C6B63" },
      type: {
        label: { family: MONO, weight: "500", tracking: "2.8px" },
        title: { family: DISPLAY, weight: "600", tracking: "-2.15px" },
        body: { family: DISPLAY, weight: "400" },
      },
    },
  },
];

if (import.meta.main) {
  const args = [...Deno.args];
  const fontsDirs: string[] = [];
  for (
    let i = args.indexOf("--fonts-dir");
    i >= 0;
    i = args.indexOf("--fonts-dir")
  ) {
    fontsDirs.push(args[i + 1]);
    args.splice(i, 2);
  }
  const outDir = args[0];
  if (!outDir) {
    console.error("usage: visual-diff.ts <out-dir> [--fonts-dir <dir>]...");
    Deno.exit(2);
  }
  await Deno.mkdir(outDir, { recursive: true });
  for (const c of CASES) {
    const bound = `${outDir}/${c.name}.generated.svg`;
    await Deno.writeTextFile(
      bound,
      bindForRaster(await Deno.readTextFile(c.generated), c.bind),
    );
    const before = `${outDir}/${c.name}.before.png`;
    const after = `${outDir}/${c.name}.after.png`;
    await rasterize(c.original, before, c.width, fontsDirs);
    await rasterize(bound, after, c.width, fontsDirs, c.bind.ground);
    const a = await decodePng(await Deno.readFile(before));
    const b = await decodePng(await Deno.readFile(after));
    const s = compare(a.pixels, b.pixels);
    console.log(
      `${c.name.padEnd(14)} ${a.width}x${a.height}  max ${s.max}  mean ${
        s.mean.toFixed(4)
      }  differing ${s.differing}/${s.pixels}  ${
        s.differing ? `NEEDS BOBBY'S EYE  ${before}  ${after}` : "identical"
      }`,
    );
  }
}
