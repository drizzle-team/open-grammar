// The option lists in brackets, such as WITH (FILLFACTOR = 80, DATA_COMPRESSION = PAGE ON PARTITIONS (1 TO 3)). One rule
// takes them all: an option is a sequence of words, values and brackets, and the grammar checks read the names from data.
// Inside brackets, any word can stand, because the closing bracket ends the list.
import { bindsLike, choice, list, rule, sequence, type Token } from '../../../generator/rules.ts';
import * as k from './keywords.ts';
import { name } from './names.ts';
import { STATEMENT_END } from './statements.ts';
import * as t from './tokens.ts';

const reservedWords = (Object.values(k) as Token[]).filter((token) => token.keyword?.category === 'reserved');

/**
 * The reserved words that start a statement, end a block or a branch, or start the SET of an ALTER: they end a phrase.
 * ADD starts a statement too, but a phrase takes it, as in `ALTER ROLE r ADD MEMBER u`, and a phrase takes ROLLBACK
 * after WITH, as in `WITH ROLLBACK IMMEDIATE`. DROP in a phrase is DROP_CLAUSE of the filter, as in
 * `ALTER ROLE r DROP MEMBER u`.
 */
const phraseEnds: ReadonlySet<string> = new Set([
	'ALTER',
	'BACKUP',
	'BEGIN',
	'BREAK',
	'BULK',
	'CHECKPOINT',
	'CLOSE',
	'COMMIT',
	'ROLLBACK',
	'CONTINUE',
	'CREATE',
	'DBCC',
	'DEALLOCATE',
	'DECLARE',
	'DELETE',
	'DENY',
	'DROP',
	'ELSE',
	'END',
	'EXEC',
	'EXECUTE',
	'FETCH',
	'GOTO',
	'GRANT',
	'IF',
	'INSERT',
	'KILL',
	'LINENO',
	'MERGE',
	'OPEN',
	'PRINT',
	'RAISERROR',
	'READTEXT',
	'RECONFIGURE',
	'RESTORE',
	'RETURN',
	'REVERT',
	'REVOKE',
	'SAVE',
	'SELECT',
	'SET',
	'SETUSER',
	'SHUTDOWN',
	'TRUNCATE',
	'UPDATE',
	'UPDATETEXT',
	'USE',
	'WAITFOR',
	'WHILE',
	'WRITETEXT',
]);
const phraseWords = reservedWords.filter((token) => !phraseEnds.has(token.name));

export const option_list = rule(() => list(option_item, { separator: ',' }));

/**
 * The clauses of a statement without rules of its own, such as `WITH PASSWORD = 'x', CHECK_POLICY = OFF`: words, values
 * and brackets. A phrase takes no word that starts a statement, so the next statement ends it.
 */
export const phrase = rule(() => bindsLike(STATEMENT_END, phrase_words));
export const phrase_words = rule(() => list(phrase_word));
export const phrase_word = rule(() =>
	choice(
		name,
		...phraseWords.filter((token) => token.name !== 'AS' && token.name !== 'WITH'),
		bindsLike(STATEMENT_END, k.AS),
		bindsLike(STATEMENT_END, k.WITH),
		sequence(k.WITH, k.ROLLBACK),
		t.VARIABLE,
		t.STRING,
		t.INTEGER,
		t.NUMBER,
		t.BINARY,
		t.MONEY,
		'=',
		',',
		'.',
		'-',
		'+',
		'*',
		t.DOUBLE_COLON,
		sequence('(', ')'),
		sequence('(', option_list, ')'),
		sequence(t.SET_OPTIONS, '(', option_list, ')'),
		t.DROP_CLAUSE,
		t.ALTER_CLAUSE,
		t.DML_EVENT,
		t.START_UPDATE,
		t.MERGE_RANGE,
		k.ENABLE,
		k.DISABLE,
		sequence(t.QUERY_PARENTHESIS, option_list, ')'),
		sequence(t.WITH_CTE, k.XMLNAMESPACES, '(', option_list, ')'),
	)
);
export const option_item = rule(() => list(option_word));
export const option_word = rule(() =>
	choice(
		name,
		...reservedWords,
		t.VARIABLE,
		t.STRING,
		t.INTEGER,
		t.NUMBER,
		t.BINARY,
		t.MONEY,
		'=',
		'-',
		'+',
		'*',
		'/',
		'%',
		'.',
		':',
		'<',
		'>',
		'<=',
		'>=',
		'<>',
		t.NOT_EQUALS,
		t.NOT_LESS,
		t.NOT_GREATER,
		t.BANG,
		t.AMPERSAND,
		t.VERTICAL_LINE,
		t.TILDE,
		t.CONCAT,
		t.DOUBLE_COLON,
		t.LABEL,
		';',
		t.PROCEDURE_SEMICOLON,
		t.PSEUDO_COLUMN,
		t.DOLLAR_PARTITION,
		t.LEFT_BRACE,
		t.RIGHT_BRACE,
		t.WITH_CTE,
		t.NULL_ON_NULL,
		t.ABSENT_ON_NULL,
		t.AT_TIME_ZONE,
		t.NEXT_VALUE_FOR,
		t.WITHIN_GROUP,
		t.NULLS_TREATMENT,
		t.FOR_SYSTEM_TIME,
		t.FOR_PATH,
		t.WITH_CHECK_OPTION,
		t.SET_OPTIONS,
		t.IF_EXISTS,
		t.DROP_CLAUSE,
		t.DML_EVENT,
		t.END_CONVERSATION,
		t.HINT_PARENTHESIS,
		sequence('(', ')'),
		sequence('(', option_list, ')'),
		sequence(t.QUERY_PARENTHESIS, option_list, ')'),
	)
);
