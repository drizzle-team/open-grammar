// Bundles the entry points of the dialects of dialects/index.ts with esbuild and reports what each bundle holds, its size by
// part, the module load time and the time of a parse and the AST of the example query of the dialect.
//
// node tools/measure-entry.ts [--list]
//
// With --list, it also prints every source file that the bundle of the query entry point holds.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { dialects } from '../dialects/index.ts';

const repositoryDir = resolve(fileURLToPath(import.meta.url), '..', '..');
/** The entry points of the dialects, by package path, with the example query of their dialect. */
const entries = dialects.flatMap((dialect) =>
	dialect.entryPoints.map((entry) => ({ ...entry, example: dialect.example }))
);

const parts = [
	'tables',
	'lexer',
	'core runtime',
	'checks',
	'AST builders',
	'completion and highlighting',
	'other',
] as const;
type Part = (typeof parts)[number];

function partOf(path: string): Part {
	if (path.endsWith('generated/tables.ts')) return 'tables';
	if (/^dialects\/[a-z]+\/src\/(lexer|token-filter|keywords|split)\.ts$|generated\/keywords\.ts$/.test(path)) {
		return 'lexer';
	}
	if (path.startsWith('shared/parser/')) return 'core runtime';
	if (/^dialects\/[a-z]+\/src\/checks\//.test(path)) return 'checks';
	if (/^dialects\/[a-z]+\/src\/ast\//.test(path)) return 'AST builders';
	if (
		/^(dialects\/[a-z]+\/src|shared)\/(completion\/|highlight\.ts$)|^shared\/knowledge\/|^dialects\/[a-z]+\/src\/document\.ts$|^shared\/document\/sql-document\.ts$/
			.test(path)
	) return 'completion and highlighting';
	return 'other';
}

const base64Digits = new Map(
	[...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((digit, value) => [digit, value]),
);

/** The values of one segment of a source map: base64 VLQ, five bits per digit, the sign in the lowest bit. */
function decodeSegment(segment: string): number[] {
	const values: number[] = [];
	let value = 0;
	let shift = 0;
	for (const digit of segment) {
		const bits = base64Digits.get(digit)!;
		value += (bits & 31) << shift;
		if (bits & 32) {
			shift += 5;
		} else {
			values.push(value & 1 ? -(value >>> 1) : value >>> 1);
			value = 0;
			shift = 0;
		}
	}
	return values;
}

/** The output text of each source file, from the mappings of the source map. Text without a mapping goes to `other`. */
function textBySource(output: string, sourceMap: { sources: string[]; mappings: string }): Map<string, string> {
	const texts = new Map<string, string>();
	const add = (source: string, text: string): void => {
		texts.set(source, (texts.get(source) ?? '') + text);
	};
	const lines = output.split('\n');
	let sourceIndex = 0;
	sourceMap.mappings.split(';').forEach((lineMappings, lineIndex) => {
		const line = lines[lineIndex] ?? '';
		let column = 0;
		let previousColumn = 0;
		let previousSource = '';
		for (const segment of lineMappings.split(',').filter(Boolean)) {
			const values = decodeSegment(segment);
			column += values[0];
			add(previousSource, line.slice(previousColumn, column));
			if (values.length > 1) sourceIndex += values[1];
			previousSource = values.length > 1 ? sourceMap.sources[sourceIndex] : '';
			previousColumn = column;
		}
		add(previousSource, `${line.slice(previousColumn)}\n`);
	});
	return texts;
}

interface Sizes {
	readonly raw: number;
	readonly gzip: number;
	readonly brotli: number;
}

function sizesOf(text: string): Sizes {
	const bytes = Buffer.from(text);
	return {
		raw: bytes.length,
		gzip: gzipSync(bytes, { level: 9 }).length,
		brotli: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
	};
}

interface Bundle {
	readonly path: string;
	readonly total: Sizes;
	readonly parts: ReadonlyMap<Part, Sizes>;
	/** The source files with bytes in the output, relative to the repository. */
	readonly files: readonly string[];
}

function bundle(entry: string, dir: string): Bundle {
	const outfile = join(dir, `${entry.replaceAll('/', '-')}.js`);
	const metafile = `${outfile}.meta.json`;
	execFileSync('bunx', [
		'esbuild',
		join(repositoryDir, entry),
		'--bundle',
		'--minify',
		'--format=esm',
		'--target=es2022',
		'--sourcemap',
		`--metafile=${metafile}`,
		`--outfile=${outfile}`,
		'--log-level=warning',
	], {
		stdio: ['ignore', 'ignore', 'inherit'],
	});
	const output = readFileSync(outfile, 'utf8').replace(/\n\/\/# sourceMappingURL=.*\n?$/, '\n');
	const sourceMap = JSON.parse(readFileSync(`${outfile}.map`, 'utf8')) as { sources: string[]; mappings: string };
	const partTexts = new Map<Part, string>();
	for (const [source, text] of textBySource(output, sourceMap)) {
		const path = source === '' ? '' : relative(repositoryDir, resolve(dir, source));
		const part = partOf(path);
		partTexts.set(part, (partTexts.get(part) ?? '') + text);
	}
	const meta = JSON.parse(readFileSync(metafile, 'utf8')) as {
		outputs: Record<string, { inputs: Record<string, { bytesInOutput: number }> }>;
	};
	const inputs = Object.values(meta.outputs).find((item) => Object.keys(item.inputs).length > 0)!.inputs;
	const files = Object.entries(inputs)
		.filter(([, input]) => input.bytesInOutput > 0)
		.map(([path]) => relative(repositoryDir, resolve(process.cwd(), path)))
		.sort();
	return {
		path: outfile,
		total: sizesOf(output),
		parts: new Map(parts.map((part) => [part, sizesOf(partTexts.get(part) ?? '')])),
		files,
	};
}

/** The files that the query entry point must not hold. */
const forbiddenFiles = [
	/^(dialects\/postgres\/src|shared)\/completion\//,
	/^shared\/(knowledge|problems)\//,
	/^(dialects\/postgres\/src|shared)\/highlight\.ts$/,
	/^dialects\/postgres\/src\/document\.ts$/,
	/^shared\/document\/sql-document\.ts$/,
	/^shared\/parser\/(recovery|expected)\.ts$/,
	/^dialects\/postgres\/src\/generated\/tables\.ts$/,
	/^dialects\/postgres\/src\/ast\/statements\//,
];

function median(values: number[]): number {
	const sorted = [...values].sort((left, right) => left - right);
	return sorted[sorted.length >> 1];
}

function loadTime(path: string): number {
	const script = `const start = performance.now(); await import(${
		JSON.stringify(pathToFileURL(path).href)
	}); console.log(performance.now() - start);`;
	return median(
		Array.from(
			{ length: 5 },
			() => Number(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' })),
		),
	);
}

interface Timing {
	readonly first: number;
	readonly median: number;
}

function parseTime(path: string, example: string): Timing {
	const script = `
		const library = await import(${JSON.stringify(pathToFileURL(path).href)});
		const sql = ${JSON.stringify(example)};
		const run = () => { const start = performance.now(); if (library.createDocument === undefined) library.parse(sql); else library.createDocument(sql).ast(0); return performance.now() - start; };
		const first = run();
		const times = Array.from({ length: 200 }, run).sort((left, right) => left - right);
		console.log(JSON.stringify({ first, median: times[100] }));`;
	const runs = Array.from(
		{ length: 5 },
		() =>
			JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' })) as Timing,
	);
	return { first: median(runs.map((run) => run.first)), median: median(runs.map((run) => run.median)) };
}

function row(name: string, sizes: Sizes): string {
	return `| ${name} | ${sizes.raw.toLocaleString('en-US')} | ${sizes.gzip.toLocaleString('en-US')} | ${
		sizes.brotli.toLocaleString('en-US')
	} |`;
}

if (import.meta.main) {
	const dir = mkdtempSync(join(tmpdir(), 'open-grammar-entry-'));
	try {
		for (const entry of entries) {
			const result = bundle(entry.file, dir);
			console.log(`\n${entry.file}\n`);
			console.log('| Part | Raw | gzip -9 | brotli -q 11 |');
			console.log('| --- | ---: | ---: | ---: |');
			console.log(row('total', result.total));
			for (const part of parts) {
				const sizes = result.parts.get(part)!;
				if (sizes.raw > 1) console.log(row(part, sizes));
			}
			console.log('\nThe parts are compressed one by one, so their sum is above the total.');
			console.log(`Module load: ${loadTime(result.path).toFixed(1)} ms (median of 5 processes).`);
			// The type analysis reads an AST and has no parser.
			if (entry.packagePath === './postgres/types') continue;
			const time = parseTime(result.path, entry.example);
			console.log(
				`Parse and AST of the 30-line example query: first call ${time.first.toFixed(2)} ms, then ${
					time.median.toFixed(3)
				} ms (medians).`,
			);
			if (entry.packagePath === './postgres/query') {
				const forbidden = result.files.filter((file) => forbiddenFiles.some((pattern) => pattern.test(file)));
				console.log(
					forbidden.length === 0
						? 'The bundle holds no completion, knowledge, name problem, highlight, recovery, expected-set, full-tables or statement-family file.'
						: `Forbidden files: ${forbidden.join(', ')}`,
				);
				if (process.argv.includes('--list')) {
					console.log(`\nSource files (${result.files.length}):\n${result.files.join('\n')}`);
				}
			}
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
