// Shows how each MariaDB server version groups the operators of an expression, with the tool of
// tests/mysql/conformance/structure.ts. The expressions are those of tests/mysql/conformance/structure.json.
//
// Usage: node tests/mariadb/conformance/structure.ts

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeStructure } from '../../mysql/conformance/structure.ts';
import { defaultSqlMode } from './oracle.ts';
import { servers } from './servers.ts';

const path = join(import.meta.dirname, 'structure.json');
const mysqlCases: Array<{ expression: string; sqlMode?: string }> = JSON.parse(
	readFileSync(join(import.meta.dirname, '..', '..', 'mysql', 'conformance', 'structure.json'), 'utf8'),
);
writeFileSync(
	path,
	JSON.stringify(
		mysqlCases.map(({ expression, sqlMode }) => ({ expression, ...(sqlMode === undefined ? {} : { sqlMode }) })),
	),
);
await writeStructure(path, servers, defaultSqlMode);
