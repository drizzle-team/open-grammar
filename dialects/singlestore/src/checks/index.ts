import { tokensOf } from '../../../../shared/ast/cst.ts';
import type { CheckContext, CheckError, GrammarCheck } from '../../../../shared/parser/dialect.ts';
import type { CstNode } from '../../../../shared/parser/types.ts';
import { syntaxError } from '../../../mysql/src/checks/helpers.ts';
import { checks as mysqlChecks } from '../../../mysql/src/checks/index.ts';
import { programChecks } from '../../../mysql/src/checks/programs.ts';
import { keywords } from '../generated/keywords.ts';

/** The tokens that SingleStore adds: its keywords, its operators and the tokens of its token filter. */
const singlestoreTokens: ReadonlySet<string> = new Set([
	...keywords.map((keyword) => keyword.token),
	'JSON_EXTRACT_PATH_OPERATOR',
	'JSON_STRING_OPERATOR',
	'JSON_NUMBER_OPERATOR',
	'JSON_MATCH_OPERATOR',
	'CAST_OPERATOR',
	'FORCED_CAST_OPERATOR',
	'DOT_PRODUCT_OPERATOR',
	'EUCLIDEAN_DISTANCE_OPERATOR',
	'NAMED_ARGUMENT_OPERATOR',
	'ADD_ASSIGN_OPERATOR',
	'QUERY_FIELDS_COMMA',
	'DO_BLOCK',
	'REVERSE_RANGE',
	'RANGE_DOTS',
	'[',
	']',
]);

/** The rules of SingleStore whose text can hold only tokens of MySQL. */
const singlestoreKinds: ReadonlySet<string> = new Set([
	'extended_filter',
	'group_or_role',
	'hint_settings',
	'index_settings',
	'query_options',
	'procedural_block',
	'wasm_body',
	'external_service',
]);

/** The rules of MySQL whose token is a keyword that names something, such as a table `test`. */
const nameKinds: ReadonlySet<string> = new Set(['alias_keyword', 'non_reserved_keyword', 'new_keyword']);

/**
 * The rules of a value. The search for the syntax of SingleStore does not enter them below the checked node, so that an
 * operator such as `::` in a value leaves the checks of its statement on.
 */
const valueKinds: ReadonlySet<string> = new Set(['expression', 'operand', 'bounded_expression', 'function_call']);

/**
 * True when the node holds a token or a rule of SingleStore outside of the values below it. A new keyword that is a
 * name does not count.
 */
const holdsSinglestoreSyntax = (() => {
	const known = new WeakMap<CstNode, boolean>();
	const holdsOutsideValues = (node: CstNode): boolean => !valueKinds.has(node.kind) && holds(node);
	const holds = (node: CstNode): boolean => {
		const cached = known.get(node);
		if (cached !== undefined) return cached;
		const isName = nameKinds.has(node.kind);
		const result = singlestoreKinds.has(node.kind)
			|| node.children.some((
				child,
			) => (child.type === 'token' ? !isName && singlestoreTokens.has(child.kind) : holdsOutsideValues(child)));
		known.set(node, result);
		return result;
	};
	return holds;
})();

/** True when the stack holds a body of the procedural language of SingleStore: `AS BEGIN`, `AS DECLARE` or DO_BLOCK. */
function isInProceduralBody(context: CheckContext): boolean {
	for (let index = 0; index < context.length; index++) {
		const element = context.at(index);
		if (element.type === 'token' && element.kind === 'DO_BLOCK') return true;
		if (element.type !== 'token' || element.kind !== 'AS' || index + 1 >= context.length) continue;
		const next = context.at(index + 1);
		if (
			(next.type === 'token' && next.kind === 'BEGIN')
			|| (next.type === 'node'
				&& (next.kind === 'declare_section_list' || next.kind === 'procedural_block' || next.kind === 'block_core'))
		) return true;
	}
	return false;
}

const programRules: ReadonlySet<string> = new Set(Object.keys(programChecks));

/**
 * The statements of MySQL that SingleStore extends with words of MySQL: `DROP DATABASE` and `DROP TABLE` with one FORCE
 * at the end (pages DROP DATABASE and DROP TABLE), OPTIMIZE TABLE with FULL, FLUSH or INDEX (page OPTIMIZE TABLE), and
 * ANALYZE TABLE with DROP or COLUMNS (page ANALYZE), and ALTER TABLE with `COMPRESSION = NONE` (page ALTER TABLE).
 */
function isSinglestoreForm(rule: string, node: CstNode): boolean {
	const kinds = tokensOf(node).map((token) => token.kind);
	if (rule === 'drop_object_statement') {
		const kind = kinds[1] === 'TEMPORARY' ? kinds[2] : kinds[1];
		return ['TABLE', 'TABLES', 'DATABASE', 'SCHEMA'].includes(kind) && kinds.indexOf('FORCE') === kinds.length - 1;
	}
	if (rule === 'maintenance_statement' && kinds[0] === 'OPTIMIZE') {
		return kinds.some((kind) => kind === 'FULL' || kind === 'FLUSH' || kind === 'INDEX');
	}
	if (rule === 'maintenance_statement' && kinds[0] === 'ANALYZE') {
		return kinds.some((kind) => kind === 'DROP' || kind === 'COLUMNS');
	}
	// `COMPRESSION = NONE` of ALTER TABLE (page ALTER TABLE). MySQL takes a string there.
	if (rule === 'alter_table_statement') {
		return kinds.some((kind, index) => kind === 'COMPRESSION' && kinds[index + 2] === 'NONE');
	}
	return false;
}

/**
 * Empty parentheses of key parts are SHARD KEY (), SORT KEY () and KEY () USING CLUSTERED COLUMNSTORE (page CREATE
 * TABLE). The rule `key_part_list` takes them for every key, and this check rejects them for the other keys, for CREATE
 * INDEX and after REFERENCES, as MySQL does.
 */
function checkEmptyKeyParts(node: CstNode, source: string): CheckError | undefined {
	const parts = node.children
		.flatMap((
			child,
		) => (child.type === 'node' && child.kind.startsWith(`${node.kind}_optional_`) ? child.children : [child]))
		.find((child) => child.type === 'node' && child.kind === 'key_part_list');
	if (parts === undefined || parts.type !== 'node' || parts.children.length !== 2) return undefined;
	const kinds = tokensOf(node).map((token) => token.kind);
	if (
		node.kind === 'table_constraint' && (kinds.includes('SHARD') || kinds[0] === 'SORT' || kinds.includes('CLUSTERED'))
	) return undefined;
	return syntaxError(parts.children[1], source);
}

/** The options of OPTIMIZE TABLE and of ANALYZE TABLE that SingleStore adds, which the other maintenance statements do not take. */
const optimizeWords: ReadonlySet<string> = new Set([
	'FULL',
	'FLUSH',
	'FIX_ALTER',
	'INDEX',
	'VECTOR_INDEX',
	'FIX_FULLTEXT',
	'WARM',
]);
const analyzeWords: ReadonlySet<string> = new Set(['COLUMNS', 'DROP', 'CORRELATE']);

function checkMaintenanceOptions(node: CstNode, source: string): CheckError | undefined {
	const tokens = tokensOf(node);
	const verb = tokens[0].kind;
	const misplaced = tokens.find((token) =>
		(verb !== 'OPTIMIZE' && optimizeWords.has(token.kind))
		|| (verb !== 'ANALYZE' && analyzeWords.has(token.kind) && token !== tokens[0])
	);
	return misplaced === undefined ? undefined : syntaxError(misplaced, source);
}

/**
 * The checks of MySQL, on text with the syntax of MySQL only. No server confirms the checks of SingleStore, so a check
 * of MySQL gives no error for a node that holds a token or a rule of SingleStore or for a form of `isSinglestoreForm`,
 * and the checks of MySQL program bodies give none inside a body of SingleStore, whose variables they do not know. Of
 * the errors of a check, only the syntax errors stay: the other errors are the errors of the MySQL servers after the
 * parse, such as a length above the limit of a type, and SingleStore has its own limits.
 */
const wrapped: Record<string, GrammarCheck> = Object.fromEntries(
	Object.entries(mysqlChecks).map(([rule, check]): [string, GrammarCheck] => [
		rule,
		(node, source, context) => {
			if (holdsSinglestoreSyntax(node) || isSinglestoreForm(rule, node)) return undefined;
			if (programRules.has(rule) && isInProceduralBody(context)) return undefined;
			const error = check(node, source, context);
			return error?.kind === 'syntax' ? error : undefined;
		},
	]),
);

/** A check of SingleStore before the check of MySQL of the same rule. */
function before(rule: string, check: (node: CstNode, source: string) => CheckError | undefined): GrammarCheck {
	const mysqlCheck = wrapped[rule];
	return (node, source, context) => check(node, source) ?? mysqlCheck?.(node, source, context);
}

export const checks: Readonly<Record<string, GrammarCheck>> = {
	...wrapped,
	table_constraint: before('table_constraint', checkEmptyKeyParts),
	create_index_statement: before('create_index_statement', checkEmptyKeyParts),
	references_clause: before('references_clause', checkEmptyKeyParts),
	maintenance_statement: before('maintenance_statement', checkMaintenanceOptions),
};
