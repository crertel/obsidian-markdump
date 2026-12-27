export interface MarkdumpSettings {
	/** Vault-relative folder, or an absolute directory. */
	outputFolder: string;
	/** Typst compiler on PATH, or an absolute path to the binary. */
	typstBin: string;
	/** Font family passed to the generated Typst. Empty uses the compiler default. */
	font: string;
	shiftHeadings: boolean;
}

export const DEFAULT_SETTINGS: MarkdumpSettings = {
	outputFolder: "markdump",
	typstBin: "typst",
	font: "",
	shiftHeadings: true,
};

/** Trim text settings. A cleared output folder or Typst binary returns to its default. */
export function assignSetting(settings: MarkdumpSettings, key: string, value: unknown): void {
	switch (key) {
		case "outputFolder":
			settings.outputFolder = nonEmpty(value, DEFAULT_SETTINGS.outputFolder);
			return;
		case "typstBin":
			settings.typstBin = nonEmpty(value, DEFAULT_SETTINGS.typstBin);
			return;
		case "font":
			settings.font = typeof value === "string" ? value.trim() : DEFAULT_SETTINGS.font;
			return;
		case "shiftHeadings":
			settings.shiftHeadings = value === true;
			return;
	}
}

function nonEmpty(value: unknown, fallback: string): string {
	return typeof value === "string" && value.trim() ? value.trim() : fallback;
}
