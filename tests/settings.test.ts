import assert from "node:assert/strict";
import { test } from "node:test";
import { assignSetting, DEFAULT_SETTINGS, type MarkdumpSettings } from "../src/settings.ts";

function fresh(): MarkdumpSettings {
	return { ...DEFAULT_SETTINGS };
}

void test("cleared output folder and typst binary return to their defaults", () => {
	const settings = fresh();
	assignSetting(settings, "outputFolder", "   ");
	assignSetting(settings, "typstBin", "");
	assert.equal(settings.outputFolder, "markdump");
	assert.equal(settings.typstBin, "typst");
});

void test("trims stored text and keeps an empty font", () => {
	const settings = fresh();
	assignSetting(settings, "outputFolder", "  dumps  ");
	assignSetting(settings, "typstBin", "  /bin/typst  ");
	assignSetting(settings, "font", "  Liberation Serif  ");
	assignSetting(settings, "font", "   ");
	assert.equal(settings.outputFolder, "dumps");
	assert.equal(settings.typstBin, "/bin/typst");
	assert.equal(settings.font, "");
});

void test("stores the nest-headings toggle only as a boolean", () => {
	const settings = fresh();
	assignSetting(settings, "shiftHeadings", false);
	assert.equal(settings.shiftHeadings, false);
	assignSetting(settings, "shiftHeadings", "yes");
	assert.equal(settings.shiftHeadings, false);
	assignSetting(settings, "shiftHeadings", true);
	assert.equal(settings.shiftHeadings, true);
});
