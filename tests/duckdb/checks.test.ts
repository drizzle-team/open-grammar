import assert from 'node:assert/strict';
import { test } from 'node:test';
import { duckdbGrammar } from '../../dialects/duckdb/grammar/duckdb.ts';
import {
	helperHashes as upstreamHelperHashes,
	productionHashes,
} from '../../dialects/duckdb/import/production-hashes.ts';
import { checkedProductions, helperHashes } from '../../dialects/duckdb/src/checks/index.ts';
import { tables } from '../../dialects/duckdb/src/generated/tables.ts';
import { parse } from '../../dialects/duckdb/src/index.ts';
import { symbolNameOf } from '../../generator/bison/bison.ts';
import { compileGrammar } from '../../generator/compile.ts';
import { readProductionTexts } from '../../shared/ast/cst.ts';

test('each check was written against the current text of its production and of the helpers that it ports', () => {
	const texts = new Set(
		readProductionTexts(tables).map((text, production) => `${tables.symbolNames[tables.r1[production]]}: ${text}`),
	);
	// The hashes follow the order of the alternatives in the imported rules, which the changes do not keep.
	const alternatives = new Map(
		compileGrammar(duckdbGrammar).grammar.productions.map((
			item,
		) => [`${item.ruleName}: ${item.symbols.map(symbolNameOf).join(' ')}`, item.alternativeIndex]),
	);
	for (const { production, hash } of checkedProductions) {
		const alternative = alternatives.get(production);
		assert.ok(alternative !== undefined && texts.has(production), `The grammar has no production ${production}.`);
		assert.equal(
			hash,
			productionHashes[production.slice(0, production.indexOf(':'))][alternative],
			`${production} changed in the grammar. Review the check.`,
		);
	}
	for (const [name, hash] of Object.entries(helperHashes)) {
		assert.equal(hash, upstreamHelperHashes[name], `The helper ${name} changed in grammar.cpp. Review the checks.`);
	}
});

test('a check reports the message of DuckDB at the place that DuckDB names, and a check that the PEG parser leaves to its transformer is gone', () => {
	const sql = 'select (1, 2, 3) overlaps (3, 4)';
	const [error] = parse(sql).errors;
	assert.equal(error.message, 'wrong number of parameters on left side of OVERLAPS expression');
	assert.equal(sql.slice(error.start, error.end), '(1, 2, 3)');
	assert.deepEqual(parse('select sum(a) over (rows between current row and 1 preceding) from t').errors, []);
});
