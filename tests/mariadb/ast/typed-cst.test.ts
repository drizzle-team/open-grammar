import { test } from 'node:test';
import { parse } from '../../../dialects/mariadb/src/index.ts';
import { assertCstTypesAreFresh, assertCstTypesMatch } from '../../kit/typed-cst.ts';
import { readMariadbEntries } from '../conformance/compare.ts';

test('the committed CST types equal a fresh build of the grammar definition', () => assertCstTypesAreFresh('mariadb'));

test('the children of the nodes of the corpus have the generated types of their production', () => {
	assertCstTypesMatch('mariadb', readMariadbEntries().map(({ sql, sqlMode }) => parse(sql, { sqlMode })), 2380);
});
