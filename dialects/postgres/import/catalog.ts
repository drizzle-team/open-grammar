import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareText, repositoryDir, writeAtomically } from '../../../generator/writer.ts';

/**
 * The import of the system catalog: the types, casts, operators and functions of the `.dat` files of the upstream snapshot,
 * as compact text for the type analysis in `src/types/`. `src/types/catalog.ts` reads the text.
 */

const catalogName = 'dialects/postgres/upstream/REL_19_0/catalog';
export const catalogFile = 'dialects/postgres/src/generated/catalog.ts';
export const catalogSources = [
	'pg_aggregate.dat',
	'pg_cast.dat',
	'pg_operator.dat',
	'pg_proc.dat',
	'pg_range.dat',
	'pg_type.dat',
] as const;

type Row = Readonly<Record<string, string>>;
export type CatalogTexts = Readonly<Record<(typeof catalogSources)[number], string>>;

/** The rows of a `.dat` file: a Perl list of hashes whose values are strings in single quotes. */
export function readRows(text: string): Row[] {
	const code = text.replace(/^#.*$/gm, '');
	return [...code.matchAll(/\{((?:[^{}']|'(?:[^'\\]|\\.)*')*)\}/g)].map(([, body]) =>
		Object.fromEntries(
			[...body.matchAll(/(\w+)\s*=>\s*'((?:[^'\\]|\\.)*)'/g)].map((
				[, key, value],
			) => [key, value.replace(/\\(.)/g, '$1')]),
		)
	);
}

/** The items of an array value such as `{a,"b,c"}`. */
function itemsOf(value: string | undefined): string[] {
	if (value === undefined || value === '{}') return [];
	return [...value.slice(1, -1).matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)|(?<=^|,)(?=,|$)/g)].map((match) =>
		match[1] ?? (match[2] ?? '').trim()
	);
}

function words(value: string | undefined): string[] {
	return value === undefined || value === '' ? [] : value.split(' ');
}

/** The types that no expression of a query can have, so a function with one of them cannot be called in a query. */
const uncallable = new Set(['internal', 'trigger', 'event_trigger']);

function uniqueRow(row: Row, field: string): string {
	const value = row[field];
	if (value === undefined) throw new Error(`A catalog row has no ${field}: ${JSON.stringify(row)}`);
	return value;
}

function typeLines(rows: readonly Row[]): string[] {
	const lines = rows.map((row) => {
		const name = uniqueRow(row, 'typname');
		return [
			name,
			uniqueRow(row, 'typcategory'),
			row.typispreferred === 't' ? 'p' : '-',
			row.typtype ?? 'b',
			row.array_type_oid === undefined ? '-' : 'a',
			row.typelem ?? '-',
			row.typsubscript === undefined ? '-' : row.typsubscript === 'array_subscript_handler' ? 'a' : 's',
		].join(' ');
	});
	return lines.sort(compareText);
}

/** `name TAB form;form` for each name, in the order of the names. */
function grouped(entries: readonly (readonly [name: string, form: string])[]): string[] {
	const forms = new Map<string, string[]>();
	for (const [name, form] of entries) {
		const list = forms.get(name);
		if (list === undefined) forms.set(name, [form]);
		else if (!list.includes(form)) list.push(form);
	}
	return [...forms].sort((left, right) => compareText(left[0], right[0])).map(([name, list]) =>
		`${name}\t${list.join(';')}`
	);
}

function operatorLines(rows: readonly Row[]): string[] {
	return grouped(
		rows.filter((row) => uniqueRow(row, 'oprresult') !== '0').map((row) => {
			const left = row.oprleft === undefined || row.oprleft === '0' ? '-' : row.oprleft;
			return [uniqueRow(row, 'oprname'), `${left} ${uniqueRow(row, 'oprright')} ${uniqueRow(row, 'oprresult')}`];
		}),
	);
}

/** `kind set variadic strict defaults result arguments [names [columns]]`. The first four are one word of four letters. */
function functionForm(row: Row, aggregateKinds: ReadonlyMap<string, string>): string {
	const parameters = words(row.proargtypes);
	const kind = row.prokind ?? 'f';
	const name = uniqueRow(row, 'proname');
	// pg_aggregate.dat gives the arguments only for a name with several forms.
	const aggregateKind = aggregateKinds.get(`${name}(${parameters.join(',')})`) ?? aggregateKinds.get(name) ?? 'a';
	const letters = [
		kind === 'a' ? aggregateKind : kind,
		row.proretset === 't' ? 's' : '-',
		row.provariadic === undefined ? '-' : 'v',
		row.proisstrict === 'f' ? '-' : 't',
	].join('');
	const names = itemsOf(row.proargnames);
	const modes = itemsOf(row.proargmodes);
	const isInput = (index: number): boolean => modes.length === 0 || 'ibv'.includes(modes[index]);
	const inputNames = names.filter((_, index) => isInput(index));
	const columns = itemsOf(row.proallargtypes).flatMap((type, index) =>
		'obt'.includes(modes[index]) ? [`${names[index] ?? ''}:${type}`] : []
	);
	const parts = [
		letters,
		String(itemsOf(row.proargdefaults).length),
		uniqueRow(row, 'prorettype'),
		parameters.join(',') || '-',
	];
	const hasNames = inputNames.some((name) => name !== '');
	if (hasNames || columns.length > 0) parts.push(hasNames ? inputNames.join(',') : '-');
	if (columns.length > 0) parts.push(columns.join(','));
	return parts.join(' ');
}

function functionLines(rows: readonly Row[], aggregates: readonly Row[]): string[] {
	const aggregateKinds = new Map(
		aggregates.filter((row) => row.aggkind !== undefined).map((row) => [uniqueRow(row, 'aggfnoid'), row.aggkind]),
	);
	return grouped(
		rows.filter((row) =>
			![uniqueRow(row, 'prorettype'), ...words(row.proargtypes)].some((type) => uncallable.has(type))
		).map((row) => [uniqueRow(row, 'proname'), functionForm(row, aggregateKinds)]),
	);
}

function constant(name: string, comment: string, lines: readonly string[]): string {
	const text = lines.join('\n').replaceAll('\\', '\\\\').replaceAll('`', '\\`').replaceAll('${', '\\${');
	return `/** ${comment} */\nexport const ${name} = \`${text}\`;\n`;
}

/** The text of the generated module. */
export function importCatalog(texts: CatalogTexts): string {
	const ranges = readRows(texts['pg_range.dat']).map((row) =>
		`${uniqueRow(row, 'rngtypid')} ${uniqueRow(row, 'rngsubtype')} ${uniqueRow(row, 'rngmultitypid')}`
	);
	const casts = readRows(texts['pg_cast.dat']).map((row) =>
		`${uniqueRow(row, 'castsource')} ${uniqueRow(row, 'casttarget')} ${uniqueRow(row, 'castcontext')} ${
			uniqueRow(row, 'castmethod')
		}`
	);
	return [
		`// This file is written by \`bun run catalog:import\` from ${catalogName}. Do not edit it.\n`,
		constant(
			'typeText',
			'`name category preferred kind array element subscript`: the category, the kind and the element are those of pg_type. The last letter is `a` for a type that is an array and `s` for another type with subscripts.',
			typeLines(readRows(texts['pg_type.dat'])),
		),
		constant('rangeText', '`range subtype multirange`.', ranges.sort(compareText)),
		constant('castText', '`source target context method`, with the letters of pg_cast.', casts.sort(compareText)),
		constant(
			'operatorText',
			'`name TAB left right result;...`. The left type of a prefix operator is `-`.',
			operatorLines(readRows(texts['pg_operator.dat'])),
		),
		constant(
			'functionText',
			'`name TAB letters defaults result arguments [names [columns]];...`. The letters are the kind, `s` for a set, `v` for variadic and `t` for strict.',
			functionLines(readRows(texts['pg_proc.dat']), readRows(texts['pg_aggregate.dat'])),
		),
	].join('\n');
}

export function readCatalogSources(): CatalogTexts {
	return Object.fromEntries(
		catalogSources.map((name) => [name, readFileSync(join(repositoryDir, catalogName, name), 'utf8')]),
	) as CatalogTexts;
}

if (import.meta.main) {
	const text = importCatalog(readCatalogSources());
	writeAtomically(join(repositoryDir, catalogFile), text);
	console.log(`Wrote ${catalogFile}, ${text.length} characters.`);
}
