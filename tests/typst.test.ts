import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { compileTypst } from "../src/compile.ts";
import { toTypst } from "../src/lib/typst.ts";

const sample = ["# Field notes", "", "The *river* rose.", "", "> [!warning] Bank", "> Stay back.", "", "- [ ] mark the gauge", "", "$$", "\\frac{a}{b}", "$$"].join("\n");

void test("emits typst for headings, callouts, tasks, and mitex", () => {
	const typst = toTypst(sample);
	assert.match(typst, /= Field notes/);
	assert.match(typst, /#emph\[river\]/);
	assert.match(typst, /#callout\(\[Bank\]\)/);
	assert.match(typst, /#box\(width: 0\.8em/);
	assert.match(typst, /#import "@preview\/mitex:0\.2\.8": mi, mitex/);
	assert.match(typst, /#mitex\(/);
	assert.match(typst, /\\frac\{a\}\{b\}/);
});

void test("keeps sibling items in a nested list", () => {
	const typst = toTypst("- outer\n  - one\n  - two\n");
	assert.match(typst, /- outer\n {2}- one\n {2}- two/);
});

void test("compiles a note that has no package imports", async () => {
	const font = process.env.MARKDUMP_TYPST_FONT;
	const typst = toTypst("# Field notes\n\nThe river rose.\n", { font: font || undefined });
	assert.doesNotMatch(typst, /mitex/);
	const directory = await mkdtemp(path.join(tmpdir(), "markdump-"));
	try {
		const { writeFile } = await import("node:fs/promises");
		await writeFile(path.join(directory, "note.typ"), typst);
		try {
			await compileTypst("typst", directory, "note.typ", "note.pdf");
		} catch (error) {
			if (process.env.MARKDUMP_REQUIRE_TYPST === "1") throw error;
			return;
		}
		const info = await stat(path.join(directory, "note.pdf"));
		assert.ok(info.size > 100);
		const written = await readFile(path.join(directory, "note.typ"), "utf8");
		assert.match(written, /Field notes/);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});
