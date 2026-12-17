import { test } from 'node:test';
import { assertCorpusBuilds } from '../../kit/ast-corpus.ts';
import { kit } from '../kit.ts';

test('each statement of the corpus that the parser accepts has an AST and a summary with its writes', () => {
	assertCorpusBuilds(kit, kit.corpus(), 50_000);
});
