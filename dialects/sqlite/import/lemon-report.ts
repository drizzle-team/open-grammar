// Runs Lemon on the SQLite grammar of the upstream snapshot and writes what Lemon reports about it:
// the statistics, the symbols in Lemon's order and each rule with its precedence symbol.
// tests/sqlite/grammar.test.ts compares the import with this report, so the test needs no Lemon.
//
// node dialects/sqlite/import/lemon-report.ts <lemon binary> <lempar.c>
//
// Build Lemon from tool/lemon.c of the same SQLite tag: cc -O1 -o lemon lemon.c

import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { sqliteUpstreamName } from './sqlite-import.ts';

const repositoryDir = join(import.meta.dirname, '..', '..', '..');
export const lemonReportFile = 'dialects/sqlite/import/sqlite-lemon.txt';

const [lemonPath, lemparPath] = process.argv.slice(2).map((path) => resolve(path));
if (lemonPath === undefined || lemparPath === undefined) {
	console.error('node dialects/sqlite/import/lemon-report.ts <lemon binary> <lempar.c>');
	process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), 'lemon-report-'));
try {
	copyFileSync(join(repositoryDir, sqliteUpstreamName, 'parse.y'), join(dir, 'parse.y'));
	copyFileSync(lemparPath, join(dir, 'lempar.c'));
	const statistics = execFileSync(lemonPath, ['-s', 'parse.y'], { cwd: dir, encoding: 'utf8' });
	const report = readFileSync(join(dir, 'parse.out'), 'utf8');
	const symbolPart = report.slice(report.indexOf('\nSymbols:\n'), report.indexOf('\nRules:\n'));
	const symbols = [...symbolPart.matchAll(/^\s*(\d+): (\S+?):?(?:\s|$)/gm)].map((match) => `${match[1]} ${match[2]}`);
	const rules = [...report.slice(report.indexOf('\nRules:\n')).matchAll(/^\s*\d+: (.*?\.)(?: \[(\w+) precedence=\d+\])?$/gm)].map((match) => (match[2] === undefined ? match[1] : `${match[1]} [${match[2]}]`));
	const lines = [
		`# What Lemon reports for ${sqliteUpstreamName}/parse.y without -D options. Written by node dialects/sqlite/import/lemon-report.ts. Do not edit it.`,
		'',
		'## Statistics',
		...statistics
			.split('\n')
			.filter((line) => line.includes('...'))
			.map((line) => line.trim().replace(/\.{2,}\s*/, ' ')),
		'',
		'## Symbols',
		...symbols,
		'',
		'## Rules',
		...rules,
		'',
	];
	writeFileSync(join(repositoryDir, lemonReportFile), lines.join('\n'));
	console.log(`Wrote ${lemonReportFile}: ${symbols.length} symbols and ${rules.length} rules.`);
} finally {
	rmSync(dir, { recursive: true, force: true });
}
