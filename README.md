# Markdump

Export one Obsidian note to a folder that stands on its own:

- `Note.md`, with `![[embeds]]` replaced by the text they point at
- `Note.typ`, the same note in Typst
- `Note.pdf`, compiled from that Typst
- `assets/`, the images the note embedded

Wikilinks become ordinary Markdown links. A missing or circular embed stays visible in the output as a blockquote, and the notice counts it. LaTeX math is passed through [MiTeX](https://typst.app/universe/package/mitex), because Obsidian stores math as LaTeX and Typst does not read that syntax.

The Markdown file is the dump. The `.typ` and the PDF are that same text, typeset.

**Markdump: Export note** opens a dialog for the active note. It shows the output folder, and writes the files after you confirm. Turn on **Open the PDF** to open that file when the export finishes. The same dialog then lists unresolved references and any PDF error, and can open the PDF or the folder.

## Files and network

The export is written with Node, not through the vault. The default folder, `markdump/` inside the vault, stays in the vault. An absolute output folder, or a relative folder that contains `..`, writes outside the vault so the dump can live somewhere else.

The plugin itself makes no network requests. If the note contains math, the Typst compile imports `@preview/mitex`, and Typst downloads that package from [Typst Universe](https://typst.app/universe/package/mitex) unless it is already cached.

## Build

The Nix flake provides Node, the Typst compiler, and a font the tests can use.

```sh
nix develop
npm install
npm test
npm run lint
npm run build
```

`nix build` runs the tests, the linter, and the production bundle. The result contains `main.js`, `manifest.json`, and `styles.css`. Copy all three into `<vault>/.obsidian/plugins/markdump/`, then enable Markdump in Community plugins.

## Releasing

Releases follow the [Obsidian sample plugin](https://github.com/obsidianmd/obsidian-sample-plugin). Pushing a tag builds the plugin and opens a draft GitHub release. Obsidian installs `main.js` and `manifest.json` from that release, and the tag has to be the version in `manifest.json` with no `v` prefix.

- If the release needs a newer Obsidian, update `minAppVersion` in `manifest.json` first.
- Run `npm version patch`, `npm version minor`, or `npm version major`. That bumps `package.json` and `manifest.json`, adds the version to `versions.json`, commits, and tags `x.y.z`. `.npmrc` sets `tag-version-prefix=""`.
- Push the commit and the tag: `git push`, then `git push origin x.y.z`.
- The [release workflow](.github/workflows/release.yml) tests, builds `main.js`, attests the build, and creates a draft release with `main.js` and `manifest.json` attached.
- Open the draft, add notes, and publish it.

The current version is already `0.1.0`, so the first release is `git tag 0.1.0 && git push origin 0.1.0`. Later releases go through `npm version`.

In the repository settings, under Actions, General, Workflow permissions, select **Read and write permissions**. The release job needs that to open the draft.

Every push and pull request runs [the build workflow](.github/workflows/lint.yml): install, build, and lint on Node 20, 22, and 24, and the tests on Node 22 and 24. Node 20 does not implement the type stripping the tests use.

Submit the published release from the developer dashboard at [community.obsidian.md](https://community.obsidian.md). Later releases are picked up from GitHub without submitting again.

Set **Typst binary** in the plugin settings if Obsidian is not launched from a shell that has `typst` on `PATH`. The Nix package is `typst`. The PDF step is skipped, and the Markdown and Typst files are still written, when the compiler cannot be started.

## What is expanded

- `![[Note]]`, `![[Note#Heading]]`, and `![[Note#^block]]`, recursively
- headings inside an embed, shifted under the heading that contains the embed
- image embeds, copied into `assets/` and rewritten to Markdown images
- `[[wikilinks]]`, including aliases and heading anchors

Embeds inside code spans, code fences, and math are left as written. Frontmatter stays on the exported note and is removed from inlined notes. PDF, audio, and canvas embeds are named in the output and not inlined.

Dataview queries and Mermaid diagrams are copied as code. They are not executed.
