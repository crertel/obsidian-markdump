import { ButtonComponent, Modal, Setting, type App } from "obsidian";
import type { ExportReport } from "./exportNote.ts";

export interface ExportDialogOptions {
	noteName: string;
	directory: string;
	/** Set when the desktop app cannot resolve an output folder. */
	blocked?: string;
	run: () => Promise<ExportReport>;
	openPath: (target: string) => Promise<void>;
}

export class ExportDialog extends Modal {
	private gone = false;
	private busy = false;
	private openPdf = false;

	constructor(
		app: App,
		private options: ExportDialogOptions,
	) {
		super(app);
	}

	onOpen(): void {
		this.setTitle("Export note");
		if (this.options.blocked) this.showFailure(this.options.blocked);
		else this.showPrompt();
	}

	onClose(): void {
		this.gone = true;
		this.contentEl.empty();
	}

	private showPrompt(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("p", { text: `Write Markdown, Typst, and a PDF for ${this.options.noteName}.` });
		contentEl.createEl("p", { text: "Output folder" });
		this.showPath(this.options.directory);
		new Setting(contentEl).setName("Open the PDF").setDesc("Open the PDF when the export finishes.").addToggle((toggle) =>
			toggle.setValue(this.openPdf).onChange((value) => {
				this.openPdf = value;
			}),
		);
		const buttons = contentEl.createDiv({ cls: "modal-button-container" });
		new ButtonComponent(buttons).setButtonText("Cancel").onClick(() => this.close());
		new ButtonComponent(buttons)
			.setButtonText("Export")
			.setCta()
			.onClick(() => {
				void this.run();
			});
	}

	private showWorking(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("p", { text: "Exporting…" });
	}

	private async run(): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		this.showWorking();
		try {
			const report = await this.options.run();
			if (this.gone) return;
			this.showReport(report);
			if (this.openPdf && report.pdfWritten) await this.reveal(report.pdfPath);
		} catch (error) {
			console.error("Markdump failed", error);
			if (this.gone) return;
			this.showFailure(error instanceof Error ? error.message : String(error));
		} finally {
			this.busy = false;
		}
	}

	private showReport(report: ExportReport): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("p", {
			text: report.pdfWritten ? "Wrote Markdown, Typst, and a PDF." : "Wrote Markdown and Typst. The PDF was not compiled.",
		});
		this.showPath(report.directory);
		if (report.pdfError) this.showError(report.pdfError);
		if (report.warnings.length > 0) {
			contentEl.createEl("p", {
				text: report.warnings.length === 1 ? "1 unresolved reference." : `${report.warnings.length} unresolved references.`,
			});
			const list = contentEl.createEl("ul");
			for (const warning of report.warnings) list.createEl("li", { text: warning });
		}
		const buttons = contentEl.createDiv({ cls: "modal-button-container" });
		if (report.pdfWritten) {
			new ButtonComponent(buttons)
				.setButtonText("Open PDF")
				.setCta()
				.onClick(() => {
					void this.reveal(report.pdfPath);
				});
		}
		new ButtonComponent(buttons)
			.setButtonText("Show folder")
			.onClick(() => {
				void this.reveal(report.directory);
			});
		const close = new ButtonComponent(buttons).setButtonText("Close").onClick(() => this.close());
		if (!report.pdfWritten) close.setCta();
	}

	private showFailure(message: string): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("p", { text: "Export failed." });
		this.showError(message);
		const buttons = contentEl.createDiv({ cls: "modal-button-container" });
		new ButtonComponent(buttons).setButtonText("Close").setCta().onClick(() => this.close());
	}

	private showPath(directory: string): void {
		this.contentEl.createEl("code", { text: directory, cls: "markdump-path" });
	}

	private showError(message: string): void {
		this.contentEl.createEl("pre", { text: message, cls: "markdump-error" });
	}

	private async reveal(target: string): Promise<void> {
		try {
			await this.options.openPath(target);
		} catch (error) {
			if (this.gone) return;
			this.contentEl.createEl("p", { text: error instanceof Error ? error.message : String(error) });
		}
	}
}

export async function openExportPath(target: string): Promise<void> {
	const loaded: unknown = (require as (id: string) => unknown)("electron");
	if (!loaded || typeof loaded !== "object" || !("shell" in loaded)) throw new Error("Could not open the file.");
	const shell = (loaded as { shell?: { openPath?: (folder: string) => Promise<string> } }).shell;
	if (!shell?.openPath) throw new Error("Could not open the file.");
	const error = await shell.openPath(target);
	if (error) throw new Error(error);
}
