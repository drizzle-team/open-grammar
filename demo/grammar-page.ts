// Renders docs/grammar/postgres.md as the page grammar.html of the demo. The file uses a small part of Markdown:
// headings, anchor lines, one-line paragraphs and bullets, tables, code spans, links, `\[`, `\]` and `*nothing*`.

import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

const referencePath = new URL('../docs/grammar/postgres.md', import.meta.url);

function escapeHtml(text: string): string {
	return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** Inline Markdown: code spans first, so that a `*` or a bracket inside code stays as it is. */
function inline(text: string): string {
	return text
		.split(/(`[^`]*`)/)
		.map((part) => {
			if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
			return escapeHtml(part)
				.replace(/\[([^\]]+)\]\((#[^)\s]+)\)/g, '<a href="$2">$1</a>')
				.replace(/\\([[\]])/g, '$1')
				.replace(/\*([^*\s][^*]*)\*/g, '<em>$1</em>');
		})
		.join('');
}

function tableHtml(lines: readonly string[]): string {
	const cells = (line: string) => line.slice(1, -1).split('|').map((cell) => cell.trim());
	const head = cells(lines[0]).map((cell) => `<th scope="col">${inline(cell)}</th>`).join('');
	const body = lines.slice(2).map((line) => `<tr>${cells(line).map((cell) => `<td>${inline(cell)}</td>`).join('')}</tr>`).join('\n');
	return `<table>\n<thead><tr>${head}</tr></thead>\n<tbody>\n${body}\n</tbody>\n</table>`;
}

function bodyHtml(markdown: string): string {
	const output: string[] = [];
	const lines = markdown.split('\n');
	let index = 0;
	while (index < lines.length) {
		const line = lines[index];
		if (line === '') {
			index++;
		} else if (line.startsWith('<a id="')) {
			const id = /^<a id="([^"]+)"><\/a>$/.exec(line);
			if (id === null) throw new Error(`The grammar reference has an anchor line in an unknown form: ${line}`);
			output.push(`<a id="${escapeHtml(id[1])}"></a>`);
			index++;
		} else if (/^#{1,3} /.test(line)) {
			const level = line.indexOf(' ');
			output.push(`<h${level}>${inline(line.slice(level + 1))}</h${level}>`);
			index++;
		} else if (line.startsWith('- ')) {
			const items: string[] = [];
			while (index < lines.length && lines[index].startsWith('- ')) items.push(`<li>${inline(lines[index++].slice(2))}</li>`);
			output.push(`<ul>\n${items.join('\n')}\n</ul>`);
		} else if (line.startsWith('|')) {
			const rows: string[] = [];
			while (index < lines.length && lines[index].startsWith('|')) rows.push(lines[index++]);
			output.push(tableHtml(rows));
		} else {
			output.push(`<p>${inline(line)}</p>`);
			index++;
		}
	}
	return output.join('\n');
}

const style = `
:root { --background: #f7f7f5; --surface: #ffffff; --border: #d6d6d0; --text: #1d1d1b; --muted: #63635c; --accent: #2456c7; --code: #8a2bb0; color-scheme: light dark; }
@media (prefers-color-scheme: dark) {
	:root { --background: #17181a; --surface: #1f2124; --border: #3a3d42; --text: #e6e6e3; --muted: #a2a29b; --accent: #84a8ff; --code: #d79cf2; }
}
* { box-sizing: border-box; }
body { margin: 0; padding: 16px 20px 48px; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--text); background: var(--background); }
main { max-width: 60rem; }
a { color: var(--accent); }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
:target + h3 { background: color-mix(in srgb, var(--accent) 14%, transparent); }
h1 { font-size: 1.5rem; margin: 0 0 8px; }
h2 { font-size: 1.15rem; margin: 32px 0 8px; padding-top: 12px; border-top: 1px solid var(--border); }
h3 { font-size: 1rem; margin: 20px 0 4px; padding: 2px 4px; border-radius: 4px; scroll-margin-top: 12px; }
p { margin: 4px 0; overflow-wrap: anywhere; }
ul { margin: 4px 0; padding-left: 1.4em; }
li { overflow-wrap: anywhere; }
code { font: 13px ui-monospace, "SF Mono", Menlo, Consolas, monospace; color: var(--code); }
table { border-collapse: collapse; margin: 8px 0; background: var(--surface); }
th, td { border: 1px solid var(--border); padding: 2px 8px; text-align: left; vertical-align: top; }
.back { margin: 0 0 12px; }
`;

/** The page. It fails when an anchor of the reference is lost or a link has no target. */
export function renderGrammarPage(): string {
	const markdown = readFileSync(referencePath, 'utf8');
	const html = bodyHtml(markdown);
	const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]));
	const ruleAnchors = [...markdown.matchAll(/^<a id="rule-/gm)].length;
	if ([...ids].filter((id) => id.startsWith('rule-')).length !== ruleAnchors) throw new Error('The grammar page lost rule anchors of docs/grammar/postgres.md.');
	const missing = [...html.matchAll(/ href="#([^"]+)"/g)].map((match) => match[1]).filter((id) => !ids.has(id));
	if (missing.length > 0) throw new Error(`The grammar page has links without a target: ${[...new Set(missing)].slice(0, 5).join(', ')}.`);
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="light dark" />
<link rel="icon" href="data:," />
<title>Grammar reference: postgres</title>
<style>${style}</style>
</head>
<body>
<main>
<p class="back"><a href="./">Back to the demo</a></p>
${html}
</main>
</body>
</html>
`;
}

/** Serves grammar.html in the dev server and writes it into the build. */
export function grammarPage(): Plugin {
	return {
		name: 'grammar-page',
		configureServer(server) {
			server.middlewares.use((request, response, next) => {
				if (request.url?.split('?')[0] !== '/grammar.html') return next();
				response.setHeader('Content-Type', 'text/html; charset=utf-8');
				response.end(renderGrammarPage());
			});
		},
		generateBundle() {
			this.emitFile({ type: 'asset', fileName: 'grammar.html', source: renderGrammarPage() });
		},
	};
}
