# Attributions

Roswaal itself is licensed 0BSD; see [LICENSE](LICENSE). What follows is everything that
does not cover: what Roswaal uses, how, and under which licence. Find your name in the
table, by rights holder.

**Roswaal is not affiliated with, endorsed by, or approved by anyone listed here.**
Trademarks belong to their owners, and are named only to say what something is.

## Definitions

Here, as in the [Terms of Service](https://roswaal.app/terms):

- **Roswaal** means the visual scripting editor, its command line and Daemon, the Website, and its documentation.
- **Roblox** means Roblox Corporation, and the platform and services it runs.
- **Luau Team** means an internal team of Roblox Corporation dedicated to the research, development and maintenance of the Luau language.

The same list is a page in the documentation, **Attributions**, under Learn, where it can
be searched and filtered and each licence Roswaal carries opens in full.
`tests/attributions.test.ts` checks that neither copy lists something the other does not.

## How something is used

| Usage | What it means |
| --- | --- |
| Included | Code or assets that ship inside Roswaal. Its licence travels with it, in full. |
| Quoted | Someone's words, shipped inside Roswaal under their licence. Marked as theirs and not 0BSD, with what was changed. |
| Written for | What the code Roswaal generates is written for. Named to say what Roswaal works with; nothing of theirs ships. |
| Works with | Tools and formats Roswaal reads or writes. Nothing of theirs ships, and Roswaal does not run their software. |
| Example | Named in the docs, pictures or tests as a real-world example. Nothing copied. |
| Inspired by | Conventions Roswaal learned from. No code, assets, content or dependency. |
| Named after | A name used as homage. Not licensed, and no rights claimed. |

## Who and what

The licence is the licence of what Roswaal carries: **None needed** where nothing of theirs
ships.

| Rights holder | Entry | Usage | Licence | What Roswaal does with it | Where |
| --- | --- | --- | --- | --- | --- |
| Blender Foundation | [Blender](https://www.blender.org/) | Inspired by | None needed | Sets sockets on the node's border, as Blender does. | Nothing of theirs ships. |
| Canva | [Affinity](https://www.affinity.studio/) | Inspired by | None needed | Its mode strip follows Affinity's: icons beside the mark, and a box that slides. | Nothing of theirs ships. |
| Catppuccin | [Catppuccin](https://github.com/catppuccin/catppuccin) | Included | MIT | Includes Catppuccin Mocha as a colour scheme. | `themes/catppuccin-mocha.json` |
| csqrl | [Sift](https://github.com/cxmeel/sift) | Example | None needed | Its hover was tested on Sift, and its release notes name it. | Nothing of theirs ships. |
| Enkia | [Tokyo Night](https://github.com/tokyo-night/tokyo-night-vscode-theme) | Included | MIT | Includes two Tokyo Night colour schemes. | `themes/tokyo-night.json`, `themes/tokyo-night-storm.json` |
| Epic Games, Inc. | [Unreal Engine](https://www.unrealengine.com/) | Inspired by | None needed | Its graphs read like Blueprints: execution and data wires, and pins coloured by type. | Nothing of theirs ships. |
| Eryn L. K. | [Promise](https://github.com/evaera/roblox-lua-promise) | Example | None needed | Its pictures show Promise as a package not installed yet. | Nothing of theirs ships. |
| Eryn L. K. and contributors | [Moonwave](https://github.com/evaera/moonwave) | Works with | None needed | Reads Moonwave-style doc comments for hover, with its own parser. | Nothing of theirs ships. |
| Filip Tibell and contributors | [Lune](https://lune-org.github.io/docs) | Written for | None needed | Compiles a graph to a `.luau` file that Lune runs; its place files were checked through Lune. | Nothing of theirs ships. |
| Filip Tibell and contributors | [Lune's type definitions](https://github.com/lune-org/lune) | Quoted | MPL-2.0 | Shows Lune's function signatures and parameter descriptions, unchanged, from v0.11.2. | `src/core/luneApi.ts`; licence in `notices/upstream/lune.txt` |
| Google LLC | [Material Symbols](https://fonts.google.com/icons) | Included | Apache-2.0 | Draws every icon in the editor from it, and most class icons. | `src/app/icons.tsx`, `src/core/classIconData.ts`; licence in `notices/upstream/material-symbols.txt` |
| The VT323 Project Authors | [VT323](https://fonts.google.com/specimen/VT323) | Included | OFL-1.1 | Draws one of its themes' messages in the VT323 pixel face, unchanged. | `src/app/fonts/VT323-Regular.ttf`; licence in `notices/upstream/vt323.txt` |
| The Atkinson Hyperlegible Next Project Authors | [Atkinson Hyperlegible Next](https://fonts.google.com/specimen/Atkinson+Hyperlegible+Next) | Included | OFL-1.1 | A theme may be written in it: its Latin letters come with Roswaal. | `src/app/fonts/AtkinsonHyperlegibleNext-Latin.woff2`; licence in `notices/upstream/atkinson-hyperlegible-next.txt` |
| The Source Serif 4 Project Authors | [Source Serif 4](https://fonts.google.com/specimen/Source+Serif+4) | Included | OFL-1.1 | A theme may be written in it: its Latin letters come with Roswaal. | `src/app/fonts/SourceSerif4-Latin.woff2`; licence in `notices/upstream/source-serif-4.txt` |
| The Montserrat.Git Project Authors | [Montserrat](https://fonts.google.com/specimen/Montserrat) | Included | OFL-1.1 | A theme may be written in it: its Latin letters come with Roswaal. | `src/app/fonts/Montserrat-Latin.woff2`; licence in `notices/upstream/montserrat.txt` |
| The JetBrains Mono Project Authors | [JetBrains Mono](https://fonts.google.com/specimen/JetBrains+Mono) | Included | OFL-1.1 | A theme may be written in it: its Latin letters come with Roswaal. | `src/app/fonts/JetBrainsMono-Latin.woff2`; licence in `notices/upstream/jetbrains-mono.txt` |
| KADOKAWA · Tappei Nagatsuki | The name “Roswaal” | Named after | None needed | Named after Roswaal L. Mathers, a character in *Re:Zero − Starting Life in Another World*. | The name only. |
| MJP | [BakingLab](https://github.com/TheRealMJP/BakingLab) | Included | MIT | Tones the viewport's colours with Stephen Hill's fit of the ACES curve, as BakingLab has it. | `src/extensions/placeEditor/app/viewport/webgpu.ts`, `src/extensions/placeEditor/app/viewport/webgl2.ts`; licence in `notices/upstream/bakinglab.txt` |
| Jorge Jimenez, Jose I. Echevarria, Belen Masia, Fernando Navarro and Diego Gutierrez | [SMAA](https://github.com/iryoku/smaa) | Included | MIT | Its SMAA antialiasing uses the reference implementation's area and search tables, and its passes carried over to WGSL and GLSL. | `src/extensions/placeEditor/app/viewport/smaaTables.ts`, `src/extensions/placeEditor/app/viewport/antialias.ts`; licence in `notices/upstream/smaa.txt` |
| Lennart Demes | [ambientCG](https://ambientcg.com/) | Included | CC0-1.0 | Draws forty of the viewport's materials, Brick and Grass among them, from grey maps made from its textures. | `src/extensions/placeEditor/app/viewport/textures/`; licence in `notices/upstream/ambientcg.txt` |
| Kenney | [Kenney Prototype Textures](https://kenney.nl/assets/prototype-textures) | Included | CC0-1.0 | Draws twelve of its textures on the benchmark's Textures station. | `src/extensions/placeEditor/app/benchmark/textures/`; licence in `notices/upstream/kenney-prototype-textures.txt` |
| MayLizbeth ("extraclear") | Teensy Tiny Tankery models | Included | CC-BY-4.0 | Draws sixteen of its tank models on the benchmark's Meshes station. Changed: converted to glTF, emblem parts left out, two tanks rescaled. | `src/extensions/placeEditor/app/benchmark/tanks/`; licence in `notices/upstream/teensy-tiny-tankery.txt` |
| Mattydou and Opus 5.6 | Dragon Valley | Inspired by | None needed | Its PainterlyEffect, and the Painterly preset of SketchbookEffect, are after Dragon Valley, a painterly film: its way of laying brush strokes and its light, recreated as shaders with their permission under 0BSD. | Nothing of theirs ships. |
| Meta Platforms, Inc. | [Zstandard](https://www.rfc-editor.org/rfc/rfc8878) | Works with | None needed | Reads Studio's compressed place files with a Zstandard decoder of its own, written to RFC 8878. | Nothing of theirs ships. |
| Marijn Haverbeke and contributors | [CodeMirror 6](https://codemirror.net/) | Included | MIT | Its code editor, source view and licence viewer are built on it. | The editor bundle; licence in `THIRD-PARTY-NOTICES.txt` |
| OpenJS Foundation and Node.js contributors | [Node.js](https://nodejs.org/) | Included | MIT | The release binaries contain the Node.js runtime. | Release binaries; its licence in `THIRD-PARTY-NOTICES.txt` in each zip |
| PUC-Rio | [Lua](https://www.lua.org/) | Works with | None needed | Luau, which Roswaal writes, is based on Lua. | Nothing of theirs ships. PUC-Rio's copyright line is in the Luau logo's licence. |
| Roblox Corporation | [Luau](https://luau.org/) | Written for | MIT (the logo) | Writes Luau code; this file is the attribution Luau asks for. Roswaal is not made by, endorsed by, affiliated with or approved by the Luau Team. | The `.luau` file icon is the Luau logo, carried with its licence and used with the Luau Team's permission. |
| Roblox Corporation | [Roblox](https://create.roblox.com/docs) | Written for | None needed | Compiles to Luau that Roblox runs, and names the engine's classes, enums and services. | Nothing of theirs ships. |
| Roblox Corporation | [Roblox Creator Documentation](https://github.com/Roblox/creator-docs) | Quoted | CC-BY-4.0 | Shows one-sentence summaries and deprecation notes of the engine's API, draws BrickColors in the colours its BrickColor table lists, and names them by its names. Changed: shortened, markup removed, and a note pointing to another deprecated member shown as that member's note. | `src/core/robloxEngine.json`, `src/core/robloxMembers.ts`, `src/core/robloxProperties.ts`, `src/extensions/placeEditor/core/brickColors.ts`, `src/core/rbx/brickColorNames.ts`; licence in `notices/upstream/creator-docs.txt` |
| Roblox Corporation | [Roblox place and model files](https://create.roblox.com/docs/studio) | Works with | None needed | Reads and writes .rbxl, .rbxm, .rbxlx and .rbxmx files with code of its own, worked out by changing files in Roblox Studio, reading them back, and opening them again; [rbx-dom describes the binary format](https://dom.rojo.space/binary) publicly. | Nothing of theirs ships. |
| Roblox Corporation | [Roblox mesh files](https://create.roblox.com/docs/parts/meshes) | Works with | None needed | Reads the meshes a place's MeshParts name, downloaded through Sign in with Roblox, with code of its own, written from [the community's description of the format](https://devforum.roblox.com/t/roblox-mesh-format/326114) on the Roblox Developer Forum. | Nothing of theirs ships. |
| Roblox Corporation | [Roact](https://github.com/Roblox/roact) | Example | None needed | Its docs use `@roact` as the example of an alias. | Nothing of theirs ships. |
| Savage Interactive Pty Ltd | [Procreate](https://procreate.com/) | Inspired by | None needed | Floats its tools in small clusters at the window's edge, as Procreate does. | Nothing of theirs ships. |
| Stephen Leitnick | [Signal](https://github.com/Sleitnick/RbxUtil) | Example | None needed | Its docs and tests use Signal as the example Wally package. | Nothing of theirs ships. |
| Sven Greb | [Nord](https://github.com/nordtheme/nord) | Included | MIT | Includes Nord as a colour scheme. | `themes/nord.json` |
| SYSTEMAX Software Development | [PaintTool SAI](https://www.systemax.jp/en/sai/) | Inspired by | None needed | Its Stabiliser goes from 1 to 15 and on to S1 and up, as PaintTool SAI's does. | Nothing of theirs ships. |
| The Rojo Developers | [Rojo](https://rojo.space/) | Works with | None needed | Writes the files Rojo syncs into a place; its place-file code was compared with Rojo's builds. | Nothing of theirs ships. |
| The Rojo Developers | [rbx-dom](https://github.com/rojo-rbx/rbx-dom) | Works with | None needed | Its place-file reader and writer were built by comparing what they read and write with what rbx-dom reads and writes, through Lune. | Nothing of theirs ships. |
| Their authors | Open-source packages | Included | MIT, ISC and BSD-3-Clause | Includes the packages it is built with, React and Express among them. | Each build's `THIRD-PARTY-NOTICES.txt`, and every release zip |
| Unity Technologies | [Unity Visual Scripting (Bolt)](https://unity.com/features/unity-visual-scripting) | Inspired by | None needed | Draws execution pins as triangles outside the node, as Bolt does. | Nothing of theirs ships. |
| Yann Collet | [LZ4](https://github.com/lz4/lz4/blob/dev/doc/lz4_Block_format.md) | Works with | None needed | Reads and writes LZ4-compressed place files with code of its own, written to the LZ4 block format. | Nothing of theirs ships. |
| Uplift Games and contributors | [Wally](https://github.com/UpliftGames/wally) | Works with | None needed | Reads Wally packages, and searches the public Wally registry. | Nothing of theirs ships. |

Luau's README asks for this:

> When Luau is integrated into external projects, we ask that you honor the license
> agreement and include Luau attribution into the user-facing product documentation.

**Text that stays under its own licence**, not Roswaal's 0BSD: the summaries from Roblox's
Creator Documentation, © Roblox Corporation, under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); and Lune's descriptions, under
the [Mozilla Public License 2.0](https://mozilla.org/MPL/2.0/), whose source is the
[Lune repository](https://github.com/lune-org/lune).

**The licences Roswaal carries** are copied byte for byte into `notices/upstream/` (see its
README for where each came from) and shown in full under **Settings → Licences** and on the
Attributions page. Every package a build bundles is listed, with its own licence file, in
the `THIRD-PARTY-NOTICES.txt` written beside that build and zipped with every release.

**Roswaal Light**, **Roswaal Dark** and **Aquatic** are the maintainer's own work, carry no
third-party claim, and ship 0BSD with the rest of the repository.

## The name

**Roswaal** is named after Roswaal L. Mathers, a character in *Re:Zero − Starting Life in
Another World* by Tappei Nagatsuki, published by KADOKAWA. The name is a fan's homage.

Roswaal is not affiliated with, endorsed by, or approved by KADOKAWA, Tappei Nagatsuki, or
the Re:Zero project, and claims no rights in their names or work. No artwork, likeness or
text from it is used, and the mark in `assets/` is original.

Roswaal is 0BSD and is not sold by its authors. What anyone else does with it, and anything
that follows from that, is theirs.

## Trademarks

- Luau is a trademark of Roblox Corporation. Roblox, and the names of the engine's classes
  and services, belong to Roblox Corporation.
- Unreal, Unreal Engine and Blueprint are trademarks or registered trademarks of Epic Games,
  Inc. in the United States of America and elsewhere.
- Unity and Bolt are trademarks or registered trademarks of Unity Technologies.
- Blender is a registered trademark of the Blender Foundation.
- Affinity is a trademark of Canva, its affiliates or its licensors.
- Chrome, ChromeOS and Chromebook are trademarks of Google LLC. Roswaal is not affiliated
  with, endorsed by, or approved by Google LLC or Alphabet Inc.
- Procreate® is a registered trademark of Savage Interactive Pty Ltd. Roswaal is not owned
  or endorsed by, or affiliated with, Procreate.

## How Roswaal is made

Roswaal is designed and directed by its maintainer, and much of its code is written with
Claude, Anthropic's AI model. The commits Claude helped write credit it as a co-author.

Nothing of Anthropic's is in Roswaal, and Roswaal is not affiliated with or endorsed by
Anthropic.

---

Everything else in this repository is Roswaal's own and is 0BSD: use it, modify it, ship
it, train on it, no attribution required. Four of its examples ask for credit, under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): Aemoria, Aemoria (Low Detail),
Cliffside Haven Sketches and Quiet Shrine, by MayLizbeth and Claude. So does Aemoria herself
wherever she stands in Roswaal: on the front page, in its film and in its pictures. Each
example has its licence in its folder.
