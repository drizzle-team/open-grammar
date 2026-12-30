// The rules of the server for the statements of a batch or a block, which one statement does not show: where a `;`
// is required, and which statements must stand alone at the start of a batch. A grammar check applies them to the
// statement list of a block or a module, and `withBatchErrors` to the statements of the text, for `parse` and for a document,
// which parses statements one by one.
import { firstToken, tokensOf } from '../../../../shared/ast/cst.ts';
import type { CheckError } from '../../../../shared/parser/dialect.ts';
import type { CstElement, CstNode, CstToken, ParsedStatement, ParseError } from '../../../../shared/parser/types.ts';

/** The statements that start with a word that is no reserved word. The server needs `;` before them after another statement. */
const identifierStatementWords: ReadonlySet<string> = new Set([
	'THROW',
	'SEND',
	'RECEIVE',
	'GET',
	'MOVE',
	'ENABLE',
	'DISABLE',
	'COPY',
	'RENAME',
]);

/** The statements after which a statement needs no `;`, even before CTEs or THROW. */
const freeKinds: ReadonlySet<string> = new Set(['declare_statement', 'label_statement']);

/** The modules that must be the first statement of their batch, with the words of the message of the server. */
const moduleKinds: ReadonlySet<string> = new Set([
	'create_procedure',
	'create_function',
	'create_trigger',
	'create_view',
	'create_schema',
	'create_rule',
	'create_default',
]);

/** One statement of a sequence: its node, and whether a `;` stands between it and the statement before it. */
interface Item {
	readonly node: CstNode;
	readonly hasSemicolonBefore: boolean;
	/** False for a statement with an error of its own, which the rules only use as the statement before another one. */
	readonly isChecked: boolean;
}

/** True when the last token of the statement is `;`, as after the branch of an IF: `IF @x = 1 ROLLBACK; THROW`. */
function endsWithSemicolon(node: CstNode): boolean {
	const tokens = tokensOf(node);
	return tokens.length > 0 && tokens[tokens.length - 1].kind === ';';
}

/** The kind of a statement: the rule below `statement`, `batch_statement` or `module_statement`. */
export function statementKind(node: CstNode): string {
	let current: CstElement = node;
	while (
		current.type === 'node'
		&& (current.kind === 'statement' || current.kind === 'batch_statement' || current.kind === 'module_statement'
			|| current.kind === 'statement_or_empty')
	) {
		const child: CstElement | undefined = current.children[0];
		if (child === undefined) return '';
		current = child;
	}
	return current.type === 'node' ? current.kind : '';
}

function upperText(source: string, token: CstToken | undefined): string {
	return token === undefined ? '' : source.slice(token.start, token.end).toUpperCase();
}

function syntaxError(message: string, code: string, token: CstToken): CheckError {
	return { kind: 'syntax', message, code, start: token.start, end: token.end };
}

/** The statements that the server ends only at a `;`, with the number and the message of its error. */
function terminatorRule(
	source: string,
	node: CstNode,
): { readonly code: string; readonly message: string } | undefined {
	const kind = statementKind(node);
	const tokens = tokensOf(node);
	const words = tokens.slice(0, 5).map((token) => upperText(source, token));
	if (kind === 'merge_statement' || (kind === 'cte_statement' && tokens.some((token) => token.kind === 'MERGE'))) {
		return { code: '10713', message: 'A MERGE statement must be terminated by a semi-colon (;).' };
	}
	const object = words.slice(1, 4).join(' ');
	if (
		(kind === 'drop_statement' || kind === 'create_object' || kind === 'alter_object')
		&& object.startsWith('FULLTEXT STOPLIST')
	) {
		return {
			code: '10736',
			message: `A ${words[0]} FULLTEXT STOPLIST statement must be terminated by a semi-colon (;).`,
		};
	}
	if (
		(kind === 'drop_statement' || kind === 'create_object' || kind === 'alter_object')
		&& object === 'SEARCH PROPERTY LIST'
	) {
		return {
			code: '10740',
			message: `A ${words[0]} SEARCH PROPERTY LIST statement must be terminated by a semi-colon (;).`,
		};
	}
	return undefined;
}

/** The first error of the rules of a sequence of statements, and the index of its statement. */
function sequenceError(
	source: string,
	items: readonly Item[],
	hasSemicolonAfter: (index: number) => boolean,
	isBatch: boolean,
): { readonly index: number; readonly error: CheckError } | undefined {
	for (let index = 0; index < items.length; index++) {
		const item = items[index];
		const kind = statementKind(item.node);
		const first = firstToken(item.node);
		if (first === undefined || !item.isChecked) continue;
		const previous = index > 0 ? items[index - 1] : undefined;
		const previousKind = previous === undefined ? '' : statementKind(previous.node);
		const needsSemicolon = previous !== undefined && !item.hasSemicolonBefore && !freeKinds.has(previousKind);
		if (isBatch && index > 0 && moduleKinds.has(kind)) {
			const words = tokensOf(item.node)
				.slice(0, kind === 'create_schema' ? 2 : 4)
				.filter((token) => token.kind !== 'OR' && token.kind !== 'ALTER')
				.map((token) => upperText(source, token));
			const name = `${words[0]} ${words[1] === 'PROC' ? 'PROCEDURE' : words[1]}`;
			return { index, error: syntaxError(`'${name}' must be the first statement in a query batch.`, '111', first) };
		}
		if (isBatch && index > 0 && kind === 'procedure_call') {
			return {
				index,
				error: syntaxError(`Incorrect syntax near '${source.slice(first.start, first.end)}'.`, '102', first),
			};
		}
		if (isBatch && previous !== undefined && moduleKinds.has(previousKind)) {
			return {
				index,
				error: syntaxError(
					`Incorrect syntax near the keyword '${source.slice(first.start, first.end)}'.`,
					'156',
					first,
				),
			};
		}
		if (needsSemicolon && first.kind === 'WITH_CTE') {
			return {
				index,
				error: syntaxError(
					"Incorrect syntax near the keyword 'with'. If this statement is a common table expression, an xmlnamespaces clause or a change tracking context clause, the previous statement must be terminated with a semicolon.",
					'319',
					first,
				),
			};
		}
		if (needsSemicolon && identifierStatementWords.has(upperText(source, first))) {
			return {
				index,
				error: syntaxError(`Incorrect syntax near '${source.slice(first.start, first.end)}'.`, '102', first),
			};
		}
		const rule = terminatorRule(source, item.node);
		if (rule !== undefined && !hasSemicolonAfter(index)) {
			const tokens = tokensOf(item.node);
			return { index, error: syntaxError(rule.message, rule.code, tokens[tokens.length - 1]) };
		}
	}
	return undefined;
}

/**
 * The rules for the statements of the lists of a block or a module. The check runs on the node that holds the lists,
 * because the parser builds a list item by item, and only the whole list shows whether a `;` follows its last statement.
 */
export function checkStatementLists(node: CstNode, source: string): CheckError | undefined {
	for (const child of node.children) {
		if (child.type !== 'node' || child.kind !== 'statement_list') continue;
		const error = checkStatementList(child, source);
		if (error !== undefined) return error;
	}
	return undefined;
}

function checkStatementList(node: CstNode, source: string): CheckError | undefined {
	const items: Item[] = [];
	const semicolonAfter: boolean[] = [];
	let hasSemicolon = false;
	for (const child of node.children) {
		if (child.type === 'token') {
			hasSemicolon = true;
			if (items.length > 0) semicolonAfter[items.length - 1] = true;
			continue;
		}
		items.push({ node: child, hasSemicolonBefore: hasSemicolon, isChecked: true });
		hasSemicolon = endsWithSemicolon(child);
	}
	return sequenceError(source, items, (index) => semicolonAfter[index] === true, false)?.error;
}

/**
 * The rules for the statements of the text, batch by batch. A batch ends at GO. Gives the error of each statement that
 * breaks a rule, by the index of the statement.
 */
function batchErrors(source: string, statements: readonly ParsedStatement[]): Map<number, ParseError> {
	const errors = new Map<number, ParseError>();
	let batch: { readonly statement: ParsedStatement; readonly item: Item }[] = [];
	let hasSemicolon = false;
	const flush = (): void => {
		const items = batch.map((entry) => entry.item);
		const found = sequenceError(
			source,
			items,
			(index) => batch[index].statement.terminator !== undefined || nextIsEmpty(batch[index].statement),
			true,
		);
		if (found !== undefined) {
			errors.set(batch[found.index].statement.index, { ...found.error, statement: batch[found.index].statement.index });
		}
		batch = [];
		hasSemicolon = false;
	};
	const nextIsEmpty = (statement: ParsedStatement): boolean => {
		const next = statements[statement.index + 1];
		return next !== undefined && next.start === next.end && next.terminator !== undefined;
	};
	for (const statement of statements) {
		const kind = statementKind(statement.cst);
		if (kind === 'go_command') {
			flush();
			continue;
		}
		if (statement.start === statement.end || statement.errors.length > 0 || statement.cst.kind === 'error') {
			if (statement.terminator !== undefined) hasSemicolon = true;
			if (statement.start !== statement.end) {
				batch.push({ statement, item: { node: statement.cst, hasSemicolonBefore: hasSemicolon, isChecked: false } });
				hasSemicolon = statement.terminator !== undefined;
			}
			continue;
		}
		batch.push({
			statement,
			item: { node: statement.cst, hasSemicolonBefore: hasSemicolon, isChecked: !statement.hasRepair },
		});
		hasSemicolon = statement.terminator !== undefined || endsWithSemicolon(statement.cst);
	}
	flush();
	return errors;
}

/**
 * The statements of the text with the errors of the rules of a batch. A statement that breaks a rule gets its error,
 * unless it has an error of its own before it. Gives the same array when no statement breaks a rule.
 */
export function withBatchErrors(source: string, statements: readonly ParsedStatement[]): readonly ParsedStatement[] {
	const errors = batchErrors(source, statements);
	if (errors.size === 0) return statements;
	return statements.map((statement) => {
		const error = errors.get(statement.index);
		const own = statement.errors[0];
		return error === undefined || (own !== undefined && own.start <= error.start)
			? statement
			: { ...statement, errors: [error] };
	});
}
