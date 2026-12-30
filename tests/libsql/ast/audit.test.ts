import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertAuditPasses, runAstAudit, unreachedProductions } from '../../kit/ast-audit.ts';
import { kit as sqlite } from '../../sqlite/kit.ts';
import { kit } from '../kit.ts';

test('the libSQL AST of the stored statements keeps every value and keyword and has a valid shape', () => {
	assertAuditPasses(runAstAudit(kit, kit.corpus(), true), 20);
});

test('the stored statements and the SQLite corpus reach every production of libSQL that SQLite does not have', () => {
	const sqliteUnreached = new Set(unreachedProductions(sqlite, sqlite.corpus()));
	assert.deepEqual(
		unreachedProductions(kit, [...kit.corpus(), ...sqlite.corpus()]).filter((production) =>
			!sqliteUnreached.has(production)
		),
		[],
	);
});
