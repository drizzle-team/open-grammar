import type { QualifiedName } from '../../../../shared/ast/node.ts';
import type { AstNode } from '../ast/types/nodes.ts';
import type { CommonTableExpression, SelectStatement } from '../ast/types/queries.ts';
import { nameRules } from '../names.ts';
import { systemType } from './catalog.ts';
import type { TypedRelation } from './schema.ts';
import type { CatalogType } from './type.ts';

/** A column of one FROM item. Each FROM item has its own objects, so the object is the identity of the column in the query. */
export interface Column {
	readonly name: string;
	/** Null when the type is not known. */
	readonly type: CatalogType | null;
	readonly source: Source;
	/** True when the column itself can hold NULL, without the joins around its FROM item. */
	readonly canHoldNull: boolean;
	/** True when a condition of the query proves that the column is not NULL. */
	isProven: boolean;
	/** For a column that JOIN ... USING merges: the column that gives its value. */
	readonly follows: Column | null;
	/** True when a star does not give the column. */
	readonly isHidden: boolean;
}

export interface Entry {
	readonly name: string;
	readonly column: Column;
}

/** A FROM item, the target of a write, or a row such as `excluded`. */
export interface Source {
	/** The name that qualifies a column, or null when no name can. */
	readonly name: string | null;
	readonly schema: string | null;
	readonly entries: Entry[];
	/** True when `entries` has all columns. */
	isComplete: boolean;
	/** True when an outer join can give a row of NULLs in place of the row of the item. */
	isNullable: boolean;
	/** The row type of a table. The row of another item is a `record`. */
	readonly rowType: CatalogType | null;
	/** True for a function that gives one value, so its name alone is the value and not a row. */
	readonly isScalar: boolean;
	readonly relation: TypedRelation | null;
}

/** A FROM item with what a name can reach. */
export interface Item {
	readonly source: Source;
	readonly isNameVisible: boolean;
	readonly areColumnsVisible: boolean;
}

/** A value of a query, or a column of its result. */
export interface OutputColumn {
	readonly name: string;
	readonly type: CatalogType | null;
	readonly isNullable: boolean;
	/** True for a column of SEARCH or CYCLE inside its recursive query, which a name can read and a star does not give. */
	readonly isHidden?: boolean;
}

/** A WITH query. Its columns are null while they are not known. */
export interface CommonTable {
	readonly definition: CommonTableExpression;
	columns: readonly OutputColumn[] | null;
	isComplete: boolean;
}

/** One query level. */
export class Level {
	readonly parent: Level | null;
	items: Item[] = [];
	/** The items that a subquery without LATERAL cannot see. */
	hidden: Item[] = [];
	/** The items of the statement that no name reaches at the place of the walk, such as the target of an UPDATE in FROM. */
	unreachable: Item[] = [];
	readonly commonTables = new Map<string, CommonTable>();
	/** The words of the clause that the walk is in when the clause allows no aggregate, or null. */
	clause: string | null = null;
	/** The aggregates of the level. */
	readonly aggregates = new Set<AstNode>();
	/** The keys of the expressions of GROUP BY. */
	readonly groupKeys = new Set<string>();
	readonly groupColumns = new Set<Column>();
	/** The columns that each grouping set has. Without grouping sets, all columns of GROUP BY. */
	readonly commonGroupColumns = new Set<Column>();
	/** False when GROUP BY has a number whose column is not known. */
	areGroupsKnown = true;
	/** True for a VALUES with one row in an INSERT, which can have set-returning functions. */
	isSingleRow = false;
	/** True when GROUP BY has ROLLUP, CUBE or GROUPING SETS, so a group can have NULL in place of a grouped value. */
	hasGroupingSets = false;
	isGrouped = false;
	/** The windows of the calls, which Postgres reads after the other clauses. */
	readonly windowReads: (() => void)[] = [];

	constructor(parent: Level | null) {
		this.parent = parent;
	}
}

export type FoundColumn =
	| { readonly kind: 'column'; readonly column: Column; readonly level: Level }
	| { readonly kind: 'row'; readonly source: Source; readonly level: Level }
	| { readonly kind: 'system'; readonly type: CatalogType; readonly source: Source; readonly level: Level }
	| { readonly kind: 'unknown' }
	| { readonly kind: 'ambiguousColumn' | 'ambiguousRelation' | 'missingColumn' | 'missingRelation' | 'hiddenRelation' };

const systemColumnTypes: Readonly<Record<string, string>> = {
	ctid: 'tid',
	xmin: 'xid',
	cmin: 'cid',
	xmax: 'xid',
	cmax: 'cid',
	tableoid: 'oid',
};

export function createSource(fields: Partial<Omit<Source, 'entries'>> & { readonly name: string | null }): Source {
	return {
		schema: null,
		isComplete: true,
		isNullable: false,
		rowType: null,
		isScalar: false,
		relation: null,
		...fields,
		// `fields` can be another source, whose entries stay its own.
		entries: [],
	};
}

export function addColumn(
	source: Source,
	name: string,
	type: CatalogType | null,
	canHoldNull: boolean,
	isHidden = false,
): Column {
	const column: Column = { name, type, source, canHoldNull, isProven: false, follows: null, isHidden };
	source.entries.push({ name, column });
	return column;
}

export function isColumnNullable(column: Column): boolean {
	if (column.follows !== null) return isColumnNullable(column.follows);
	return column.source.isNullable || (column.canHoldNull && !column.isProven);
}

/** The column that a chain of merged columns ends at. */
export function originOf(column: Column): Column {
	let current = column;
	while (current.follows !== null) current = current.follows;
	return current;
}

function systemColumnOf(source: Source, name: string): CatalogType | null {
	const typeName = Object.hasOwn(systemColumnTypes, name) ? systemColumnTypes[name] : undefined;
	return typeName !== undefined && source.relation !== null && source.relation.kind !== 'view'
		? systemType(typeName)
		: null;
}

/** Finds what a name with a qualifier or without one means, as `colNameToVar` and `refnameNamespaceItem` of Postgres. */
export function findColumn(name: QualifiedName, from: Level | null): FoundColumn {
	if (name.length === 1) {
		for (let level = from; level !== null; level = level.parent) {
			const visible = level.items.filter((item) => item.areColumnsVisible);
			const matches = visible.flatMap((item) => item.source.entries.filter((entry) => entry.name === name[0]));
			if (matches.length > 1) return { kind: 'ambiguousColumn' };
			if (visible.some((item) => !item.source.isComplete)) return { kind: 'unknown' };
			if (matches.length === 1) return { kind: 'column', column: matches[0].column, level };
			const systemColumns = visible.flatMap(({ source }) => {
				const type = systemColumnOf(source, name[0]);
				return type === null ? [] : [{ source, type }];
			});
			if (systemColumns.length > 1) return { kind: 'ambiguousColumn' };
			if (systemColumns.length === 1) return { kind: 'system', ...systemColumns[0], level };
		}
		const row = findSource([name[0]], from);
		if (row === 'ambiguous') return { kind: 'ambiguousRelation' };
		return row === null || row === 'hidden' ? { kind: 'missingColumn' } : { kind: 'row', ...row };
	}
	const found = findSource(name.slice(0, -1), from);
	if (found === null) return { kind: 'missingRelation' };
	if (found === 'hidden') return { kind: 'hiddenRelation' };
	if (found === 'ambiguous') return { kind: 'ambiguousRelation' };
	const { source, level } = found;
	const last = name[name.length - 1];
	const matches = source.entries.filter((entry) => entry.name === last);
	if (matches.length > 1) return { kind: 'ambiguousColumn' };
	if (matches.length === 1) return { kind: 'column', column: matches[0].column, level };
	const type = systemColumnOf(source, last);
	if (type !== null) return { kind: 'system', type, source, level };
	// `t.name` can call the function `name` with the row.
	return !source.isComplete || nameRules.rowFunctionNames.has(last) ? { kind: 'unknown' } : { kind: 'missingColumn' };
}

/** The FROM item that a qualifier means. `hidden` is an item that the query has and that the place cannot see. */
export function findSource(
	qualifier: QualifiedName,
	from: Level | null,
): { readonly source: Source; readonly level: Level } | 'ambiguous' | 'hidden' | null {
	const name = qualifier[qualifier.length - 1];
	const schema = qualifier.length > 1 ? qualifier[qualifier.length - 2] : null;
	const matches = (item: Item): boolean =>
		item.isNameVisible && item.source.name === name && (schema === null || item.source.schema === schema);
	// The name can also be the one of a table that has an alias.
	const isMeant = ({ source }: Item): boolean => source.name === name || source.relation?.name === name;
	let isHidden = false;
	for (let level = from; level !== null; level = level.parent) {
		const found = level.items.filter(matches);
		if (found.length > 1) return 'ambiguous';
		if (found.length === 1) return { source: found[0].source, level };
		if (schema === null && [...level.items, ...level.hidden, ...level.unreachable].some(isMeant)) isHidden = true;
	}
	return isHidden ? 'hidden' : null;
}

export function findCommonTable(name: QualifiedName, from: Level | null): CommonTable | null {
	if (name.length !== 1) return null;
	for (let level = from; level !== null; level = level.parent) {
		const found = level.commonTables.get(name[0]);
		if (found !== undefined) return found;
	}
	return null;
}

/** The first select of a query, which gives the names of its columns. */
export function firstSelectOf(query: SelectStatement): Exclude<SelectStatement, { kind: 'setOperation' }> {
	let current = query;
	while (current.kind === 'setOperation') current = current.left;
	return current;
}
