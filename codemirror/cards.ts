import type { EditorState } from '@codemirror/state';
import type { ScopeName, Suggestion, SuggestionRelation } from '../shared/completion/index.ts';
import type { SchemaNamespace, SchemaRelation } from '../shared/names/index.ts';
import { documentField } from './state.ts';

/** What the popup shows next to the selected entry. */
export interface SuggestionCard {
	readonly title: string;
	readonly rows: readonly CardRow[];
}

export interface CardRow {
	readonly label: string;
	readonly value: string;
	/** True when the value is a piece of SQL, so it can be highlighted. */
	readonly isSql?: boolean;
}

function row(label: string, value: string | false | undefined): CardRow[] {
	return value === false || value === undefined ? [] : [{ label, value }];
}

function nameOf({ relation, alias }: ScopeName): string {
	return alias !== undefined ? `${relation.name} (${alias})` : relation.name;
}

function find(schemas: readonly SchemaNamespace[], name: SuggestionRelation): SchemaRelation | undefined {
	return schemas.find((schema) => schema.name === name.schema)?.relations.find((relation) =>
		relation.name === name.name
	);
}

/** The card of a suggestion at an offset, or null when nothing more is known than the entry shows. */
export function cardOf(state: EditorState, suggestion: Suggestion, offset: number): SuggestionCard | null {
	const { dialect } = state.field(documentField);
	const document = state.field(documentField).current();
	const schemas = document.schema?.schemas ?? [];
	const { label } = suggestion;
	switch (suggestion.kind) {
		case 'join': {
			const key = suggestion.foreignKey;
			if (key === undefined) return null;
			const [from, references] = [key.from, key.references].map((end) => `${nameOf(end)}: ${end.columns.join(', ')}`);
			return { title: 'Join on a foreign key', rows: [...row('From', from), ...row('References', references)] };
		}
		case 'column': {
			if (suggestion.relation === undefined) {
				const alias = document.scopeAt(offset).selectAliases.find((item) => item.name === label);
				if (alias === undefined) return null;
				const value = document.source.slice(alias.expression.start, alias.expression.end).replace(/\s+/g, ' ');
				return { title: label, rows: [{ label: 'Expression', value, isSql: true }] };
			}
			const relation = find(schemas, suggestion.relation);
			const column = relation?.columns.find((item) => item.name === label);
			if (relation === undefined || column === undefined) return null;
			const key = relation.foreignKeys?.find((item) => item.columns.includes(label));
			return {
				title: label,
				rows: [
					...row('Table', relation.name),
					...row('Type', column.type),
					...row('Primary key', column.isPrimaryKey === true && 'yes'),
					...row('References', key && `${key.references.name}.${key.references.columns[key.columns.indexOf(label)]}`),
					...row(
						'Nullable',
						column.isPrimaryKey !== true && column.isNotNull !== undefined && (column.isNotNull ? 'no' : 'yes'),
					),
				],
			};
		}
		case 'relation':
		case 'alias': {
			const scope = suggestion.schema === undefined
				? document.scopeAt(offset).relations.find((item) => (item.alias ?? item.name) === label)
				: undefined;
			const name = scope?.name ?? label;
			const path = document.schema?.searchPath ?? dialect.defaultSearchPath(schemas.map((item) => item.name));
			const schema = suggestion.schema ?? scope?.schema
				?? path.find((item) => find(schemas, { name, schema: item }) !== undefined);
			const relation = find(schemas, { name, ...(schema !== undefined ? { schema } : {}) });
			if (relation === undefined) return null;
			return {
				title: label,
				rows: [
					...row('Alias of', scope?.alias !== undefined && relation.name),
					...row('Kind', relation.kind),
					...row('Schema', schema),
					...row('Columns', String(relation.columns.length)),
					...row('Related to', suggestion.relatedTo?.map(nameOf).join(', ')),
				],
			};
		}
		default:
			return null;
	}
}
