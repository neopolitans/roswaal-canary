# Vendored upstream licences

Each file here is another project's own `LICENSE`, copied **byte for byte**. Nothing in this folder
is written by hand, edited, reformatted, or reconstructed from a template.

| File | Copied from | Retrieved |
| --- | --- | --- |
| `tokyo-night.txt` | [`tokyo-night/tokyo-night-vscode-theme` · `LICENSE.txt`](https://github.com/tokyo-night/tokyo-night-vscode-theme/blob/master/LICENSE.txt) | 2026-08-31 |
| `catppuccin.txt` | [`catppuccin/catppuccin` · `LICENSE`](https://github.com/catppuccin/catppuccin/blob/main/LICENSE) | 2026-08-31 |
| `nord.txt` | [`nordtheme/nord` · `license`](https://github.com/nordtheme/nord/blob/develop/license) | 2026-08-31 |
| `luau-site.txt` | [`luau-lang/site` · `LICENSE.md`](https://github.com/luau-lang/site/blob/master/LICENSE.md) | 2026-10-05 |
| `material-symbols.txt` | [`google/material-design-icons` · `LICENSE`](https://github.com/google/material-design-icons/blob/master/LICENSE) | 2026-10-08 |
| `lune.txt` | [`lune-org/lune` · `LICENSE.txt` at `v0.11.2`](https://github.com/lune-org/lune/blob/v0.11.2/LICENSE.txt) | 2026-12-18 |
| `creator-docs.txt` | [`Roblox/creator-docs` · `LICENSE`](https://github.com/Roblox/creator-docs/blob/main/LICENSE) | 2026-10-08 |
| `vt323.txt` | [`google/fonts` · `ofl/vt323/OFL.txt`](https://github.com/google/fonts/blob/main/ofl/vt323/OFL.txt) | 2026-10-20 |
| `atkinson-hyperlegible-next.txt` | [`google/fonts` · `ofl/atkinsonhyperlegiblenext/OFL.txt`](https://github.com/google/fonts/blob/main/ofl/atkinsonhyperlegiblenext/OFL.txt) | 2026-12-28 |
| `source-serif-4.txt` | [`google/fonts` · `ofl/sourceserif4/OFL.txt`](https://github.com/google/fonts/blob/main/ofl/sourceserif4/OFL.txt) | 2026-12-28 |
| `montserrat.txt` | [`google/fonts` · `ofl/montserrat/OFL.txt`](https://github.com/google/fonts/blob/main/ofl/montserrat/OFL.txt) | 2026-12-28 |
| `jetbrains-mono.txt` | [`google/fonts` · `ofl/jetbrainsmono/OFL.txt`](https://github.com/google/fonts/blob/main/ofl/jetbrainsmono/OFL.txt) | 2026-12-28 |
| `bakinglab.txt` | [`TheRealMJP/BakingLab` · `LICENSE`](https://github.com/TheRealMJP/BakingLab/blob/master/LICENSE) | 2026-11-05 |
| `ambientcg.txt` | [Creative Commons · CC0 1.0 legal code](https://creativecommons.org/publicdomain/zero/1.0/legalcode.txt) | 2026-11-06 |
| `smaa.txt` | [`iryoku/smaa` · `LICENSE.txt`](https://github.com/iryoku/smaa/blob/master/LICENSE.txt) | 2026-11-22 |
| `teensy-tiny-tankery.txt` | [Creative Commons · CC BY 4.0 legal code](https://creativecommons.org/licenses/by/4.0/legalcode.txt) | 2026-11-22 |
| `kenney-prototype-textures.txt` | [Kenney · Prototype Textures 1.0 · `License.txt`](https://kenney.nl/assets/prototype-textures) | 2026-11-22 |

`luau-site.txt` covers the Luau logo, whose two squares are the `.luau` file icon. It was fetched
directly, and reaches a user under **Settings → Licences** as the theme licences do.

`material-symbols.txt` covers the editor's icons, which `src/app/icons.tsx` inlines as path data
rather than installing as a package, so nothing generated would find their licence. `lune.txt`
covers the descriptions in `src/core/luneApi.ts`, taken at the tag they were generated from, and
`creator-docs.txt` the summaries in `src/core/robloxEngine.json` and `src/core/robloxMembers.ts`.
`vt323.txt` covers `src/app/fonts/VT323-Regular.ttf`, the font file from the same folder of
`google/fonts`, carried unchanged and loaded only by the theme drawn in it.
`atkinson-hyperlegible-next.txt`, `source-serif-4.txt`, `montserrat.txt` and `jetbrains-mono.txt` cover the
four `*-Latin.woff2` files in `src/app/fonts/`, which a theme may use: the Latin letters of each, in every
weight, as Google Fonts serves them (packaged by Fontsource). None of the four reserves its name, so a part
of one may carry it. A browser fetches one only when a theme uses it.
`bakinglab.txt` covers the viewport's tone curve in `src/extensions/placeEditor/app/viewport/webgpu.ts` and `webgl2.ts`:
Stephen Hill's fit of the ACES curve, as BakingLab's `ACES.hlsl` has it, its two matrices and its
rational fit carried over to WGSL and GLSL.
`ambientcg.txt` covers `src/extensions/placeEditor/app/viewport/textures/`: forty grey detail maps made from ambientCG
assets' colour, occlusion, displacement and roughness maps, some layered with Roswaal's own
(`src/extensions/placeEditor/core/materials.ts` names each map's sources). The assets: 39 of them,
Asphalt031, Bricks105, Cardboard002, Carpet012, Concrete049, DiamondPlate008B, Fabric086, Foil001,
Granite003A, Granite005A, Grass001, Grass005, Ground037, Ground093C, Ground106, Leather037,
Marble012, Metal022, Metal055A, PavingStones138, PavingStones141, PavingStones152, Plaster001,
Plastic010, Plastic013A, Rock018, Rock031, Rock048, Rock050, Rock058, Rock061, RoofingTiles003,
RoofingTiles012A, Rubber004, Snow006, Snow010A, Tiles141, Wood095, WoodFloor064. ambientCG publishes its assets under CC0 1.0
Universal, which its [licence page](https://docs.ambientcg.com/license/) names, and ships no licence
file of its own; this is that licence's legal code, from Creative Commons.
The upstream repository has no `NOTICE` file for the icons, so the licence is all Apache-2.0 asks
to carry.

Every file was vendored on the date above from the upstream file linked in the table, and is kept
exactly as it was fetched.

## Why these are vendored rather than generated

"MIT" is not one document. Of these three files, one is headed `MIT License`, one `MIT License (MIT)`
and one `The MIT License (MIT)`, and Nord's copyright line carries an email address and a homepage
that no template would have produced. Filling a template in produces something that is *nearly* each
author's licence, and nearly is the one thing an attribution may not be.

This has gone wrong before: two of three attribution lines written for these schemes were wrong
until they were checked against the files themselves, both of them plausible, both written from the
shape an MIT licence usually has rather than from the one the author wrote. Starting from the files
here means that mistake is not available to make.

## How they reach a user

`scripts/build-themes.mjs` reads each one and compiles it into `src/core/themeData.ts`, so the text
travels with the editor and is shown in full under **Settings → Licences**. A theme naming a file
that is not here fails the build rather than shipping a scheme whose terms resolve to nothing.

## Keeping them honest

These are copies, and copies go stale — an upstream can relicense, move, or correct its own file.
The build checks that each one is present and reaches the panel; it cannot check them against the
internet. When a theme's `source` URL changes, re-fetch the licence at the same time.
`smaa.txt` covers the viewport's SMAA antialiasing: `src/extensions/placeEditor/app/viewport/smaaTables.ts` carries
the reference's `Textures/AreaTex.h` and `Textures/SearchTex.h` tables, compressed but byte for byte, and
`antialias.ts` its edge detection, searches, area lookups and blending, carried over to WGSL and GLSL.

`teensy-tiny-tankery.txt` covers the sixteen tank models in `src/extensions/placeEditor/app/benchmark/tanks/`,
Teensy Tiny Tankery models by MayLizbeth ("extraclear"), who licensed them to Roswaal under CC BY 4.0. It is
the licence's legal code, fetched directly; the folder's `README.md` credits them and lists what was changed.
`kenney-prototype-textures.txt` covers the twelve textures in `src/extensions/placeEditor/app/benchmark/textures/`,
from Kenney's Prototype Textures 1.0: the `License.txt` that ships with the pack, which dedicates it to the
public domain under CC0 1.0.
