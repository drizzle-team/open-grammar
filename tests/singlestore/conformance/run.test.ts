import { test } from 'node:test';
import { parse as parseMysql } from '../../../dialects/mysql/src/dialect.ts';
import { parse } from '../../../dialects/singlestore/src/dialect.ts';
import { assertKnownDifferences } from '../../kit/known.ts';
import { readEntries } from '../../mysql/conformance/conformance.ts';

interface Difference {
	readonly sql: string;
	readonly mysql: 'accepted' | 'rejected';
	readonly singlestore: 'accepted' | 'rejected';
}

/**
 * The statements of the MySQL corpus that SingleStore and MySQL read differently. MySQL reads the text as the version
 * 5.7.32, which SingleStore reports, so that both lexers read the same version comments. The texts with a sql_mode or a
 * client delimiter are left out, because SingleStore has no options. A MySQL text counts as accepted when it has no
 * lexical or syntax error, because the SingleStore dialect keeps only the syntax errors of the checks of MySQL.
 */
function findDifferences(): Difference[] {
	const found: Difference[] = [];
	for (const entry of readEntries()) {
		if (entry.sqlMode !== undefined || entry.delimiter !== undefined) continue;
		const isAccepted = parse(entry.sql).errors.length === 0;
		const isMysqlAccepted = !parseMysql(entry.sql, { version: '5.7.32' }).errors.some((error) =>
			error.kind !== 'check'
		);
		if (isAccepted !== isMysqlAccepted) {
			found.push({
				sql: entry.sql,
				mysql: isMysqlAccepted ? 'accepted' : 'rejected',
				singlestore: isAccepted ? 'accepted' : 'rejected',
			});
		}
	}
	return found;
}

test('SingleStore accepts and rejects the statements of the MySQL corpus as MySQL does, apart from the syntax of SingleStore', () => {
	assertKnownDifferences({
		found: findDifferences(),
		file: new URL('differences.json', import.meta.url),
		key: (item) => JSON.stringify([item.sql, item.mysql, item.singlestore]),
		newText: 'These statements of the MySQL corpus differ between SingleStore and MySQL. Fix the dialect',
		goneText: 'These known differences are gone',
	});
});
