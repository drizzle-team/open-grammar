import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryDir = fileURLToPath(new URL('../../', import.meta.url));

export interface KnownDifferences<Difference> {
	/** The differences from the database that the check finds now. */
	readonly found: readonly Difference[];
	/** The JSON file of the known differences, each with a reason. Without a file, no difference is known. */
	readonly file?: URL;
	/** The key of a difference, without its reason. */
	key(difference: Difference): string;
	/** What a new difference means, as the start of the message of the failure. */
	readonly newText: string;
	/** What a known difference that is gone means. */
	readonly goneText: string;
}

/**
 * Fails on a difference that is not known and on a known difference that the check no longer finds, so that the file
 * stays true. Each known difference needs a reason. Gives the known differences.
 */
export function assertKnownDifferences<Difference>(
	check: KnownDifferences<Difference>,
): (Difference & { readonly reason: string })[] {
	const known = check.file === undefined
		? []
		: (JSON.parse(readFileSync(check.file, 'utf8')) as (Difference & { readonly reason: string })[]);
	const path = check.file === undefined
		? 'a file of known differences'
		: relative(repositoryDir, fileURLToPath(check.file));
	const knownKeys = new Set(known.map(check.key));
	const foundKeys = new Set(check.found.map(check.key));
	assert.deepEqual(
		check.found.filter((item) => !knownKeys.has(check.key(item))),
		[],
		`${check.newText}, or add them with a reason to ${path}.`,
	);
	assert.deepEqual(
		known.filter((item) => !foundKeys.has(check.key(item))),
		[],
		`${check.goneText}. Remove them from ${path}.`,
	);
	assert.deepEqual(
		known.filter((item) => typeof item.reason !== 'string' || item.reason === ''),
		[],
		`Each known difference of ${path} needs a reason.`,
	);
	return known;
}

/** The share of the compared statements that may have a false name problem. */
export const maximumFalseProblemShare = 0.002;

/** Fails when the false name problems reach `maximumFalseProblemShare` of the compared statements. */
export function assertFewFalseProblems(falseProblems: number, compared: number): void {
	assert.ok(
		falseProblems < compared * maximumFalseProblemShare,
		`${falseProblems} false problems on ${compared} statements`,
	);
}
