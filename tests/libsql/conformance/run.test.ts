import { test } from 'node:test';
import { assertKnownDifferences } from '../../kit/known.ts';
import { findDifferences, readAnswers } from './oracle.ts';

test('libSQL accepts and rejects the statements of the stored answers of the libsql package', () => {
	assertKnownDifferences({
		found: findDifferences(readAnswers()),
		key: (item) => JSON.stringify(item),
		newText: 'These statements differ from libSQL. Fix the dialect',
		goneText: 'These known differences are gone',
	});
});
