import { test } from 'node:test';
import { assertCstTypesAreFresh, assertCstTypesMatch } from '../../kit/typed-cst.ts';
import { kit as sqliteKit } from '../../sqlite/kit.ts';
import { kit } from '../kit.ts';

test('the committed CST types equal a fresh build of the grammar definition', () => assertCstTypesAreFresh('libsql'));

test('the children of the nodes of the corpus have the generated types of their production', () => {
	const texts = [...kit.corpus().map(({ sql }) => sql), ...sqliteKit.corpus().map(({ sql }) => sql)];
	assertCstTypesMatch('libsql', texts.map((sql) => kit.parse(sql, {})), 380);
});
