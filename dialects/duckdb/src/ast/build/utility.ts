import type { CstElement } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	childOf,
	childrenOfKind,
	createImpliedNode,
	createNode,
	createNodeAt,
	findChild,
	findFilledChild,
	hasToken,
	matchProduction,
	nodeAt,
	productionOf,
	sourceText,
	unexpectedNode,
	wordOf,
} from '../cst.ts';
import type { Expression, FunctionArgument, Type } from '../types/expressions.ts';
import type { UtilityOption } from '../types/tables.ts';
import type {
	Attach,
	AttachExternalResource,
	BeginTransaction,
	Call,
	Checkpoint,
	CommitTransaction,
	Connect,
	Copy,
	CopyDatabase,
	CreateExtensionRepository,
	CreateExternalResource,
	Deallocate,
	DestroyExternalResource,
	Detach,
	Disconnect,
	Execute,
	Explain,
	ExplainableStatement,
	ExportDatabase,
	ExternalResource,
	ImportDatabase,
	InstallExtension,
	LoadExtension,
	Pragma,
	RegisterExternalResource,
	ResetVariable,
	RollbackTransaction,
	SettingScope,
	SetVariable,
	UpdateExtensions,
	Vacuum,
} from '../types/utility.ts';
import { buildExpression, buildFunctionName, buildSignedNumber, buildString, intervalUnitOf } from './expressions.ts';
import { buildFunctionArguments, buildFunctionCall, buildSortList, callOf } from './functions.ts';
import { buildColumnList, buildDottedWords, buildNames, buildQualifiedName } from './names.ts';
import { buildSelectStatement } from './queries.ts';
import { buildTypeList } from './types.ts';

/** An option. A name of one part as the value, such as `csv` of `FORMAT csv`, is a string, as DuckDB reads it. */
export function option(cst: CstElement, name: string, value: UtilityOption['value']): UtilityOption {
	const word = value !== null && value.kind === 'columnReference' && value.name.length === 1
		? createNode(value.cst, 'stringLiteral', { value: value.name[0] })
		: value;
	return createNode(cst, 'utilityOption', { name: name.toLowerCase(), value: word });
}

/** A word as a string literal, as DuckDB reads a word in the value of an option. */
export function wordValue(ctx: BuildContext, node: CstElement): Expression {
	return createNode(node, 'stringLiteral', {
		value: node.type === 'token' ? ctx.source.slice(node.start, node.end) : wordOf(ctx, node),
	});
}

/** `generic_opt_arg`: an expression, a sorted list, or nothing. */
function optionValue(ctx: BuildContext, node: CstNodes['generic_opt_arg']): UtilityOption['value'] {
	if (node.children.length === 0) return null;
	const sorted = findChild(node, 'sortby_list');
	if (sorted !== null) return createNode(node, 'sortList', { items: buildSortList(ctx, sorted) });
	return buildExpression(ctx, nodeAt(node, 0));
}

/** `generic_opt_list` and `opt_attach_options`. `PARTITION BY` is `partition_by`, and the other two-word names the same. */
export function buildGenericOptions(
	ctx: BuildContext,
	node: CstNodes['generic_opt_list' | 'opt_attach_options'] | null,
): UtilityOption[] {
	if (node === null) return [];
	const list = node.kind === 'generic_opt_list' ? node : findChild(node, 'generic_opt_list');
	if (list === null) return [];
	return childrenOfKind(list, 'generic_opt_elem').map((item) => {
		const label = findChild(item, 'ColLabel');
		const name = label === null ? `${sourceText(ctx, item.children[0])}_by` : wordOf(ctx, label);
		return option(item, name, optionValue(ctx, childOf(item, 'generic_opt_arg')));
	});
}

/** `def_arg`: a number, a string, or a word or a type as a string. */
function definitionValue(ctx: BuildContext, node: CstNodes['def_arg']): Expression {
	const inner = nodeAt(node, 0);
	if (inner.kind === 'NumericOnly') return buildSignedNumber(ctx, inner);
	if (inner.kind === 'Sconst') return buildString(ctx, inner);
	return createNode(node, 'stringLiteral', { value: sourceText(ctx, node) });
}

/** `reloptions` and `opt_reloptions`: `(a = 1, b, ns.c = 2)`. */
export function buildRelationOptions(
	ctx: BuildContext,
	node: CstNodes['opt_reloptions' | 'reloptions'] | null,
): UtilityOption[] {
	if (node === null || node.children.length === 0) return [];
	const options = node.kind === 'reloptions' ? node : childOf(node, 'reloptions');
	return childrenOfKind(childOf(options, 'reloption_list'), 'reloption_elem').map((item) => {
		const labels = childrenOfKind(item, 'ColLabel');
		const name = labels.length === 0
			? wordOf(ctx, childOf(item, 'Sconst'))
			: labels.map((label) => wordOf(ctx, label)).join('.');
		const expression = findChild(item, 'a_expr');
		const definition = findChild(item, 'def_arg');
		return option(
			item,
			name,
			expression !== null
				? buildExpression(ctx, expression)
				: definition !== null
				? definitionValue(ctx, definition)
				: null,
		);
	});
}

/** `opt_definition`: `WITH (a = 1)` of UNIQUE and PRIMARY KEY. */
export function buildDefinitionOptions(ctx: BuildContext, node: CstNodes['opt_definition'] | null): UtilityOption[] {
	if (node === null || node.children.length === 0) return [];
	return childrenOfKind(childOf(childOf(node, 'definition'), 'def_list'), 'def_elem').map((item) => {
		const value = findChild(item, 'def_arg');
		return option(item, wordOf(ctx, childOf(item, 'ColLabel')), value === null ? null : definitionValue(ctx, value));
	});
}

function columnsValue(ctx: BuildContext, node: CstNodes['copy_opt_item']): Expression {
	const list = findChild(node, 'columnList');
	if (list === null) {
		return createImpliedNode(node.children[node.children.length - 1], 'allColumns', {
			qualifier: [],
			exclude: [],
			replace: [],
			rename: [],
		});
	}
	const items = childrenOfKind(list, 'columnElem').map((item) =>
		createNode(item, 'columnReference', { name: [wordOf(ctx, item)] })
	);
	return createNodeAt(node, list.start, list.end, 'row', { items });
}

/** The old COPY options without parentheses, as the options of the list syntax. */
function buildOldCopyOption(ctx: BuildContext, node: CstNodes['copy_opt_item']): UtilityOption {
	const { text, matched } = matchProduction(ctx, node);
	const value = findChild(node, 'Sconst');
	switch (text) {
		case 'BINARY':
			return option(node, 'format', createNode(node, 'stringLiteral', { value: 'binary' }));
		case 'CSV':
			return option(node, 'format', createNode(node, 'stringLiteral', { value: 'csv' }));
		case 'OIDS':
		case 'FREEZE':
		case 'HEADER_P':
			return option(node, text.replace('_P', ''), null);
		case 'ENCODING Sconst':
			return option(node, 'encoding', buildString(ctx, childOf(matched, 'Sconst')));
	}
	if (value !== null) return option(node, sourceText(ctx, node.children[0]), buildString(ctx, value));
	if (text.startsWith('FORCE QUOTE')) return option(node, 'force_quote', columnsValue(ctx, node));
	if (text.startsWith('FORCE NOT NULL_P')) return option(node, 'force_not_null', columnsValue(ctx, node));
	if (text.startsWith('FORCE NULL_P')) return option(node, 'force_null', columnsValue(ctx, node));
	if (text.startsWith('PARTITION BY') || text.startsWith('PARTITIONED BY')) {
		return option(node, `${sourceText(ctx, node.children[0])}_by`, columnsValue(ctx, node));
	}
	throw unexpectedNode(node);
}

/** `copy_options`: the list in parentheses, or the old options. */
export function buildCopyOptions(ctx: BuildContext, node: CstNodes['copy_options']): UtilityOption[] {
	const list = findChild(node, 'generic_opt_list');
	if (list !== null) return buildGenericOptions(ctx, list);
	return childrenOfKind(childOf(node, 'copy_opt_list'), 'copy_opt_item').map((item) => buildOldCopyOption(ctx, item));
}

/** `copy_file_name`. A name without quotes, such as `out.csv`, is a string. STDIN and STDOUT have no file. */
function buildCopyFile(ctx: BuildContext, node: CstNodes['copy_file_name']): Expression | null {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'Sconst':
			return buildString(ctx, nodeAt(matched, 0));
		case 'STDIN':
		case 'STDOUT':
			return null;
		case 'IDENT':
		case 'IDENT copy_file_name_CopyFileNameSuffix_list':
			return createNode(node, 'stringLiteral', { value: sourceText(ctx, node) });
		case '( a_expr )':
			return buildExpression(ctx, nodeAt(matched, 1));
		case 'param_expr':
			return buildExpression(ctx, nodeAt(matched, 0));
		default:
			throw unexpectedNode(node);
	}
}

/** `CopyStmt` with a table or a query. */
export function buildCopy(ctx: BuildContext, node: CstNodes['CopyStmt']): Copy {
	const query = findChild(node, 'SelectStmt');
	const name = findChild(node, 'qualified_name');
	const options: UtilityOption[] = [];
	const binary = findChild(node, 'opt_binary');
	if (binary !== null && binary.children.length > 0) {
		options.push(option(binary, 'format', createNode(binary, 'stringLiteral', { value: 'binary' })));
	}
	const oids = findChild(node, 'opt_oids');
	if (oids !== null && oids.children.length > 0) options.push(option(oids, 'oids', null));
	const delimiter = findChild(node, 'copy_delimiter');
	if (delimiter !== null && delimiter.children.length > 0) {
		options.push(option(delimiter, 'delimiter', buildString(ctx, childOf(delimiter, 'Sconst'))));
	}
	options.push(...buildCopyOptions(ctx, childOf(node, 'copy_options')));
	const direction = findChild(node, 'copy_from');
	return createNode(node, 'copy', {
		relation: name === null ? null : createNode(name, 'objectName', { name: buildQualifiedName(ctx, name) }),
		query: query === null ? null : buildSelectStatement(ctx, query),
		columns: buildColumnList(ctx, findChild(node, 'opt_column_list')),
		isFrom: direction !== null && hasToken(direction, 'FROM'),
		file: buildCopyFile(ctx, childOf(node, 'copy_file_name')),
		isProgram: hasToken(childOf(node, 'opt_program'), 'PROGRAM'),
		options,
	});
}

/** `execute_param_clause` of EXECUTE. `name := value` is a parameter with a name. */
function executeParameters(ctx: BuildContext, node: CstNodes['execute_param_clause']): FunctionArgument[] {
	const list = findChild(node, 'execute_param_list');
	if (list === null) return [];
	return childrenOfKind(list, 'execute_param_expr').map((item) => {
		const name = findChild(item, 'param_name');
		const value = buildExpression(ctx, childOf(item, 'a_expr'));
		return name === null ? value : createNode(item, 'namedArgument', { name: wordOf(ctx, name), value });
	});
}

/** `EXECUTE name [(arguments)]`, also inside `CREATE TABLE ... AS EXECUTE`. */
export function buildExecute(ctx: BuildContext, node: CstNodes['ExecuteStmt']): Execute {
	const keyword = node.children.findIndex((child) => child.type === 'token' && child.kind === 'EXECUTE');
	const clause = childOf(node, 'execute_param_clause');
	const end = clause.children.length === 0 ? node.children[keyword + 1].end : clause.end;
	return createNodeAt(node, node.children[keyword].start, end, 'execute', {
		name: wordOf(ctx, childOf(node, 'name')),
		parameters: executeParameters(ctx, clause),
	});
}

/** `explain_option_list`. A keyword as a value is a string in lower case, and `ANALYSE` is `analyze`. */
function explainOptions(ctx: BuildContext, node: CstNodes['explain_option_list']): UtilityOption[] {
	return childrenOfKind(node, 'explain_option_elem').map((item) => {
		const nameNode = childOf(item, 'explain_option_name');
		const name = findChild(nameNode, 'analyze_keyword') !== null ? 'analyze' : wordOf(ctx, nameNode);
		const argument = childOf(item, 'explain_option_arg');
		const expression = findChild(argument, 'a_expr');
		const value = argument.children.length === 0
			? null
			: expression !== null
			? buildExpression(ctx, expression)
			: createNode(argument, 'stringLiteral', { value: sourceText(ctx, argument).toLowerCase() });
		return option(item, name, value);
	});
}

/** `ExplainStmt`. `EXPLAIN ANALYZE` is `EXPLAIN (ANALYZE)`, and `VERBOSE` is the option `verbose`. */
export function buildExplain(
	ctx: BuildContext,
	node: CstNodes['ExplainStmt'],
	statement: ExplainableStatement,
): Explain {
	const options: UtilityOption[] = [];
	const analyze = findChild(node, 'analyze_keyword');
	if (analyze !== null) options.push(option(analyze, 'analyze', null));
	const verbose = findChild(node, 'opt_verbose');
	if (verbose !== null && verbose.children.length > 0) options.push(option(verbose, 'verbose', null));
	if (hasToken(node, 'VERBOSE')) options.push(option(node.children[1], 'verbose', null));
	const list = findChild(node, 'explain_option_list');
	if (list !== null) options.push(...explainOptions(ctx, list));
	return createNode(node, 'explain', { statement, options });
}

/** `AttachStmt`. The path is a string, a call or an expression. */
export function buildAttach(ctx: BuildContext, node: CstNodes['AttachStmt']): Attach {
	const path = findChild(node, 'Sconst') ?? findChild(node, 'func_expr') ?? childOf(node, 'a_expr');
	const alias = childOf(node, 'opt_database_alias');
	return createNode(node, 'attach', {
		path: path.kind === 'Sconst'
			? buildString(ctx, path)
			: path.kind === 'func_expr'
			? buildFunctionCall(ctx, path)
			: buildExpression(ctx, path),
		alias: alias.children.length === 0 ? null : wordOf(ctx, childOf(alias, 'ColId')),
		hasOrReplace: hasToken(node, 'REPLACE'),
		hasIfNotExists: hasToken(node, 'EXISTS'),
		options: buildGenericOptions(ctx, childOf(node, 'opt_attach_options')),
	});
}

export function buildDetach(ctx: BuildContext, node: CstNodes['DetachStmt']): Detach {
	return createNode(node, 'detach', {
		name: wordOf(ctx, childOf(node, 'ColLabel')),
		hasIfExists: hasToken(node, 'EXISTS'),
	});
}

/** The source after FROM of LOAD and INSTALL: a word, a string or a dotted host name, whose text is the name. */
function sourceOf(ctx: BuildContext, node: CstNodes['LoadStmt' | 'ExtensionSource'], fromIndex: number): string | null {
	if (fromIndex < 0) return null;
	const element = node.children[fromIndex + 1];
	if (element.type === 'node' && element.kind === 'DottedName') return sourceText(ctx, element);
	return wordOf(ctx, element);
}

function fromIndexOf(node: CstNodes['LoadStmt' | 'ExtensionSource']): number {
	return node.children.findIndex((child) => child.type === 'token' && child.kind === 'FROM');
}

/** `LoadStmt`: LOAD, INSTALL and INSTALL AND LOAD. */
export function buildLoad(ctx: BuildContext, node: CstNodes['LoadStmt']): LoadExtension | InstallExtension {
	const name = wordOf(ctx, childOf(node, 'file_name'));
	const extensionSource = findChild(node, 'ExtensionSource');
	if (!hasToken(node, 'INSTALL')) {
		const alias = findChild(node, 'ColId');
		return createNode(node, 'loadExtension', {
			name,
			source: extensionSource === null ? null : sourceOf(ctx, extensionSource, fromIndexOf(extensionSource)),
			alias: alias === null ? null : wordOf(ctx, alias),
		});
	}
	const version = findChild(node, 'opt_ext_version');
	const source = extensionSource !== null
		? sourceOf(ctx, extensionSource, fromIndexOf(extensionSource))
		: sourceOf(ctx, node, fromIndexOf(node));
	return createNode(node, 'installExtension', {
		name,
		source,
		version: version === null || version.children.length === 0 ? null : wordOf(ctx, nodeAt(version, 1)),
		isForce: isFilledNode(findChild(node, 'opt_force')),
		isAndLoad: hasToken(node, 'AND'),
	});
}

function isFilledNode(node: CstNodes['opt_verbose' | 'opt_full' | 'opt_freeze' | 'opt_force'] | null): boolean {
	return node !== null && node.children.length > 0;
}

export function buildUpdateExtensions(ctx: BuildContext, node: CstNodes['UpdateExtensionsStmt']): UpdateExtensions {
	return createNode(node, 'updateExtensions', { names: buildColumnList(ctx, childOf(node, 'opt_column_list')) });
}

/** `CreateExtensionRepositoryStmt`. */
export function buildCreateExtensionRepository(
	ctx: BuildContext,
	node: CstNodes['CreateExtensionRepositoryStmt'],
	name: string,
): CreateExtensionRepository {
	const definition = childOf(node, 'ExtensionRepositoryDefinition');
	const prefix = findChild(
		childOf(definition, 'ExtensionRepositoryDefinition_optional_RepositoryPrefix'),
		'RepositoryPrefix',
	);
	const keys = prefix === null
		? null
		: findChild(childOf(prefix, 'RepositoryPrefix_optional_RepositoryKeys'), 'RepositoryKeys');
	return createNode(node, 'createExtensionRepository', {
		name,
		hasOrReplace: hasToken(node, 'REPLACE'),
		hasIfNotExists: hasToken(node, 'EXISTS'),
		prefix: prefix === null ? null : wordOf(ctx, childOf(prefix, 'Sconst')),
		keys: keys === null
			? []
			: childrenOfKind(childOf(keys, 'RepositoryKeys_Sconst_list'), 'Sconst').map((item) => wordOf(ctx, item)),
	});
}

/** `PragmaStmt`. */
export function buildPragma(ctx: BuildContext, node: CstNodes['PragmaStmt']): Pragma {
	const values = findChild(node, 'var_list');
	const call = findChild(node, 'func_arg_list');
	return createNode(node, 'pragma', {
		name: wordOf(ctx, childOf(node, 'ColId')),
		arguments: values !== null
			? childrenOfKind(values, 'var_value').map((item) => buildExpression(ctx, nodeAt(item, 0)))
			: call !== null
			? buildFunctionArguments(ctx, call)
			: [],
		isAssignment: values !== null,
	});
}

/** `CALL f(arguments)`. */
export function buildCall(ctx: BuildContext, node: CstNodes['CallStmt']): Call {
	const application = childOf(node, 'func_application');
	const name = childOf(application, 'func_name');
	return createNode(node, 'call', {
		function: createNode(application, 'functionCall', callOf(ctx, application, buildFunctionName(ctx, name), [])),
	});
}

function scopeOf(node: CstNodes['VariableSetStmt' | 'VariableResetStmt']): SettingScope | null {
	if (hasToken(node, 'LOCAL')) return 'local';
	if (hasToken(node, 'SESSION')) return 'session';
	if (hasToken(node, 'GLOBAL')) return 'global';
	if (hasToken(node, 'VARIABLE_P')) return 'variable';
	return null;
}

/** `zone_value` of `SET TIME ZONE`. A word, DEFAULT and LOCAL are strings. */
function zoneValue(ctx: BuildContext, node: CstNodes['zone_value']): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'Sconst':
			return buildString(ctx, nodeAt(matched, 0));
		case 'NumericOnly':
			return buildSignedNumber(ctx, nodeAt(matched, 0));
		case 'IDENT':
		case 'DEFAULT':
		case 'LOCAL':
			return wordValue(ctx, matched.children[0]);
		default: {
			const unit = intervalUnitOf(findChild(matched, 'opt_interval') ?? node);
			const value = buildString(ctx, childOf(matched, 'Sconst'));
			const precision = findChild(matched, 'Iconst');
			const interval = childOf(matched, 'ConstInterval');
			if (unit !== null) return createNode(node, 'interval', { value, unit });
			return createNode(node, 'cast', {
				expression: value,
				type: createNode(interval, 'typeName', {
					name: ['INTERVAL'],
					modifiers: precision === null ? [] : [buildSignedNumber(ctx, precision)],
				}),
				isTry: false,
			});
		}
	}
}

/** `VariableSetStmt`. `SET TIME ZONE x` sets `timezone`, and `SET SCHEMA x` sets `schema`. */
export function buildSet(ctx: BuildContext, node: CstNodes['VariableSetStmt']): SetVariable {
	const rest = childOf(node, 'set_rest');
	const scope = scopeOf(node);
	const generic = findChild(rest, 'generic_set');
	if (generic !== null) {
		return createNode(node, 'setVariable', {
			scope,
			name: buildDottedWords(ctx, childOf(generic, 'var_name')),
			values: childrenOfKind(childOf(generic, 'var_list'), 'var_value').map((item) =>
				buildExpression(ctx, nodeAt(item, 0))
			),
			isFromCurrent: false,
		});
	}
	const text = productionOf(ctx, rest);
	if (text === 'var_name FROM CURRENT_P') {
		return createNode(node, 'setVariable', {
			scope,
			name: buildDottedWords(ctx, childOf(rest, 'var_name')),
			values: [],
			isFromCurrent: true,
		});
	}
	if (text === 'SCHEMA Sconst') {
		return createNode(node, 'setVariable', {
			scope,
			name: 'schema',
			values: [buildString(ctx, childOf(rest, 'Sconst'))],
			isFromCurrent: false,
		});
	}
	return createNode(node, 'setVariable', {
		scope,
		name: 'timezone',
		values: [zoneValue(ctx, childOf(rest, 'zone_value'))],
		isFromCurrent: false,
	});
}

/** `VariableResetStmt`. `RESET ALL` has the name `all`. */
export function buildReset(ctx: BuildContext, node: CstNodes['VariableResetStmt']): ResetVariable {
	const rest = childOf(node, 'reset_rest');
	const generic = findChild(rest, 'generic_reset');
	const name = generic === null
		? (hasToken(rest, 'ZONE') ? 'timezone' : 'transaction_isolation')
		: findChild(generic, 'var_name') === null
		? 'all'
		: buildDottedWords(ctx, childOf(generic, 'var_name'));
	return createNode(node, 'resetVariable', { scope: scopeOf(node), name });
}

export function buildCheckpoint(ctx: BuildContext, node: CstNodes['CheckPointStmt']): Checkpoint {
	const database = childOf(node, 'opt_col_id');
	return createNode(node, 'checkpoint', {
		isForce: hasToken(node, 'FORCE'),
		database: database.children.length === 0 ? null : wordOf(ctx, database),
	});
}

/** The table and the columns of VACUUM and ANALYZE. */
function vacuumTarget(
	ctx: BuildContext,
	node: CstNodes['AnalyzeStmt' | 'VacuumStmt'],
): Pick<Vacuum, 'table' | 'columns'> {
	const name = findChild(node, 'qualified_name');
	const columns = findFilledChild(node, 'opt_name_list');
	return {
		table: name === null ? null : buildQualifiedName(ctx, name),
		columns: columns === null ? [] : buildNames(ctx, childOf(columns, 'name_list_opt_comma')),
	};
}

function wordOptions(node: CstNodes['AnalyzeStmt' | 'VacuumStmt']): string[] {
	const options: string[] = [];
	if (isFilledNode(findChild(node, 'opt_full'))) options.push('full');
	if (isFilledNode(findChild(node, 'opt_freeze'))) options.push('freeze');
	if (isFilledNode(findChild(node, 'opt_verbose'))) options.push('verbose');
	return options;
}

/** `AnalyzeStmt`. `ANALYSE` is ANALYZE. */
export function buildAnalyze(ctx: BuildContext, node: CstNodes['AnalyzeStmt']): Vacuum {
	return createNode(node, 'vacuum', { command: 'analyze', options: wordOptions(node), ...vacuumTarget(ctx, node) });
}

/** `VacuumStmt`. `VACUUM ... ANALYZE t` has the option `analyze` and the table of ANALYZE. */
export function buildVacuum(ctx: BuildContext, node: CstNodes['VacuumStmt']): Vacuum {
	const list = findChild(node, 'vacuum_option_list');
	const analyze = findChild(node, 'AnalyzeStmt');
	const options = list !== null
		? childrenOfKind(list, 'vacuum_option_elem').map((
			item,
		) => (findChild(item, 'analyze_keyword') !== null
			? 'analyze'
			: ctx.source.slice(item.start, item.end).toLowerCase())
		)
		: wordOptions(node);
	if (analyze !== null) {
		return createNode(node, 'vacuum', {
			command: 'vacuum',
			options: [...options, 'analyze', ...wordOptions(analyze).filter((item) => !options.includes(item))],
			...vacuumTarget(ctx, analyze),
		});
	}
	return createNode(node, 'vacuum', { command: 'vacuum', options, ...vacuumTarget(ctx, node) });
}

/** `TransactionStmt`. `ABORT` is ROLLBACK, `END` is COMMIT, and `WORK` and `TRANSACTION` add nothing. */
export function buildTransaction(
	ctx: BuildContext,
	node: CstNodes['TransactionStmt'],
): BeginTransaction | CommitTransaction | RollbackTransaction {
	if (hasToken(node, 'COMMIT', 'END_P')) return createNode(node, 'commitTransaction', {});
	if (hasToken(node, 'ROLLBACK', 'ABORT_P')) return createNode(node, 'rollbackTransaction', {});
	const type = childOf(node, 'opt_transaction_type');
	return createNode(node, 'beginTransaction', {
		isReadOnly: type.children.length === 0 ? null : hasToken(type, 'ONLY'),
	});
}

export function buildPrepareTypes(ctx: BuildContext, node: CstNodes['prep_type_clause']): Type[] {
	const list = findChild(node, 'type_list');
	return list === null ? [] : buildTypeList(ctx, list);
}

export function buildDeallocate(ctx: BuildContext, node: CstNodes['DeallocateStmt']): Deallocate {
	const name = findChild(node, 'name');
	return createNode(node, 'deallocate', { name: name === null ? null : wordOf(ctx, name) });
}

/** `ExportStmt`. */
export function buildExport(ctx: BuildContext, node: CstNodes['ExportStmt']): ExportDatabase {
	const database = findChild(node, 'ColId');
	return createNode(node, 'exportDatabase', {
		database: database === null ? null : wordOf(ctx, database),
		path: wordOf(ctx, childOf(node, 'Sconst')),
		options: buildCopyOptions(ctx, childOf(node, 'copy_options')),
	});
}

export function buildImport(ctx: BuildContext, node: CstNodes['ImportStmt']): ImportDatabase {
	return createNode(node, 'importDatabase', { path: wordOf(ctx, childOf(node, 'Sconst')) });
}

/** `COPY FROM DATABASE a TO b`. */
export function buildCopyDatabase(ctx: BuildContext, node: CstNodes['CopyStmt']): CopyDatabase {
	const names = childrenOfKind(node, 'ColId');
	const flag = childOf(node, 'copy_database_flag');
	return createNode(node, 'copyDatabase', {
		source: wordOf(ctx, names[0]),
		target: wordOf(ctx, names[1]),
		only: flag.children.length === 0 ? null : hasToken(flag, 'SCHEMA') ? 'schema' : 'data',
	});
}

/** `ExternalResourceType`: a string, a word, or a dotted name, whose text is the type. */
function resourceType(ctx: BuildContext, node: CstNodes['ExternalResourceType']): string {
	const dotted = findChild(node, 'DottedName');
	return dotted === null ? wordOf(ctx, node) : sourceText(ctx, dotted);
}

function databaseAlias(
	ctx: BuildContext,
	node: CstNodes['CreateExternalResourceStmt' | 'RegisterExternalResourceStmt'],
): string | null {
	const alias = childOf(node, 'opt_database_alias');
	return alias.children.length === 0 ? null : wordOf(ctx, childOf(alias, 'ColId'));
}

export function buildCreateExternalResource(
	ctx: BuildContext,
	node: CstNodes['CreateExternalResourceStmt'],
): CreateExternalResource {
	return createNode(node, 'createExternalResource', {
		resourceType: resourceType(ctx, childOf(node, 'ExternalResourceType')),
		alias: databaseAlias(ctx, node),
		options: buildGenericOptions(ctx, childOf(node, 'opt_attach_options')),
	});
}

export function buildRegisterExternalResource(
	ctx: BuildContext,
	node: CstNodes['RegisterExternalResourceStmt'],
): RegisterExternalResource {
	return createNode(node, 'registerExternalResource', {
		resourceType: resourceType(ctx, childOf(node, 'ExternalResourceType')),
		alias: databaseAlias(ctx, node),
		source: buildExpression(ctx, childOf(node, 'a_expr')),
	});
}

export function buildDestroyExternalResource(
	ctx: BuildContext,
	node: CstNodes['DestroyExternalResourceStmt'],
): DestroyExternalResource {
	return createNode(node, 'destroyExternalResource', { name: wordOf(ctx, childOf(node, 'ColId')) });
}

function externalResource(
	ctx: BuildContext,
	node: CstNodes['AttachToExternalResourceStmt' | 'ConnectStmt'],
): ExternalResource {
	const fresh = findChild(node, 'NewExternalResource');
	if (fresh !== null) {
		return createNode(fresh, 'externalResource', {
			isNew: true,
			name: resourceType(ctx, childOf(fresh, 'ExternalResourceType')),
		});
	}
	const named = childOf(node, 'NamedExternalResource');
	return createNode(named, 'externalResource', { isNew: false, name: wordOf(ctx, childOf(named, 'ColId')) });
}

/** The option lists of a statement in their order: the first ones create the resource, the second ones attach it. */
function optionLists(
	ctx: BuildContext,
	node: CstNodes['AttachToExternalResourceStmt' | 'ConnectStmt'],
): UtilityOption[][] {
	const elements: readonly CstElement[] = node.children;
	return elements.filter((child): child is CstNodes['opt_attach_options' | 'generic_opt_list'] =>
		child.type === 'node' && (child.kind === 'opt_attach_options' || child.kind === 'generic_opt_list')
	).map((child) => buildGenericOptions(ctx, child));
}

export function buildAttachExternalResource(
	ctx: BuildContext,
	node: CstNodes['AttachToExternalResourceStmt'],
): AttachExternalResource {
	const lists = optionLists(ctx, node);
	const isNew = findChild(node, 'NewExternalResource') !== null;
	return createNode(node, 'attachExternalResource', {
		resource: externalResource(ctx, node),
		alias: wordOf(ctx, childOf(node, 'ColId')),
		createOptions: isNew ? (lists[0] ?? []) : [],
		options: isNew ? (lists[1] ?? []) : (lists[0] ?? []),
	});
}

export function buildConnect(ctx: BuildContext, node: CstNodes['ConnectStmt']): Connect {
	const choice = findChild(node, 'ConnectStmt_optional_choice');
	if (choice !== null) {
		const target = choice.children[0];
		return createNode(node, 'connect', {
			resource: null,
			target: target === undefined
				? null
				: target.type === 'node' && target.kind === 'Sconst'
				? wordOf(ctx, target)
				: wordOf(ctx, target),
			createOptions: [],
			options: buildGenericOptions(ctx, findChild(choice, 'opt_attach_options')),
		});
	}
	const lists = optionLists(ctx, node);
	const isNew = findChild(node, 'NewExternalResource') !== null;
	return createNode(node, 'connect', {
		resource: externalResource(ctx, node),
		target: null,
		createOptions: isNew && lists.length > 1 ? lists[0] : [],
		options: lists.length > 1 ? lists[1] : (lists[0] ?? []),
	});
}

export function buildDisconnect(_ctx: BuildContext, node: CstNodes['DisconnectStmt']): Disconnect {
	return createNode(node, 'disconnect', {});
}
