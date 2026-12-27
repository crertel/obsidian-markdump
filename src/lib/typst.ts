import { stripFrontmatter } from "./scan.ts";

const MITEX = "@preview/mitex:0.2.8";

export interface TypstOptions {
	/** Font family. Set this when the compiler has no default text font. */
	font?: string;
}

export function toTypst(markdown: string, options: TypstOptions = {}): string {
	const body = stripComments(stripFrontmatter(markdown.replace(/\r\n/g, "\n")));
	const blocks = parseBlocks(body);
	const usesMath = blocks.some(blockUsesMath);
	const parts: string[] = [];
	if (usesMath) parts.push(`#import "${MITEX}": mi, mitex`);
	if (options.font) parts.push(`#set text(font: ${typstString(options.font)})`);
	parts.push(PRELUDE);
	parts.push(blocks.map(renderBlock).filter((part) => part.length > 0).join("\n\n"));
	return parts.filter((part) => part.length > 0).join("\n\n") + "\n";
}

const PRELUDE = `#set page(paper: "a4", margin: 2.2cm, numbering: "1")
#set heading(numbering: "1.1")
#let callout(title, body) = block(
  width: 100%,
  inset: 10pt,
  radius: 4pt,
  fill: luma(230),
)[
  #strong(title)
  #linebreak()
  #body
]`;

type Block =
	| { type: "heading"; level: number; text: string }
	| { type: "paragraph"; text: string }
	| { type: "code"; lang: string; text: string }
	| { type: "math"; text: string }
	| { type: "quote"; title: string; lines: string[] }
	| { type: "list"; items: ListItem[] }
	| { type: "table"; rows: string[][] }
	| { type: "rule" };

interface ListItem {
	ordered: boolean;
	checked?: boolean;
	text: string;
	children: ListItem[];
}

function parseBlocks(text: string): Block[] {
	const lines = text.split("\n");
	const blocks: Block[] = [];
	let i = 0;
	while (i < lines.length) {
		const line = lines[i];
		if (line.trim() === "") {
			i++;
			continue;
		}
		if (line.startsWith("$$")) {
			const collected = [line];
			if (line.trim() !== "$$" && line.trim().endsWith("$$") && line.trim() !== "$$") {
				blocks.push({ type: "math", text: line.trim().replace(/^\$\$/, "").replace(/\$\$$/, "") });
				i++;
				continue;
			}
			i++;
			while (i < lines.length && lines[i].trim() !== "$$") {
				collected.push(lines[i]);
				i++;
			}
			if (i < lines.length) i++;
			const inner = collected.join("\n").replace(/^\$\$/, "").replace(/\$\$$/, "").trim();
			blocks.push({ type: "math", text: inner });
			continue;
		}
		const fence = /^(```|~~~)\s*(\S*)\s*$/.exec(line);
		if (fence) {
			const mark = fence[1];
			const lang = fence[2] ?? "";
			const body: string[] = [];
			i++;
			while (i < lines.length && lines[i].trim() !== mark) {
				body.push(lines[i]);
				i++;
			}
			if (i < lines.length) i++;
			blocks.push({ type: "code", lang, text: body.join("\n") });
			continue;
		}
		const heading = /^(#{1,6})\s+(.+)$/.exec(line);
		if (heading) {
			blocks.push({ type: "heading", level: heading[1].length, text: heading[2].trim() });
			i++;
			continue;
		}
		if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
			blocks.push({ type: "rule" });
			i++;
			continue;
		}
		if (line.startsWith(">")) {
			const quoted: string[] = [];
			while (i < lines.length && (lines[i].startsWith(">") || (lines[i].trim() === "" && i + 1 < lines.length && lines[i + 1].startsWith(">")))) {
				quoted.push(lines[i].replace(/^>\s?/, ""));
				i++;
			}
			const first = quoted[0] ?? "";
			const callout = /^\[!([A-Za-z]+)\][+-]?\s*(.*)$/.exec(first.trim());
			if (callout) {
				const title = callout[2].trim() || capitalize(callout[1]);
				blocks.push({ type: "quote", title, lines: quoted.slice(1) });
			} else {
				blocks.push({ type: "quote", title: "", lines: quoted });
			}
			continue;
		}
		if (listMarker(line)) {
			const parsed = parseList(lines, i, 0);
			blocks.push({ type: "list", items: parsed.items });
			i = parsed.next;
			continue;
		}
		if (line.includes("|") && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i + 1])) {
			const rows = [splitRow(line)];
			i += 2;
			while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
				rows.push(splitRow(lines[i]));
				i++;
			}
			blocks.push({ type: "table", rows });
			continue;
		}
		const para: string[] = [line];
		i++;
		while (i < lines.length && lines[i].trim() !== "" && !blockStart(lines[i]) && !(lines[i].includes("|") && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1]))) {
			para.push(lines[i]);
			i++;
		}
		blocks.push({ type: "paragraph", text: joinParagraph(para) });
	}
	return blocks;
}

function blockStart(line: string): boolean {
	return /^(#{1,6})\s+/.test(line) || line.startsWith("```") || line.startsWith("~~~") || line.startsWith("$$") || line.startsWith(">") || listMarker(line) !== null || /^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim());
}

function joinParagraph(lines: string[]): string {
	let out = "";
	for (const line of lines) {
		if (out.endsWith("  ")) out = out.slice(0, -2) + "\n" + line;
		else out = out.length > 0 ? `${out} ${line}` : line;
	}
	return out;
}

function parseList(lines: string[], start: number, minIndent: number): { items: ListItem[]; next: number } {
	const items: ListItem[] = [];
	let i = start;
	while (i < lines.length) {
		if (lines[i].trim() === "") {
			if (i + 1 < lines.length && indentOf(lines[i + 1]) >= minIndent && listMarker(lines[i + 1])) {
				i++;
				continue;
			}
			break;
		}
		const marker = listMarker(lines[i]);
		const indent = indentOf(lines[i]);
		if (!marker || indent < minIndent) break;
		if (items.length > 0 && indent !== indentOf(lines[start])) break;
		const ordered = /^\s*\d+\./.test(lines[i]);
		const task = /^\s*(?:[-*+]|\d+\.)\s+\[([ xX])\]\s+/.exec(lines[i]);
		const textStart = task ? task[0].length : marker.length;
		const text = [lines[i].slice(textStart)];
		i++;
		while (i < lines.length && lines[i].trim() !== "" && listMarker(lines[i]) === null && indentOf(lines[i]) > indent) {
			if (i + 0 < lines.length && listMarker(lines[i]) === null && !lines[i].startsWith(">") && !lines[i].startsWith("```")) {
				text.push(lines[i].trim());
				i++;
				continue;
			}
			break;
		}
		const children: ListItem[] = [];
		if (i < lines.length && listMarker(lines[i]) && indentOf(lines[i]) > indent) {
			const nested = parseList(lines, i, indent + 1);
			children.push(...nested.items);
			i = nested.next;
		}
		items.push({
			ordered,
			checked: task ? task[1].toLowerCase() === "x" : undefined,
			text: text.join(" "),
			children,
		});
	}
	return { items, next: i };
}

function listMarker(line: string): string | null {
	const match = /^(\s*)(?:[-*+]|\d+\.)\s+/.exec(line);
	return match ? match[0] : null;
}

function indentOf(line: string): number {
	const match = /^ */.exec(line);
	return match ? match[0].length : 0;
}

function splitRow(line: string): string[] {
	const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
	return trimmed.split("|").map((cell) => cell.trim());
}

function renderBlock(block: Block): string {
	switch (block.type) {
		case "heading":
			return `${"=".repeat(block.level)} ${renderInlines(block.text)}`;
		case "paragraph":
			return renderInlines(block.text);
		case "code":
			return renderCode(block.lang, block.text);
		case "math":
			return `#mitex(${rawFence(block.text)})`;
		case "quote":
			if (block.title) return `#callout([${renderInlines(block.title)}])[\n${renderPlainLines(block.lines)}\n]`;
			return `#quote[${renderPlainLines(block.lines)}]`;
		case "list":
			return renderList(block.items, 0);
		case "table":
			return renderTable(block.rows);
		case "rule":
			return "#line(length: 100%)";
	}
}

function renderPlainLines(lines: string[]): string {
	return parseBlocks(lines.join("\n")).map(renderBlock).join("\n\n");
}

function renderList(items: ListItem[], depth: number): string {
	const pad = "  ".repeat(depth);
	return items
		.map((item) => {
			const marker = item.ordered ? "+" : "-";
			const box = item.checked === undefined ? "" : item.checked ? "#box(width: 0.8em, height: 0.8em, fill: luma(40)) " : "#box(width: 0.8em, height: 0.8em, stroke: 0.6pt) ";
			const line = `${pad}${marker} ${box}${renderInlines(item.text)}`;
			const kids = item.children.length > 0 ? `\n${renderList(item.children, depth + 1)}` : "";
			return line + kids;
		})
		.join("\n");
}

function renderTable(rows: string[][]): string {
	const columns = Math.max(...rows.map((row) => row.length));
	const cells = rows.flatMap((row) => {
		const padded = row.concat(Array(Math.max(0, columns - row.length)).fill(""));
		return padded.map((cell) => `[${renderInlines(cell)}]`);
	});
	return `#table(\n  columns: ${columns},\n  ${cells.join(",\n  ")},\n)`;
}

function renderCode(lang: string, text: string): string {
	const fence = "`".repeat(Math.max(3, longestRun(text, "`") + 1));
	const tag = lang ? lang.replace(/[^\w+-]/g, "") : "";
	return `${fence}${tag}\n${text}\n${fence}`;
}

function renderInlines(text: string): string {
	let out = "";
	let i = 0;
	while (i < text.length) {
		if (text.startsWith("$$", i)) {
			const close = text.indexOf("$$", i + 2);
			if (close > i) {
				out += `#mitex(${rawFence(text.slice(i + 2, close).trim())})`;
				i = close + 2;
				continue;
			}
		}
		if (text[i] === "$" && text[i - 1] !== "\\") {
			const close = text.indexOf("$", i + 1);
			if (close > i + 1 && !text.slice(i, close).includes("\n")) {
				out += `#mi(${rawFence(text.slice(i + 1, close))})`;
				i = close + 1;
				continue;
			}
		}
		const tick = text[i] === "`" ? runLength(text, i, "`") : 0;
		if (tick > 0) {
			const fence = "`".repeat(tick);
			const close = text.indexOf(fence, i + tick);
			if (close > i) {
				out += rawFence(text.slice(i + tick, close));
				i = close + tick;
				continue;
			}
		}
		if (text.startsWith("![", i)) {
			const image = parseImage(text, i);
			if (image) {
				out += renderImage(image.alt, image.href, image.title);
				i = image.end;
				continue;
			}
		}
		if (text[i] === "[") {
			const link = parseLink(text, i);
			if (link) {
				out += `#link(${typstString(decodeURI(link.href))})[${renderInlines(link.label)}]`;
				i = link.end;
				continue;
			}
		}
		if (text.startsWith("**", i) || text.startsWith("__", i)) {
			const mark = text.slice(i, i + 2);
			const close = text.indexOf(mark, i + 2);
			if (close > i) {
				out += `#strong[${renderInlines(text.slice(i + 2, close))}]`;
				i = close + 2;
				continue;
			}
		}
		if ((text[i] === "*" || text[i] === "_") && text[i + 1] !== text[i]) {
			const close = text.indexOf(text[i], i + 1);
			if (close > i + 1) {
				out += `#emph[${renderInlines(text.slice(i + 1, close))}]`;
				i = close + 1;
				continue;
			}
		}
		if (text.startsWith("~~", i)) {
			const close = text.indexOf("~~", i + 2);
			if (close > i) {
				out += `#strike[${renderInlines(text.slice(i + 2, close))}]`;
				i = close + 2;
				continue;
			}
		}
		if (text.startsWith("==", i)) {
			const close = text.indexOf("==", i + 2);
			if (close > i) {
				out += `#highlight[${renderInlines(text.slice(i + 2, close))}]`;
				i = close + 2;
				continue;
			}
		}
		if (text[i] === "\n") {
			out += " #linebreak() ";
			i++;
			continue;
		}
		let j = i + 1;
		while (j < text.length && !inlineBoundary(text, j)) j++;
		out += escapeMarkup(text.slice(i, j));
		i = j;
	}
	return out;
}

function inlineBoundary(text: string, index: number): boolean {
	const ch = text[index];
	return ch === "`" || ch === "$" || ch === "[" || ch === "*" || ch === "_" || ch === "~" || ch === "=" || ch === "\n" || text.startsWith("![", index);
}

function parseLink(text: string, start: number): { label: string; href: string; end: number } | null {
	const labelEnd = indexOfBalanced(text, start + 1, "[", "]");
	if (labelEnd < 0 || text[labelEnd + 1] !== "(") return null;
	const hrefEnd = text.indexOf(")", labelEnd + 2);
	if (hrefEnd < 0) return null;
	return { label: text.slice(start + 1, labelEnd), href: text.slice(labelEnd + 2, hrefEnd).trim(), end: hrefEnd + 1 };
}

function parseImage(text: string, start: number): { alt: string; href: string; title?: string; end: number } | null {
	if (!text.startsWith("![", start)) return null;
	const altEnd = indexOfBalanced(text, start + 2, "[", "]");
	if (altEnd < 0 || text[altEnd + 1] !== "(") return null;
	const hrefEnd = text.indexOf(")", altEnd + 2);
	if (hrefEnd < 0) return null;
	const inside = text.slice(altEnd + 2, hrefEnd).trim();
	const titled = /^(.*?)\s+"([^"]*)"\s*$/.exec(inside);
	if (titled) return { alt: text.slice(start + 2, altEnd), href: titled[1], title: titled[2], end: hrefEnd + 1 };
	return { alt: text.slice(start + 2, altEnd), href: inside, end: hrefEnd + 1 };
}

function renderImage(_alt: string, href: string, title: string | undefined): string {
	const width = title && /^w=\d+$/.test(title) ? `, width: ${Number(title.slice(2))}pt` : "";
	return `#image(${typstString(decodeURI(href))}${width})`;
}

function indexOfBalanced(text: string, from: number, open: string, close: string): number {
	let depth = 1;
	for (let i = from; i < text.length; i++) {
		if (text[i] === "\\") {
			i++;
			continue;
		}
		if (text[i] === open) depth++;
		else if (text[i] === close) {
			depth--;
			if (depth === 0) return i;
		}
	}
	return -1;
}

function escapeMarkup(text: string): string {
	return text.replace(/[\\#$*_`<>=@+[\]\-]/g, (ch) => `\\${ch}`);
}

function typstString(value: string): string {
	return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function rawFence(text: string): string {
	const size = longestRun(text, "`") + 1;
	const fence = "`".repeat(Math.max(1, size));
	return `${fence}${text}${fence}`;
}

function longestRun(text: string, ch: string): number {
	let best = 0;
	let run = 0;
	for (const c of text) {
		if (c === ch) {
			run++;
			best = Math.max(best, run);
		} else run = 0;
	}
	return best;
}

function runLength(text: string, index: number, ch: string): number {
	let n = 0;
	while (text[index + n] === ch) n++;
	return n;
}

function capitalize(value: string): string {
	return value.slice(0, 1).toUpperCase() + value.slice(1).toLowerCase();
}

function stripComments(text: string): string {
	return text.replace(/%%[\s\S]*?%%/g, "");
}

function blockUsesMath(block: Block): boolean {
	if (block.type === "math") return true;
	if (block.type === "heading" || block.type === "paragraph") return /(?<!\\)\$/.test(block.text);
	if (block.type === "quote") return block.lines.some((line) => /(?<!\\)\$/.test(line)) || /(?<!\\)\$/.test(block.title);
	if (block.type === "list") return listUsesMath(block.items);
	if (block.type === "table") return block.rows.some((row) => row.some((cell) => /(?<!\\)\$/.test(cell)));
	return false;
}

function listUsesMath(items: ListItem[]): boolean {
	return items.some((item) => /(?<!\\)\$/.test(item.text) || listUsesMath(item.children));
}
