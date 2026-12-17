import type { HighlightRules } from '../../../shared/highlight.ts';
import type { Tables } from '../../../shared/parser/tables.ts';

/**
 * The rule names of the SQLite CST that decide the class of a token. A keyword with a `%fallback` to ID keeps its kind
 * in the CST, so a keyword in the place of ID is a name. INDEXED and JOIN_KW are names where parse.y lists them next
 * to ID: in `nm`, in `expr`, and INDEXED in the default value of `ccons`. The join words of `joinop` stay keywords in `nm`.
 * The name before `(` in `expr` and in a FROM item is a called function.
 */
export function highlightRulesOf(tables: Tables): HighlightRules {
	return {
		nameRules: new Set(['nm']),
		nameTokens: { expr: new Set(['INDEXED', 'JOIN_KW']), ccons: new Set(['INDEXED']) },
		keywordRules: new Set(['joinop']),
		fallback: { tables, terminal: 'ID' },
		typeRules: new Set(['typetoken']),
		typeArgumentRules: new Set(['signed']),
		literalRules: new Set(['term']),
		literalClasses: { NULL: 'null' },
		callRules: { rules: new Set(['expr', 'seltablist']), opening: 'LP', names: new Set(['nm', 'dbnm']) },
		// STORED and VIRTUAL of a generated column are the last name of `generated`.
		wordRules: new Set(['table_option', 'generated']),
		// TRUE and FALSE are names in parse.y, and values where no column has the name, which the CST does not show.
		literalNames: { expr: { true: 'boolean', false: 'boolean' } },
	};
}
