import assert from "node:assert/strict";
import { test } from "node:test";
import { expandDocument } from "../src/lib/expand.ts";
import { extractBlock, extractHeading } from "../src/lib/refs.ts";
import { vault } from "./vault.ts";

void test("inlines a note, a heading, and a block", async () => {
	const result = await expandDocument(
		["# Daily", "", "See [[Source|the source]].", "", "![[Source#Findings]]", "", "![[Source#^todo]]", ""].join("\n"),
		"Daily.md",
		{
			shiftHeadings: true,
			resolve: vault({
				"Daily.md": "",
				"Source.md": ["# Findings", "", "The river rose.", "", "# Elsewhere", "", "- buy tea ^todo"].join("\n"),
			}),
		},
	);
	assert.match(result.markdown, /\[the source\]\(Source\.md\)/);
	assert.match(result.markdown, /## Findings/);
	assert.match(result.markdown, /The river rose\./);
	assert.match(result.markdown, /- buy tea/);
	assert.doesNotMatch(result.markdown, /Elsewhere/);
	assert.doesNotMatch(result.markdown, /\^todo/);
	assert.equal(result.warnings.length, 0);
});

void test("keeps the root frontmatter and drops it from an embed", async () => {
	const result = await expandDocument(["---", "title: daily", "---", "![[Note]]"].join("\n"), "Daily.md", {
		shiftHeadings: false,
		resolve: vault({
			"Daily.md": "",
			"Note.md": ["---", "draft: true", "---", "Body."].join("\n"),
		}),
	});
	assert.match(result.markdown, /title: daily/);
	assert.match(result.markdown, /Body\./);
	assert.doesNotMatch(result.markdown, /draft: true/);
});

void test("leaves an embed inside a code fence alone", async () => {
	const result = await expandDocument(["```", "![[Note]]", "```"].join("\n"), "Daily.md", {
		shiftHeadings: true,
		resolve: vault({ "Daily.md": "", "Note.md": "Secret." }),
	});
	assert.match(result.markdown, /!\[\[Note\]\]/);
	assert.doesNotMatch(result.markdown, /Secret/);
});

void test("names a missing embed and a cycle", async () => {
	const missing = await expandDocument("![[Gone]]\n", "Daily.md", {
		shiftHeadings: true,
		resolve: vault({ "Daily.md": "" }),
	});
	assert.match(missing.markdown, /Missing/);
	assert.equal(missing.warnings.length, 1);

	const cycle = await expandDocument("![[Other]]\n", "Daily.md", {
		shiftHeadings: true,
		resolve: vault({
			"Daily.md": "![[Other]]",
			"Other.md": "Back to ![[Daily]].",
		}),
	});
	assert.match(cycle.markdown, /Circular/);
});

void test("copies an image embed and keeps its width", async () => {
	const result = await expandDocument("![[photos/square.png|240]]\n", "Daily.md", {
		shiftHeadings: true,
		resolve: vault({}, { "photos/square.png": "png" }),
	});
	assert.equal(result.attachments.length, 1);
	assert.match(result.markdown, /!\[square\]\(assets\/[0-9a-f]+-square\.png "w=240"\)/);
});

void test("slices headings and blocks", () => {
	const text = ["```", "# Fake", "```", "# Real", "yes", "# Next"].join("\n");
	assert.equal(extractHeading(text, "Real"), "# Real\nyes");
	assert.equal(extractBlock("Alpha.\n\n^keep\n", "keep"), "Alpha.");
});
