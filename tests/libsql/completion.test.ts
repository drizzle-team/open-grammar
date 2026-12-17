import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type SchemaDescription } from '../../dialects/libsql/src/index.ts';

const schema: SchemaDescription = {
	schemas: [
		{ name: 'main', relations: [{ name: 'users', kind: 'table', columns: [{ name: 'id' }, { name: 'name' }, { name: 'random' }] }] },
		{ name: 'temp', relations: [] },
	],
};

/** The source and the offset of a text with one "|". */
function cursor(text: string): [string, number] {
	return [text.replace('|', ''), text.indexOf('|')];
}

test('the completion offers the keywords of libSQL and the columns of the schema', () => {
	const labels = (sql: string) => {
		const [source, offset] = cursor(sql);
		return createDocument(source, { schema }).suggest(offset).suggestions.map((suggestion) => suggestion.label);
	};
	assert.ok(labels('CREATE |').includes('FUNCTION'));
	assert.ok(labels('BEGIN |').includes('READONLY'));
	assert.ok(!labels('BEGIN |', ).includes('FUNCTION'));
	assert.deepEqual(labels('SELECT * FROM users WHERE |').slice(0, 3), ['id', 'name', 'random']);
});
