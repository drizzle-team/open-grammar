// Downloads the mysql-test suite of a pinned MariaDB tag, extracts its statements and asks the MariaDB servers about
// them, with the tool of tests/mysql/conformance/mysql-test.ts. The suite is GPL-2.0, so the download, the statements
// and the answers stay outside of the repository.
//
// Usage: node tests/mariadb/conformance/mysql-test.ts [directory]
// The default directory is ~/.cache/open-grammar-mariadb-test.

import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type MysqlTestSource, runMysqlTest } from '../../mysql/conformance/mysql-test.ts';
import { mariadbTarget } from './oracle.ts';

export const mariadbTestSource: MysqlTestSource = {
	repository: 'https://github.com/MariaDB/server.git',
	tag: 'mariadb-13.1.2',
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await runMysqlTest(
		mariadbTestSource,
		mariadbTarget,
		process.argv[2] ?? join(homedir(), '.cache', 'open-grammar-mariadb-test'),
	);
}
