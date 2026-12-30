import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from '../../../dialects/singlestore/src/index.ts';
import { assertCstTypesAreFresh, assertCstTypesMatch } from '../../kit/typed-cst.ts';
import { readEntries } from '../../mysql/conformance/conformance.ts';

const pages = JSON.parse(readFileSync(new URL('../conformance/statements.json', import.meta.url), 'utf8')) as {
	readonly statements: readonly string[];
}[];

test('the committed CST types equal a fresh build of the grammar definition', () =>
	assertCstTypesAreFresh('singlestore'));

test('the children of the nodes of the corpus have the generated types of their production', () => {
	assertCstTypesMatch(
		'singlestore',
		[...pages.flatMap(({ statements }) => statements), ...readEntries().map(({ sql }) => sql)].map((sql) => parse(sql)),
		3290,
	);
});
