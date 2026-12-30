import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type SchemaDescription } from '../../../dialects/mysql/src/index.ts';
import { joinCases, quotedNames, readBackStatements, readCompletionOracle } from './completion.ts';

const oracle = readCompletionOracle();
const missing =
	'The stored answers have no answer for this statement. Run node tests/mysql/conformance/completion.ts --oracle.';

function joinAnswer(sql: string): boolean {
	const answer = oracle.joins[sql];
	assert.ok(answer !== undefined, `${missing} ${sql}`);
	return answer;
}

test('the tables that the scope sees in ON and in a derived table, and the columns that it offers there, agree with MySQL 9.7.4', () => {
	let checked = 0;
	const failures: string[] = [];
	for (const item of joinCases()) {
		if (!joinAnswer(item.valid)) continue;
		for (const reference of item.references) {
			const isAccepted = joinAnswer(reference.sql);
			checked++;
			if (isAccepted !== item.visible.has(reference.alias)) {
				failures.push(
					`${item.text}: ${reference.sql.slice(item.offset).split(' ')[0]} is ${
						isAccepted ? 'accepted' : 'rejected'
					} by the server`,
				);
			}
		}
		for (const suggestion of item.suggestions) {
			checked++;
			if (!joinAnswer(suggestion.sql)) {
				failures.push(`${item.text}: the suggestion ${suggestion.inserted} is rejected by the server`);
			}
		}
	}
	assert.deepEqual(failures, []);
	assert.ok(checked > 1000, `${checked} checks`);
});

test('a column of each keyword name is inserted with backticks only where a supported version needs them', () => {
	const description: SchemaDescription = {
		schemas: [{ name: 'd', relations: [{ name: 't', kind: 'table', columns: quotedNames.map((name) => ({ name })) }] }],
		searchPath: ['d'],
	};
	const inserted = new Map(
		createDocument('select  from t', { schema: description })
			.suggest(7)
			.suggestions.filter((suggestion) => suggestion.kind === 'column')
			.map((suggestion) => [suggestion.label, suggestion.insertText ?? suggestion.label]),
	);
	// A name reads back when every version gives the value of its column. `null` without backticks is accepted, and gives NULL.
	const readsBack = (written: string, index: number): boolean =>
		readBackStatements(written, index).every((sql) =>
			Object.values(oracle.readBack).every((answers) => {
				const answer = answers[sql];
				assert.ok(answer !== undefined, `${missing} ${sql}`);
				return answer === JSON.stringify([{ v: index + 1 }]);
			})
		);
	const wrong: string[] = [];
	for (const [index, name] of quotedNames.entries()) {
		const written = inserted.get(name);
		assert.ok(written !== undefined, `${name} is not offered`);
		if (!readsBack(written, index)) wrong.push(`${written} does not read back`);
		if (written !== name && readsBack(name, index)) wrong.push(`${name} needs no backticks`);
	}
	assert.deepEqual(wrong, []);
});
