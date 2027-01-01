import { type CallForm, type CastContext, type Catalog, systemType } from './catalog.ts';
import { baseOf, type CatalogType, isComposite } from './type.ts';

/**
 * The choice of the form that a call or an operator means, and the common type of several values: a port of
 * `parse_func.c`, `parse_oper.c` and `parse_coerce.c` of Postgres. The type `unknown` is a string literal, NULL or a
 * parameter whose type nothing has set yet.
 */

const unknownName = 'unknown';

export function isUnknown(type: CatalogType): boolean {
	return type.kind === 'pseudo' && type.name === unknownName;
}

/** The pseudo types that stand for the type of an argument, in the two families of Postgres. */
const polymorphicNames: ReadonlySet<string> = new Set(
	['element', 'array', 'nonarray', 'enum', 'range', 'multirange'].map((name) => `any${name}`),
);
const compatibleNames: ReadonlySet<string> = new Set(
	['', 'array', 'nonarray', 'range', 'multirange'].map((name) => `anycompatible${name}`),
);

export function isPolymorphic(type: CatalogType): boolean {
	return type.kind === 'pseudo' && (polymorphicNames.has(type.name) || compatibleNames.has(type.name));
}

/** The types that take the place of the polymorphic types of a form. */
interface Polymorphism {
	readonly parameters: readonly CatalogType[];
	readonly result: CatalogType;
}

/** What the arguments of one family say. `conflict` means that the form does not fit the arguments. */
type FamilyTypes = {
	readonly element: CatalogType | null;
	readonly array: CatalogType | null;
	readonly range: CatalogType | null;
	readonly multirange: CatalogType | null;
} | 'conflict';

/** The types of `anyelement` and its family: every argument gives the same element type. */
function strictFamily(actual: readonly CatalogType[], declared: readonly CatalogType[]): FamilyTypes {
	let element: CatalogType | null = null;
	let array: CatalogType | null = null;
	let range: CatalogType | null = null;
	let multirange: CatalogType | null = null;
	let isNonArray = false;
	let isEnum = false;
	for (let index = 0; index < declared.length; index++) {
		const { name } = declared[index];
		if (declared[index].kind !== 'pseudo' || !polymorphicNames.has(name)) continue;
		if (name === 'anynonarray') isNonArray = true;
		if (name === 'anyenum') isEnum = true;
		const type = actual[index];
		if (isUnknown(type)) continue;
		if (name === 'anyarray') {
			if (array !== null && array !== baseOf(type)) return 'conflict';
			array = baseOf(type);
		} else if (name === 'anyrange') {
			if (range !== null && range !== baseOf(type)) return 'conflict';
			range = baseOf(type);
		} else if (name === 'anymultirange') {
			if (multirange !== null && multirange !== baseOf(type)) return 'conflict';
			multirange = baseOf(type);
		} else {
			if (element !== null && element !== type) return 'conflict';
			element = type;
		}
	}
	if (array !== null) {
		if (array.element === null || (element !== null && element !== array.element)) return 'conflict';
		element = array.element;
	}
	if (multirange !== null) {
		if (multirange.kind !== 'multirange' || (range !== null && range.multirange !== multirange)) return 'conflict';
	}
	const bounds = range ?? multirange;
	if (bounds !== null) {
		if (range !== null && range.kind !== 'range') return 'conflict';
		if (bounds.subtype === null || (element !== null && element !== bounds.subtype)) return 'conflict';
		element = bounds.subtype;
	}
	if (element !== null && isNonArray && baseOf(element).kind === 'array') return 'conflict';
	if (element !== null && isEnum && baseOf(element).kind !== 'enum') return 'conflict';
	return {
		element,
		array: array ?? element?.array ?? null,
		range: range ?? multirange?.range ?? null,
		multirange: multirange ?? range?.multirange ?? null,
	};
}

/** The types of `anycompatible` and its family: the arguments have a common type. */
function compatibleFamily(
	catalog: Catalog,
	actual: readonly CatalogType[],
	declared: readonly CatalogType[],
): FamilyTypes {
	const elements: CatalogType[] = [];
	let range: CatalogType | null = null;
	let multirange: CatalogType | null = null;
	let isNonArray = false;
	let isUsed = false;
	for (let index = 0; index < declared.length; index++) {
		const { name } = declared[index];
		if (declared[index].kind !== 'pseudo' || !compatibleNames.has(name)) continue;
		isUsed = true;
		if (name === 'anycompatiblenonarray') isNonArray = true;
		const type = actual[index];
		if (isUnknown(type)) continue;
		const base = baseOf(type);
		if (name === 'anycompatiblearray') {
			if (base.element === null) return 'conflict';
			elements.push(base.element);
		} else if (name === 'anycompatiblerange') {
			if (base.kind !== 'range' || (range !== null && range !== base)) return 'conflict';
			range = base;
		} else if (name === 'anycompatiblemultirange') {
			if (base.kind !== 'multirange' || (multirange !== null && multirange !== base)) return 'conflict';
			multirange = base;
		} else {
			elements.push(type);
		}
	}
	const bounds = range ?? multirange;
	if (range !== null && multirange !== null && range.multirange !== multirange) return 'conflict';
	if (bounds !== null && bounds.subtype !== null) elements.push(bounds.subtype);
	if (!isUsed) return { element: null, array: null, range: null, multirange: null };
	// Arguments that are all unknown are text.
	const element = elements.length === 0 ? systemType('text') : commonTypeOf(catalog, elements);
	if (element === null || !elements.every((type) => canCoerceAll(catalog, [type], [element], 'i'))) return 'conflict';
	if (bounds !== null && bounds.subtype !== element) return 'conflict';
	if (isNonArray && baseOf(element).kind === 'array') return 'conflict';
	return {
		element,
		array: element.array,
		range: range ?? multirange?.range ?? null,
		multirange: multirange ?? range?.multirange ?? null,
	};
}

function hasFamily(declared: readonly CatalogType[], names: ReadonlySet<string>): boolean {
	return declared.some((type) => type.kind === 'pseudo' && names.has(type.name));
}

/** True when the arguments fit the polymorphic types of the form, as `check_generic_type_consistency` decides. */
function isConsistent(catalog: Catalog, actual: readonly CatalogType[], declared: readonly CatalogType[]): boolean {
	return (!hasFamily(declared, polymorphicNames) || strictFamily(actual, declared) !== 'conflict')
		&& (!hasFamily(declared, compatibleNames) || compatibleFamily(catalog, actual, declared) !== 'conflict');
}

/**
 * The form with real types in place of the polymorphic ones, or null when the arguments do not give them, for example
 * because all are unknown.
 */
export function withRealTypes(
	catalog: Catalog,
	actual: readonly CatalogType[],
	form: Polymorphism,
): Polymorphism | null {
	const { parameters, result } = form;
	// The result of `array_in` and the like is polymorphic without an argument that says what it is.
	if (!parameters.some(isPolymorphic)) return form;
	const strict = strictFamily(actual, parameters);
	const compatible = compatibleFamily(catalog, actual, parameters);
	if (strict === 'conflict' || compatible === 'conflict') return null;
	const real = (type: CatalogType): CatalogType | null => {
		if (!isPolymorphic(type)) return type;
		const isCompatible = compatibleNames.has(type.name);
		const family = isCompatible ? compatible : strict;
		switch (type.name.slice(isCompatible ? 'anycompatible'.length : 'any'.length)) {
			case 'array':
				return family.array;
			case 'range':
				return family.range;
			case 'multirange':
				return family.multirange;
			default:
				return family.element;
		}
	};
	const realParameters = parameters.map(real);
	const realResult = real(result);
	if (realResult === null || realParameters.includes(null)) return null;
	return { parameters: realParameters as CatalogType[], result: realResult };
}

/** A port of `can_coerce_type`: true when every type of `actual` converts to the type of `declared` at its place. */
export function canCoerceAll(
	catalog: Catalog,
	actual: readonly CatalogType[],
	declared: readonly CatalogType[],
	context: CastContext,
): boolean {
	for (let index = 0; index < actual.length; index++) {
		const source = actual[index];
		const target = declared[index];
		if (source === target || isUnknown(source)) continue;
		if (target.kind === 'pseudo' && (target.name === 'any' || isPolymorphic(target))) continue;
		if (source.kind !== 'pseudo' && target.kind !== 'pseudo' && catalog.canCast(source, target, context)) continue;
		if (target.name === 'record' && target.kind === 'pseudo' && isComposite(source)) continue;
		if (source.name === 'record' && source.kind === 'pseudo' && isComposite(target)) continue;
		if (target.name === '_record' && source.element !== null && isComposite(source.element)) continue;
		// A value of any type can be written as text.
		if (context !== 'i' && target.kind !== 'pseudo' && target.category === 'S' && source.name === 'record') continue;
		return false;
	}
	return isConsistent(catalog, actual, declared);
}

/** A form with one entry for each written argument. */
interface Candidate {
	readonly form: CallForm;
	readonly parameters: readonly CatalogType[];
	/** For a call with names: the index of the written argument at each place of the form. */
	readonly order: readonly number[] | null;
}

/** A port of `func_select_candidate`: the best of several forms that fit, or null when none is better than the others. */
function selectCandidate(
	catalog: Catalog,
	actual: readonly CatalogType[],
	fitting: readonly Candidate[],
): Candidate | null {
	const bases = actual.map((type) => (isUnknown(type) ? type : baseOf(type)));
	const known = bases.map((type) => !isUnknown(type));
	let candidates = fitting;
	const keepBest = (matches: (type: CatalogType, index: number) => boolean): void => {
		const scores = candidates.map(({ parameters }) =>
			parameters.filter((type, index) => known[index] && matches(type, index)).length
		);
		const best = Math.max(...scores);
		candidates = candidates.filter((_, index) => scores[index] === best);
	};
	keepBest((type, index) => type === bases[index]);
	if (candidates.length === 1) return candidates[0];
	keepBest((type, index) => type === bases[index] || (type.isPreferred && type.category === bases[index].category));
	if (candidates.length === 1) return candidates[0];
	if (known.every(Boolean)) return null;

	// The unknown arguments take the category that all candidates agree on, or the category of the strings.
	const slots: ({ readonly category: string; readonly hasPreferred: boolean } | null)[] = [];
	let isResolved = true;
	for (let index = 0; index < actual.length && isResolved; index++) {
		if (known[index]) {
			slots.push(null);
			continue;
		}
		const types = candidates.map(({ parameters }) => parameters[index]);
		const categories = new Set(types.map((type) => type.category));
		const category = categories.size === 1 ? types[0].category : categories.has('S') ? 'S' : null;
		if (category === null) isResolved = false;
		else {
			slots.push({
				category,
				hasPreferred: types.some((type) => type.category === category && type.isPreferred),
			});
		}
	}
	if (isResolved) {
		const kept = candidates.filter(({ parameters }) =>
			slots.every((slot, index) =>
				slot === null
				|| (parameters[index].category === slot.category && (!slot.hasPreferred || parameters[index].isPreferred))
			)
		);
		if (kept.length > 0) candidates = kept;
		if (candidates.length === 1) return candidates[0];
	}
	// The unknown arguments have the type of the others, when these have one type.
	const types = new Set(bases.filter((_, index) => known[index]));
	if (types.size === 1) {
		const [type] = types;
		const kept = candidates.filter(({ parameters }) => canCoerceAll(catalog, actual.map(() => type), parameters, 'i'));
		if (kept.length === 1) return kept[0];
	}
	return null;
}

/** The meaning of a call: the form, the types that its written arguments convert to, and the type of the result. */
export interface ResolvedCall {
	readonly form: CallForm;
	readonly parameters: readonly CatalogType[];
	readonly result: CatalogType;
}

/** `undetermined` means that the form is found, but the arguments do not give its polymorphic types. */
export type CallFailure = 'missing' | 'ambiguous' | 'undetermined';

function resolved(catalog: Catalog, actual: readonly CatalogType[], candidate: Candidate): ResolvedCall | CallFailure {
	const real = withRealTypes(catalog, actual, { parameters: candidate.parameters, result: candidate.form.result });
	return real === null ? 'undetermined' : { form: candidate.form, ...real };
}

function isSameList(left: readonly CatalogType[], right: readonly CatalogType[]): boolean {
	return left.every((type, index) => type === right[index]);
}

function select(
	catalog: Catalog,
	actual: readonly CatalogType[],
	candidates: readonly Candidate[],
): ResolvedCall | CallFailure {
	const fitting = candidates.filter(({ parameters }) => canCoerceAll(catalog, actual, parameters, 'i'));
	if (fitting.length === 0) return 'missing';
	const chosen = fitting.length === 1 ? fitting[0] : selectCandidate(catalog, actual, fitting);
	return chosen === null ? 'ambiguous' : resolved(catalog, actual, chosen);
}

/** The operator for one operand of a prefix operator or two operands of an infix operator, a port of `oper` and `left_oper`. */
export function resolveOperator(
	catalog: Catalog,
	forms: readonly CallForm[],
	actual: readonly CatalogType[],
): ResolvedCall | CallFailure {
	const candidates = forms.filter((form) => form.parameters.length === actual.length).map((form): Candidate => ({
		form,
		parameters: form.parameters,
		order: null,
	}));
	const exact = (types: readonly CatalogType[]): Candidate | undefined =>
		candidates.find((candidate) => isSameList(types, candidate.parameters));
	let found = exact(actual);
	if (found === undefined && actual.length === 2 && isUnknown(actual[0]) !== isUnknown(actual[1])) {
		// An unknown operand has the type of the other one, when there is such an operator.
		const other = isUnknown(actual[0]) ? actual[1] : actual[0];
		found = exact([other, other]) ?? exact([baseOf(other), baseOf(other)]);
	}
	return found === undefined ? select(catalog, actual, candidates) : resolved(catalog, actual, found);
}

/** The element type that each argument of a variadic call takes. */
function variadicElementOf(type: CatalogType): CatalogType | null {
	if (type.name === 'any') return type;
	if (type.name === 'anyarray') return systemType('anyelement');
	if (type.name === 'anycompatiblearray') return systemType('anycompatible');
	return type.element;
}

function candidatesOf(
	forms: readonly CallForm[],
	count: number,
	names: readonly (string | null)[],
	hasVariadicArgument: boolean,
): Candidate[] {
	const firstNamed = names.findIndex((name) => name !== null);
	const candidates: Candidate[] = [];
	for (const form of forms) {
		const size = form.parameters.length;
		if (firstNamed >= 0) {
			if (form.isVariadic && !hasVariadicArgument) continue;
			if (count > size || form.names.length === 0) continue;
			const order: number[] = names.slice(0, firstNamed).map((_, index) => index);
			let isFitting = true;
			for (let index = firstNamed; index < count; index++) {
				const place = form.names.indexOf(names[index] as string);
				if (place < 0 || order[place] !== undefined) isFitting = false;
				else order[place] = index;
			}
			for (let place = 0; place < size - form.defaultCount; place++) {
				if (order[place] === undefined) isFitting = false;
			}
			if (!isFitting) continue;
			const parameters: CatalogType[] = [];
			for (let place = 0; place < size; place++) {
				if (order[place] !== undefined) parameters[order[place]] = form.parameters[place];
			}
			candidates.push({ form, parameters, order });
			continue;
		}
		if (form.isVariadic && !hasVariadicArgument && count >= size) {
			const last = variadicElementOf(form.parameters[size - 1]);
			if (last === null) continue;
			const parameters = form.parameters.slice(0, -1);
			while (parameters.length < count) parameters.push(last);
			candidates.push({ form, parameters, order: null });
			continue;
		}
		if (count > size || count < size - form.defaultCount) continue;
		candidates.push({ form, parameters: form.parameters.slice(0, count), order: null });
	}
	// Of two forms with the same types for the call, the one without VARIADIC and with fewer defaults counts.
	return candidates.filter((candidate, index) =>
		!candidates.some((other, otherIndex) =>
			index !== otherIndex && isSameList(other.parameters, candidate.parameters)
			&& ((candidate.form.isVariadic && !other.form.isVariadic)
				|| (candidate.form.isVariadic === other.form.isVariadic
					&& candidate.form.parameters.length > other.form.parameters.length))
		)
	);
}

/** The function for the types and the names of the arguments, a port of `func_get_detail` without its casts. */
export function resolveFunction(
	catalog: Catalog,
	forms: readonly CallForm[],
	actual: readonly CatalogType[],
	names: readonly (string | null)[],
	hasVariadicArgument: boolean,
): ResolvedCall | CallFailure {
	const candidates = candidatesOf(forms, actual.length, names, hasVariadicArgument);
	const exact = candidates.find((candidate) => isSameList(actual, candidate.parameters));
	return exact === undefined ? select(catalog, actual, candidates) : resolved(catalog, actual, exact);
}

/**
 * The common type of several types, a port of `select_common_type`, or null when they have none. The order of the types
 * counts: the first one wins where two convert to each other. Types that are all unknown give text.
 */
export function commonTypeOf(catalog: Catalog, types: readonly CatalogType[]): CatalogType | null {
	const [first] = types;
	if (!isUnknown(first) && types.every((type) => type === first)) return first;
	let result = isUnknown(first) ? first : baseOf(first);
	for (const type of types.slice(1)) {
		if (isUnknown(type)) continue;
		const next = baseOf(type);
		if (next === result) continue;
		if (isUnknown(result)) {
			result = next;
			continue;
		}
		if (next.category !== result.category) return null;
		if (
			!result.isPreferred && canCoerceAll(catalog, [result], [next], 'i')
			&& !canCoerceAll(catalog, [next], [result], 'i')
		) result = next;
	}
	return isUnknown(result) ? systemType('text') : result;
}
