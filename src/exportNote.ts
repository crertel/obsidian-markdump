import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { compileTypst } from "./compile.ts";
import { expandDocument, type ExpandResult, type Resolve } from "./lib/expand.ts";
import { toTypst } from "./lib/typst.ts";

export interface ExportRequest {
	notePath: string;
	noteName: string;
	text: string;
	outputDirectory: string;
	resolve: Resolve;
	resolveLink?: Parameters<typeof expandDocument>[2]["resolveLink"];
	readBinary: (sourceKey: string) => Promise<Uint8Array>;
	typstBin: string;
	font: string;
	shiftHeadings: boolean;
}

export interface ExportReport {
	directory: string;
	markdownPath: string;
	typstPath: string;
	pdfPath: string;
	markdownWritten: boolean;
	typstWritten: boolean;
	pdfWritten: boolean;
	warnings: string[];
	pdfError?: string;
}

export async function exportNote(request: ExportRequest): Promise<ExportReport> {
	const expanded: ExpandResult = await expandDocument(request.text, request.notePath, {
		resolve: request.resolve,
		resolveLink: request.resolveLink,
		shiftHeadings: request.shiftHeadings,
	});
	const directory = request.outputDirectory;
	await mkdir(path.join(directory, "assets"), { recursive: true });
	for (const attachment of expanded.attachments) {
		const bytes = await request.readBinary(attachment.sourceKey);
		await writeFile(path.join(directory, "assets", attachment.fileName), bytes);
	}
	const base = sanitize(request.noteName);
	const markdownPath = path.join(directory, `${base}.md`);
	const typstPath = path.join(directory, `${base}.typ`);
	const pdfPath = path.join(directory, `${base}.pdf`);
	await writeFile(markdownPath, expanded.markdown);
	const typst = toTypst(expanded.markdown, { font: request.font || undefined });
	await writeFile(typstPath, typst);

	const report: ExportReport = {
		directory,
		markdownPath,
		typstPath,
		pdfPath,
		markdownWritten: true,
		typstWritten: true,
		pdfWritten: false,
		warnings: expanded.warnings,
	};
	try {
		await compileTypst(request.typstBin, directory, `${base}.typ`, `${base}.pdf`);
		report.pdfWritten = true;
	} catch (error) {
		report.pdfError = error instanceof Error ? error.message : String(error);
	}
	return report;
}

function sanitize(name: string): string {
	const cleaned = name.replace(/[\\/:*?"<>|]/g, "-").trim();
	return cleaned.length > 0 ? cleaned : "note";
}
