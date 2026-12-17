import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AstNotImplementedError, createDocument } from '../../src/sqlite/index.ts';

/** The statement kinds without a builder yet. A kind is the production of `cmd`, or `explain cmdx`. */
const unbuiltKinds = [
	'explain cmdx',
	'BEGIN transtype trans_opt',
	'COMMIT trans_opt',
	'END trans_opt',
	'ROLLBACK trans_opt',
	'SAVEPOINT nm',
	'RELEASE savepoint_opt nm',
	'ROLLBACK trans_opt TO savepoint_opt nm',
	'DROP TABLE ifexists fullname',
	'createkw temp VIEW ifnotexists nm dbnm eidlist_opt AS select',
	'DROP VIEW ifexists fullname',
	'createkw uniqueflag INDEX ifnotexists nm dbnm ON nm LP sortlist RP where_opt',
	'DROP INDEX ifexists fullname',
	'VACUUM vinto',
	'VACUUM nm vinto',
	'PRAGMA nm dbnm',
	'PRAGMA nm dbnm EQ nmnum',
	'PRAGMA nm dbnm LP nmnum RP',
	'PRAGMA nm dbnm EQ minus_num',
	'PRAGMA nm dbnm LP minus_num RP',
	'createkw trigger_decl BEGIN trigger_cmd_list END',
	'DROP TRIGGER ifexists fullname',
	'ATTACH database_kw_opt expr AS expr key_opt',
	'DETACH database_kw_opt expr',
	'REINDEX',
	'REINDEX nm dbnm',
	'ANALYZE',
	'ANALYZE nm dbnm',
	'ALTER TABLE fullname RENAME TO nm',
	'alter_add carglist',
	'ALTER TABLE fullname DROP kwcolumn_opt nm',
	'ALTER TABLE fullname RENAME kwcolumn_opt nm TO nm',
	'ALTER TABLE fullname DROP CONSTRAINT nm',
	'ALTER TABLE fullname ALTER kwcolumn_opt nm DROP NOT NULL',
	'ALTER TABLE fullname ALTER kwcolumn_opt nm SET NOT NULL onconf',
	'ALTER TABLE fullname ADD CONSTRAINT nm CHECK LP expr RP onconf',
	'ALTER TABLE fullname ADD CHECK LP expr RP onconf',
	'create_vtab',
	'create_vtab LP vtabarglist RP',
];

type Corpus = Record<string, [number, string, unknown][]>;

test('each statement of the corpus that the parser accepts builds, or has a kind without a builder', () => {
	const corpus = JSON.parse(readFileSync(new URL('../conformance-sqlite/corpus.json', import.meta.url), 'utf8')) as Corpus;
	const failures: string[] = [];
	const unbuilt = new Set<string>();
	let built = 0;
	for (const [file, entries] of Object.entries(corpus)) {
		for (const [line, sql] of entries) {
			const document = createDocument(sql);
			if (document.errors.length > 0) continue;
			for (const statement of document.statements) {
				if (statement.cst.children.length === 0) continue;
				try {
					document.ast(statement);
					built++;
				} catch (error) {
					if (error instanceof AstNotImplementedError) unbuilt.add(error.cstKind);
					else failures.push(`${file}:${line}: ${(error as Error).message}\n  ${sql}`);
				}
			}
		}
	}
	assert.deepEqual(failures.slice(0, 20), []);
	assert.deepEqual([...unbuilt].filter((kind) => !unbuiltKinds.includes(kind)), []);
	assert.ok(built > 40_000, `${built} statements built`);
});
