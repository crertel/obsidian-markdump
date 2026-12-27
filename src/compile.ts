import { spawn } from "node:child_process";

export function compileTypst(bin: string, directory: string, sourceName: string, pdfName: string): Promise<void> {
	return new Promise((resolve, reject) => {
		const child = spawn(bin, ["compile", sourceName, pdfName], { cwd: directory });
		let stderr = "";
		child.stderr.on("data", (chunk: Buffer) => {
			stderr += chunk.toString();
		});
		child.on("error", (error) => reject(error));
		child.on("close", (code) => {
			if (code === 0) resolve();
			else reject(new Error(stderr.trim() || `typst exited ${code}`));
		});
	});
}
