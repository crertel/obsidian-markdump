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
