import { mkdir } from "node:fs/promises";
import path from "node:path";
import { Notice, Plugin, PluginSettingTab, Setting, TFile } from "obsidian";
import { exportNote } from "./exportNote.ts";
import { slug } from "./lib/expand.ts";
import type { Lookup } from "./lib/expand.ts";
import { DEFAULT_SETTINGS, type MarkdumpSettings } from "./settings.ts";

export default class MarkdumpPlugin extends Plugin {
	settings: MarkdumpSettings = DEFAULT_SETTINGS;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new MarkdumpSettingTab(this.app, this));
		this.addCommand({
			id: "export-note",
			name: "Export note",
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (!file || file.extension !== "md") return false;
				if (!checking) void this.exportFile(file);
				return true;
			},
		});
		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file) => {
				if (!(file instanceof TFile) || file.extension !== "md") return;
				menu.addItem((item) => {
					item.setTitle("Markdump: Export note").setIcon("file-output").onClick(() => {
						void this.exportFile(file);
					});
				});
			}),
		);
	}

	async exportFile(file: TFile): Promise<void> {
		try {
			const directory = await this.outputDirectory(file.basename);
			const report = await exportNote({
				notePath: file.path,
				noteName: file.basename,
				text: await this.app.vault.read(file),
				outputDirectory: directory,
				resolve: (link, sourcePath) => this.lookup(link, sourcePath),
				resolveLink: (link, sourcePath, alias, subpath) => this.linkHref(link, sourcePath, alias, subpath),
				readBinary: async (sourceKey) => {
					const target = this.app.vault.getFileByPath(sourceKey);
					if (!target) throw new Error(`Missing attachment ${sourceKey}`);
					return new Uint8Array(await this.app.vault.readBinary(target));
				},
				typstBin: this.settings.typstBin || "typst",
				font: this.settings.font,
				shiftHeadings: this.settings.shiftHeadings,
			});
			const warning = report.warnings.length > 0 ? ` ${report.warnings.length} unresolved reference${report.warnings.length === 1 ? "" : "s"}.` : "";
			if (report.pdfWritten) new Notice(`Exported ${file.basename}.${warning}`);
			else new Notice(`Wrote Markdown and Typst for ${file.basename}. PDF failed: ${report.pdfError ?? "unknown error"}.${warning}`);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			new Notice(`Markdump failed: ${message}`);
			console.error("Markdump failed", error);
		}
	}

	private async lookup(link: string, sourcePath: string): Promise<Lookup> {
		const target = link === "" ? this.app.vault.getFileByPath(sourcePath) : this.app.metadataCache.getFirstLinkpathDest(link, sourcePath);
		if (!(target instanceof TFile)) return { ok: false, reason: "missing" };
		if (target.extension !== "md") {
			return { ok: true, kind: "file", key: target.path, path: target.path, baseName: target.name };
		}
		return { ok: true, kind: "markdown", key: target.path, path: target.path, text: await this.app.vault.read(target) };
	}

	private linkHref(link: string, sourcePath: string, alias: string | undefined, subpath: string | undefined): { href: string; label: string } {
		const target = link === "" ? this.app.vault.getFileByPath(sourcePath) : this.app.metadataCache.getFirstLinkpathDest(link, sourcePath);
		const file = target instanceof TFile ? target : null;
		const label = alias || (subpath?.startsWith("^") ? subpath.slice(1) : subpath) || file?.basename || link || "note";
		const hrefBase = file ? encodeURIComponent(file.basename) + ".md" : link ? `${encodeURIComponent(link)}.md` : "";
		if (!subpath) return { href: hrefBase, label };
		if (subpath.startsWith("^")) return { href: `${hrefBase}#${encodeURIComponent(subpath.slice(1))}`, label };
		return { href: `${hrefBase}#${encodeURIComponent(this.headingAnchor(file, subpath))}`, label };
	}

	private headingAnchor(file: TFile | null, heading: string): string {
		const base = slug(heading);
		if (!file) return base;
		const headings = this.app.metadataCache.getFileCache(file)?.headings ?? [];
		const seen = new Map<string, number>();
		for (const item of headings) {
			const anchor = slug(item.heading);
			const count = seen.get(anchor) ?? 0;
			seen.set(anchor, count + 1);
			if (item.heading.trim().toLowerCase() === heading.trim().toLowerCase()) {
				return count === 0 ? anchor : `${anchor}-${count}`;
			}
		}
		return base;
	}

	private async outputDirectory(noteName: string): Promise<string> {
		const folder = sanitize(noteName);
		const configured = this.settings.outputFolder.trim() || "markdump";
		if (path.isAbsolute(configured)) return path.join(configured, folder);
		const adapter = this.app.vault.adapter as { getBasePath?: () => string; mkdir?: (dir: string) => Promise<void> };
		if (!adapter.getBasePath) throw new Error("Markdump needs the desktop app to write the export.");
		const directory = path.join(adapter.getBasePath(), configured, folder);
		await mkdir(directory, { recursive: true });
		return directory;
	}

	async loadSettings(): Promise<void> {
		const stored: unknown = await this.loadData();
		this.settings = settingsFromStored(stored);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}

class MarkdumpSettingTab extends PluginSettingTab {
	plugin: MarkdumpPlugin;

	constructor(app: ConstructorParameters<typeof PluginSettingTab>[0], plugin: MarkdumpPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		new Setting(containerEl)
			.setName("Output folder")
			.setDesc("Vault-relative folder, or an absolute directory. Each note is written into a subfolder.")
			.addText((text) =>
				text.setPlaceholder("markdump").setValue(this.plugin.settings.outputFolder).onChange(async (value) => {
					this.plugin.settings.outputFolder = value.trim() || "markdump";
					await this.plugin.saveSettings();
				}),
			);
		new Setting(containerEl)
			.setName("Typst binary")
			.setDesc("Used to compile the PDF. A Nix shell provides typst on PATH.")
			.addText((text) =>
				text.setPlaceholder("typst").setValue(this.plugin.settings.typstBin).onChange(async (value) => {
					this.plugin.settings.typstBin = value.trim() || "typst";
					await this.plugin.saveSettings();
				}),
			);
		new Setting(containerEl)
			.setName("Typst font")
			.setDesc("Optional font family. Leave empty to use the compiler default.")
			.addText((text) =>
				text.setPlaceholder("").setValue(this.plugin.settings.font).onChange(async (value) => {
					this.plugin.settings.font = value.trim();
					await this.plugin.saveSettings();
				}),
			);
		new Setting(containerEl)
			.setName("Nest headings")
			.setDesc("Shift headings inside an embed so they sit under the heading that contains the embed.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.shiftHeadings).onChange(async (value) => {
					this.plugin.settings.shiftHeadings = value;
					await this.plugin.saveSettings();
				}),
			);
	}
}

function settingsFromStored(value: unknown): MarkdumpSettings {
	const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
	const outputFolder = record.outputFolder;
	const typstBin = record.typstBin;
	const font = record.font;
	const shiftHeadings = record.shiftHeadings;
	return {
		outputFolder: typeof outputFolder === "string" && outputFolder.trim() ? outputFolder.trim() : DEFAULT_SETTINGS.outputFolder,
		typstBin: typeof typstBin === "string" && typstBin.trim() ? typstBin.trim() : DEFAULT_SETTINGS.typstBin,
		font: typeof font === "string" ? font.trim() : DEFAULT_SETTINGS.font,
		shiftHeadings: typeof shiftHeadings === "boolean" ? shiftHeadings : DEFAULT_SETTINGS.shiftHeadings,
	};
}

function sanitize(name: string): string {
	const cleaned = name.replace(/[\\/:*?"<>|]/g, "-").trim();
	return cleaned.length > 0 ? cleaned : "note";
}
