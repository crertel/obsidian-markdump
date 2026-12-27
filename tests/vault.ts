import type { Lookup, Resolve } from "../src/lib/expand.ts";

export function vault(markdown: Record<string, string>, files: Record<string, string> = {}): Resolve {
	const all = { ...markdown, ...files };
	return (link, sourcePath): Lookup => {
		const key = locate(link, sourcePath, Object.keys(all));
		if (!key) return { ok: false, reason: "missing" };
		if (key in files || !key.endsWith(".md")) {
			return { ok: true, kind: "file", key, path: key, baseName: key.split("/").pop() ?? key };
		}
		return { ok: true, kind: "markdown", key, path: key, text: markdown[key] };
	};
}

function locate(link: string, sourcePath: string, keys: string[]): string | null {
	if (link === "") return keys.includes(sourcePath) ? sourcePath : null;
	if (keys.includes(link)) return link;
	if (keys.includes(`${link}.md`)) return `${link}.md`;
	const base = link.split("/").pop() ?? link;
	const matches = keys.filter((key) => {
		const name = key.split("/").pop() ?? key;
		return name === base || name === `${base}.md`;
	});
	return matches.length === 1 ? matches[0] : null;
}
