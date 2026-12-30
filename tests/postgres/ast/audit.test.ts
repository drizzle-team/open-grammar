import { test } from 'node:test';
import { assertAuditPasses, runAstAudit, sampleTexts } from '../../kit/ast-audit.ts';
import { createRandom } from '../../kit/random.ts';
import { kit } from '../kit.ts';

const sampleSize = 3000;

test('the AST of a corpus sample keeps every value and keyword and has a valid shape', () => {
	assertAuditPasses(
		runAstAudit(
			kit,
			sampleTexts(kit.corpus().filter((text) => text.isAccepted), sampleSize, createRandom(1), true),
			true,
		),
		sampleSize,
	);
});
