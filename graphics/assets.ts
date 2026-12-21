// Registry of the graphic specs generated into graphics/generated/.
// `deno task graphics` writes them; `deno task graphics:check` fails on drift.

import type { GraphicSpec } from "../src/graphic.ts";
import { mark } from "./mark.graphic.ts";
import { lockup } from "./lockup.graphic.ts";

export const assets: readonly GraphicSpec[] = [mark, lockup];
