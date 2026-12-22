import { findAll } from '../../../../shared/ast/walk.ts';
import type { FunctionArgument } from '../ast/types/expressions.ts';
import type { AstNode } from '../ast/types/nodes.ts';
import { analyze } from '../utils/names.ts';

/** The names that one SQL text uses. Each name is a path, such as `['public', 'users']`. */
export interface TextNames {
	/** The relations of FROM clauses and the type names. A CTE is no relation. */
	readonly relations: string[][];
	/** The column references, the fields of a row, the plain columns of an index and the columns of `JOIN ... USING`. */
	readonly columns: string[][];
	/** The texts of the string literals that name a sequence: the first argument of `nextval`, `currval` and `setval`, and a literal with a cast to `regclass`. Each text is in the list one time. */
	readonly sequences: string[];
}

const sequenceFunctions = new Set(['nextval', 'currval', 'setval']);

/** The names that a query, a view definition, an expression or a column of an index uses. */
export function namesIn(ast: AstNode): TextNames {
	const all = <K extends AstNode['kind']>(nodeKind: K) => findAll<AstNode, K>(ast, nodeKind);
	const literalOf = (node: FunctionArgument | undefined): string[] => {
		const literal = node?.kind === 'cast' ? node.expression : node;
		return literal?.kind === 'stringLiteral' ? [literal.value] : [];
	};
	return {
		relations: [
			...analyze(ast)
				.relations()
				.map((relation) => (relation.schema === null ? [relation.name] : [relation.schema, relation.name])),
			...all('typeName').map((type) => [...type.name]),
		],
		columns: [
			...all('columnReference').map((reference) => [...reference.name]),
			...all('fieldSelection').map((field) => [field.name]),
			...all('indexElement').flatMap((element) => (element.column === null ? [] : [[element.column]])),
			...all('join').flatMap((join) => join.using.map((name) => [name])),
		],
		// The literal of `nextval('seq'::regclass)` is both the argument of the function and a literal with a cast.
		sequences: [
			...new Set([
				...all('functionCall')
					.filter((call) => sequenceFunctions.has(call.name.at(-1) ?? ''))
					.flatMap((call) => literalOf(call.arguments[0])),
				...all('cast')
					.filter((cast) => cast.type.name.at(-1) === 'regclass')
					.flatMap((cast) => literalOf(cast)),
			]),
		],
	};
}
