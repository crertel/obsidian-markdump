export interface RefSpec {
	/** Text between the brackets. */
	inner: string;
	link: string;
	heading?: string;
	block?: string;
	/** Digits after `|` on an image embed, interpreted as width in pixels. */
	width?: number;
	alias?: string;
}

export function parseRef(inner: string): RefSpec {
	const pipe = indexOfUnescapedPipe(inner);
	let target = inner;
	let extra: string | undefined;
	if (pipe >= 0) {
		target = inner.slice(0, pipe);
		extra = inner.slice(pipe + 1);
	}
	target = target.replace(/\\\|/g, "|").trim();
	const hash = target.indexOf("#");
	let link = target;
	let heading: string | undefined;
	let block: string | undefined;
	if (hash >= 0) {
		link = target.slice(0, hash).trim();
		const sub = target.slice(hash + 1).trim();
		if (sub.startsWith("^")) block = sub.slice(1).trim();
		else if (sub.length > 0) heading = sub;
	}
	const width = extra !== undefined && /^\d+(?:x\d+)?$/.test(extra.trim()) ? Number(extra.trim().split("x")[0]) : undefined;
	const alias = extra !== undefined && width === undefined ? extra.trim() : undefined;
	return { inner, link, heading, block, width, alias: alias || undefined };
}

function indexOfUnescapedPipe(text: string): number {
	for (let i = 0; i < text.length; i++) {
		if (text[i] === "\\" && text[i + 1] === "|") {
			i++;
			continue;
		}
		if (text[i] === "|") return i;
	}
	return -1;
}

export interface FoundRef {
	start: number;
	end: number;
	embed: boolean;
	spec: RefSpec;
}

export function findRefs(text: string, ranges: Array<[number, number]>, embeds: boolean): FoundRef[] {
	const found: FoundRef[] = [];
	for (let i = 0; i < text.length; i++) {
		if (text[i] === "\\" && text[i + 1] === "[") {
			i++;
			continue;
		}
		const embed = text.startsWith("![[", i);
		const wiki = text.startsWith("[[", i);
		if (!embed && !wiki) continue;
		if (embed !== embeds) continue;
		if (ranges.some(([start, end]) => i >= start && i < end)) continue;
		const open = embed ? i + 3 : i + 2;
		const close = text.indexOf("]]", open);
		if (close < 0) continue;
		found.push({
			start: i,
			end: close + 2,
			embed,
			spec: parseRef(text.slice(open, close)),
		});
		i = close + 1;
	}
	return found;
}

const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg"]);

export function isImageName(name: string): boolean {
	const dot = name.lastIndexOf(".");
	if (dot < 0) return false;
	return IMAGE_EXT.has(name.slice(dot + 1).toLowerCase());
}

export function selectTarget(text: string, spec: Pick<RefSpec, "heading" | "block">, whole: boolean): string | null {
	if (spec.block) return extractBlock(text, spec.block);
	if (spec.heading) return extractHeading(text, spec.heading);
	if (!whole) return text;
	return stripFrontmatterLocal(text);
}

function stripFrontmatterLocal(text: string): string {
	if (!text.startsWith("---\n") && !text.startsWith("---\r\n")) return text;
	const match = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(text);
	return match ? text.slice(match[0].length) : text;
}

export function extractHeading(text: string, heading: string): string | null {
	const wanted = normalizeHeading(heading);
	const lines = text.split("\n");
	const fenced = fencedLineSet(lines);
	let start = -1;
	let level = 0;
	for (let i = 0; i < lines.length; i++) {
		if (fenced.has(i)) continue;
		const match = /^(#{1,6})\s+(.+?)\s*$/.exec(lines[i]);
		if (!match) continue;
		if (normalizeHeading(match[2]) !== wanted) continue;
		start = i;
		level = match[1].length;
		break;
	}
	if (start < 0) return null;
	let end = lines.length;
	for (let i = start + 1; i < lines.length; i++) {
		if (fenced.has(i)) continue;
		const match = /^(#{1,6})\s+/.exec(lines[i]);
		if (match && match[1].length <= level) {
			end = i;
			break;
		}
	}
	return lines.slice(start, end).join("\n").trimEnd();
}

export function extractBlock(text: string, id: string): string | null {
	const lines = text.split("\n");
	const fenced = fencedLineSet(lines);
	const marker = new RegExp(`(?:^|\\s)\\^${escapeRegExp(id)}\\s*$`);
	const index = lines.findIndex((line, lineNo) => !fenced.has(lineNo) && marker.test(line));
	if (index < 0) return null;
	const stripped = lines[index].replace(marker, "").trimEnd();
	if (stripped.trim().length > 0) {
		if (listMarker(stripped) !== null) {
			const block = takeListItem(lines, index, stripped);
			return block.trimEnd();
		}
		const para = takeParagraph(lines, index);
		const last = para.length - 1;
		para[last] = para[last].replace(marker, "").trimEnd();
		return para.join("\n").trimEnd();
	}
	let previous = index - 1;
	while (previous >= 0 && lines[previous].trim() === "") previous--;
	if (previous < 0) return null;
	if (listMarker(lines[previous]) !== null) {
		let itemStart = previous;
		while (itemStart > 0 && listMarker(lines[itemStart - 1]) !== null && indentOf(lines[itemStart - 1]) >= indentOf(lines[previous])) {
			if (indentOf(lines[itemStart - 1]) < indentOf(lines[previous])) break;
			itemStart--;
		}
		while (itemStart > 0 && indentOf(lines[itemStart]) > 0 && listMarker(lines[itemStart]) !== null) {
			const parent = itemStart - 1;
			if (listMarker(lines[parent]) !== null && indentOf(lines[parent]) < indentOf(lines[itemStart])) itemStart = parent;
			else break;
		}
		const indent = indentOf(lines[itemStart]);
		let end = itemStart + 1;
		while (end < index && (lines[end].trim() === "" || indentOf(lines[end]) > indent)) end++;
		return lines.slice(itemStart, end).join("\n").trimEnd();
	}
	const para = takeParagraph(lines, previous);
	return para.join("\n").trimEnd();
}

function takeParagraph(lines: string[], index: number): string[] {
	let start = index;
	while (start > 0 && lines[start - 1].trim() !== "" && listMarker(lines[start - 1]) === null && !/^(#{1,6})\s+/.test(lines[start - 1])) {
		start--;
	}
	return lines.slice(start, index + 1);
}

function takeListItem(lines: string[], index: number, first: string): string {
	const indent = indentOf(first);
	const out = [first];
	for (let i = index + 1; i < lines.length; i++) {
		if (lines[i].trim() === "") break;
		if (indentOf(lines[i]) <= indent && listMarker(lines[i]) !== null) break;
		if (indentOf(lines[i]) <= indent && !lines[i].startsWith(" ".repeat(indent + 1)) && !lines[i].startsWith("\t")) break;
		out.push(lines[i]);
	}
	return out.join("\n");
}

function listMarker(line: string): string | null {
	const match = /^(\s*)(?:[-*+]|\d+\.)\s+/.exec(line);
	return match ? match[0] : null;
}

function indentOf(line: string): number {
	const match = /^(\s*)/.exec(line);
	return match ? match[1].replace(/\t/g, "    ").length : 0;
}

function fencedLineSet(lines: string[]): Set<number> {
	const fenced = new Set<number>();
	let open: string | null = null;
	for (let i = 0; i < lines.length; i++) {
		const trimmed = lines[i].trim();
		if (open) {
			fenced.add(i);
			if (trimmed === open) open = null;
			continue;
		}
		if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
			open = trimmed.startsWith("```") ? "```" : "~~~";
			fenced.add(i);
		}
	}
	return fenced;
}

function normalizeHeading(value: string): string {
	return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function shiftHeadings(text: string, delta: number): string {
	if (delta <= 0) return text;
	const ranges = codeFenceRanges(text);
	return text
		.split("\n")
		.map((line, index) => {
			const offset = lineOffset(text, index);
			if (ranges.some(([start, end]) => offset >= start && offset < end)) return line;
			const match = /^(#{1,6})(\s+.*)$/.exec(line);
			if (!match) return line;
			const level = Math.min(6, match[1].length + delta);
			return "#".repeat(level) + match[2];
		})
		.join("\n");
}

export function minHeadingLevel(text: string): number | null {
	const ranges = codeFenceRanges(text);
	let min: number | null = null;
	const lines = text.split("\n");
	for (let index = 0; index < lines.length; index++) {
		const offset = lineOffset(text, index);
		if (ranges.some(([start, end]) => offset >= start && offset < end)) continue;
		const match = /^(#{1,6})\s+/.exec(lines[index]);
		if (!match) continue;
		min = min === null ? match[1].length : Math.min(min, match[1].length);
	}
	return min;
}

export function headingLevelAt(text: string, offset: number): number {
	const ranges = codeFenceRanges(text);
	let level = 0;
	const lines = text.split("\n");
	let cursor = 0;
	for (const line of lines) {
		const lineEnd = cursor + line.length;
		if (cursor > offset) break;
		if (!ranges.some(([start, end]) => cursor >= start && cursor < end)) {
			const match = /^(#{1,6})\s+/.exec(line);
			if (match && cursor <= offset) level = match[1].length;
		}
		cursor = lineEnd + 1;
		if (cursor > offset) break;
	}
	return level;
}

function codeFenceRanges(text: string): Array<[number, number]> {
	const ranges: Array<[number, number]> = [];
	let i = 0;
	while (i < text.length) {
		if (text.startsWith("```", i) || text.startsWith("~~~", i)) {
			const fence = text.startsWith("```", i) ? "```" : "~~~";
			const lineEnd = text.indexOf("\n", i);
			const rest = lineEnd < 0 ? "" : text.slice(lineEnd + 1);
			const relative = indexOfClosingFence(rest, fence);
			const end = relative < 0 || lineEnd < 0 ? text.length : lineEnd + 1 + relative + fence.length;
			ranges.push([i, end]);
			i = end;
			continue;
		}
		i++;
	}
	return ranges;
}

function indexOfClosingFence(text: string, fence: string): number {
	let i = 0;
	while (i < text.length) {
		const lineEnd = text.indexOf("\n", i);
		const end = lineEnd < 0 ? text.length : lineEnd;
		if (text.slice(i, end).trim() === fence) return i + (text.slice(i, end).length - text.slice(i, end).trimStart().length);
		if (lineEnd < 0) return -1;
		i = lineEnd + 1;
	}
	return -1;
}

function lineOffset(text: string, index: number): number {
	let offset = 0;
	const lines = text.split("\n");
	for (let i = 0; i < index && i < lines.length; i++) offset += lines[i].length + 1;
	return offset;
}

export function slug(heading: string): string {
	return heading
		.trim()
		.toLowerCase()
		.replace(/[^\p{Letter}\p{Number}\s-]/gu, "")
		.replace(/\s+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "");
}

export function assetFileName(sourceKey: string, baseName: string): string {
	const hash = fnv1a(sourceKey).toString(16).padStart(8, "0").slice(0, 6);
	const safe = baseName.replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, "-");
	return `${hash}-${safe}`;
}

function fnv1a(value: string): number {
	let hash = 0x811c9dc5;
	for (let i = 0; i < value.length; i++) {
		hash ^= value.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
}
