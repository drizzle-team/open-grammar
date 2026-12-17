import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readProductionTexts } from '../../shared/ast/cst.ts';
import { helperHashes as upstreamHelperHashes, productionHashes } from '../../dialects/duckdb/import/production-hashes.ts';
import { checkedProductions, helperHashes } from '../../dialects/duckdb/src/checks/index.ts';
import { tables } from '../../dialects/duckdb/src/generated/tables.ts';
import { parse } from '../../dialects/duckdb/src/index.ts';

test('each check was written against the current text of its production and of the helpers that it ports', () => {
	const texts = readProductionTexts(tables);
	const alternatives = new Map<string, number>();
	const counts = new Map<number, number>();
	for (let production = 1; production <= tables.ruleCount; production++) {
		const rule = tables.r1[production];
		const count = counts.get(rule) ?? 0;
		counts.set(rule, count + 1);
		alternatives.set(`${tables.symbolNames[rule]}: ${texts[production]}`, count);
	}
	for (const { production, hash } of checkedProductions) {
		const alternative = alternatives.get(production);
		assert.ok(alternative !== undefined, `The tables have no production ${production}.`);
		assert.equal(hash, productionHashes[production.slice(0, production.indexOf(':'))][alternative], `${production} changed in the grammar. Review the check.`);
	}
	for (const [name, hash] of Object.entries(helperHashes)) assert.equal(hash, upstreamHelperHashes[name], `The helper ${name} changed in grammar.cpp. Review the checks.`);
});

test('a check reports the message of DuckDB at the place that DuckDB names', () => {
	const sql = 'select sum(a) over (rows between current row and 1 preceding) from t';
	const [error] = parse(sql).errors;
	assert.equal(error.message, 'frame starting from current row cannot have preceding rows');
	assert.equal(sql.slice(error.start, error.end), '1 preceding');
});
