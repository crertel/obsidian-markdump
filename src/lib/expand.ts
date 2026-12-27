import { protectedRanges, replaceRanges, stripFrontmatter } from "./scan.ts";
import {
	assetFileName,
	findRefs,
	headingLevelAt,
	isImageName,
	minHeadingLevel,
	selectTarget,
	shiftHeadings,
	slug,
	type FoundRef,
} from "./refs.ts";

export interface MarkdownHit {
	ok: true;
	kind: "markdown";
	/** Stable identity used for cycle detection. The file path, not a subpath. */
	key: string;
	path: string;
	text: string;
}

export interface FileHit {
	ok: true;
	kind: "file";
	key: string;
	path: string;
	/** Leaf name, including the extension. */
	baseName: string;
}

export interface Miss {
	ok: false;
	reason: "missing";
}

export type Lookup = MarkdownHit | FileHit | Miss;

/** Resolve a vault link from the file that contains it. An empty link means that same file. */
export type Resolve = (link: string, sourcePath: string) => Promise<Lookup> | Lookup;

export interface Attachment {
	sourceKey: string;
	fileName: string;
}

export interface ExpandResult {
	markdown: string;
	attachments: Attachment[];
	warnings: string[];
}

export interface ExpandOptions {
	resolve: Resolve;
	/** Shift headings inside an embed so they sit under the heading that contains the embed. */
	shiftHeadings: boolean;
	/** Resolve a wikilink to an href relative to the export, plus the visible label. */
	resolveLink?: (link: string, sourcePath: string, alias: string | undefined, subpath: string | undefined) => { href: string; label: string };
}

export async function expandDocument(text: string, sourcePath: string, options: ExpandOptions): Promise<ExpandResult> {
	const attachments: Attachment[] = [];
	const warnings: string[] = [];
	const seen = new Set<string>();
	const markdown = await expandText(normalizeNewlines(text), sourcePath, [sourcePath], options, attachments, warnings, seen, true);
	return { markdown: collapseBlankLines(markdown).trim() + "\n", attachments, warnings };
}

async function expandText(
	text: string,
	sourcePath: string,
	chain: string[],
	options: ExpandOptions,
	attachments: Attachment[],
	warnings: string[],
	seen: Set<string>,
	root: boolean,
): Promise<string> {
	const body = root ? text : stripFrontmatter(text);
	const expanded = await expandEmbeds(body, sourcePath, chain, options, attachments, warnings);
	return rewriteWikilinks(expanded, sourcePath, options);
}

async function expandEmbeds(
	text: string,
	sourcePath: string,
	chain: string[],
	options: ExpandOptions,
	attachments: Attachment[],
	warnings: string[],
): Promise<string> {
	const ranges = protectedRanges(text);
	const embeds = findRefs(text, ranges, true);
	const replacements: Array<{ start: number; end: number; value: string }> = [];
	for (const embed of embeds) {
		replacements.push({
			start: embed.start,
			end: embed.end,
			value: await renderEmbed(embed, text, sourcePath, chain, options, attachments, warnings),
		});
	}
	return replaceRanges(text, replacements);
}

async function renderEmbed(
	embed: FoundRef,
	text: string,
	sourcePath: string,
	chain: string[],
	options: ExpandOptions,
	attachments: Attachment[],
	warnings: string[],
): Promise<string> {
	const inTable = lineOf(text, embed.start).includes("|");
	const warn = (label: string, target: string) => (inTable ? `**${label}: ${target}**` : `> **${label}:** ${target}`);
	const hit = await options.resolve(embed.spec.link, sourcePath);
	if (!hit.ok) {
		warnings.push(embed.spec.inner);
		return warn("Missing", embed.spec.inner);
	}
	if (hit.kind === "file") {
		if (!isImageName(hit.baseName)) {
			warnings.push(embed.spec.inner);
			return warn("Skipped", embed.spec.inner);
		}
		if (!seenAttachment(attachments, hit.key)) {
			attachments.push({ sourceKey: hit.key, fileName: assetFileName(hit.key, hit.baseName) });
		}
		const fileName = attachments.find((item) => item.sourceKey === hit.key)!.fileName;
		const title = embed.spec.width ? ` "w=${embed.spec.width}"` : "";
		const alt = hit.baseName.replace(/\.[^.]+$/, "").replace(/[\[\]]/g, "");
		return `![${alt}](assets/${encodeURIComponent(fileName)}${title})`;
	}
	const sub = embed.spec.block ? `^${embed.spec.block}` : embed.spec.heading ?? "";
	const key = sub ? `${hit.key}#${sub}` : hit.key;
	if (chain.includes(key) || (sub === "" && chain.includes(hit.key))) {
		warnings.push(embed.spec.inner);
		return warn("Circular", embed.spec.inner);
	}
	const selected = selectTarget(hit.text, embed.spec, true);
	if (selected === null) {
		warnings.push(embed.spec.inner);
		return warn("Missing", embed.spec.inner);
	}
	let content = await expandText(selected, hit.path, [...chain, key], options, attachments, warnings, new Set(), false);
	if (options.shiftHeadings) {
		const context = headingLevelAt(text, embed.start);
		const min = minHeadingLevel(content);
		if (context > 0 && min !== null) content = shiftHeadings(content, Math.max(0, context + 1 - min));
	}
	return content.trim();
}

function seenAttachment(attachments: Attachment[], sourceKey: string): boolean {
	return attachments.some((item) => item.sourceKey === sourceKey);
}

function rewriteWikilinks(text: string, sourcePath: string, options: ExpandOptions): string {
	const ranges = protectedRanges(text);
	const links = findRefs(text, ranges, false);
	const replacements = links.map((link) => {
		const subpath = link.spec.block ? `^${link.spec.block}` : link.spec.heading;
		const resolved = options.resolveLink
			? options.resolveLink(link.spec.link, sourcePath, link.spec.alias, subpath)
			: {
					href: defaultHref(link.spec.link, subpath),
					label: link.spec.alias || link.spec.heading || link.spec.block || link.spec.link || "note",
				};
		return { start: link.start, end: link.end, value: `[${resolved.label}](${resolved.href})` };
	});
	return replaceRanges(text, replacements);
}

function defaultHref(link: string, subpath: string | undefined): string {
	const file = link.length > 0 ? `${link}.md` : "";
	if (!subpath) return encodeURI(file);
	if (subpath.startsWith("^")) return `${encodeURI(file)}#${encodeURIComponent(subpath.slice(1))}`;
	return `${encodeURI(file)}#${encodeURIComponent(slug(subpath))}`;
}

function lineOf(text: string, offset: number): string {
	const start = text.lastIndexOf("\n", offset - 1) + 1;
	const end = text.indexOf("\n", offset);
	return text.slice(start, end < 0 ? text.length : end);
}

function collapseBlankLines(text: string): string {
	return text.replace(/\n{3,}/g, "\n\n");
}

function normalizeNewlines(text: string): string {
	return text.replace(/\r\n/g, "\n");
}

export { slug };
