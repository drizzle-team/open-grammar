// Compares the MariaDB parser with the answers of the MariaDB servers, with the comparison of
// tests/mysql/conformance/conformance.ts. The conformance test uses it on the data of the repository, and a local run
// uses it on the answers of mysql-test.
//
// Usage: node tests/mariadb/conformance/compare.ts [answers.json]

import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, tokenize } from '../../../dialects/mariadb/src/index.ts';
import {
	type ConformanceDialect,
	type Entry,
	printComparison,
	readEntries,
} from '../../mysql/conformance/conformance.ts';
import { servers } from './servers.ts';

export const dataDir = import.meta.dirname;
export const differencesPath = join(dataDir, 'differences.json');
const mysqlDir = join(dataDir, '..', '..', 'mysql', 'conformance');

/**
 * Errors that depend on the server and not on the text: an unknown system variable (1193), structured variable (4081)
 * or variable component (1272), storage engine (1286), collation (1273) or full-text parser (1128) depends on the build
 * and the plugins, a feature of debug builds (1289) on the build, an unknown database (1049) on the databases that
 * exist, and a privilege (1044) on the names that the server resolves.
 */
const serverDependentCodes: ReadonlySet<number> = new Set([1044, 1049, 1128, 1193, 1272, 1273, 1286, 1289, 4081]);

export const mariadbConformance: ConformanceDialect = {
	versions: servers.map((server) => server.version),
	parse,
	tokenize,
	serverDependentCodes,
	coveredKinds: null,
	isVersionDependent: (sql) => sql.includes('/*!') || sql.includes('/*M!'),
};

/** The statement files of the MySQL corpus with the answers of MariaDB, and the statements of our own. */
export const corpusFiles: ReadonlyArray<readonly [string, string]> = [
	[join(mysqlDir, 'ported.json'), join(dataDir, 'mysql-ported-oracle.json')],
	[join(mysqlDir, 'extra.sql.json'), join(dataDir, 'mysql-extra-oracle.json')],
	[join(mysqlDir, 'definition.sql.json'), join(dataDir, 'mysql-definition-oracle.json')],
	[join(mysqlDir, 'programs.sql.json'), join(dataDir, 'mysql-programs-oracle.json')],
	[join(dataDir, 'mariadb.sql.json'), join(dataDir, 'mariadb-oracle.json')],
];

export function readMariadbEntries(): Entry[] {
	return readEntries(corpusFiles);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	printComparison(process.argv[2], readMariadbEntries, differencesPath, mariadbConformance);
}
