# Markdump

Export one Obsidian note to a folder that stands on its own:

- `Note.md`, with `![[embeds]]` replaced by the text they point at
- `Note.typ`, the same note in Typst
- `Note.pdf`, compiled from that Typst
- `assets/`, the images the note embedded

Wikilinks become ordinary Markdown links. A missing or circular embed stays visible in the output as a blockquote, and the notice counts it. LaTeX math is passed through [MiTeX](https://typst.app/universe/package/mitex), because Obsidian stores math as LaTeX and Typst does not read that syntax.

The Markdown file is the dump. The `.typ` and the PDF are that same text, typeset.

## Build

The Nix flake provides Node, the Typst compiler, and a font the tests can use.

```sh
nix develop
npm install
npm test
npm run build
```

`nix build` runs the tests and the production bundle. The result contains `main.js` and `manifest.json`. Copy both into `<vault>/.obsidian/plugins/markdump/`, then enable Markdump in Community plugins.

Set **Typst binary** in the plugin settings if Obsidian is not launched from a shell that has `typst` on `PATH`. The Nix package is `typst`. The PDF step is skipped, and the Markdown and Typst files are still written, when the compiler cannot be started.

## What is expanded

- `![[Note]]`, `![[Note#Heading]]`, and `![[Note#^block]]`, recursively
- headings inside an embed, shifted under the heading that contains the embed
- image embeds, copied into `assets/` and rewritten to Markdown images
- `[[wikilinks]]`, including aliases and heading anchors

Embeds inside code spans, code fences, and math are left as written. Frontmatter stays on the exported note and is removed from inlined notes. PDF, audio, and canvas embeds are named in the output and not inlined.

Dataview queries and Mermaid diagrams are copied as code. They are not executed.
