import assert from 'node:assert/strict';
import { test } from 'node:test';
import { insertedNames, joinCases, quotedNames, readBackStatement, readCompletionOracle } from './completion.ts';

const oracle = readCompletionOracle();
const missing =
	'The stored answers have no answer for this statement. Run node tests/clickhouse/conformance/completion.ts --oracle.';

function joinAnswer(sql: string): boolean {
	const answer = oracle.joins[sql];
	assert.ok(answer !== undefined, `${missing} ${sql}`);
	return answer;
}

test('the tables that the scope sees in ON and WHERE, and the columns that it offers there, agree with ClickHouse 26.11.23.9', () => {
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

test('a column of each keyword name is inserted so that the server reads back its value, with quotes only where they are needed', () => {
	const inserted = insertedNames();
	const failures: string[] = [];
	for (const [index, name] of quotedNames.entries()) {
		const text = inserted.get(name);
		if (text === undefined) {
			failures.push(`${name} is not offered`);
			continue;
		}
		const answer = oracle.readBack[readBackStatement(text)];
		assert.ok(answer !== undefined, `${missing} ${readBackStatement(text)}`);
		if (answer !== String(index + 1)) failures.push(`${text} reads ${answer}`);
	}
	assert.deepEqual(failures, []);
	const unquoted = quotedNames.filter((name) => inserted.get(name) === name);
	assert.ok(
		unquoted.includes('default') && unquoted.includes('select') && unquoted.includes('Upper'),
		'A keyword that the server reads as a name needs no quotes.',
	);
});
