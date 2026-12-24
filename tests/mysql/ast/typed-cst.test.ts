import { test } from 'node:test';
import { assertCstTypesAreFresh, assertCstTypesMatch } from '../../kit/typed-cst.ts';
import { kit } from '../kit.ts';

test('the committed CST types equal a fresh build of the grammar definition', () => assertCstTypesAreFresh('mysql'));

test('the children of the nodes of the corpus have the generated types of their production', () => {
	assertCstTypesMatch('mysql', kit.corpus().map(({ sql, options }) => kit.parse(sql, options)), 2720);
});
