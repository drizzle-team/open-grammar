import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse } from '../../../dialects/mariadb/src/index.ts';
import { assertKnownDifferences } from '../../kit/known.ts';
import { assertGroupingsMatch, compareAll, differenceKey } from '../../mysql/conformance/conformance.ts';
import { dataDir, mariadbConformance, readMariadbEntries } from './compare.ts';

test('the parser agrees with the MariaDB servers, except for the known differences', (context) => {
	const { differences, compared } = compareAll(readMariadbEntries(), mariadbConformance);
	const known = assertKnownDifferences({
		found: differences,
		file: new URL('differences.json', import.meta.url),
		key: differenceKey,
		newText: 'These statements differ from the servers. Fix the parser',
		goneText: 'These known differences are gone',
	});
	context.diagnostic(`${compared} statements compared, ${known.length} known differences.`);
});

test('the parser groups the operators as the MariaDB servers do in a view', () => {
	assertGroupingsMatch(JSON.parse(readFileSync(join(dataDir, 'structure.json'), 'utf8')), parse);
});
