import { AstBuildError } from './errors.ts';

/** A clause of a definition, such as `NOT NULL` of a column. */
interface Clause {
	readonly kind: string;
}

type ClauseOfKind<C extends Clause, Kind extends C['kind']> = Extract<C, { readonly kind: Kind }>;

/** The error for a clause that the statement has twice although the server allows it once. */
export function repeatedClause(words: string): AstBuildError {
	return new AstBuildError(`The statement repeats ${words}, which the server rejects, so it has no AST.`);
}

/** The clauses of the kind in the written order, for a clause that can come several times. */
export function clausesOfKind<C extends Clause, Kind extends C['kind']>(
	clauses: readonly C[],
	kind: Kind,
): ClauseOfKind<C, Kind>[] {
	return clauses.filter((clause): clause is ClauseOfKind<C, Kind> => clause.kind === kind);
}

/** The clause of the kind, or null. Throws `AstBuildError` for a second one. `words` are the words of the clause in the error. */
export function singleClause<C extends Clause, Kind extends C['kind']>(
	clauses: readonly C[],
	kind: Kind,
	words: string,
): ClauseOfKind<C, Kind> | null {
	const found = clausesOfKind(clauses, kind);
	if (found.length > 1) throw repeatedClause(words);
	return found[0] ?? null;
}

/** The content of a clause without its name and its offsets. */
function contentOf(clause: Clause): string {
	return JSON.stringify(
		{ ...clause, name: null },
		(key, value: unknown) => (key === 'start' || key === 'end' ? undefined : value),
	);
}

/**
 * The first clause of the kind, or null, for a clause that the server accepts several times although only one counts. If the
 * first clause has no name, an equal clause with a name takes its place.
 */
export function firstClause<C extends Clause, Kind extends C['kind']>(
	clauses: readonly C[],
	kind: Kind,
): ClauseOfKind<C, Kind> | null {
	const found = clausesOfKind(clauses, kind);
	if (found.length < 2) return found[0] ?? null;
	const [first] = found;
	const isNamed = (clause: Clause): boolean => 'name' in clause && clause.name !== null;
	return isNamed(first)
		? first
		: (found.find((clause) => isNamed(clause) && contentOf(clause) === contentOf(first)) ?? first);
}

/** `firstClause` from the end, for a clause that the server accepts several times although only the last one counts. */
export function lastClause<C extends Clause, Kind extends C['kind']>(
	clauses: readonly C[],
	kind: Kind,
): ClauseOfKind<C, Kind> | null {
	return firstClause([...clauses].reverse(), kind);
}

/** Sets a field that a clause gives. Throws `AstBuildError` if the field has a value, because then the statement repeats the clause. */
export function setOnce<Fields extends object, Name extends keyof Fields>(
	fields: Fields,
	name: Name,
	value: Fields[Name],
	words: string,
): void {
	if (fields[name] !== null) throw repeatedClause(words);
	fields[name] = value;
}
