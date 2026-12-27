/** Ranges of text that must be copied through unchanged: code, math, and frontmatter. */
export function protectedRanges(text: string): Array<[number, number]> {
	const ranges: Array<[number, number]> = [];
	const front = frontmatterSpan(text);
	if (front) ranges.push(front);

	let i = front ? front[1] : 0;
	while (i < text.length) {
		if (text.startsWith("```", i) || text.startsWith("~~~", i)) {
			const fence = text.startsWith("```", i) ? "```" : "~~~";
			const lineEnd = text.indexOf("\n", i);
			const closeAt = lineEnd < 0 ? -1 : indexOfLineStart(text, fence, lineEnd + 1);
			const end = closeAt < 0 ? text.length : closeAt + fence.length;
			ranges.push([i, end]);
			i = end;
			continue;
		}
		if (text.startsWith("$$", i)) {
			const close = text.indexOf("$$", i + 2);
			const end = close < 0 ? text.length : close + 2;
			ranges.push([i, end]);
			i = end;
			continue;
		}
		if (text[i] === "`") {
			let n = 0;
			while (text[i + n] === "`") n++;
			const fence = "`".repeat(n);
			const close = text.indexOf(fence, i + n);
			const end = close < 0 ? text.length : close + n;
			ranges.push([i, end]);
			i = end;
			continue;
		}
		if (text[i] === "$" && text[i + 1] !== "$" && text[i - 1] !== "\\") {
			const close = indexOfUnescaped(text, "$", i + 1);
			if (close > i + 1 && !text.slice(i, close).includes("\n")) {
				ranges.push([i, close + 1]);
				i = close + 1;
				continue;
			}
		}
		i++;
	}
	return ranges;
}

export function inRanges(offset: number, ranges: Array<[number, number]>): boolean {
	return ranges.some(([start, end]) => offset >= start && offset < end);
}

function frontmatterSpan(text: string): [number, number] | null {
	if (!text.startsWith("---\n") && !text.startsWith("---\r\n")) return null;
	const match = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(text);
	if (!match) return null;
	return [0, match[0].length];
}

function indexOfLineStart(text: string, token: string, from: number): number {
	let i = from;
	while (i < text.length) {
		const lineEnd = text.indexOf("\n", i);
		const end = lineEnd < 0 ? text.length : lineEnd;
		const line = text.slice(i, end).trim();
		if (line.startsWith(token) && line.slice(token.length).trim() === "") return i + (text.slice(i, end).length - text.slice(i, end).trimStart().length);
		if (lineEnd < 0) return -1;
		i = lineEnd + 1;
	}
	return -1;
}

function indexOfUnescaped(text: string, ch: string, from: number): number {
	for (let i = from; i < text.length; i++) {
		if (text[i] === "\\" ) {
			i++;
			continue;
		}
		if (text[i] === ch) return i;
	}
	return -1;
}

export function stripFrontmatter(text: string): string {
	const span = frontmatterSpan(text);
	if (!span) return text;
	return text.slice(span[1]);
}

/** Replace non-overlapping matches from the end so earlier indexes stay valid. */
export function replaceRanges(text: string, replacements: Array<{ start: number; end: number; value: string }>): string {
	const ordered = [...replacements].sort((a, b) => b.start - a.start);
	let out = text;
	for (const part of ordered) {
		out = out.slice(0, part.start) + part.value + out.slice(part.end);
	}
	return out;
}
