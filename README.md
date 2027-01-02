<p align="center">
  <a href="https://canary.roswaal.app/"><img src="site/social-aemoria.png" width="100%" alt="Roswaal. The flow of creation, in your palms. And it's yours! Aemoria, a tall goddess of blue and jade stone, stands on the sea with water falling from her hands."></a>
</p>

<h3 align="center">Sketch, shape, build and script for Roblox and Luau.</h3>

<p align="center">
  <b><a href="https://canary.roswaal.app/">Open Canary</a></b>
  &nbsp;·&nbsp; <a href="https://canary.roswaal.app/docs/release-notes">What's New</a>
  &nbsp;·&nbsp; <a href="https://canary.roswaal.app/docs/">Docs</a>
  &nbsp;·&nbsp; <a href="https://roswaal.app/">Stable</a>
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <picture><source media="(prefers-reduced-motion: reduce)" srcset="assets/readme/sketch-still.webp"><img src="assets/readme/sketch.webp" width="100%" alt="A pair of compasses draws a garland of light under the roof of a shrine."></picture>
      <h3>Sketch in Space</h3>
      Draw what you see, where it should be. In full 3D.
    </td>
    <td width="50%" valign="top">
      <picture><source media="(prefers-reduced-motion: reduce)" srcset="assets/readme/shape-still.webp"><img src="assets/readme/shape.webp" width="100%" alt="On a street of red houses a sketched line lights up, and a string of bright flags hangs itself along it."></picture>
      <h3>Shape Freely</h3>
      Cloth, rope, water, lanterns. In a single stroke.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture><source media="(prefers-reduced-motion: reduce)" srcset="assets/readme/build-still.webp"><img src="assets/readme/build.webp" width="100%" alt="A harbour house is carried from the water, past Aemoria, up to the spot that was sketched for it."></picture>
      <h3>Build Places</h3>
      Edit your places and see them as your players will.
    </td>
    <td width="50%" valign="top">
      <picture><source media="(prefers-reduced-motion: reduce)" srcset="assets/readme/script-still.webp"><img src="assets/readme/script.webp" width="100%" alt="A wire is pulled from a node, and the next one is found by typing its name."></picture>
      <h3>Script</h3>
      Bring them to life with graphs of nodes, or the Luau you know.
    </td>
  </tr>
</table>

<p align="center">Free forever, and 0BSD. No account or price, ever.</p>

> [!NOTE]
> You're seeing the future of Roswaal! Our creativity is still finding its course, so things may not flow naturally.
> For everyday work, there is [stable Roswaal](https://roswaal.app/).

## Get Roswaal

**[Open it in your browser](https://canary.roswaal.app/)**, on a tablet, phone or computer. Nothing to install.

**Or [download it](https://github.com/neopolitans/Roswaal/releases/latest)** for macOS (Apple Silicon) or Windows, and run it beside your project:

```sh
roswaal init      # once per project
roswaal serve     # prints the editor's address
```

Graphs are saved in your project and become plain Luau, which Rojo syncs like any other file.
[Getting Started](https://canary.roswaal.app/docs/getting-started.html) has every step.

<details>
<summary><b>Build it from source</b></summary>

With Node.js 24:

```sh
git clone https://github.com/neopolitans/roswaal-canary
cd roswaal-canary
npm install
npm run build
npm link           # puts roswaal on your PATH; npm unlink -g roswaal undoes it
```

`npm run dev` starts it with hot reload.

`npm test` runs over 10,000 tests. That takes about 10 minutes on a fast computer, and a good deal longer on a slower one. To run only some, name them: `npx vitest run tests/keywords.test.ts`.

</details>

## Learn More

| | |
|---|---|
| **[Docs](https://canary.roswaal.app/docs/)** | Guides, every node, and the controls |
| **[Roswaal Technical](https://canary.roswaal.app/technical/)** | How it works, and why |
| **[Contributing](CONTRIBUTING.md)** | How to help, and our [Code of Conduct](CODE_OF_CONDUCT.md) |
| **[Report a problem](https://github.com/neopolitans/Roswaal/issues/new/choose)** | Bugs, or a docs page that is wrong. For security, see [SECURITY.md](SECURITY.md) |

## Is There a Studio Plugin?

Roswaal won't be porting the full editor at this time. The technical debt would be massive, and a strain on the limited resources I have, even with Claude working beside me. We're trying out the Place Editor's UX design as a plugin, as a start.

If you were hoping for the full editor, what would it fix for you? Not having to set up Rojo? Having everything in one application? Jumping between scripts and graphs? [Open an issue](https://github.com/neopolitans/Roswaal/issues/new/choose) and tell me which.

## How Roswaal Is Made

Roswaal is designed and directed by its maintainer, and much of its code is
written with Claude, Anthropic's AI model. The commits Claude helped write
credit it as a co-author.

Nothing of Anthropic's is in Roswaal, and Roswaal is not affiliated with or
endorsed by Anthropic.

## Licence

Roswaal is **0BSD**: use it, modify it, ship it, train on it, no attribution
required. Four of its examples ask for credit, under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): Aemoria, Aemoria (Low Detail),
Cliffside Haven Sketches and Quiet Shrine, by MayLizbeth and Claude. So does
Aemoria herself wherever she stands in Roswaal: on the front page, in its film
and in its pictures. The same goes for every earlier commit.
What is someone else's keeps its own terms: the icons (Material
Symbols, Apache-2.0), three of the seven colour schemes (MIT), and the
open-source packages each build bundles, with Node.js in the release binaries.

<details>
<summary><b>What is someone else's, and other names in the docs</b></summary>

Two generated files carry documentation text under its own licence and not
0BSD: summaries from Roblox's Creator Documentation (CC BY 4.0) in
`src/core/robloxEngine.json` and `src/core/robloxMembers.ts`, and parameter
descriptions from Lune's type definitions (MPL-2.0) in `src/core/luneApi.ts`.

Every one of those licences travels with Roswaal: in `notices/upstream/`, in
the `THIRD-PARTY-NOTICES.txt` written beside each build and zipped with each
release, and in full under **Settings → About**. Who made what is in
[ATTRIBUTIONS.md](ATTRIBUTIONS.md).

Unreal Engine and Blueprint are trademarks of Epic Games, Inc.; Unity and Bolt
of Unity Technologies; Blender of the Blender Foundation; Affinity of Canva, its
affiliates or its licensors. Procreate® is a registered trademark of Savage
Interactive Pty Ltd. Chrome, ChromeOS and Chromebook are trademarks of Google
LLC, and Roswaal is not affiliated with Google LLC or Alphabet Inc. They appear in the documentation to name someone else's
product while explaining this one.

</details>

Roblox, Luau and the names of the engine's classes and services belong to
Roblox Corporation; Lune is Filip Tibell's and its contributors'. Both are named
throughout Roswaal — in the code it generates, and in the editor, where the
nodes that need one runtime or the other are grouped under its name. That is
what a name is for: saying which product this one works with.

**Roswaal is not affiliated with, endorsed by, or approved by any of them, and
claims no rights in their names.**
