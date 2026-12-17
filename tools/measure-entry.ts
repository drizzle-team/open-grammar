// Bundles the entry points `./postgres`, `./postgres/query`, `./sqlite`, `./libsql` and `./mysql` with esbuild and reports what each bundle holds,
// its size by part, the module load time and the time of a parse. For Postgres the parse builds the AST too.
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

const repositoryDir = resolve(fileURLToPath(import.meta.url), '..', '..');
const entries = { postgres: 'dialects/postgres/src/index.ts', query: 'dialects/postgres/src/query/index.ts', sqlite: 'dialects/sqlite/src/index.ts', libsql: 'dialects/libsql/src/index.ts', mysql: 'dialects/mysql/src/index.ts' } as const;

/** The view query of the parse measurement: 30 lines. */
export const viewQuery = `with recent_orders as (
	select o.id, o.customer_id, o.total, o.created_at
	from orders o
	where o.created_at > now() - interval '30 days'
		and o.status in ('paid', 'shipped')
),
customer_totals as (
	select c.id, c.name, sum(r.total) as total, count(*) as order_count
	from customers c
	join recent_orders r on r.customer_id = c.id
	group by c.id, c.name
)
select
	t.id,
	t.name,
	t.total::numeric(12, 2) as total,
	t.order_count,
	rank() over (order by t.total desc) as position,
	coalesce(p.label, 'none') as label,
	case when t.total > 1000 then 'large' else 'small' end as size,
	jsonb_build_object('id', t.id, 'name', t.name) as data
from customer_totals t
left join lateral (
	select l.label from labels l where l.customer_id = t.id order by l.created_at desc limit 1
) p on true
where t.order_count >= 2
	and exists (select 1 from customer_flags f where f.customer_id = t.id and not f.is_blocked)
order by t.total desc, t.name
limit 100`;

/** The view query in the SQL of SQLite, for the SQLite entry point, which has no AST yet. */
export const sqliteViewQuery = viewQuery
	.replace("now() - interval '30 days'", "datetime('now', '-30 days')")
	.replace('t.total::numeric(12, 2)', 'cast(t.total as numeric(12, 2))')
	.replace('jsonb_build_object', 'json_object')
	.replace('left join lateral (', 'left join (')
	.replace('select l.label from labels l where l.customer_id = t.id order by l.created_at desc limit 1', 'select l.customer_id, l.label from labels l order by l.created_at desc')
	.replace(') p on true', ') p on p.customer_id = t.id');

/** The view query in the SQL of MySQL, for the MySQL entry point. */
export const mysqlViewQuery = viewQuery
	.replace("now() - interval '30 days'", 'now() - interval 30 day')
	.replace('t.total::numeric(12, 2)', 'cast(t.total as decimal(12, 2))')
	.replace('jsonb_build_object', 'json_object');

const parts = ['tables', 'lexer', 'core runtime', 'checks', 'AST builders', 'completion and highlighting', 'other'] as const;
type Part = (typeof parts)[number];

function partOf(path: string): Part {
	if (/generated\/tables\.ts$/.test(path)) return 'tables';
	if (/^dialects\/postgres\/src\/(lexer|token-filter|split|syntax)\.ts$|generated\/keywords\.ts$|^dialects\/(sqlite|libsql)\/src\/(lexer|keywords|split)\.ts$|^dialects\/mysql\/src\/(lexer|keywords|split)\.ts$/.test(path)) return 'lexer';
	if (path.startsWith('shared/parser/')) return 'core runtime';
	if (/^dialects\/(postgres\/src\/(statement-)?checks|sqlite\/src\/checks|libsql\/src\/dialect|mysql\/src\/(checks|functions|temporal))\.ts$/.test(path)) return 'checks';
	if (path.startsWith('dialects/postgres/src/ast/') || path.startsWith('dialects/mysql/src/ast/') || path === 'dialects/postgres/src/cst-helpers.ts') return 'AST builders';
	if (/^(dialects\/postgres\/src|shared)\/(completion\/|highlight\.ts$)|^dialects\/postgres\/src\/document\.ts$|^shared\/sql-document\.ts$/.test(path)) return 'completion and highlighting';
	return 'other';
}

const base64Digits = new Map([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((digit, value) => [digit, value]));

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
	return { raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length, brotli: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length };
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
	execFileSync('npx', ['--yes', 'esbuild', join(repositoryDir, entry), '--bundle', '--minify', '--format=esm', '--target=es2022', '--sourcemap', `--metafile=${metafile}`, `--outfile=${outfile}`, '--log-level=warning'], {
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
	const meta = JSON.parse(readFileSync(metafile, 'utf8')) as { outputs: Record<string, { inputs: Record<string, { bytesInOutput: number }> }> };
	const inputs = Object.values(meta.outputs).find((item) => Object.keys(item.inputs).length > 0)!.inputs;
	const files = Object.entries(inputs)
		.filter(([, input]) => input.bytesInOutput > 0)
		.map(([path]) => relative(repositoryDir, resolve(process.cwd(), path)))
		.sort();
	return { path: outfile, total: sizesOf(output), parts: new Map(parts.map((part) => [part, sizesOf(partTexts.get(part) ?? '')])), files };
}

/** The files that the query entry point must not hold. */
const forbiddenFiles = [
	/^(dialects\/postgres\/src|shared)\/completion\//,
	/^(dialects\/postgres\/src|shared)\/highlight\.ts$/,
	/^dialects\/postgres\/src\/document\.ts$/,
	/^shared\/sql-document\.ts$/,
	/^shared\/parser\/(recovery|expected)\.ts$/,
	/^dialects\/postgres\/src\/generated\/tables\.ts$/,
	/^dialects\/postgres\/src\/ast\/statements\//,
];

function median(values: number[]): number {
	const sorted = [...values].sort((left, right) => left - right);
	return sorted[sorted.length >> 1];
}

function loadTime(path: string): number {
	const script = `const start = performance.now(); await import(${JSON.stringify(pathToFileURL(path).href)}); console.log(performance.now() - start);`;
	return median(Array.from({ length: 5 }, () => Number(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' }))));
}

interface Timing {
	readonly first: number;
	readonly median: number;
}

function parseTime(path: string, kind: keyof typeof entries): Timing {
	const create = kind === 'query' ? 'createQueryDocument' : 'createDocument';
	const isSqlite = kind === 'sqlite' || kind === 'libsql';
	const work = isSqlite ? 'library.parse(sql)' : `library.${create}(sql).ast(0)`;
	const script = `
		const library = await import(${JSON.stringify(pathToFileURL(path).href)});
		const sql = ${JSON.stringify(isSqlite ? sqliteViewQuery : kind === 'mysql' ? mysqlViewQuery : viewQuery)};
		const run = () => { const start = performance.now(); ${work}; return performance.now() - start; };
		const first = run();
		const times = Array.from({ length: 200 }, run).sort((left, right) => left - right);
		console.log(JSON.stringify({ first, median: times[100] }));`;
	const runs = Array.from({ length: 5 }, () => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' })) as Timing);
	return { first: median(runs.map((run) => run.first)), median: median(runs.map((run) => run.median)) };
}

function row(name: string, sizes: Sizes): string {
	return `| ${name} | ${sizes.raw.toLocaleString('en-US')} | ${sizes.gzip.toLocaleString('en-US')} | ${sizes.brotli.toLocaleString('en-US')} |`;
}

if (import.meta.main) {
	const dir = mkdtempSync(join(tmpdir(), 'pg-parser-entry-'));
	try {
		for (const [kind, entry] of Object.entries(entries) as [keyof typeof entries, string][]) {
			const result = bundle(entry, dir);
			console.log(`\n${entry}\n`);
			console.log('| Part | Raw | gzip -9 | brotli -q 11 |');
			console.log('| --- | ---: | ---: | ---: |');
			console.log(row('total', result.total));
			for (const part of parts) {
				const sizes = result.parts.get(part)!;
				if (sizes.raw > 1) console.log(row(part, sizes));
			}
			console.log('\nThe parts are compressed one by one, so their sum is above the total.');
			const time = parseTime(result.path, kind);
			console.log(`Module load: ${loadTime(result.path).toFixed(1)} ms (median of 5 processes).`);
			console.log(`${kind === 'sqlite' || kind === 'libsql' ? 'Parse' : 'Parse and AST'} of the 30-line view query: first call ${time.first.toFixed(2)} ms, then ${time.median.toFixed(3)} ms (medians).`);
			if (kind === 'query') {
				const forbidden = result.files.filter((file) => forbiddenFiles.some((pattern) => pattern.test(file)));
				console.log(forbidden.length === 0 ? 'The bundle holds no completion, highlight, recovery, expected-set, full-tables or statement-family file.' : `Forbidden files: ${forbidden.join(', ')}`);
				if (process.argv.includes('--list')) console.log(`\nSource files (${result.files.length}):\n${result.files.join('\n')}`);
			}
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
