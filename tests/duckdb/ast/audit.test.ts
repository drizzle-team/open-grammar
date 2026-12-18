import { test } from 'node:test';
import { assertAuditPasses, runAstAudit, sampleTexts } from '../../kit/ast-audit.ts';
import { acceptedTexts } from '../../kit/dialect.ts';
import { createRandom } from '../../kit/random.ts';
import { kit } from '../kit.ts';

test('the DuckDB AST of a corpus sample keeps every value and keyword and has a valid shape', () => {
	assertAuditPasses(runAstAudit(kit, sampleTexts(acceptedTexts(kit), 3000, createRandom(1), false), true), 2500);
});
