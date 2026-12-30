import type { CheckError } from '../../../../shared/parser/dialect.ts';
import type { CstNode } from '../../../../shared/parser/types.ts';
import { alternativeOf, childrenOfKind, hasTokens, isNode, nodeAt } from '../ast/cst.ts';
import {
	type AlternativeCheck,
	always,
	type CheckedProduction,
	checkError,
	child,
	featureNotSupported,
	helpers,
	none,
	syntaxError,
} from './helpers.ts';

// The grammar checks of the constraints of a table, which the query dialect reaches through the clause of one constraint.

export const attributeNotDeferrable = 0x01;
export const attributeDeferrable = 0x02;
export const attributeInitiallyImmediate = 0x04;
export const attributeInitiallyDeferred = 0x08;
export const attributeNotValid = 0x10;
export const attributeNoInherit = 0x20;
export const attributeNotEnforced = 0x40;
export const attributeEnforced = 0x80;

/** The attribute bits of one ConstraintAttributeElem. Its alternatives are in the order of the bits. */
function attributeBit(alternatives: Int16Array, element: CstNode): number {
	return 1 << alternativeOf(alternatives, element);
}

export function attributeBits(alternatives: Int16Array, spec: CstNode): number {
	let bits = 0;
	for (const element of spec.children) {
		if (isNode(element)) bits |= attributeBit(alternatives, element);
	}
	return bits;
}

export interface AttributeSupport {
	readonly isDeferrableAllowed: boolean;
	readonly isInitiallyDeferredAllowed: boolean;
	readonly isEnforcedAllowed: boolean;
	readonly isNotValidAllowed: boolean;
	readonly isNoInheritAllowed: boolean;
}

/** processCASbits: an error for an attribute that the constraint type does not take. */
function checkAttributes(
	alternatives: Int16Array,
	node: CstNode,
	specIndex: number,
	constraintType: string,
	support: AttributeSupport,
): CheckError | undefined {
	const spec = child(node, specIndex);
	if (!isNode(spec)) return undefined;
	const bits = attributeBits(alternatives, spec);
	const fail = (marking: string): CheckError =>
		checkError(node, spec, `${constraintType} constraints cannot be marked ${marking}`, featureNotSupported);
	if (bits & (attributeDeferrable | attributeInitiallyDeferred) && !support.isDeferrableAllowed) {
		return fail('DEFERRABLE');
	}
	if (bits & attributeInitiallyDeferred && !support.isInitiallyDeferredAllowed) return fail('DEFERRABLE');
	if (bits & attributeNotValid && !support.isNotValidAllowed) return fail('NOT VALID');
	if (bits & attributeNoInherit && !support.isNoInheritAllowed) return fail('NO INHERIT');
	if (bits & attributeNotEnforced && !support.isEnforcedAllowed) return fail('NOT ENFORCED');
	if (bits & attributeEnforced && !support.isEnforcedAllowed) return fail('ENFORCED');
	return undefined;
}

export function support(
	deferrable: boolean,
	initiallyDeferred: boolean,
	enforced: boolean,
	notValid: boolean,
	noInherit: boolean,
): AttributeSupport {
	return {
		isDeferrableAllowed: deferrable,
		isInitiallyDeferredAllowed: initiallyDeferred,
		isEnforcedAllowed: enforced,
		isNotValidAllowed: notValid,
		isNoInheritAllowed: noInherit,
	};
}

const checkConstraintSupport = support(false, false, true, true, true);
const notNullSupport = support(false, false, false, true, true);
const indexConstraintSupport = support(true, true, false, false, false);
const foreignKeySupport = support(true, true, true, true, false);

function checkConstraintAttributeSpec(
	_source: string,
	node: CstNode,
	alternatives: Int16Array,
): CheckError | undefined {
	const elements = childrenOfKind(node, 'ConstraintAttributeElem');
	const last = elements[elements.length - 1];
	const bits = attributeBits(alternatives, node);
	if (
		(bits & (attributeNotDeferrable | attributeInitiallyDeferred))
			=== (attributeNotDeferrable | attributeInitiallyDeferred)
	) {
		return checkError(node, last, 'constraint declared INITIALLY DEFERRED must be DEFERRABLE', syntaxError);
	}
	if (
		(bits & (attributeNotDeferrable | attributeDeferrable)) === (attributeNotDeferrable | attributeDeferrable)
		|| (bits & (attributeInitiallyImmediate | attributeInitiallyDeferred))
			=== (attributeInitiallyImmediate | attributeInitiallyDeferred)
		|| (bits & (attributeNotEnforced | attributeEnforced)) === (attributeNotEnforced | attributeEnforced)
	) {
		return checkError(node, last, 'conflicting constraint properties', syntaxError);
	}
	return undefined;
}

export function attributes(index: number, constraintType: string, allowed: AttributeSupport): AlternativeCheck {
	return (_source, node, alternatives) => checkAttributes(alternatives, node, index, constraintType, allowed);
}

/** The checks of the rules of a table constraint. */
export const constraintChecks: readonly CheckedProduction[] = [
	{
		rule: 'ConstraintElem',
		alternative: 0,
		hash: '9da6183824b5f408ebb01533d9421e91d6ea13d932d3f4c545ca63bb6cfba681',
		helpers: helpers('processCASbits'),
		check: attributes(4, 'CHECK', checkConstraintSupport),
	},
	{
		rule: 'ConstraintElem',
		alternative: 1,
		hash: '5c066b0652c08930bd361f93e9d765b05bcb4356245bea291bdfdec0332b1726',
		helpers: helpers('processCASbits'),
		check: attributes(3, 'NOT NULL', notNullSupport),
	},
	{
		rule: 'ConstraintElem',
		alternative: 2,
		hash: 'e5a551d93ba95059947f7b9c34c31300ca695af6be84520dbbc369af2b4b5b60',
		helpers: helpers('processCASbits'),
		check: attributes(9, 'UNIQUE', indexConstraintSupport),
	},
	{
		rule: 'ConstraintElem',
		alternative: 3,
		hash: '84e68c9eb9efd0c6e599a0a5948c1273add6003f598c0733fd97228297dcf928',
		helpers: helpers('processCASbits'),
		check: attributes(2, 'UNIQUE', indexConstraintSupport),
	},
	{
		rule: 'ConstraintElem',
		alternative: 4,
		hash: '5151441decb76b2c019796fcef82ac84b21747a27ca6212c1a1d812a6cfc4681',
		helpers: helpers('processCASbits'),
		check: attributes(9, 'PRIMARY KEY', indexConstraintSupport),
	},
	{
		rule: 'ConstraintElem',
		alternative: 5,
		hash: 'e57d9a0da4252db064c74843ae27a8030786932f7c4644586676b402b58e66dc',
		helpers: helpers('processCASbits'),
		check: attributes(3, 'PRIMARY KEY', indexConstraintSupport),
	},
	{
		rule: 'ConstraintElem',
		alternative: 6,
		hash: 'e5615005bc2affae3dc8a483b0840861c7c00cdef6dee131380f73b9a7ed7864',
		helpers: helpers('processCASbits'),
		check: attributes(9, 'EXCLUDE', indexConstraintSupport),
	},
	{
		rule: 'ConstraintElem',
		alternative: 7,
		hash: '8e85e1bda7343b42fe13bd3651acbcc392843c50d57834457f89b16f357be0ff',
		helpers: helpers('processCASbits'),
		check: attributes(11, 'FOREIGN KEY', foreignKeySupport),
	},
	{
		rule: 'key_match',
		alternative: 1,
		hash: '4bfd0290bfcf8556a8f3f45fd8066dfb906f5850b56b17bd4a92f691c17c7ccb',
		helpers: none,
		check: always('MATCH PARTIAL not yet implemented', featureNotSupported, 0),
	},
	{
		rule: 'key_update',
		alternative: 0,
		hash: 'd5a8d5a1f9950cc18edb7327fc875dc54847e5e4746aae91c07535b848e47d7b',
		helpers: none,
		check: (_source, node, alternatives) => {
			const action = nodeAt(node, 2);
			const alternative = alternativeOf(alternatives, action);
			if (alternative < 3 || !hasTokens(child(action, 2))) return undefined;
			const actionName = alternative === 3 ? 'SET NULL' : 'SET DEFAULT';
			return checkError(
				node,
				child(node, 0),
				`a column list with ${actionName} is only supported for ON DELETE actions`,
				featureNotSupported,
			);
		},
	},
	{
		rule: 'ConstraintAttributeSpec',
		alternative: 1,
		hash: '2d4b778b7194853ea2c229584681706fc8c23e34fc221145a956a0ff0cb3a64c',
		helpers: none,
		check: checkConstraintAttributeSpec,
	},
];
