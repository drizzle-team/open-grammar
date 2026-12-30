// Asks real MariaDB servers whether they accept each statement of a corpus file, without running the statement. The
// method is the one of the MySQL oracle (tests/mysql/conformance/oracle.ts). tests/mariadb/conformance/README.md
// describes what differs on MariaDB.
//
// Usage: node tests/mariadb/conformance/oracle.ts input.json output.json

import { fileURLToPath } from 'node:url';
import { main, type OracleTarget, syntaxAnswers } from '../../mysql/conformance/oracle.ts';
import { servers } from './servers.ts';

/** The default sql_mode of the MariaDB manual page "SQL_MODE". No flag of it changes the grammar. */
export const defaultSqlMode =
	'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

const syntaxMessage = (near: string, line: number) =>
	`You have an error in your SQL syntax; check the manual that corresponds to your MariaDB server version for the right syntax to use near '${near}' at line ${line}`;

export const mariadbTarget: OracleTarget = {
	title: 'MariaDB',
	servers,
	defaultSqlMode,
	// Only 1065, the error for an empty text, is decided by the list. The other errors of the parser have a control, and
	// 1109 for HANDLER READ of a table that no HANDLER OPEN opened comes after the parse, where no control applies.
	parserCodes: new Set([1064, 1065]),
	cutMarker: '...',
	knownAnswers: [
		[{ sql: 'SELECT 1' }, { accepted: true }],
		[{ sql: 'SELECT 1;' }, { accepted: true }],
		[{ sql: 'SELECT * FROM table_that_does_not_exist' }, { accepted: true }],
		[{ sql: 'BEGIN' }, { accepted: true }],
		[{ sql: 'SET GLOBAL max_connections = 10' }, { accepted: true }],
		[{ sql: 'SHUTDOWN' }, { accepted: true }],
		[{ sql: 'DROP DATABASE sql_oracle_empty' }, { accepted: true }],
		[{ sql: 'CREATE PROCEDURE p() BEGIN SELECT 1; END' }, { accepted: true }],
		[{ sql: 'CREATE SEQUENCE s' }, { accepted: true }],
		[{ sql: 'LOCK TABLES t READ' }, { accepted: true }],
		[{ sql: 'CREATE TABLE "t" (a int)', sqlMode: 'ANSI_QUOTES' }, { accepted: true }],
		[{ sql: "SELECT 'a?'" }, { accepted: true }],
		[{ sql: 'SELECT * FROM mysql.user' }, { accepted: true }],
		[{ sql: 'IF 1 THEN SELECT 1; END IF' }, { accepted: true }],
		[{ sql: 'EXECUTE IMMEDIATE 1' }, { accepted: true }],
		...syntaxAnswers('MariaDB'),
		[
			{
				sql:
					'SELECT 1 FROM t WHERE a = 1 b c ccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
			},
			{
				accepted: false,
				code: 1064,
				message: syntaxMessage('b c ccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', 1),
				position: 28,
			},
		],
		[
			{
				sql:
					'SELECT 1 FROM t WHERE a = 1 b c cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
			},
			{
				accepted: false,
				code: 1064,
				message: syntaxMessage('b c ccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc...', 1),
				position: 28,
			},
		],
		[{ sql: '/* only a comment */' }, { accepted: true }],
		[{ sql: '' }, { accepted: false, code: 1065, message: 'Query was empty', position: null }],
		[{ sql: 'SELECT abs(1, 2)' }, {
			accepted: false,
			code: 1582,
			message: "Incorrect parameter count in the call to native function 'abs'",
			position: null,
		}],
		[{ sql: 'SELECT 1 COLLATE no_such_collation' }, {
			accepted: false,
			code: 1273,
			message: "Unknown collation: 'no_such_collation'",
			position: null,
		}],
		[{ sql: 'SET no_such_variable = 1' }, {
			accepted: false,
			code: 1193,
			message: "Unknown system variable 'no_such_variable'",
			position: null,
		}],
	],
	stateQueries: [
		'SELECT VARIABLE_NAME, VARIABLE_VALUE FROM information_schema.GLOBAL_VARIABLES ORDER BY 1',
		'SELECT SCHEMA_NAME FROM information_schema.SCHEMATA ORDER BY 1',
		'SELECT user, host, priv FROM mysql.global_priv ORDER BY 1, 2',
		'SELECT * FROM mysql.db ORDER BY 1, 2, 3',
		'SELECT * FROM mysql.servers ORDER BY 1',
		'SELECT ROUTINE_SCHEMA, ROUTINE_NAME, ROUTINE_TYPE FROM information_schema.ROUTINES ORDER BY 1, 2, 3',
		'SELECT EVENT_SCHEMA, EVENT_NAME FROM information_schema.EVENTS ORDER BY 1, 2',
		"SELECT TABLE_SCHEMA, TABLE_NAME, TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA NOT IN ('mysql', 'sys', 'performance_schema', 'information_schema') ORDER BY 1, 2",
		"SHOW GLOBAL STATUS LIKE 'Prepared_stmt_count'",
	],
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await main(mariadbTarget, 'Usage: node tests/mariadb/conformance/oracle.ts input.json output.json');
}
