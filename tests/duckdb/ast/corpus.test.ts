import { test } from 'node:test';
import { assertCorpusBuilds } from '../../kit/ast-corpus.ts';
import { acceptedTexts } from '../../kit/dialect.ts';
import { kit } from '../kit.ts';

test('each statement of the corpus that DuckDB and the parser accept has an AST and a summary with its writes', () => {
	assertCorpusBuilds(kit, acceptedTexts(kit), 30_000);
});
