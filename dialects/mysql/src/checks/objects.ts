import { firstToken, tokensOf } from '../../../../shared/ast/cst.ts';
import type { CheckError } from '../../../../shared/parser/dialect.ts';
import type { CstElement, CstNode, CstToken } from '../../../../shared/parser/types.ts';
import { nodePartsOf, partsOf } from '../ast/cst.ts';
import { checkError, isToken, stringValue, syntaxError } from './helpers.ts';
import {
	alterDatabaseOptions,
	alterLogfileGroupOptions,
	alterTablespaceOptions,
	checkNoCommas,
	checkOptions,
	checkValue,
	createDatabaseOptions,
	createLogfileGroupOptions,
	createTablespaceOptions,
	engineValue,
	firstOf,
	itemsOf,
	optionKey,
	optionsOf,
	undoTablespaceOptions,
} from './options.ts';

// DROP.

interface DropKind {
	readonly hasList: boolean;
	readonly hasIfExists: boolean;
	readonly isQualified: boolean;
	readonly options: readonly string[];
}

/** What each DROP takes, from the answers of the servers. */
const dropKinds: Readonly<Record<string, DropKind>> = {
	TABLE: { hasList: true, hasIfExists: true, isQualified: true, options: ['RESTRICT', 'CASCADE'] },
	VIEW: { hasList: true, hasIfExists: true, isQualified: true, options: ['RESTRICT', 'CASCADE'] },
	DATABASE: { hasList: false, hasIfExists: true, isQualified: false, options: [] },
	TABLESPACE: { hasList: false, hasIfExists: false, isQualified: false, options: ['ENGINE', 'STORAGE ENGINE', 'WAIT'] },
	'UNDO TABLESPACE': { hasList: false, hasIfExists: false, isQualified: false, options: ['ENGINE', 'STORAGE ENGINE'] },
	'LOGFILE GROUP': {
		hasList: false,
		hasIfExists: false,
		isQualified: false,
		options: ['ENGINE', 'STORAGE ENGINE', 'WAIT'],
	},
	'RESOURCE GROUP': { hasList: false, hasIfExists: false, isQualified: false, options: ['FORCE'] },
};

export function checkDropObject(node: CstNode, source: string): CheckError | undefined {
	const kindWords = tokensOf(nodePartsOf(node, 'drop_object_kind')[0]).map((token) => token.kind)
		.filter((word) => word !== 'TEMPORARY')
		.map((word) => (word === 'TABLES' ? 'TABLE' : word === 'SCHEMA' ? 'DATABASE' : word));
	const key = kindWords.join(' ');
	const kind = dropKinds[key];
	const ifExists = nodePartsOf(node, 'if_exists_clause')[0];
	if (ifExists !== undefined && !kind.hasIfExists) return syntaxError(ifExists, source);
	const names = nodePartsOf(node, 'qualified_name');
	if (!kind.isQualified) {
		for (const name of names) if (name.children.length > 1) return syntaxError(name.children[1], source);
	}
	if (!kind.hasList && names.length > 1) return syntaxError(tokenAfter(node, names[0]), source);
	const optionList = nodePartsOf(node, 'drop_option_list')[0];
	if (optionList === undefined) return undefined;
	const seen = new Set<string>();
	for (const option of itemsOf(optionList)) {
		const word = option.type === 'node' ? optionKey(option) : option.kind;
		const group = word === 'RESTRICT' || word === 'CASCADE' ? 'BEHAVIOR' : word;
		if (!kind.options.includes(word) || seen.has(group)) return syntaxError(option, source);
		seen.add(group);
		if (option.type === 'node') {
			const error = checkValue(option, engineValue, source);
			if (error !== undefined) return error;
		}
	}
	return undefined;
}

export function tokenAfter(node: CstNode, element: CstElement): CstToken {
	return tokensOf(node).find((token) => token.start >= element.end)!;
}

// Databases and tablespaces.

export function checkCreateDatabase(node: CstNode, source: string): CheckError | undefined {
	return firstOf([
		checkNoCommas(nodePartsOf(node, 'definition_option_list'), source),
		checkOptions(optionsOf(node, () => false), createDatabaseOptions, source),
	]);
}

export function checkAlterDatabase(node: CstNode, source: string): CheckError | undefined {
	const comma = partsOf(node).find((part) => isToken(part, ','));
	if (comma !== undefined) return syntaxError(comma, source);
	return firstOf([
		checkNoCommas(nodePartsOf(node, 'definition_option_list'), source),
		checkOptions(optionsOf(node, () => false), alterDatabaseOptions, source),
	]);
}

export function checkCreateTablespace(node: CstNode, source: string): CheckError | undefined {
	const isUndo = tokensOf(node)[1].kind === 'UNDO';
	return checkOptions(optionsOf(node, () => false), isUndo ? undoTablespaceOptions : createTablespaceOptions, source);
}

export function checkAlterTablespace(node: CstNode, source: string): CheckError | undefined {
	const isUndo = tokensOf(node)[1].kind === 'UNDO';
	return checkOptions(optionsOf(node, () => false), isUndo ? undoTablespaceOptions : alterTablespaceOptions, source);
}

export function checkLogfileGroup(node: CstNode, source: string): CheckError | undefined {
	const isCreate = tokensOf(node)[0].kind === 'CREATE';
	return checkOptions(
		optionsOf(node, () => false),
		isCreate ? createLogfileGroupOptions : alterLogfileGroupOptions,
		source,
	);
}

// Servers and spatial reference systems.

/** PORT takes a number, and the other options take a string. */
export function checkServerOptions(node: CstNode, source: string): CheckError | undefined {
	const tokens = tokensOf(node);
	for (const [index, token] of tokens.entries()) {
		if (!['HOST', 'DATABASE', 'USER', 'PASSWORD', 'SOCKET', 'OWNER', 'PORT'].includes(token.kind)) continue;
		const value = tokens[index + 1];
		if ((token.kind === 'PORT') !== (value.kind !== 'STRING_LITERAL')) return syntaxError(value, source);
	}
	return undefined;
}

const sridLimit = 4294967295;

function numberValue(token: CstToken, source: string): number {
	const text = source.slice(token.start, token.end);
	if (token.kind !== 'HEX_NUMBER') return Number(text);
	const digits = text.startsWith('0') ? text.slice(2) : text.slice(2, -1);
	return digits === '' ? 0 : Number.parseInt(digits, 16);
}

export function checkSrid(node: CstNode, statement: string, source: string): CheckError | undefined {
	const srid = firstToken(nodePartsOf(node, 'srid_value')[0])!;
	const value = numberValue(srid, source);
	if (value > sridLimit) return checkError(1690, `SRID value is out of range in '${statement}'`, srid);
	if (value === 0) return checkError(3714, 'SRID 0 is not modifiable.', srid);
	return undefined;
}

export function checkCreateSpatialReferenceSystem(node: CstNode, source: string): CheckError | undefined {
	const tokens = tokensOf(node);
	const isReplace = tokens[1].kind === 'OR';
	const ifNotExists = nodePartsOf(node, 'if_not_exists_clause')[0];
	if (isReplace && ifNotExists !== undefined) return syntaxError(ifNotExists, source);
	const statement = isReplace ? 'CREATE OR REPLACE SPATIAL REFERENCE SYSTEM' : 'CREATE SPATIAL REFERENCE SYSTEM';
	const sridError = checkSrid(node, statement, source);
	if (sridError !== undefined) return sridError;
	const seen = new Set<string>();
	const start = tokens.indexOf(firstToken(nodePartsOf(node, 'srid_value')[0])!) + 1;
	for (let index = start; index < tokens.length; index++) {
		const word = tokens[index];
		if (!['NAME', 'DEFINITION', 'ORGANIZATION', 'DESCRIPTION'].includes(word.kind)) continue;
		if (seen.has(word.kind)) return checkError(3709, `Multiple definitions of attribute ${word.kind}.`, word);
		seen.add(word.kind);
		if (word.kind === 'NAME') {
			const name = stringValue(tokens[index + 1], source);
			if (name === '' || name.trim() !== name) {
				return checkError(
					3710,
					"The spatial reference system name can't be an empty string or start or end with whitespace.",
					tokens[index + 1],
				);
			}
		}
		if (word.kind === 'ORGANIZATION') {
			const identifier = tokens[index + 4];
			if (numberValue(identifier, source) > sridLimit) {
				return checkError(1690, `IDENTIFIED BY value is out of range in '${statement}'`, identifier);
			}
		}
	}
	for (const required of ['NAME', 'DEFINITION']) {
		if (!seen.has(required)) return checkError(3708, `Missing mandatory attribute ${required}.`, node);
	}
	return undefined;
}

/** The checks of the nodes of data definition, which report both syntax errors and errors of the server. */
/** A check of a node that also runs in the walk over a finished statement, where no parser stack exists. */
