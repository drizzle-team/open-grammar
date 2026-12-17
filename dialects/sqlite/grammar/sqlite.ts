// This file is written by `npm run grammar:import:sqlite` from dialects/sqlite/upstream/version-3.55.0/parse.y. Do not edit it.
import { baseGrammar, bindsLike, choice, continueRule, fallback, left, list, nonAssociative, nothing, optional, right, rule, sequence, token, type BaseGrammar } from '../../../generator/rules.ts';
import * as sqlite from './sqlite.ts';

// Setup for the parser stack
// Initial stack size
// Function returning max stack size
// realloc() for the stack
// free() for the stack

// All token codes are small integers with #defines that begin with "TK_"

// The type of the data attached to each token is Token.  This is also the
// default type for non-terminals.
//

// An extra argument to the constructor for the parser, which is available
// to all actions.

// This code runs whenever there is a syntax error
//

// The name of the generated procedure that implements the parser
// is as follows:

// The following text is included near the beginning of the C source
// code file that implements the parser.
//
// end %include

// Input is a single SQL command
// parse.y line 166
export const input = rule(() => cmdlist);

// parse.y line 167
export const cmdlist = rule(() => choice(sequence(cmdlist, ecmd), ecmd));

export const SEMI = token('SEMI');
// parse.y line 169
export const ecmd = rule(() => choice(SEMI, sequence(cmdx, SEMI), sequence(explain, cmdx, SEMI)));

export const EXPLAIN = token('EXPLAIN');
export const QUERY = token('QUERY');
export const PLAN = token('PLAN');
// parse.y line 173
export const explain = rule(() => choice(EXPLAIN, sequence(EXPLAIN, QUERY, PLAN)));

// parse.y line 176
export const cmdx = rule(() => cmd);

///////////////////// Begin and end transactions. ////////////////////////////
//
export const BEGIN = token('BEGIN');
// parse.y line 181
export const cmd = rule(() => sequence(BEGIN, transtype, trans_opt));

export const TRANSACTION = token('TRANSACTION');
// parse.y line 182
export const trans_opt = rule(() => choice(nothing, TRANSACTION, sequence(TRANSACTION, nm)));

export const DEFERRED = token('DEFERRED');
export const IMMEDIATE = token('IMMEDIATE');
export const EXCLUSIVE = token('EXCLUSIVE');
// parse.y line 186
export const transtype = rule(() => choice(nothing, DEFERRED, IMMEDIATE, EXCLUSIVE));

export const COMMIT = token('COMMIT');
export const END = token('END');
export const ROLLBACK = token('ROLLBACK');
// parse.y line 190
export const cmd_2 = continueRule(cmd, () => choice(
	sequence(choice(COMMIT, END), trans_opt),
	sequence(ROLLBACK, trans_opt),
));

export const SAVEPOINT = token('SAVEPOINT');
// parse.y line 193
export const savepoint_opt = rule(() => optional(SAVEPOINT));

export const RELEASE = token('RELEASE');
export const TO = token('TO');
// parse.y line 195
export const cmd_3 = continueRule(cmd, () => choice(
	sequence(SAVEPOINT, nm),
	sequence(RELEASE, savepoint_opt, nm),
	sequence(ROLLBACK, trans_opt, TO, savepoint_opt, nm),
));

///////////////////// The CREATE TABLE statement ////////////////////////////
//
// parse.y line 207
export const cmd_4 = continueRule(cmd, () => sequence(create_table, create_table_args));

export const TABLE = token('TABLE');
// parse.y line 208
export const create_table = rule(() => sequence(createkw, temp, TABLE, ifnotexists, nm, dbnm));

export const CREATE = token('CREATE');
// parse.y line 211
export const createkw = rule(() => CREATE);

export const IF = token('IF');
export const NOT = token('NOT');
export const EXISTS = token('EXISTS');
// parse.y line 216
export const ifnotexists = rule(() => choice(nothing, sequence(IF, NOT, EXISTS)));

export const TEMP = token('TEMP');
// parse.y line 220
export const temp = rule(() => optional(TEMP));

export const LP = token('LP');
export const RP = token('RP');
export const AS = token('AS');
// parse.y line 223
export const create_table_args = rule(() => choice(
	sequence(LP, columnlist, conslist_opt, RP, table_option_set),
	sequence(AS, select),
));

export const COMMA = token('COMMA');
// parse.y line 232
export const table_option_set = rule(() => choice(
	nothing,
	table_option,
	sequence(table_option_set, COMMA, table_option),
));

export const WITHOUT = token('WITHOUT');
// parse.y line 235
export const table_option = rule(() => choice(sequence(WITHOUT, nm), nm));

// parse.y line 251
export const columnlist = rule(() => choice(
	sequence(columnlist, COMMA, columnname, carglist),
	sequence(columnname, carglist),
));

// parse.y line 253
export const columnname = rule(() => sequence(nm, typetoken));

// Declare some tokens early in order to influence their values, to 
// improve performance and reduce the executable size.  The goal here is
// to get the "jump" operations in ISNULL through ESCAPE to have numeric
// values that are early enough so that all jump operations are clustered
// at the beginning.  Also, operators like NE and EQ need to be adjacent,
// and all of the comparison operators need to be clustered together.
// Various assert() statements throughout the code enforce these restrictions.
//
export const ABORT = token('ABORT');
export const ACTION = token('ACTION');
export const AFTER = token('AFTER');
export const ANALYZE = token('ANALYZE');
export const ASC = token('ASC');
export const ATTACH = token('ATTACH');
export const BEFORE = token('BEFORE');
export const BY = token('BY');
export const CASCADE = token('CASCADE');
export const CAST = token('CAST');
export const CONFLICT = token('CONFLICT');
export const DATABASE = token('DATABASE');
export const DESC = token('DESC');
export const DETACH = token('DETACH');
export const EACH = token('EACH');
export const FAIL = token('FAIL');
export const OR = token('OR');
export const AND = token('AND');
export const IS = token('IS');
export const ISNOT = token('ISNOT');
export const MATCH = token('MATCH');
export const LIKE_KW = token('LIKE_KW');
export const BETWEEN = token('BETWEEN');
export const IN = token('IN');
export const ISNULL = token('ISNULL');
export const NOTNULL = token('NOTNULL');
export const NE = token('NE');
export const EQ = token('EQ');
export const GT = token('GT');
export const LE = token('LE');
export const LT = token('LT');
export const GE = token('GE');
export const ESCAPE = token('ESCAPE');

// The following directive causes tokens ABORT, AFTER, ASC, etc. to
// fallback to ID if they will not parse as their original value.
// This obviates the need for the "id" nonterminal.
//
export const ID = token('ID');
export const COLUMNKW = token('COLUMNKW');
export const DO = token('DO');
export const FOR = token('FOR');
export const IGNORE = token('IGNORE');
export const INITIALLY = token('INITIALLY');
export const INSTEAD = token('INSTEAD');
export const NO = token('NO');
export const KEY = token('KEY');
export const OF = token('OF');
export const OFFSET = token('OFFSET');
export const PRAGMA = token('PRAGMA');
export const RAISE = token('RAISE');
export const RECURSIVE = token('RECURSIVE');
export const REPLACE = token('REPLACE');
export const RESTRICT = token('RESTRICT');
export const ROW = token('ROW');
export const ROWS = token('ROWS');
export const TRIGGER = token('TRIGGER');
export const VACUUM = token('VACUUM');
export const VIEW = token('VIEW');
export const VIRTUAL = token('VIRTUAL');
export const WITH = token('WITH');
export const NULLS = token('NULLS');
export const FIRST = token('FIRST');
export const LAST = token('LAST');
export const CURRENT = token('CURRENT');
export const FOLLOWING = token('FOLLOWING');
export const PARTITION = token('PARTITION');
export const PRECEDING = token('PRECEDING');
export const RANGE = token('RANGE');
export const UNBOUNDED = token('UNBOUNDED');
export const EXCLUDE = token('EXCLUDE');
export const GROUPS = token('GROUPS');
export const OTHERS = token('OTHERS');
export const TIES = token('TIES');
export const GENERATED = token('GENERATED');
export const ALWAYS = token('ALWAYS');
export const MATERIALIZED = token('MATERIALIZED');
export const REINDEX = token('REINDEX');
export const RENAME = token('RENAME');
export const CTIME_KW = token('CTIME_KW');
export const fallbacks = fallback(
	ID, ABORT, ACTION, AFTER, ANALYZE, ASC, ATTACH, BEFORE, BEGIN, BY, CASCADE, CAST, COLUMNKW, CONFLICT, DATABASE,
	DEFERRED, DESC, DETACH, DO, EACH, END, EXCLUSIVE, EXPLAIN, FAIL, FOR, IGNORE, IMMEDIATE, INITIALLY, INSTEAD,
	LIKE_KW, MATCH, NO, PLAN, QUERY, KEY, OF, OFFSET, PRAGMA, RAISE, RECURSIVE, RELEASE, REPLACE, RESTRICT, ROW, ROWS,
	ROLLBACK, SAVEPOINT, TEMP, TRIGGER, VACUUM, VIEW, VIRTUAL, WITH, WITHOUT, NULLS, FIRST, LAST, CURRENT, FOLLOWING,
	PARTITION, PRECEDING, RANGE, UNBOUNDED, EXCLUDE, GROUPS, OTHERS, TIES, GENERATED, ALWAYS, MATERIALIZED, REINDEX,
	RENAME, CTIME_KW, IF,
);
export const ANY = token('ANY');

// Define operator precedence early so that this is the first occurrence
// of the operator tokens in the grammar.  Keeping the operators together
// causes them to be assigned integer values that are close together,
// which keeps parser tables smaller.
//
// The token values assigned to these symbols is determined by the order
// in which lemon first sees them.  It must be the case that ISNULL/NOTNULL,
// NE/EQ, GT/LE, and GE/LT are separated by only a single value.  See
// the sqlite3ExprIfFalse() routine for additional information on this
// constraint.
//
export const BITAND = token('BITAND');
export const BITOR = token('BITOR');
export const LSHIFT = token('LSHIFT');
export const RSHIFT = token('RSHIFT');
export const PLUS = token('PLUS');
export const MINUS = token('MINUS');
export const STAR = token('STAR');
export const SLASH = token('SLASH');
export const REM = token('REM');
export const CONCAT = token('CONCAT');
export const PTR = token('PTR');
export const COLLATE = token('COLLATE');
export const BITNOT = token('BITNOT');
export const ON = token('ON');
export const precedence = [
	left(OR),
	left(AND),
	right(NOT),
	left(IS, MATCH, LIKE_KW, BETWEEN, IN, ISNULL, NOTNULL, NE, EQ),
	left(GT, LE, LT, GE),
	right(ESCAPE),
	left(BITAND, BITOR, LSHIFT, RSHIFT),
	left(PLUS, MINUS),
	left(STAR, SLASH, REM),
	left(CONCAT, PTR),
	left(COLLATE),
	right(BITNOT),
	nonAssociative(ON),
];

// An IDENTIFIER can be a generic identifier, or one of several
// keywords.  Any non-standard keyword can also be an identifier.
//
export const INDEXED = token('INDEXED');
export const id = choice(ID, INDEXED);

// And "ids" is an identifier-or-string.
//
export const STRING = token('STRING');
export const ids = choice(ID, STRING);

// An identifier or a join-keyword
//
export const JOIN_KW = token('JOIN_KW');
export const idj = choice(ID, INDEXED, JOIN_KW);

// The name of a column or table can be any of the following:
//
// parse.y line 339
export const nm = rule(() => choice(idj, STRING));

// A typetoken is really zero or more tokens that form a type name such
// as can be found after the column name in a CREATE TABLE statement.
// Multiple tokens are concatenated to form the value of the typetoken.
//
// parse.y line 347
export const typetoken = rule(() => choice(
	nothing,
	typename,
	sequence(typename, LP, signed, RP),
	sequence(typename, LP, signed, COMMA, signed, RP),
));

// parse.y line 356
export const typename = rule(() => list(ids));

// parse.y line 358
export const signed = rule(() => choice(plus_num, minus_num));

// The scanpt non-terminal takes a value which is a pointer to the
// input text just past the last token that has been shifted into
// the parser.  By surrounding some phrase in the grammar with two
// scanpt non-terminals, we can capture the input text for that phrase.
// For example:
//
//      something ::= .... scanpt(A) phrase scanpt(Z).
//
// The text that is parsed as "phrase" is a string starting at A
// and containing (int)(Z-A) characters.  There might be some extra
// whitespace on either end of the text, but that can be removed in
// post-processing, if needed.
//
// parse.y line 375
export const scanpt = rule(() => nothing);

// parse.y line 379
export const scantok = rule(() => nothing);

// "carglist" is a list of additional constraints that come after the
// column name and column type in a CREATE TABLE statement.
//
// parse.y line 387
export const carglist = rule(() => optional(sequence(carglist, ccons)));

export const CONSTRAINT = token('CONSTRAINT');
export const DEFAULT = token('DEFAULT');
// parse.y line 389
export const ccons = rule(() => choice(
	sequence(CONSTRAINT, nm),
	sequence(DEFAULT, scantok, term),
	sequence(DEFAULT, LP, expr, RP),
	sequence(DEFAULT, PLUS, scantok, term),
	sequence(DEFAULT, MINUS, scantok, term),
	sequence(DEFAULT, scantok, id),
));

// In addition to the type name, we also care about the primary key and
// UNIQUE constraints.
//
export const NULL = token('NULL');
export const PRIMARY = token('PRIMARY');
export const UNIQUE = token('UNIQUE');
export const CHECK = token('CHECK');
export const REFERENCES = token('REFERENCES');
// parse.y line 412
export const ccons_2 = continueRule(ccons, () => choice(
	sequence(NULL, onconf),
	sequence(NOT, NULL, onconf),
	sequence(PRIMARY, KEY, sortorder, onconf, autoinc),
	sequence(UNIQUE, onconf),
	sequence(CHECK, LP, expr, RP),
	sequence(REFERENCES, nm, eidlist_opt, refargs),
	defer_subclause,
	sequence(COLLATE, ids),
	sequence(GENERATED, ALWAYS, AS, generated),
	sequence(AS, generated),
));

// parse.y line 425
export const generated = rule(() => choice(sequence(LP, expr, RP), sequence(LP, expr, RP, ID)));

// The optional AUTOINCREMENT keyword
export const AUTOINCR = token('AUTOINCR');
// parse.y line 430
export const autoinc = rule(() => choice(nothing, AUTOINCR));

// The next group of rules parses the arguments to a REFERENCES clause
// that determine if the referential integrity checking is deferred or
// or immediate and which determine what action to take if a ref-integ
// check fails.
//
// parse.y line 439
export const refargs = rule(() => choice(nothing, sequence(refargs, refarg)));

export const INSERT = token('INSERT');
export const DELETE = token('DELETE');
export const UPDATE = token('UPDATE');
// parse.y line 442
export const refarg = rule(() => choice(
	sequence(MATCH, nm),
	sequence(ON, INSERT, refact),
	sequence(ON, DELETE, refact),
	sequence(ON, UPDATE, refact),
));

export const SET = token('SET');
// parse.y line 447
export const refact = rule(() => choice(
	sequence(SET, NULL),
	sequence(SET, DEFAULT),
	CASCADE,
	RESTRICT,
	sequence(NO, ACTION),
));

export const DEFERRABLE = token('DEFERRABLE');
// parse.y line 453
export const defer_subclause = rule(() => choice(
	sequence(NOT, DEFERRABLE, init_deferred_pred_opt),
	sequence(DEFERRABLE, init_deferred_pred_opt),
));

// parse.y line 456
export const init_deferred_pred_opt = rule(() => choice(
	nothing,
	sequence(INITIALLY, DEFERRED),
	sequence(INITIALLY, IMMEDIATE),
));

// parse.y line 460
export const conslist_opt = rule(() => choice(nothing, sequence(COMMA, conslist)));

// parse.y line 462
export const conslist = rule(() => choice(sequence(conslist, tconscomma, tcons), tcons));

// parse.y line 464
export const tconscomma = rule(() => optional(COMMA));

export const FOREIGN = token('FOREIGN');
// parse.y line 466
export const tcons = rule(() => choice(
	sequence(CONSTRAINT, nm),
	sequence(PRIMARY, KEY, LP, sortlist, autoinc, RP, onconf),
	sequence(UNIQUE, LP, sortlist, RP, onconf),
	sequence(CHECK, LP, expr, RP, onconf),
	sequence(FOREIGN, KEY, LP, eidlist, RP, REFERENCES, nm, eidlist_opt, refargs, defer_subclause_opt),
));

// parse.y line 480
export const defer_subclause_opt = rule(() => choice(nothing, defer_subclause));

// The following is a non-standard extension that allows us to declare the
// default behavior when there is a constraint conflict.
//
// parse.y line 489
export const onconf = rule(() => choice(nothing, sequence(ON, CONFLICT, resolvetype)));

// parse.y line 491
export const orconf = rule(() => choice(nothing, sequence(OR, resolvetype)));

// parse.y line 493
export const resolvetype = rule(() => choice(raisetype, IGNORE, REPLACE));

////////////////////////// The DROP TABLE /////////////////////////////////////
//
export const DROP = token('DROP');
// parse.y line 499
export const cmd_5 = continueRule(cmd, () => sequence(DROP, TABLE, ifexists, fullname));

// parse.y line 503
export const ifexists = rule(() => optional(sequence(IF, EXISTS)));

///////////////////// The CREATE VIEW statement /////////////////////////////
//
// parse.y line 509
export const cmd_6 = continueRule(cmd, () => choice(
	sequence(createkw, temp, VIEW, ifnotexists, nm, dbnm, eidlist_opt, AS, select),
	sequence(DROP, VIEW, ifexists, fullname),
));

//////////////////////// The SELECT statement /////////////////////////////////
//
// parse.y line 520
export const cmd_7 = continueRule(cmd, () => select);

// parse.y line 609
export const select = rule(() => choice(
	sequence(WITH, wqlist, selectnowith),
	sequence(WITH, RECURSIVE, wqlist, selectnowith),
	selectnowith,
));

// parse.y line 621
export const selectnowith = rule(() => choice(oneselect, sequence(selectnowith, multiselect_op, oneselect)));

export const UNION = token('UNION');
export const ALL = token('ALL');
export const EXCEPT = token('EXCEPT');
export const INTERSECT = token('INTERSECT');
// parse.y line 646
export const multiselect_op = rule(() => choice(UNION, sequence(UNION, ALL), choice(EXCEPT, INTERSECT)));

export const SELECT = token('SELECT');
// parse.y line 651
export const oneselect = rule(() => choice(
	sequence(SELECT, distinct, selcollist, from, where_opt, groupby_opt, having_opt, orderby_opt, limit_opt),
	sequence(SELECT, distinct, selcollist, from, where_opt, groupby_opt, having_opt, window_clause, orderby_opt, limit_opt),
));

// Single row VALUES clause.
//
// parse.y line 673
export const oneselect_2 = continueRule(oneselect, () => values);

export const VALUES = token('VALUES');
// parse.y line 675
export const values = rule(() => sequence(VALUES, LP, nexprlist, RP));

// Multiple row VALUES clause.
//
// parse.y line 682
export const oneselect_3 = continueRule(oneselect, () => mvalues);

// parse.y line 686
export const mvalues = rule(() => choice(
	sequence(values, COMMA, LP, nexprlist, RP),
	sequence(mvalues, COMMA, LP, nexprlist, RP),
));

// The "distinct" nonterminal is true (1) if the DISTINCT keyword is
// present and false (0) if it is not.
//
export const DISTINCT = token('DISTINCT');
// parse.y line 697
export const distinct = rule(() => optional(choice(DISTINCT, ALL)));

// selcollist is a list of expressions that are to become the return
// values of the SELECT statement.  The "*" in statements like
// "SELECT * FROM ..." is encoded as a special expression with an
// opcode of TK_ASTERISK.
//
// parse.y line 710
export const sclp = rule(() => optional(sequence(selcollist, COMMA)));

export const DOT = token('DOT');
// parse.y line 712
export const selcollist = rule(() => choice(
	sequence(sclp, scanpt, expr, scanpt, as),
	sequence(sclp, scanpt, STAR),
	sequence(sclp, scanpt, nm, DOT, STAR),
));

// An option "AS <id>" phrase that can follow one of the expressions that
// define the result set, or one of the tables in the FROM clause.
//
// parse.y line 735
export const as = rule(() => optional(choice(sequence(AS, nm), ids)));

// A complete FROM clause.
//
export const FROM = token('FROM');
// parse.y line 749
export const from = rule(() => choice(nothing, sequence(FROM, seltablist)));

// "seltablist" is a "Select Table List" - the content of the FROM clause
// in a SELECT statement.  "stl_prefix" is a prefix of this list.
//
// parse.y line 758
export const stl_prefix = rule(() => optional(sequence(seltablist, joinop)));

// parse.y line 762
export const seltablist = rule(() => choice(
	sequence(stl_prefix, nm, dbnm, as, on_using),
	sequence(stl_prefix, nm, dbnm, as, indexed_by, on_using),
	sequence(stl_prefix, nm, dbnm, LP, exprlist, RP, as, on_using),
	sequence(stl_prefix, LP, select, RP, as, on_using),
	sequence(stl_prefix, LP, seltablist, RP, as, on_using),
));

// parse.y line 826
export const dbnm = rule(() => choice(nothing, sequence(DOT, nm)));

// parse.y line 831
export const fullname = rule(() => choice(nm, sequence(nm, DOT, nm)));

// parse.y line 842
export const xfullname = rule(() => choice(
	nm,
	sequence(nm, DOT, nm),
	sequence(nm, AS, nm),
	sequence(nm, DOT, nm, AS, nm),
));

export const JOIN = token('JOIN');
// parse.y line 871
export const joinop = rule(() => choice(
	choice(COMMA, JOIN),
	sequence(JOIN_KW, JOIN),
	sequence(JOIN_KW, nm, JOIN),
	sequence(JOIN_KW, nm, nm, JOIN),
));

// There is a parsing ambiguity in an upsert statement that uses a
// SELECT on the RHS of a the INSERT:
//
//      INSERT INTO tab SELECT * FROM aaa JOIN bbb ON CONFLICT ...
//                                        here ----^^
//
// When the ON token is encountered, the parser does not know if it is
// the beginning of an ON CONFLICT clause, or the beginning of an ON
// clause associated with the JOIN.  The conflict is resolved in favor
// of the JOIN.  If an ON CONFLICT clause is intended, insert a dummy
// WHERE clause in between, like this:
//
//      INSERT INTO tab SELECT * FROM aaa JOIN bbb WHERE true ON CONFLICT ...
//
// The [AND] and [OR] precedence marks in the rules for on_using cause the
// ON in this context to always be interpreted as belonging to the JOIN.
//
//%destructor on_using {sqlite3ClearOnOrUsing(pParse->db, &$$);}
export const USING = token('USING');
// parse.y line 898
export const on_using = rule(() => choice(sequence(ON, expr), sequence(USING, LP, idlist, RP), bindsLike(OR, nothing)));

// Note that this block abuses the Token type just a little. If there is
// no "INDEXED BY" clause, the returned token is empty (z==0 && n==0). If
// there is an INDEXED BY clause, then the token is populated as per normal,
// with z pointing to the token data and n containing the number of bytes
// in the token.
//
// If there is a "NOT INDEXED" clause, then (z==0 && n==1), which is 
// normally illegal. The sqlite3SrcListIndexedBy() function 
// recognizes and interprets this as a special case.
//
// parse.y line 914
export const indexed_opt = rule(() => choice(nothing, indexed_by));

// parse.y line 916
export const indexed_by = rule(() => choice(sequence(INDEXED, BY, nm), sequence(NOT, INDEXED)));

// the sortlist non-terminal stores a list of expression where each
// expression is optionally followed by ASC or DESC to indicate the
// sort order.
//
export const ORDER = token('ORDER');
// parse.y line 929
export const orderby_opt = rule(() => choice(nothing, sequence(ORDER, BY, sortlist)));

// parse.y line 931
export const sortlist = rule(() => choice(
	sequence(sortlist, COMMA, expr, sortorder, nulls),
	sequence(expr, sortorder, nulls),
));

// parse.y line 942
export const sortorder = rule(() => optional(choice(ASC, DESC)));

// parse.y line 947
export const nulls = rule(() => optional(choice(sequence(NULLS, FIRST), sequence(NULLS, LAST))));

export const GROUP = token('GROUP');
// parse.y line 953
export const groupby_opt = rule(() => choice(nothing, sequence(GROUP, BY, nexprlist)));

export const HAVING = token('HAVING');
// parse.y line 958
export const having_opt = rule(() => choice(nothing, sequence(HAVING, expr)));

// The destructor for limit_opt will never fire in the current grammar.
// The limit_opt non-terminal only occurs at the end of a single production
// rule for SELECT statements.  As soon as the rule that create the 
// limit_opt non-terminal reduces, the SELECT statement rule will also
// reduce.  So there is never a limit_opt non-terminal on the stack 
// except as a transient.  So there is never anything to destroy.
//
//%destructor limit_opt {sqlite3ExprDelete(pParse->db, $$);}
export const LIMIT = token('LIMIT');
// parse.y line 971
export const limit_opt = rule(() => choice(
	nothing,
	sequence(LIMIT, expr),
	sequence(LIMIT, expr, OFFSET, expr),
	sequence(LIMIT, expr, COMMA, expr),
));

/////////////////////////// The DELETE statement /////////////////////////////
//
// parse.y line 995
export const cmd_8 = continueRule(cmd, () => sequence(with_, DELETE, FROM, xfullname, indexed_opt, where_opt_ret));

export const WHERE = token('WHERE');
// parse.y line 1006
export const where_opt = rule(() => choice(nothing, sequence(WHERE, expr)));

export const RETURNING = token('RETURNING');
// parse.y line 1008
export const where_opt_ret = rule(() => choice(
	nothing,
	sequence(WHERE, expr),
	sequence(RETURNING, selcollist),
	sequence(WHERE, expr, RETURNING, selcollist),
));

////////////////////////// The UPDATE command ////////////////////////////////
//
// parse.y line 1044
export const cmd_9 = continueRule(cmd, () => sequence(with_, UPDATE, orconf, xfullname, indexed_opt, SET, setlist, from, where_opt_ret));

// parse.y line 1069
export const setlist = rule(() => choice(
	sequence(setlist, COMMA, nm, EQ, expr),
	sequence(setlist, COMMA, LP, idlist, RP, EQ, expr),
	sequence(nm, EQ, expr),
	sequence(LP, idlist, RP, EQ, expr),
));

////////////////////////// The INSERT command /////////////////////////////////
//
export const INTO = token('INTO');
// parse.y line 1086
export const cmd_10 = continueRule(cmd, () => choice(
	sequence(with_, insert_cmd, INTO, xfullname, idlist_opt, select, upsert),
	sequence(with_, insert_cmd, INTO, xfullname, idlist_opt, DEFAULT, VALUES, returning),
));

// Because upsert only occurs at the tip end of the INSERT rule for cmd,
// there is never a case where the value of the upsert pointer will not
// be destroyed by the cmd action.  So comment-out the destructor to
// avoid unreachable code.
//%destructor upsert {sqlite3UpsertDelete(pParse->db,$$);}
export const NOTHING = token('NOTHING');
// parse.y line 1102
export const upsert = rule(() => choice(
	nothing,
	sequence(RETURNING, selcollist),
	sequence(ON, CONFLICT, LP, sortlist, RP, where_opt, DO, UPDATE, SET, setlist, where_opt, upsert),
	sequence(ON, CONFLICT, LP, sortlist, RP, where_opt, DO, NOTHING, upsert),
	sequence(ON, CONFLICT, DO, NOTHING, returning),
	sequence(ON, CONFLICT, DO, UPDATE, SET, setlist, where_opt, returning),
));

// parse.y line 1114
export const returning = rule(() => optional(sequence(RETURNING, selcollist)));

// parse.y line 1118
export const insert_cmd = rule(() => choice(sequence(INSERT, orconf), REPLACE));

// parse.y line 1126
export const idlist_opt = rule(() => choice(nothing, sequence(LP, idlist, RP)));

// parse.y line 1128
export const idlist = rule(() => choice(sequence(idlist, COMMA, nm), nm));

/////////////////////////// Expression Processing /////////////////////////////
//
// parse.y line 1179
export const expr = rule(() => choice(
	term,
	sequence(LP, expr, RP),
	idj,
	sequence(nm, DOT, nm),
	sequence(nm, DOT, nm, DOT, nm),
));

export const FLOAT = token('FLOAT');
export const BLOB = token('BLOB');
export const INTEGER = token('INTEGER');
// parse.y line 1197
export const term = rule(() => choice(choice(NULL, FLOAT, BLOB), STRING, INTEGER));

export const VARIABLE = token('VARIABLE');
// parse.y line 1208
export const expr_2 = continueRule(expr, () => choice(
	VARIABLE,
	sequence(expr, COLLATE, ids),
	sequence(CAST, LP, expr, AS, typetoken, RP),
	sequence(idj, LP, distinct, exprlist, RP),
	sequence(idj, LP, distinct, exprlist, ORDER, BY, sortlist, RP),
	sequence(idj, LP, STAR, RP),
	sequence(idj, LP, distinct, exprlist, RP, filter_over),
	sequence(idj, LP, distinct, exprlist, ORDER, BY, sortlist, RP, filter_over),
	sequence(idj, LP, STAR, RP, filter_over),
));

// parse.y line 1333
export const term_2 = continueRule(term, () => CTIME_KW);

// parse.y line 1337
export const expr_3 = continueRule(expr, () => choice(
	sequence(LP, nexprlist, COMMA, expr, RP),
	sequence(expr, AND, expr),
	sequence(expr, OR, expr),
	sequence(expr, choice(LT, GT, GE, LE), expr),
	sequence(expr, choice(EQ, NE), expr),
	sequence(expr, choice(BITAND, BITOR, LSHIFT, RSHIFT), expr),
	sequence(expr, choice(PLUS, MINUS), expr),
	sequence(expr, choice(STAR, SLASH, REM), expr),
	sequence(expr, CONCAT, expr),
));

// parse.y line 1365
export const likeop = rule(() => choice(choice(LIKE_KW, MATCH), sequence(NOT, choice(LIKE_KW, MATCH))));

// parse.y line 1367
export const expr_4 = continueRule(expr, () => choice(
	bindsLike(LIKE_KW, sequence(expr, likeop, expr)),
	bindsLike(LIKE_KW, sequence(expr, likeop, expr, ESCAPE, expr)),
	sequence(expr, choice(ISNULL, NOTNULL)),
	sequence(expr, NOT, NULL),
));

//    expr1 IS expr2       same as    expr1 IS NOT DISTINCT FROM expr2
//    expr1 IS NOT expr2   same as    expr1 IS DISTINCT FROM expr2
//
// parse.y line 1441
export const expr_5 = continueRule(expr, () => choice(
	sequence(expr, IS, expr),
	sequence(expr, IS, NOT, expr),
	sequence(expr, IS, NOT, DISTINCT, FROM, expr),
	sequence(expr, IS, DISTINCT, FROM, expr),
	sequence(NOT, expr),
	sequence(BITNOT, expr),
	bindsLike(BITNOT, sequence(choice(PLUS, MINUS), expr)),
	sequence(expr, PTR, expr),
));

// parse.y line 1479
export const between_op = rule(() => choice(BETWEEN, sequence(NOT, BETWEEN)));

// parse.y line 1481
export const expr_6 = continueRule(expr, () => bindsLike(BETWEEN, sequence(expr, between_op, expr, AND, expr)));

// parse.y line 1495
export const in_op = rule(() => choice(IN, sequence(NOT, IN)));

// parse.y line 1497
export const expr_7 = continueRule(expr, () => choice(
	bindsLike(IN, sequence(expr, in_op, LP, exprlist, RP)),
	sequence(LP, select, RP),
	bindsLike(IN, sequence(expr, in_op, LP, select, RP)),
	bindsLike(IN, sequence(expr, in_op, nm, dbnm, paren_exprlist)),
	sequence(EXISTS, LP, select, RP),
));

/* CASE expressions */
export const CASE = token('CASE');
// parse.y line 1582
export const expr_8 = continueRule(expr, () => sequence(CASE, case_operand, case_exprlist, case_else, END));

export const WHEN = token('WHEN');
export const THEN = token('THEN');
// parse.y line 1594
export const case_exprlist = rule(() => choice(
	sequence(case_exprlist, WHEN, expr, THEN, expr),
	sequence(WHEN, expr, THEN, expr),
));

export const ELSE = token('ELSE');
// parse.y line 1604
export const case_else = rule(() => optional(sequence(ELSE, expr)));

// parse.y line 1608
export const case_operand = rule(() => optional(expr));

// parse.y line 1616
export const exprlist = rule(() => optional(nexprlist));

// parse.y line 1618
export const nexprlist = rule(() => choice(sequence(nexprlist, COMMA, expr), expr));

/* A paren_exprlist is an optional expression list contained inside
** of parenthesis */
// parse.y line 1628
export const paren_exprlist = rule(() => choice(nothing, sequence(LP, exprlist, RP)));

///////////////////////////// The CREATE INDEX command ///////////////////////
//
export const INDEX = token('INDEX');
// parse.y line 1635
export const cmd_11 = continueRule(cmd, () => sequence(createkw, uniqueflag, INDEX, ifnotexists, nm, dbnm, ON, nm, LP, sortlist, RP, where_opt));

// parse.y line 1646
export const uniqueflag = rule(() => optional(UNIQUE));

// The eidlist non-terminal (Expression Id List) generates an ExprList
// from a list of identifiers.  The identifier names are in ExprList.a[].zName.
// This list is stored in an ExprList rather than an IdList so that it
// can be easily sent to sqlite3ColumnsExprList().
//
// eidlist is grouped with CREATE INDEX because it used to be the non-terminal
// used for the arguments to an index.  That is just an historical accident.
//
// IMPORTANT COMPATIBILITY NOTE:  Some prior versions of SQLite accepted
// COLLATE clauses and ASC or DESC keywords on ID lists in inappropriate
// places - places that might have been stored in the sqlite_schema table.
// Those extra features were ignored.  But because they might be in some
// (busted) old databases, we need to continue parsing them when loading
// historical schemas.
//
// end %include
// parse.y line 1695
export const eidlist_opt = rule(() => choice(nothing, sequence(LP, eidlist, RP)));

// parse.y line 1697
export const eidlist = rule(() => choice(
	sequence(eidlist, COMMA, nm, collate, sortorder),
	sequence(nm, collate, sortorder),
));

// parse.y line 1705
export const collate = rule(() => choice(nothing, sequence(COLLATE, ids)));

///////////////////////////// The DROP INDEX command /////////////////////////
//
// parse.y line 1711
export const cmd_12 = continueRule(cmd, () => sequence(DROP, INDEX, ifexists, fullname));

///////////////////////////// The VACUUM command /////////////////////////////
//
// parse.y line 1718
export const cmd_13 = continueRule(cmd, () => choice(sequence(VACUUM, vinto), sequence(VACUUM, nm, vinto)));

// parse.y line 1720
export const vinto = rule(() => optional(sequence(INTO, expr)));

///////////////////////////// The PRAGMA command /////////////////////////////
//
// parse.y line 1727
export const cmd_14 = continueRule(cmd, () => choice(
	sequence(PRAGMA, nm, dbnm),
	sequence(PRAGMA, nm, dbnm, EQ, nmnum),
	sequence(PRAGMA, nm, dbnm, LP, nmnum, RP),
	sequence(PRAGMA, nm, dbnm, EQ, minus_num),
	sequence(PRAGMA, nm, dbnm, LP, minus_num, RP),
));

// parse.y line 1735
export const nmnum = rule(() => choice(plus_num, nm, ON, DELETE, DEFAULT));
export const number = choice(INTEGER, FLOAT);

// parse.y line 1742
export const plus_num = rule(() => choice(sequence(PLUS, number), number));

// parse.y line 1744
export const minus_num = rule(() => sequence(MINUS, number));

//////////////////////////// The CREATE TRIGGER command /////////////////////
// parse.y line 1749
export const cmd_15 = continueRule(cmd, () => sequence(createkw, trigger_decl, BEGIN, trigger_cmd_list, END));

// parse.y line 1756
export const trigger_decl = rule(() => sequence(temp, TRIGGER, ifnotexists, nm, dbnm, trigger_time, trigger_event, ON, fullname, foreach_clause, when_clause));

// parse.y line 1768
export const trigger_time = rule(() => optional(choice(choice(BEFORE, AFTER), sequence(INSTEAD, OF))));

// parse.y line 1774
export const trigger_event = rule(() => choice(choice(DELETE, INSERT), UPDATE, sequence(UPDATE, OF, idlist)));

// parse.y line 1778
export const foreach_clause = rule(() => choice(nothing, sequence(FOR, EACH, ROW)));

// parse.y line 1783
export const when_clause = rule(() => choice(nothing, sequence(WHEN, expr)));

// parse.y line 1788
export const trigger_cmd_list = rule(() => choice(
	sequence(trigger_cmd_list, trigger_cmd, SEMI),
	sequence(trigger_cmd, SEMI),
));

// Disallow the INDEX BY and NOT INDEXED clauses on UPDATE and DELETE
// statements within triggers.  We make a specific error message for this
// since it is an exception to the default grammar rules.
//
// parse.y line 1800
export const tridxby = rule(() => choice(nothing, sequence(INDEXED, BY, nm), sequence(NOT, INDEXED)));

// UPDATE 
// parse.y line 1817
export const trigger_cmd = rule(() => sequence(UPDATE, orconf, xfullname, tridxby, SET, setlist, from, where_opt, scanpt));

// INSERT
// parse.y line 1822
export const trigger_cmd_2 = continueRule(trigger_cmd, () => choice(
	sequence(scanpt, insert_cmd, INTO, xfullname, idlist_opt, select, upsert, scanpt),
	// DELETE
	sequence(DELETE, FROM, xfullname, tridxby, where_opt, scanpt),
));

// SELECT
// parse.y line 1831
export const trigger_cmd_3 = continueRule(trigger_cmd, () => sequence(scanpt, select, scanpt));

// The special RAISE expression that may occur in trigger programs
// parse.y line 1835
export const expr_9 = continueRule(expr, () => choice(
	sequence(RAISE, LP, IGNORE, RP),
	sequence(RAISE, LP, raisetype, COMMA, expr, RP),
));

// parse.y line 1850
export const raisetype = rule(() => choice(ROLLBACK, ABORT, FAIL));

////////////////////////  DROP TRIGGER statement //////////////////////////////
// parse.y line 1857
export const cmd_16 = continueRule(cmd, () => sequence(DROP, TRIGGER, ifexists, fullname));

//////////////////////// ATTACH DATABASE file AS name /////////////////////////
// parse.y line 1864
export const cmd_17 = continueRule(cmd, () => choice(
	sequence(ATTACH, database_kw_opt, expr, AS, expr, key_opt),
	sequence(DETACH, database_kw_opt, expr),
));

// parse.y line 1873
export const key_opt = rule(() => choice(nothing, sequence(KEY, expr)));

// parse.y line 1876
export const database_kw_opt = rule(() => optional(DATABASE));

////////////////////////// REINDEX collation //////////////////////////////////
// parse.y line 1882
export const cmd_18 = continueRule(cmd, () => choice(REINDEX, sequence(REINDEX, nm, dbnm)));

/////////////////////////////////// ANALYZE ///////////////////////////////////
// parse.y line 1888
export const cmd_19 = continueRule(cmd, () => choice(ANALYZE, sequence(ANALYZE, nm, dbnm)));

//////////////////////// ALTER TABLE table ... ////////////////////////////////
export const ALTER = token('ALTER');
// parse.y line 1895
export const cmd_20 = continueRule(cmd, () => sequence(ALTER, TABLE, fullname, RENAME, TO, nm));

// The ALTER TABLE ADD COLUMN command. This is broken into two sections so
// that sqlite3AlterBeginAddColumn() is called before parsing the various
// constraints and so on (carglist) attached to the new column definition.
// parse.y line 1902
export const cmd_21 = continueRule(cmd, () => sequence(alter_add, carglist));

export const ADD = token('ADD');
// parse.y line 1906
export const alter_add = rule(() => sequence(ALTER, TABLE, fullname, ADD, kwcolumn_opt, nm, typetoken));

// parse.y line 1913
export const cmd_22 = continueRule(cmd, () => choice(
	sequence(ALTER, TABLE, fullname, DROP, kwcolumn_opt, nm),
	sequence(ALTER, TABLE, fullname, RENAME, kwcolumn_opt, nm, TO, nm),
	sequence(ALTER, TABLE, fullname, DROP, CONSTRAINT, nm),
	sequence(ALTER, TABLE, fullname, ALTER, kwcolumn_opt, nm, DROP, NOT, NULL),
	sequence(ALTER, TABLE, fullname, ALTER, kwcolumn_opt, nm, SET, NOT, NULL, onconf),
	sequence(ALTER, TABLE, fullname, ADD, CONSTRAINT, nm, CHECK, LP, expr, RP, onconf),
	sequence(ALTER, TABLE, fullname, ADD, CHECK, LP, expr, RP, onconf),
));

// parse.y line 1935
export const kwcolumn_opt = rule(() => choice(nothing, COLUMNKW));

//////////////////////// CREATE VIRTUAL TABLE ... /////////////////////////////
// parse.y line 1943
export const cmd_23 = continueRule(cmd, () => choice(create_vtab, sequence(create_vtab, LP, vtabarglist, RP)));

// parse.y line 1945
export const create_vtab = rule(() => sequence(createkw, VIRTUAL, TABLE, ifnotexists, nm, dbnm, USING, nm));

// parse.y line 1949
export const vtabarglist = rule(() => list(vtabarg, { separator: COMMA }));

// parse.y line 1951
export const vtabarg = rule(() => choice(nothing, sequence(vtabarg, vtabargtoken)));

// parse.y line 1953
export const vtabargtoken = rule(() => choice(ANY, sequence(lp, anylist, RP)));

// parse.y line 1955
export const lp = rule(() => LP);

// parse.y line 1956
export const anylist = rule(() => choice(nothing, sequence(anylist, LP, anylist, RP), sequence(anylist, ANY)));

//////////////////////// COMMON TABLE EXPRESSIONS ////////////////////////////
// %destructor wqitem {sqlite3CteDelete(pParse->db, $$);} // not reachable
// parse.y line 1968
export const with_ = rule(() => choice(nothing, sequence(WITH, wqlist), sequence(WITH, RECURSIVE, wqlist)), 'with');

// parse.y line 1974
export const wqas = rule(() => choice(AS, sequence(AS, MATERIALIZED), sequence(AS, NOT, MATERIALIZED)));

// parse.y line 1977
export const wqitem = rule(() => sequence(withnm, eidlist_opt, wqas, LP, select, RP));

// parse.y line 1980
export const withnm = rule(() => nm);

// parse.y line 1981
export const wqlist = rule(() => list(wqitem, { separator: COMMA }));

//////////////////////// WINDOW FUNCTION EXPRESSIONS /////////////////////////
// These must be at the end of this file. Specifically, the rules that
// introduce tokens WINDOW, OVER and FILTER must appear last. This causes 
// the integer values assigned to these tokens to be larger than all other 
// tokens that may be output by the tokenizer except TK_SPACE, TK_COMMENT,
// and TK_ILLEGAL.
//
// parse.y line 1999
export const windowdefn_list = rule(() => list(windowdefn, { separator: COMMA }));

// parse.y line 2009
export const windowdefn = rule(() => sequence(nm, AS, LP, window, RP));

// parse.y line 2043
export const window = rule(() => choice(
	sequence(PARTITION, BY, nexprlist, orderby_opt, frame_opt),
	sequence(nm, PARTITION, BY, nexprlist, orderby_opt, frame_opt),
	sequence(ORDER, BY, sortlist, frame_opt),
	sequence(nm, ORDER, BY, sortlist, frame_opt),
	frame_opt,
	sequence(nm, frame_opt),
));

// parse.y line 2060
export const frame_opt = rule(() => choice(
	nothing,
	sequence(range_or_rows, frame_bound_s, frame_exclude_opt),
	sequence(range_or_rows, BETWEEN, frame_bound_s, AND, frame_bound_e, frame_exclude_opt),
));

// parse.y line 2071
export const range_or_rows = rule(() => choice(RANGE, ROWS, GROUPS));

// parse.y line 2073
export const frame_bound_s = rule(() => choice(frame_bound, sequence(UNBOUNDED, PRECEDING)));

// parse.y line 2075
export const frame_bound_e = rule(() => choice(frame_bound, sequence(UNBOUNDED, FOLLOWING)));

// parse.y line 2078
export const frame_bound = rule(() => choice(sequence(expr, choice(PRECEDING, FOLLOWING)), sequence(CURRENT, ROW)));

// parse.y line 2083
export const frame_exclude_opt = rule(() => choice(nothing, sequence(EXCLUDE, frame_exclude)));

// parse.y line 2087
export const frame_exclude = rule(() => choice(sequence(NO, OTHERS), sequence(CURRENT, ROW), choice(GROUP, TIES)));

export const WINDOW = token('WINDOW');
// parse.y line 2094
export const window_clause = rule(() => sequence(WINDOW, windowdefn_list));

// parse.y line 2096
export const filter_over = rule(() => choice(sequence(filter_clause, over_clause), over_clause, filter_clause));

export const OVER = token('OVER');
// parse.y line 2117
export const over_clause = rule(() => choice(sequence(OVER, LP, window, RP), sequence(OVER, nm)));

export const FILTER = token('FILTER');
// parse.y line 2128
export const filter_clause = rule(() => sequence(FILTER, LP, WHERE, expr, RP));

/*
** The code generator needs some extra TK_ token values for tokens that
** are synthesized and do not actually appear in the grammar:
*/
export const COLUMN = token('COLUMN'); /* Reference to a table column */
export const AGG_FUNCTION = token('AGG_FUNCTION'); /* An aggregate function */
export const AGG_COLUMN = token('AGG_COLUMN'); /* An aggregated column */
export const TRUEFALSE = token('TRUEFALSE'); /* True or false keyword */
/* Combination of IS and NOT */
export const FUNCTION = token('FUNCTION'); /* A function invocation */
export const UPLUS = token('UPLUS'); /* Unary plus */
export const UMINUS = token('UMINUS'); /* Unary minus */
export const TRUTH = token('TRUTH'); /* IS TRUE or IS FALSE or IS NOT TRUE or IS NOT FALSE */
export const REGISTER = token('REGISTER'); /* Reference to a VDBE register */
export const VECTOR = token('VECTOR'); /* Vector */
export const SELECT_COLUMN = token('SELECT_COLUMN'); /* Choose a single column from a multi-column SELECT */
export const IF_NULL_ROW = token('IF_NULL_ROW'); /* the if-null-row operator */
export const ASTERISK = token('ASTERISK'); /* The "*" in count(*) and similar */
export const SPAN = token('SPAN'); /* The span operator */
export const ERROR = token('ERROR'); /* An expression containing an error */

export const QNUMBER = token('QNUMBER');
// parse.y line 2154
export const term_3 = continueRule(term, () => QNUMBER);

/* There must be no more than 255 tokens defined above.  If this grammar
** is extended with new rules and tokens, they must either be so few in
** number that TK_SPAN is no more than 255, or else the new tokens must
** appear after this line.
*/

/*
** The TK_SPACE, TK_COMMENT, and TK_ILLEGAL tokens must be the last three
** tokens.  The parser depends on this.  Those tokens are not used in any
** grammar rule.  They are only used by the tokenizer.  Declare them last
** so that they are guaranteed to be the last three.
*/
export const SPACE = token('SPACE');
export const COMMENT = token('COMMENT');
export const ILLEGAL = token('ILLEGAL');

/** The SQLite grammar as parse.y defines it for the default build options. The places of the declarations in this file give the numbers of the tokens and the rules. */
export const sqliteGrammar: BaseGrammar = baseGrammar({
	modules: [sqlite],
	start: input,
	precedence,
	expectedConflicts: 0,
	fallbacks,
	wildcard: ANY,
	conflictRules: 'lemon',
	keywordCategories: {
		unreserved: { 'bare label': [ID], 'as label': [ID] },
		reserved: { 'bare label': [], 'as label': [] },
	},
});
