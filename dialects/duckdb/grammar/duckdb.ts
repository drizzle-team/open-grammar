// This file is written by `bun run grammar:import:duckdb` from dialects/duckdb/upstream/legacy-parser-bcdf276132fe/third_party/libpg_query/grammar, assembled as scripts/generate_grammar.py of DuckDB 1.5.6 does. Do not edit it.
import { baseGrammar, bindsLike, choice, continueRule, keyword, left, list, nonAssociative, nothing, optional, precedenceName, right, rule, sequence, token, type BaseGrammar } from '../../../generator/rules.ts';
import * as duckdb from './duckdb.ts';

/*
 * Non-keyword token types.  These are hard-wired into the "flex" lexer.
 * They must be listed first so that their numeric codes do not depend on
 * the set of keywords.  PL/pgSQL depends on this so that it can share the
 * same lexer.  If you add/change tokens here, fix PL/pgSQL to match!
 *
 * DOT_DOT is unused in the core SQL grammar, and so will always provoke
 * parse errors.  It is needed by PL/pgSQL.
 */
export const IDENT = token('IDENT');
export const FCONST = token('FCONST');
export const SCONST = token('SCONST');
export const BCONST = token('BCONST');
export const XCONST = token('XCONST');
export const Op = token('Op');
export const ICONST = token('ICONST');
export const PARAM = token('PARAM');
export const TYPECAST = token('TYPECAST', '::');
export const DOT_DOT = token('DOT_DOT', '..');
export const COLON_EQUALS = token('COLON_EQUALS', ':=');
export const EQUALS_GREATER = token('EQUALS_GREATER', '=>');
export const INTEGER_DIVISION = token('INTEGER_DIVISION', '//');
export const POWER_OF = token('POWER_OF', '**');
export const SINGLE_ARROW = token('SINGLE_ARROW', '->');
export const DOUBLE_ARROW = token('DOUBLE_ARROW', '->>');
export const SINGLE_COLON = token('SINGLE_COLON');
export const LESS_EQUALS = token('LESS_EQUALS', '<=');
export const GREATER_EQUALS = token('GREATER_EQUALS', '>=');
export const NOT_EQUALS = token('NOT_EQUALS', '<>');

/*
 * If you want to make any keyword changes, update the keyword table in
 * src/include/parser/kwlist.h and add new keywords to the appropriate one
 * of the reserved-or-not-so-reserved keyword lists, below; search
 * this file for "Keyword category lists".
 */

/* ordinary key words in alphabetical order */
export const ABORT = keyword('abort', 'unreserved', 'as label', 'ABORT_P');
export const ABSOLUTE = keyword('absolute', 'unreserved', 'as label', 'ABSOLUTE_P');
export const ACCESS = keyword('access', 'unreserved', 'as label');
export const ACTION = keyword('action', 'unreserved', 'as label');
export const ADD = keyword('add', 'unreserved', 'as label', 'ADD_P');
export const ADMIN = keyword('admin', 'unreserved', 'as label');
export const AFTER = keyword('after', 'unreserved', 'as label');
export const AGGREGATE = keyword('aggregate', 'unreserved', 'as label');
export const ALL = keyword('all', 'reserved', 'as label');
export const ALSO = keyword('also', 'unreserved', 'as label');
export const ALTER = keyword('alter', 'unreserved', 'as label');
export const ALWAYS = keyword('always', 'unreserved', 'as label');
export const ANALYSE = keyword('analyse', 'reserved', 'as label');
export const ANALYZE = keyword('analyze', 'reserved', 'as label');
export const AND = keyword('and', 'reserved', 'as label');
export const ANTI = keyword('anti', 'type_function_name', 'as label');
export const ANY = keyword('any', 'reserved', 'as label');
export const ARRAY = keyword('array', 'reserved', 'as label');
export const AS = keyword('as', 'reserved', 'as label');
export const ASC = keyword('asc', 'reserved', 'as label', 'ASC_P');
export const ASOF = keyword('asof', 'type_function_name', 'as label');
export const ASSERTION = keyword('assertion', 'unreserved', 'as label');
export const ASSIGNMENT = keyword('assignment', 'unreserved', 'as label');
export const ASYMMETRIC = keyword('asymmetric', 'reserved', 'as label');
export const AT = keyword('at', 'type_function_name', 'as label');
export const ATTACH = keyword('attach', 'unreserved', 'as label');
export const ATTRIBUTE = keyword('attribute', 'unreserved', 'as label');
export const AUTHORIZATION = keyword('authorization', 'type_function_name', 'as label');
export const BACKWARD = keyword('backward', 'unreserved', 'as label');
export const BEFORE = keyword('before', 'unreserved', 'as label');
export const BEGIN = keyword('begin', 'unreserved', 'as label', 'BEGIN_P');
export const BETWEEN = keyword('between', 'column_name', 'as label');
export const BIGINT = keyword('bigint', 'column_name', 'as label');
export const BINARY = keyword('binary', 'type_function_name', 'as label');
export const BIT = keyword('bit', 'column_name', 'as label');
export const BOOLEAN = keyword('boolean', 'column_name', 'as label', 'BOOLEAN_P');
export const BOTH = keyword('both', 'reserved', 'as label');
export const BY = keyword('by', 'type_function_name', 'as label');
export const CACHE = keyword('cache', 'unreserved', 'as label');
export const CALL = keyword('call', 'unreserved', 'as label', 'CALL_P');
export const CALLED = keyword('called', 'unreserved', 'as label');
export const CASCADE = keyword('cascade', 'unreserved', 'as label');
export const CASCADED = keyword('cascaded', 'unreserved', 'as label');
export const CASE = keyword('case', 'reserved', 'as label');
export const CAST = keyword('cast', 'reserved', 'as label');
export const CATALOG = keyword('catalog', 'unreserved', 'as label', 'CATALOG_P');
export const CENTURIES = keyword('centuries', 'unreserved', 'as label', 'CENTURIES_P');
export const CENTURY = keyword('century', 'unreserved', 'as label', 'CENTURY_P');
export const CHAIN = keyword('chain', 'unreserved', 'as label');
export const CHAR = keyword('char', 'column_name', 'as label', 'CHAR_P');
export const CHARACTER = keyword('character', 'column_name', 'as label');
export const CHARACTERISTICS = keyword('characteristics', 'unreserved', 'as label');
export const CHECK = keyword('check', 'reserved', 'as label', 'CHECK_P');
export const CHECKPOINT = keyword('checkpoint', 'unreserved', 'as label');
export const CLASS = keyword('class', 'unreserved', 'as label');
export const CLOSE = keyword('close', 'unreserved', 'as label');
export const CLUSTER = keyword('cluster', 'unreserved', 'as label');
export const COALESCE = keyword('coalesce', 'column_name', 'as label');
export const COLLATE = keyword('collate', 'reserved', 'as label');
export const COLLATION = keyword('collation', 'type_function_name', 'as label');
export const COLUMN = keyword('column', 'reserved', 'as label');
export const COLUMNS = keyword('columns', 'type_function_name', 'as label');
export const COMMENT = keyword('comment', 'unreserved', 'as label');
export const COMMENTS = keyword('comments', 'unreserved', 'as label');
export const COMMIT = keyword('commit', 'unreserved', 'as label');
export const COMMITTED = keyword('committed', 'unreserved', 'as label');
export const COMPRESSION = keyword('compression', 'unreserved', 'as label');
export const CONCURRENTLY = keyword('concurrently', 'type_function_name', 'as label');
export const CONFIGURATION = keyword('configuration', 'unreserved', 'as label');
export const CONFLICT = keyword('conflict', 'unreserved', 'as label');
export const CONNECTION = keyword('connection', 'unreserved', 'as label');
export const CONSTRAINT = keyword('constraint', 'reserved', 'as label');
export const CONSTRAINTS = keyword('constraints', 'unreserved', 'as label');
export const CONTENT = keyword('content', 'unreserved', 'as label', 'CONTENT_P');
export const CONTINUE = keyword('continue', 'unreserved', 'as label', 'CONTINUE_P');
export const CONVERSION = keyword('conversion', 'unreserved', 'as label', 'CONVERSION_P');
export const COPY = keyword('copy', 'unreserved', 'as label');
export const COST = keyword('cost', 'unreserved', 'as label');
export const CREATE = keyword('create', 'reserved', 'as label', 'CREATE_P');
export const CROSS = keyword('cross', 'type_function_name', 'as label');
export const CSV = keyword('csv', 'unreserved', 'as label');
export const CUBE = keyword('cube', 'unreserved', 'as label');
export const CURRENT = keyword('current', 'unreserved', 'as label', 'CURRENT_P');
export const CURSOR = keyword('cursor', 'unreserved', 'as label');
export const CYCLE = keyword('cycle', 'unreserved', 'as label');
export const DATA = keyword('data', 'unreserved', 'as label', 'DATA_P');
export const DATABASE = keyword('database', 'unreserved', 'as label');
export const DAY = keyword('day', 'unreserved', 'as label', 'DAY_P');
export const DAYS = keyword('days', 'unreserved', 'as label', 'DAYS_P');
export const DEALLOCATE = keyword('deallocate', 'unreserved', 'as label');
export const DEC = keyword('dec', 'column_name', 'as label');
export const DECADE = keyword('decade', 'unreserved', 'as label', 'DECADE_P');
export const DECADES = keyword('decades', 'unreserved', 'as label', 'DECADES_P');
export const DECIMAL = keyword('decimal', 'column_name', 'as label', 'DECIMAL_P');
export const DECLARE = keyword('declare', 'unreserved', 'as label');
export const DEFAULT = keyword('default', 'reserved', 'as label');
export const DEFAULTS = keyword('defaults', 'unreserved', 'as label');
export const DEFERRABLE = keyword('deferrable', 'reserved', 'as label');
export const DEFERRED = keyword('deferred', 'unreserved', 'as label');
export const DEFINER = keyword('definer', 'unreserved', 'as label');
export const DELETE = keyword('delete', 'unreserved', 'as label', 'DELETE_P');
export const DELIMITER = keyword('delimiter', 'unreserved', 'as label');
export const DELIMITERS = keyword('delimiters', 'unreserved', 'as label');
export const DEPENDS = keyword('depends', 'unreserved', 'as label');
export const DESC = keyword('desc', 'reserved', 'as label', 'DESC_P');
export const DESCRIBE = keyword('describe', 'reserved', 'as label');
export const DETACH = keyword('detach', 'unreserved', 'as label');
export const DICTIONARY = keyword('dictionary', 'unreserved', 'as label');
export const DISABLE = keyword('disable', 'unreserved', 'as label', 'DISABLE_P');
export const DISCARD = keyword('discard', 'unreserved', 'as label');
export const DISTINCT = keyword('distinct', 'reserved', 'as label');
export const DO = keyword('do', 'reserved', 'as label');
export const DOCUMENT = keyword('document', 'unreserved', 'as label', 'DOCUMENT_P');
export const DOMAIN = keyword('domain', 'unreserved', 'as label', 'DOMAIN_P');
export const DOUBLE = keyword('double', 'unreserved', 'as label', 'DOUBLE_P');
export const DROP = keyword('drop', 'unreserved', 'as label');
export const EACH = keyword('each', 'unreserved', 'as label');
export const ELSE = keyword('else', 'reserved', 'as label');
export const ENABLE = keyword('enable', 'unreserved', 'as label', 'ENABLE_P');
export const ENCODING = keyword('encoding', 'unreserved', 'as label');
export const ENCRYPTED = keyword('encrypted', 'unreserved', 'as label');
export const END = keyword('end', 'reserved', 'as label', 'END_P');
export const ENUM = keyword('enum', 'unreserved', 'as label', 'ENUM_P');
export const ERROR = keyword('error', 'unreserved', 'as label', 'ERROR_P');
export const ESCAPE = keyword('escape', 'unreserved', 'as label');
export const EVENT = keyword('event', 'unreserved', 'as label');
export const EXCEPT = keyword('except', 'reserved', 'as label');
export const EXCLUDE = keyword('exclude', 'unreserved', 'as label');
export const EXCLUDING = keyword('excluding', 'unreserved', 'as label');
export const EXCLUSIVE = keyword('exclusive', 'unreserved', 'as label');
export const EXECUTE = keyword('execute', 'unreserved', 'as label');
export const EXISTS = keyword('exists', 'column_name', 'as label');
export const EXPLAIN = keyword('explain', 'unreserved', 'as label');
export const EXPORT = keyword('export', 'unreserved', 'as label', 'EXPORT_P');
export const EXPORT_STATE = keyword('export_state', 'unreserved', 'as label');
export const EXTENSION = keyword('extension', 'unreserved', 'as label');
export const EXTENSIONS = keyword('extensions', 'unreserved', 'as label');
export const EXTERNAL = keyword('external', 'unreserved', 'as label');
export const EXTRACT = keyword('extract', 'column_name', 'as label');
export const FALSE = keyword('false', 'reserved', 'as label', 'FALSE_P');
export const FAMILY = keyword('family', 'unreserved', 'as label');
export const FETCH = keyword('fetch', 'reserved', 'as label');
export const FILTER = keyword('filter', 'unreserved', 'as label');
export const FIRST = keyword('first', 'unreserved', 'as label', 'FIRST_P');
export const FLOAT = keyword('float', 'column_name', 'as label', 'FLOAT_P');
export const FOLLOWING = keyword('following', 'unreserved', 'as label');
export const FOR = keyword('for', 'reserved', 'as label');
export const FORCE = keyword('force', 'unreserved', 'as label');
export const FOREIGN = keyword('foreign', 'reserved', 'as label');
export const FORWARD = keyword('forward', 'unreserved', 'as label');
export const FREEZE = keyword('freeze', 'type_function_name', 'as label');
export const FROM = keyword('from', 'reserved', 'as label');
export const FULL = keyword('full', 'type_function_name', 'as label');
export const FUNCTION = keyword('function', 'unreserved', 'as label');
export const FUNCTIONS = keyword('functions', 'unreserved', 'as label');
export const GENERATED = keyword('generated', 'type_function_name', 'as label');
export const GLOB = keyword('glob', 'type_function_name', 'as label');
export const GLOBAL = keyword('global', 'unreserved', 'as label');
export const GRANT = keyword('grant', 'unreserved', 'as label');
export const GRANTED = keyword('granted', 'unreserved', 'as label');
export const GROUP = keyword('group', 'reserved', 'as label', 'GROUP_P');
export const GROUPING = keyword('grouping', 'column_name', 'as label');
export const GROUPING_ID = keyword('grouping_id', 'column_name', 'as label');
export const GROUPS = keyword('groups', 'unreserved', 'as label');
export const HANDLER = keyword('handler', 'unreserved', 'as label');
export const HAVING = keyword('having', 'reserved', 'as label');
export const HEADER = keyword('header', 'unreserved', 'as label', 'HEADER_P');
export const HOLD = keyword('hold', 'unreserved', 'as label');
export const HOUR = keyword('hour', 'unreserved', 'as label', 'HOUR_P');
export const HOURS = keyword('hours', 'unreserved', 'as label', 'HOURS_P');
export const IDENTITY = keyword('identity', 'unreserved', 'as label', 'IDENTITY_P');
export const IF = keyword('if', 'unreserved', 'as label', 'IF_P');
export const IGNORE = keyword('ignore', 'unreserved', 'as label', 'IGNORE_P');
export const ILIKE = keyword('ilike', 'type_function_name', 'as label');
export const IMMEDIATE = keyword('immediate', 'unreserved', 'as label');
export const IMMUTABLE = keyword('immutable', 'unreserved', 'as label');
export const IMPLICIT = keyword('implicit', 'unreserved', 'as label', 'IMPLICIT_P');
export const IMPORT = keyword('import', 'unreserved', 'as label', 'IMPORT_P');
export const IN = keyword('in', 'reserved', 'as label', 'IN_P');
export const INCLUDE = keyword('include', 'unreserved', 'as label', 'INCLUDE_P');
export const INCLUDING = keyword('including', 'unreserved', 'as label');
export const INCREMENT = keyword('increment', 'unreserved', 'as label');
export const INDEX = keyword('index', 'unreserved', 'as label');
export const INDEXES = keyword('indexes', 'unreserved', 'as label');
export const INHERIT = keyword('inherit', 'unreserved', 'as label');
export const INHERITS = keyword('inherits', 'unreserved', 'as label');
export const INITIALLY = keyword('initially', 'reserved', 'as label');
export const INLINE = keyword('inline', 'unreserved', 'as label', 'INLINE_P');
export const INNER = keyword('inner', 'type_function_name', 'as label', 'INNER_P');
export const INOUT = keyword('inout', 'column_name', 'as label');
export const INPUT = keyword('input', 'unreserved', 'as label', 'INPUT_P');
export const INSENSITIVE = keyword('insensitive', 'unreserved', 'as label');
export const INSERT = keyword('insert', 'unreserved', 'as label');
export const INSTALL = keyword('install', 'unreserved', 'as label');
export const INSTEAD = keyword('instead', 'unreserved', 'as label');
export const INT = keyword('int', 'column_name', 'as label', 'INT_P');
export const INTEGER = keyword('integer', 'column_name', 'as label');
export const INTERSECT = keyword('intersect', 'reserved', 'as label');
export const INTERVAL = keyword('interval', 'column_name', 'as label');
export const INTO = keyword('into', 'reserved', 'as label');
export const INVOKER = keyword('invoker', 'unreserved', 'as label');
export const IS = keyword('is', 'type_function_name', 'as label');
export const ISNULL = keyword('isnull', 'type_function_name', 'as label');
export const ISOLATION = keyword('isolation', 'unreserved', 'as label');
export const JOIN = keyword('join', 'type_function_name', 'as label');
export const JSON = keyword('json', 'unreserved', 'as label');
export const KEY = keyword('key', 'unreserved', 'as label');
export const LABEL = keyword('label', 'unreserved', 'as label');
export const LAMBDA = keyword('lambda', 'reserved', 'as label');
export const LANGUAGE = keyword('language', 'unreserved', 'as label');
export const LARGE = keyword('large', 'unreserved', 'as label', 'LARGE_P');
export const LAST = keyword('last', 'unreserved', 'as label', 'LAST_P');
export const LATERAL = keyword('lateral', 'reserved', 'as label', 'LATERAL_P');
export const LEADING = keyword('leading', 'reserved', 'as label');
export const LEAKPROOF = keyword('leakproof', 'unreserved', 'as label');
export const LEFT = keyword('left', 'type_function_name', 'as label');
export const LEVEL = keyword('level', 'unreserved', 'as label');
export const LIKE = keyword('like', 'type_function_name', 'as label');
export const LIMIT = keyword('limit', 'reserved', 'as label');
export const LISTEN = keyword('listen', 'unreserved', 'as label');
export const LOAD = keyword('load', 'unreserved', 'as label');
export const LOCAL = keyword('local', 'unreserved', 'as label');
export const LOCATION = keyword('location', 'unreserved', 'as label');
export const LOCK = keyword('lock', 'unreserved', 'as label', 'LOCK_P');
export const LOCKED = keyword('locked', 'unreserved', 'as label');
export const LOGGED = keyword('logged', 'unreserved', 'as label');
export const MACRO = keyword('macro', 'unreserved', 'as label');
export const MAP = keyword('map', 'type_function_name', 'as label');
export const MAPPING = keyword('mapping', 'unreserved', 'as label');
export const MATCH = keyword('match', 'unreserved', 'as label');
export const MATCHED = keyword('matched', 'unreserved', 'as label');
export const MATERIALIZED = keyword('materialized', 'unreserved', 'as label');
export const MAXVALUE = keyword('maxvalue', 'unreserved', 'as label');
export const MERGE = keyword('merge', 'unreserved', 'as label');
export const METHOD = keyword('method', 'unreserved', 'as label');
export const MICROSECOND = keyword('microsecond', 'unreserved', 'as label', 'MICROSECOND_P');
export const MICROSECONDS = keyword('microseconds', 'unreserved', 'as label', 'MICROSECONDS_P');
export const MILLENNIA = keyword('millennia', 'unreserved', 'as label', 'MILLENNIA_P');
export const MILLENNIUM = keyword('millennium', 'unreserved', 'as label', 'MILLENNIUM_P');
export const MILLISECOND = keyword('millisecond', 'unreserved', 'as label', 'MILLISECOND_P');
export const MILLISECONDS = keyword('milliseconds', 'unreserved', 'as label', 'MILLISECONDS_P');
export const MINUTE = keyword('minute', 'unreserved', 'as label', 'MINUTE_P');
export const MINUTES = keyword('minutes', 'unreserved', 'as label', 'MINUTES_P');
export const MINVALUE = keyword('minvalue', 'unreserved', 'as label');
export const MODE = keyword('mode', 'unreserved', 'as label');
export const MONTH = keyword('month', 'unreserved', 'as label', 'MONTH_P');
export const MONTHS = keyword('months', 'unreserved', 'as label', 'MONTHS_P');
export const MOVE = keyword('move', 'unreserved', 'as label');
export const NAME = keyword('name', 'unreserved', 'as label', 'NAME_P');
export const NAMES = keyword('names', 'unreserved', 'as label');
export const NATIONAL = keyword('national', 'column_name', 'as label');
export const NATURAL = keyword('natural', 'type_function_name', 'as label');
export const NCHAR = keyword('nchar', 'column_name', 'as label');
export const NEW = keyword('new', 'unreserved', 'as label');
export const NEXT = keyword('next', 'unreserved', 'as label');
export const NO = keyword('no', 'unreserved', 'as label');
export const NONE = keyword('none', 'column_name', 'as label');
export const NOT = keyword('not', 'reserved', 'as label');
export const NOTHING = keyword('nothing', 'unreserved', 'as label');
export const NOTIFY = keyword('notify', 'unreserved', 'as label');
export const NOTNULL = keyword('notnull', 'type_function_name', 'as label');
export const NOWAIT = keyword('nowait', 'unreserved', 'as label');
export const NULL = keyword('null', 'reserved', 'as label', 'NULL_P');
export const NULLIF = keyword('nullif', 'column_name', 'as label');
export const NULLS = keyword('nulls', 'unreserved', 'as label', 'NULLS_P');
export const NUMERIC = keyword('numeric', 'column_name', 'as label');
export const OBJECT = keyword('object', 'unreserved', 'as label', 'OBJECT_P');
export const OF = keyword('of', 'unreserved', 'as label');
export const OFF = keyword('off', 'unreserved', 'as label');
export const OFFSET = keyword('offset', 'reserved', 'as label');
export const OIDS = keyword('oids', 'unreserved', 'as label');
export const OLD = keyword('old', 'unreserved', 'as label');
export const ON = keyword('on', 'reserved', 'as label');
export const ONLY = keyword('only', 'reserved', 'as label');
export const OPERATOR = keyword('operator', 'unreserved', 'as label');
export const OPTION = keyword('option', 'unreserved', 'as label');
export const OPTIONS = keyword('options', 'unreserved', 'as label');
export const OR = keyword('or', 'reserved', 'as label');
export const ORDER = keyword('order', 'reserved', 'as label');
export const ORDINALITY = keyword('ordinality', 'unreserved', 'as label');
export const OTHERS = keyword('others', 'unreserved', 'as label');
export const OUT = keyword('out', 'column_name', 'as label', 'OUT_P');
export const OUTER = keyword('outer', 'type_function_name', 'as label', 'OUTER_P');
export const OVER = keyword('over', 'unreserved', 'as label');
export const OVERLAPS = keyword('overlaps', 'type_function_name', 'as label');
export const OVERLAY = keyword('overlay', 'column_name', 'as label');
export const OVERRIDING = keyword('overriding', 'unreserved', 'as label');
export const OWNED = keyword('owned', 'unreserved', 'as label');
export const OWNER = keyword('owner', 'unreserved', 'as label');
export const PARALLEL = keyword('parallel', 'unreserved', 'as label');
export const PARSER = keyword('parser', 'unreserved', 'as label');
export const PARTIAL = keyword('partial', 'unreserved', 'as label');
export const PARTITION = keyword('partition', 'unreserved', 'as label');
export const PARTITIONED = keyword('partitioned', 'unreserved', 'as label');
export const PASSING = keyword('passing', 'unreserved', 'as label');
export const PASSWORD = keyword('password', 'unreserved', 'as label');
export const PERCENT = keyword('percent', 'unreserved', 'as label');
export const PERSISTENT = keyword('persistent', 'unreserved', 'as label');
export const PIVOT = keyword('pivot', 'reserved', 'as label');
export const PIVOT_LONGER = keyword('pivot_longer', 'reserved', 'as label');
export const PIVOT_WIDER = keyword('pivot_wider', 'reserved', 'as label');
export const PLACING = keyword('placing', 'reserved', 'as label');
export const PLANS = keyword('plans', 'unreserved', 'as label');
export const POLICY = keyword('policy', 'unreserved', 'as label');
export const POSITION = keyword('position', 'column_name', 'as label');
export const POSITIONAL = keyword('positional', 'type_function_name', 'as label');
export const PRAGMA = keyword('pragma', 'unreserved', 'as label', 'PRAGMA_P');
export const PRECEDING = keyword('preceding', 'unreserved', 'as label');
export const PRECISION = keyword('precision', 'column_name', 'as label');
export const PREPARE = keyword('prepare', 'unreserved', 'as label');
export const PREPARED = keyword('prepared', 'unreserved', 'as label');
export const PRESERVE = keyword('preserve', 'unreserved', 'as label');
export const PRIMARY = keyword('primary', 'reserved', 'as label');
export const PRIOR = keyword('prior', 'unreserved', 'as label');
export const PRIVILEGES = keyword('privileges', 'unreserved', 'as label');
export const PROCEDURAL = keyword('procedural', 'unreserved', 'as label');
export const PROCEDURE = keyword('procedure', 'unreserved', 'as label');
export const PROGRAM = keyword('program', 'unreserved', 'as label');
export const PUBLICATION = keyword('publication', 'unreserved', 'as label');
export const QUALIFY = keyword('qualify', 'reserved', 'as label');
export const QUARTER = keyword('quarter', 'unreserved', 'as label', 'QUARTER_P');
export const QUARTERS = keyword('quarters', 'unreserved', 'as label', 'QUARTERS_P');
export const QUOTE = keyword('quote', 'unreserved', 'as label');
export const RANGE = keyword('range', 'unreserved', 'as label');
export const READ = keyword('read', 'unreserved', 'as label', 'READ_P');
export const REAL = keyword('real', 'column_name', 'as label');
export const REASSIGN = keyword('reassign', 'unreserved', 'as label');
export const RECHECK = keyword('recheck', 'unreserved', 'as label');
export const RECURSIVE = keyword('recursive', 'unreserved', 'as label');
export const REF = keyword('ref', 'unreserved', 'as label');
export const REFERENCES = keyword('references', 'reserved', 'as label');
export const REFERENCING = keyword('referencing', 'unreserved', 'as label');
export const REFRESH = keyword('refresh', 'unreserved', 'as label');
export const REINDEX = keyword('reindex', 'unreserved', 'as label');
export const RELATIVE = keyword('relative', 'unreserved', 'as label', 'RELATIVE_P');
export const RELEASE = keyword('release', 'unreserved', 'as label');
export const RENAME = keyword('rename', 'unreserved', 'as label');
export const REPEATABLE = keyword('repeatable', 'unreserved', 'as label');
export const REPLACE = keyword('replace', 'unreserved', 'as label');
export const REPLICA = keyword('replica', 'unreserved', 'as label');
export const RESET = keyword('reset', 'unreserved', 'as label');
export const RESPECT = keyword('respect', 'unreserved', 'as label', 'RESPECT_P');
export const RESTART = keyword('restart', 'unreserved', 'as label');
export const RESTRICT = keyword('restrict', 'unreserved', 'as label');
export const RETURNING = keyword('returning', 'reserved', 'as label');
export const RETURNS = keyword('returns', 'unreserved', 'as label');
export const REVOKE = keyword('revoke', 'unreserved', 'as label');
export const RIGHT = keyword('right', 'type_function_name', 'as label');
export const ROLE = keyword('role', 'unreserved', 'as label');
export const ROLLBACK = keyword('rollback', 'unreserved', 'as label');
export const ROLLUP = keyword('rollup', 'unreserved', 'as label');
export const ROW = keyword('row', 'column_name', 'as label');
export const ROWS = keyword('rows', 'unreserved', 'as label');
export const RULE = keyword('rule', 'unreserved', 'as label');
export const SAMPLE = keyword('sample', 'unreserved', 'as label');
export const SAVEPOINT = keyword('savepoint', 'unreserved', 'as label');
export const SCHEMA = keyword('schema', 'unreserved', 'as label');
export const SCHEMAS = keyword('schemas', 'unreserved', 'as label');
export const SCOPE = keyword('scope', 'unreserved', 'as label');
export const SCROLL = keyword('scroll', 'unreserved', 'as label');
export const SEARCH = keyword('search', 'unreserved', 'as label');
export const SECOND = keyword('second', 'unreserved', 'as label', 'SECOND_P');
export const SECONDS = keyword('seconds', 'unreserved', 'as label', 'SECONDS_P');
export const SECRET = keyword('secret', 'unreserved', 'as label');
export const SECURITY = keyword('security', 'unreserved', 'as label');
export const SELECT = keyword('select', 'reserved', 'as label');
export const SEMI = keyword('semi', 'type_function_name', 'as label');
export const SEQUENCE = keyword('sequence', 'unreserved', 'as label');
export const SEQUENCES = keyword('sequences', 'unreserved', 'as label');
export const SERIALIZABLE = keyword('serializable', 'unreserved', 'as label');
export const SERVER = keyword('server', 'unreserved', 'as label');
export const SESSION = keyword('session', 'unreserved', 'as label');
export const SET = keyword('set', 'unreserved', 'as label');
export const SETOF = keyword('setof', 'column_name', 'as label');
export const SETS = keyword('sets', 'unreserved', 'as label');
export const SHARE = keyword('share', 'unreserved', 'as label');
export const SHOW = keyword('show', 'reserved', 'as label');
export const SIMILAR = keyword('similar', 'type_function_name', 'as label');
export const SIMPLE = keyword('simple', 'unreserved', 'as label');
export const SKIP = keyword('skip', 'unreserved', 'as label');
export const SMALLINT = keyword('smallint', 'column_name', 'as label');
export const SNAPSHOT = keyword('snapshot', 'unreserved', 'as label');
export const SOME = keyword('some', 'reserved', 'as label');
export const SORTED = keyword('sorted', 'unreserved', 'as label');
export const SOURCE = keyword('source', 'unreserved', 'as label', 'SOURCE_P');
export const SQL = keyword('sql', 'unreserved', 'as label', 'SQL_P');
export const STABLE = keyword('stable', 'unreserved', 'as label');
export const STANDALONE = keyword('standalone', 'unreserved', 'as label', 'STANDALONE_P');
export const START = keyword('start', 'unreserved', 'as label');
export const STATEMENT = keyword('statement', 'unreserved', 'as label');
export const STATISTICS = keyword('statistics', 'unreserved', 'as label');
export const STDIN = keyword('stdin', 'unreserved', 'as label');
export const STDOUT = keyword('stdout', 'unreserved', 'as label');
export const STORAGE = keyword('storage', 'unreserved', 'as label');
export const STORED = keyword('stored', 'unreserved', 'as label');
export const STRICT = keyword('strict', 'unreserved', 'as label', 'STRICT_P');
export const STRIP = keyword('strip', 'unreserved', 'as label', 'STRIP_P');
export const STRUCT = keyword('struct', 'type_function_name', 'as label');
export const SUBSCRIPTION = keyword('subscription', 'unreserved', 'as label');
export const SUBSTRING = keyword('substring', 'column_name', 'as label');
export const SUMMARIZE = keyword('summarize', 'reserved', 'as label');
export const SYMMETRIC = keyword('symmetric', 'reserved', 'as label');
export const SYSID = keyword('sysid', 'unreserved', 'as label');
export const SYSTEM = keyword('system', 'unreserved', 'as label', 'SYSTEM_P');
export const TABLE = keyword('table', 'reserved', 'as label');
export const TABLES = keyword('tables', 'unreserved', 'as label');
export const TABLESAMPLE = keyword('tablesample', 'type_function_name', 'as label');
export const TABLESPACE = keyword('tablespace', 'unreserved', 'as label');
export const TARGET = keyword('target', 'unreserved', 'as label', 'TARGET_P');
export const TEMP = keyword('temp', 'unreserved', 'as label');
export const TEMPLATE = keyword('template', 'unreserved', 'as label');
export const TEMPORARY = keyword('temporary', 'unreserved', 'as label');
export const TEXT = keyword('text', 'unreserved', 'as label', 'TEXT_P');
export const THEN = keyword('then', 'reserved', 'as label');
export const TIES = keyword('ties', 'unreserved', 'as label');
export const TIME = keyword('time', 'column_name', 'as label');
export const TIMESTAMP = keyword('timestamp', 'column_name', 'as label');
export const TO = keyword('to', 'reserved', 'as label');
export const TRAILING = keyword('trailing', 'reserved', 'as label');
export const TRANSACTION = keyword('transaction', 'unreserved', 'as label');
export const TRANSFORM = keyword('transform', 'unreserved', 'as label');
export const TREAT = keyword('treat', 'column_name', 'as label');
export const TRIGGER = keyword('trigger', 'unreserved', 'as label');
export const TRIM = keyword('trim', 'column_name', 'as label');
export const TRUE = keyword('true', 'reserved', 'as label', 'TRUE_P');
export const TRUNCATE = keyword('truncate', 'unreserved', 'as label');
export const TRUSTED = keyword('trusted', 'unreserved', 'as label');
export const TRY_CAST = keyword('try_cast', 'type_function_name', 'as label');
export const TYPE = keyword('type', 'unreserved', 'as label', 'TYPE_P');
export const TYPES = keyword('types', 'unreserved', 'as label', 'TYPES_P');
export const UNBOUNDED = keyword('unbounded', 'unreserved', 'as label');
export const UNCOMMITTED = keyword('uncommitted', 'unreserved', 'as label');
export const UNENCRYPTED = keyword('unencrypted', 'unreserved', 'as label');
export const UNION = keyword('union', 'reserved', 'as label');
export const UNIQUE = keyword('unique', 'reserved', 'as label');
export const UNKNOWN = keyword('unknown', 'unreserved', 'as label');
export const UNLISTEN = keyword('unlisten', 'unreserved', 'as label');
export const UNLOGGED = keyword('unlogged', 'unreserved', 'as label');
export const UNPACK = keyword('unpack', 'type_function_name', 'as label');
export const UNPIVOT = keyword('unpivot', 'reserved', 'as label');
export const UNTIL = keyword('until', 'unreserved', 'as label');
export const UPDATE = keyword('update', 'unreserved', 'as label');
export const USE = keyword('use', 'unreserved', 'as label', 'USE_P');
export const USER = keyword('user', 'unreserved', 'as label');
export const USING = keyword('using', 'reserved', 'as label');
export const VACUUM = keyword('vacuum', 'unreserved', 'as label');
export const VALID = keyword('valid', 'unreserved', 'as label');
export const VALIDATE = keyword('validate', 'unreserved', 'as label');
export const VALIDATOR = keyword('validator', 'unreserved', 'as label');
export const VALUE = keyword('value', 'unreserved', 'as label', 'VALUE_P');
export const VALUES = keyword('values', 'column_name', 'as label');
export const VARCHAR = keyword('varchar', 'column_name', 'as label');
export const VARIABLE = keyword('variable', 'unreserved', 'as label', 'VARIABLE_P');
export const VARIADIC = keyword('variadic', 'reserved', 'as label');
export const VARYING = keyword('varying', 'unreserved', 'as label');
export const VERBOSE = keyword('verbose', 'type_function_name', 'as label');
export const VERSION = keyword('version', 'unreserved', 'as label', 'VERSION_P');
export const VIEW = keyword('view', 'unreserved', 'as label');
export const VIEWS = keyword('views', 'unreserved', 'as label');
export const VIRTUAL = keyword('virtual', 'unreserved', 'as label');
export const VOLATILE = keyword('volatile', 'unreserved', 'as label');
export const WEEK = keyword('week', 'unreserved', 'as label', 'WEEK_P');
export const WEEKS = keyword('weeks', 'unreserved', 'as label', 'WEEKS_P');
export const WHEN = keyword('when', 'reserved', 'as label');
export const WHERE = keyword('where', 'reserved', 'as label');
export const WHITESPACE = keyword('whitespace', 'unreserved', 'as label', 'WHITESPACE_P');
export const WINDOW = keyword('window', 'reserved', 'as label');
export const WITH = keyword('with', 'reserved', 'as label');
export const WITHIN = keyword('within', 'unreserved', 'as label');
export const WITHOUT = keyword('without', 'unreserved', 'as label');
export const WORK = keyword('work', 'unreserved', 'as label');
export const WRAPPER = keyword('wrapper', 'unreserved', 'as label');
export const WRITE = keyword('write', 'unreserved', 'as label', 'WRITE_P');
export const XML = keyword('xml', 'unreserved', 'as label', 'XML_P');
export const XMLATTRIBUTES = keyword('xmlattributes', 'column_name', 'as label');
export const XMLCONCAT = keyword('xmlconcat', 'column_name', 'as label');
export const XMLELEMENT = keyword('xmlelement', 'column_name', 'as label');
export const XMLEXISTS = keyword('xmlexists', 'column_name', 'as label');
export const XMLFOREST = keyword('xmlforest', 'column_name', 'as label');
export const XMLNAMESPACES = keyword('xmlnamespaces', 'column_name', 'as label');
export const XMLPARSE = keyword('xmlparse', 'column_name', 'as label');
export const XMLPI = keyword('xmlpi', 'column_name', 'as label');
export const XMLROOT = keyword('xmlroot', 'column_name', 'as label');
export const XMLSERIALIZE = keyword('xmlserialize', 'column_name', 'as label');
export const XMLTABLE = keyword('xmltable', 'column_name', 'as label');
export const YEAR = keyword('year', 'unreserved', 'as label', 'YEAR_P');
export const YEARS = keyword('years', 'unreserved', 'as label', 'YEARS_P');
export const YES = keyword('yes', 'unreserved', 'as label', 'YES_P');
export const ZONE = keyword('zone', 'unreserved', 'as label');

/*
 * The grammar thinks these are keywords, but they are not in the kwlist.h
 * list and so can never be entered directly.  The filter in parser.c
 * creates these tokens when required (based on looking one token ahead).
 *
 * NOT_LA exists so that productions such as NOT LIKE can be given the same
 * precedence as LIKE; otherwise they'd effectively have the same precedence
 * as NOT, at least with respect to their left-hand subexpression.
 * NULLS_LA and WITH_LA are needed to make the grammar LALR(1).
 */
export const NOT_LA = token('NOT_LA');
export const NULLS_LA = token('NULLS_LA');
export const WITH_LA = token('WITH_LA');

export const POSTFIXOP = precedenceName('POSTFIXOP');
export const UMINUS = precedenceName('UMINUS');

/* Precedence: lowest to highest */
export const precedence = [
	left(SINGLE_COLON),
	nonAssociative(SET), /* see */
	left(UNION, EXCEPT),
	left(INTERSECT),
	left('->', '->>'),
	left(OR),
	left(AND),
	right(NOT),
	nonAssociative(IS, ISNULL, NOTNULL), /* IS sets precedence for IS NULL, etc */
	nonAssociative('<', '>', '=', '<=', '>=', '<>'),
	nonAssociative(BETWEEN, IN, GLOB, LIKE, ILIKE, SIMILAR, NOT_LA),
	nonAssociative(ESCAPE), /* ESCAPE must be just above LIKE/ILIKE/SIMILAR */
	left(POSTFIXOP), /* dummy for postfix Op rules */
	/*
	 * To support target_el without AS, we must give IDENT an explicit priority
	 * between POSTFIXOP and Op.  We can safely assign the same priority to
	 * various unreserved keywords as needed to resolve ambiguities (this can't
	 * have any bad effects since obviously the keywords will still behave the
	 * same as if they weren't keywords).  We need to do this for PARTITION,
	 * RANGE, ROWS to support opt_existing_window_name; and for RANGE, ROWS
	 * so that they can follow a_expr without creating postfix-operator problems;
	 * for GENERATED so that it can follow b_expr;
	 * and for NULL so that it can follow b_expr in without creating
	 * postfix-operator problems.
	 *
	 * To support CUBE and ROLLUP in GROUP BY without reserving them, we give them
	 * an explicit priority lower than '(', so that a rule with CUBE '(' will shift
	 * rather than reducing a conflicting rule that takes CUBE as a function name.
	 * Using the same precedence as IDENT seems right for the reasons given above.
	 *
	 * The frame_bound productions UNBOUNDED PRECEDING and UNBOUNDED FOLLOWING
	 * are even messier: since UNBOUNDED is an unreserved keyword (per spec!),
	 * there is no principled way to distinguish these from the productions
	 * a_expr PRECEDING/FOLLOWING.  We hack this up by giving UNBOUNDED slightly
	 * lower precedence than PRECEDING and FOLLOWING.  At present this doesn't
	 * appear to cause UNBOUNDED to be treated differently from other unreserved
	 * keywords anywhere else in the grammar, but it's definitely risky.  We can
	 * blame any funny behavior of UNBOUNDED on the SQL standard, though.
	 */
	nonAssociative(UNBOUNDED), /* ideally should have same precedence as IDENT */
	nonAssociative(IDENT, GENERATED, NULL, PARTITION, RANGE, ROWS, GROUPS, PRECEDING, FOLLOWING, CUBE, ROLLUP, ENUM),
	left(Op, OPERATOR), /* multi-character ops and user-defined operators */
	left('+', '-'),
	left('*', '/', '%', '//'),
	left('^', '**'),
	/* Unary Operators */
	left(AT), /* sets precedence for AT TIME ZONE */
	left(COLLATE),
	right(UMINUS),
	left('[', ']'),
	left('(', ')'),
	left('::'),
	left('.'),
	/*
	 * These might seem to be low-precedence, but actually they are not part
	 * of the arithmetic hierarchy at all in their use as JOIN operators.
	 * We make them high-precedence to support their use as function names.
	 * They wouldn't be given a precedence at all, were it not that we need
	 * left-associativity among the JOIN rules themselves.
	 */
	left(JOIN, CROSS, LEFT, FULL, RIGHT, INNER, NATURAL, POSITIONAL, PIVOT, UNPIVOT, ANTI, SEMI, ASOF),
	/* kluge to keep from causing shift/reduce conflicts */
	right(PRESERVE, STRIP, IGNORE, RESPECT),
];

/*
 *	The target production for the whole parse.
 */
// grammar.y line 178
export const stmtblock = rule(() => stmtmulti);

/*
 * At top level, we wrap each stmt with a PGRawStmt node carrying start location
 * and length of the stmt's text.  Notice that the start loc/len are driven
 * entirely from semicolon locations (@2).  It would seem natural to use
 * @1 or @3 to get the true start location of a stmt, but that doesn't work
 * for statements that can start with empty nonterminals (opt_with_clause is
 * the main offender here); as noted in the comments for YYLLOC_DEFAULT,
 * we'd get -1 for the location in such cases.
 * We also take care to discard empty statements entirely.
 */
// grammar.y line 194
export const stmtmulti = rule(() => choice(sequence(stmtmulti, ';', stmt), stmt));

// statements.list
export const stmt = rule(() => optional(choice(
	AlterDatabaseStmt, AlterObjectSchemaStmt, AlterSeqStmt, AlterTableStmt, AnalyzeStmt, AttachStmt, CallStmt,
	CheckPointStmt, CommentOnStmt, CopyStmt, CreateAsStmt, CreateFunctionStmt, CreateSchemaStmt, CreateSecretStmt,
	CreateSeqStmt, CreateStmt, CreateTypeStmt, DeallocateStmt, DeleteStmt, DetachStmt, DropSecretStmt, DropStmt,
	ExecuteStmt, ExplainStmt, ExportStmt, ImportStmt, IndexStmt, InsertStmt, LoadStmt, MergeIntoStmt, PragmaStmt,
	PrepareStmt, RenameStmt, SelectStmt, TransactionStmt, UpdateExtensionsStmt, UpdateStmt, UseStmt, VacuumStmt,
	VariableResetStmt, VariableSetStmt, VariableShowStmt, ViewStmt,
)));

/*****************************************************************************
 *
 * Alter Database Statement
 *
 *****************************************************************************/
// statements/alter_database.y line 6
export const AlterDatabaseStmt = rule(() => choice(
	sequence(ALTER, DATABASE, ColId, SET, IDENT, TO, ColId),
	sequence(ALTER, DATABASE, IF, EXISTS, ColId, SET, IDENT, TO, ColId),
));

/*****************************************************************************
 *
 * ALTER THING name SET SCHEMA name
 *
 *****************************************************************************/
// statements/alter_schema.y line 6
export const AlterObjectSchemaStmt = rule(() => choice(
	sequence(ALTER, TABLE, relation_expr, SET, SCHEMA, name),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, SET, SCHEMA, name),
	sequence(ALTER, SEQUENCE, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, SEQUENCE, IF, EXISTS, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, VIEW, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, VIEW, IF, EXISTS, qualified_name, SET, SCHEMA, name),
));

/*****************************************************************************
 *
 *		QUERY :
 *				CREATE SEQUENCE seqname
 *				ALTER SEQUENCE seqname
 *
 *****************************************************************************/
// statements/alter_sequence.y line 8
export const AlterSeqStmt = rule(() => choice(
	sequence(ALTER, SEQUENCE, qualified_name, SeqOptList),
	sequence(ALTER, SEQUENCE, IF, EXISTS, qualified_name, SeqOptList),
));

// statements/alter_sequence.y line 29
export const SeqOptList = rule(() => list(SeqOptElem));

// statements/alter_sequence.y line 34
export const opt_with = rule(() => optional(choice(WITH, WITH_LA)));

// statements/alter_sequence.y line 40
export const NumericOnly = rule(() => choice(FCONST, sequence('+', FCONST), sequence('-', FCONST), SignedIconst));

// statements/alter_sequence.y line 52
export const SeqOptElem = rule(() => choice(
	sequence(AS, SimpleTypename),
	sequence(CACHE, NumericOnly),
	CYCLE,
	sequence(NO, CYCLE),
	sequence(INCREMENT, opt_by, NumericOnly),
	sequence(MAXVALUE, NumericOnly),
	sequence(MINVALUE, NumericOnly),
	sequence(NO, MAXVALUE),
	sequence(NO, MINVALUE),
	sequence(OWNED, BY, any_name),
	sequence(SEQUENCE, NAME, any_name),
	sequence(START, opt_with, NumericOnly),
	RESTART,
	sequence(RESTART, opt_with, NumericOnly),
));

// statements/alter_sequence.y line 112
export const opt_by = rule(() => optional(BY));

// statements/alter_sequence.y line 117
export const SignedIconst = rule(() => choice(Iconst, sequence('+', Iconst), sequence('-', Iconst)));

/*****************************************************************************
 *
 *	ALTER [ TABLE | INDEX | SEQUENCE | VIEW | MATERIALIZED VIEW ] variations
 *
 * Note: we accept all subcommands for each of the five variants, and sort
 * out what's really legal at execution time.
 *****************************************************************************/
// statements/alter_table.y line 8
export const AlterTableStmt = rule(() => choice(
	sequence(ALTER, TABLE, relation_expr, alter_table_cmds),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, alter_table_cmds),
	sequence(ALTER, INDEX, qualified_name, alter_table_cmds),
	sequence(ALTER, INDEX, IF, EXISTS, qualified_name, alter_table_cmds),
	sequence(ALTER, SEQUENCE, qualified_name, alter_table_cmds),
	sequence(ALTER, SEQUENCE, IF, EXISTS, qualified_name, alter_table_cmds),
	sequence(ALTER, VIEW, qualified_name, alter_table_cmds),
	sequence(ALTER, VIEW, IF, EXISTS, qualified_name, alter_table_cmds),
));

// statements/alter_table.y line 84
export const alter_identity_column_option_list = rule(() => list(alter_identity_column_option));

// statements/alter_table.y line 92
export const alter_column_default = rule(() => choice(sequence(SET, DEFAULT, a_expr), sequence(DROP, DEFAULT)));

// statements/alter_table.y line 98
export const alter_identity_column_option = rule(() => choice(
	RESTART,
	sequence(RESTART, opt_with, NumericOnly),
	sequence(SET, SeqOptElem),
	sequence(SET, GENERATED, generated_when),
));

// statements/alter_table.y line 125
export const alter_generic_option_list = rule(() => list(alter_generic_option_elem, { separator: ',' }));

// statements/alter_table.y line 137
export const qualify_list = rule(() => list(qualify_el));

// statements/alter_table.y line 142
export const qualify_el = rule(() => sequence('.', attr_name));

// statements/alter_table.y line 149
export const qualified_column = rule(() => choice(ColId, sequence(ColId, qualify_list)));

// statements/alter_table.y line 155
export const qualifiedColumnDef = rule(() => choice(
	sequence(qualified_column, regularColumnDef),
	sequence(qualified_column, generatedColumnDef),
));

// statements/alter_table.y line 171
export const alter_table_cmd = rule(() => choice(
	/* ALTER TABLE <name> ADD <coldef> */
	sequence(ADD, qualifiedColumnDef),
	/* ALTER TABLE <name> ADD IF NOT EXISTS <coldef> */
	sequence(ADD, IF, NOT, EXISTS, qualifiedColumnDef),
	/* ALTER TABLE <name> ADD COLUMN <coldef> */
	sequence(ADD, COLUMN, qualifiedColumnDef),
	/* ALTER TABLE <name> ADD COLUMN IF NOT EXISTS <coldef> */
	sequence(ADD, COLUMN, IF, NOT, EXISTS, qualifiedColumnDef),
	/* ALTER TABLE <name> SET PARTITIONED BY ( <partition_key_list> ) */
	sequence(SET, PARTITIONED, BY, '(', expr_list_opt_comma, ')'),
	/* ALTER TABLE <name> RESET PARTITIONED BY */
	sequence(RESET, PARTITIONED, BY),
	/* ALTER TABLE <name> SET SORTED BY ( <order_key_list> ) */
	sequence(SET, SORTED, BY, '(', sortby_list, ')'),
	/* ALTER TABLE <name> RESET SORTED BY */
	sequence(RESET, SORTED, BY),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> {SET DEFAULT <expr>|DROP DEFAULT} */
	sequence(ALTER, opt_column, ColId, alter_column_default),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> DROP NOT NULL */
	sequence(ALTER, opt_column, ColId, DROP, NOT, NULL),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> SET NOT NULL */
	sequence(ALTER, opt_column, ColId, SET, NOT, NULL),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> SET STATISTICS <SignedIconst> */
	sequence(ALTER, opt_column, ColId, SET, STATISTICS, SignedIconst),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> SET ( column_parameter = value [, ... ] ) */
	sequence(ALTER, opt_column, ColId, SET, reloptions),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> RESET ( column_parameter = value [, ... ] ) */
	sequence(ALTER, opt_column, ColId, RESET, reloptions),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> SET STORAGE <storagemode> */
	sequence(ALTER, opt_column, ColId, SET, STORAGE, ColId),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> ADD GENERATED ... AS IDENTITY ... */
	sequence(ALTER, opt_column, ColId, ADD, GENERATED, generated_when, AS, IDENTITY, OptParenthesizedSeqOptList),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> SET <sequence options>/RESET */
	sequence(ALTER, opt_column, ColId, alter_identity_column_option_list),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> DROP IDENTITY */
	sequence(ALTER, opt_column, ColId, DROP, IDENTITY),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> DROP IDENTITY IF EXISTS */
	sequence(ALTER, opt_column, ColId, DROP, IDENTITY, IF, EXISTS),
	/* ALTER TABLE <name> DROP [COLUMN] IF EXISTS <colname> [RESTRICT|CASCADE] */
	sequence(DROP, opt_column, IF, EXISTS, qualified_column, opt_drop_behavior),
	/* ALTER TABLE <name> DROP [COLUMN] <colname> [RESTRICT|CASCADE] */
	sequence(DROP, opt_column, qualified_column, opt_drop_behavior),
	/*
	 * ALTER TABLE <name> ALTER [COLUMN] <colname> [SET DATA] TYPE <typename>
	 *		[ USING <expression> ] [RESTRICT|CASCADE]
	 */
	sequence(ALTER, opt_column, ColId, opt_set_data, TYPE, opt_Typename, opt_collate_clause, alter_using),
	/* ALTER FOREIGN TABLE <name> ALTER [COLUMN] <colname> OPTIONS */
	sequence(ALTER, opt_column, ColId, alter_generic_options),
	/* ALTER TABLE <name> ADD CONSTRAINT ... */
	sequence(ADD, TableConstraint),
	/* ALTER TABLE <name> ALTER CONSTRAINT ... */
	sequence(ALTER, CONSTRAINT, name, ConstraintAttributeSpec),
	/* ALTER TABLE <name> VALIDATE CONSTRAINT ... */
	sequence(VALIDATE, CONSTRAINT, name),
	/* ALTER TABLE <name> DROP CONSTRAINT IF EXISTS <name> [RESTRICT|CASCADE] */
	sequence(DROP, CONSTRAINT, IF, EXISTS, name, opt_drop_behavior),
	/* ALTER TABLE <name> DROP CONSTRAINT <name> [RESTRICT|CASCADE] */
	sequence(DROP, CONSTRAINT, name, opt_drop_behavior),
	/* ALTER TABLE <name> SET LOGGED  */
	sequence(SET, LOGGED),
	/* ALTER TABLE <name> SET UNLOGGED  */
	sequence(SET, UNLOGGED),
	/* ALTER TABLE <name> SET (...) */
	sequence(SET, reloptions),
	/* ALTER TABLE <name> RESET (...) */
	sequence(RESET, reloptions),
	alter_generic_options,
));

// statements/alter_table.y line 483
export const alter_using = rule(() => optional(sequence(USING, a_expr)));

// statements/alter_table.y line 489
export const alter_generic_option_elem = rule(() => choice(
	generic_option_elem,
	sequence(SET, generic_option_elem),
	sequence(ADD, generic_option_elem),
	sequence(DROP, generic_option_name),
));

// statements/alter_table.y line 511
export const alter_table_cmds = rule(() => list(alter_table_cmd, { separator: ',' }));

// statements/alter_table.y line 517
export const alter_generic_options = rule(() => sequence(OPTIONS, '(', alter_generic_option_list, ')'));

// statements/alter_table.y line 522
export const opt_set_data = rule(() => optional(choice(sequence(SET, DATA), SET)));

/*****************************************************************************
 *
 *		QUERY:
 *				VACUUM
 *				ANALYZE
 *
 *****************************************************************************/
// statements/analyze.y line 8
export const AnalyzeStmt = rule(() => choice(
	sequence(analyze_keyword, opt_verbose),
	sequence(analyze_keyword, opt_verbose, qualified_name, opt_name_list),
));

/*****************************************************************************
 *
 * Attach Statement
 *
 *****************************************************************************/
// statements/attach.y line 6
export const AttachStmt = rule(() => choice(
	sequence(ATTACH, opt_database, Sconst, opt_database_alias, opt_attach_options),
	sequence(ATTACH, IF, NOT, EXISTS, opt_database, Sconst, opt_database_alias, opt_attach_options),
	sequence(ATTACH, OR, REPLACE, opt_database, Sconst, opt_database_alias, opt_attach_options),
));

// statements/attach.y line 36
export const DetachStmt = rule(() => choice(
	sequence(DETACH, ColLabel),
	sequence(DETACH, DATABASE, ColLabel),
	sequence(DETACH, DATABASE, IF, EXISTS, ColLabel),
	sequence(DETACH, IF, EXISTS, ColLabel),
));

// statements/attach.y line 67
export const opt_database = rule(() => optional(DATABASE));

// statements/attach.y line 71
export const opt_database_alias = rule(() => optional(sequence(AS, ColId)));

// statements/attach.y line 76
export const ident_name = rule(() => IDENT);

// statements/attach.y line 78
export const ident_list = rule(() => list(ident_name, { separator: ',' }));

// statements/attach.y line 83
export const generic_opt_arg = rule(() => optional(a_expr));

// statements/attach.y line 88
export const generic_opt_elem = rule(() => sequence(ColLabel, generic_opt_arg));

// statements/attach.y line 95
export const generic_opt_list = rule(() => list(generic_opt_elem, { separator: ',' }));

// statements/attach.y line 106
export const opt_attach_options = rule(() => optional(sequence('(', generic_opt_list, ')')));

/*****************************************************************************
 *
 * CALL <proc_name> [(params, ...)]
 *
 *****************************************************************************/
// statements/call.y line 6
export const CallStmt = rule(() => sequence(CALL, func_application));

/*
 * Checkpoint statement
 */
// statements/checkpoint.y line 4
export const CheckPointStmt = rule(() => choice(
	sequence(FORCE, CHECKPOINT, opt_col_id),
	sequence(CHECKPOINT, opt_col_id),
));

// statements/checkpoint.y line 21
export const opt_col_id = rule(() => optional(ColId));

/*****************************************************************************
 *
 * Create a Comment
 *
 *****************************************************************************/
// statements/comment_on.y line 6
export const CommentOnStmt = rule(() => choice(
	sequence(COMMENT, ON, comment_on_type_any_name, qualified_name, IS, comment_value),
	sequence(COMMENT, ON, COLUMN, a_expr, IS, comment_value),
));

// statements/comment_on.y line 25
export const comment_value = rule(() => choice(Sconst, NULL));

// statements/comment_on.y line 29
export const comment_on_type_any_name = rule(() => choice(
	TABLE,
	SEQUENCE,
	FUNCTION,
	MACRO,
	sequence(MACRO, TABLE),
	VIEW,
	DATABASE,
	INDEX,
	SCHEMA,
	TYPE,
));

/*
 * The production for a qualified relation name has to exactly match the
 * production for a qualified func_name, because in a FROM clause we cannot
 * tell which we are parsing until we see what comes after it ('(' for a
 * func_name, something else for a relation). Therefore we allow 'indirection'
 * which may contain subscripts, and reject that case in the C code.
 */
// statements/common.y line 8
export const qualified_name = rule(() => choice(ColIdOrString, sequence(ColId, indirection)));

/* Column identifier --- names that can be column, table, etc names.
 */
// statements/common.y line 44
export const ColId = rule(() => choice(IDENT, unreserved_keyword, col_name_keyword));

// statements/common.y line 50
export const ColIdOrString = rule(() => choice(ColId, SCONST));

// statements/common.y line 55
export const Sconst = rule(() => SCONST);

// statements/common.y line 58
export const indirection = rule(() => list(indirection_el));

// statements/common.y line 63
export const indirection_el = rule(() => sequence('.', attr_name));

// statements/common.y line 70
export const attr_name = rule(() => ColLabel);

/* Column label --- allowed labels in "AS" clauses.
 * This presently includes *all* Postgres keywords.
 */
// statements/common.y line 75
export const ColLabel = rule(() => choice(IDENT, other_keyword, unreserved_keyword, reserved_keyword));

// statements/copy.y line 1
export const CopyStmt = rule(() => choice(
	sequence(COPY, opt_binary, qualified_name, opt_column_list, opt_oids, copy_from, opt_program, copy_file_name, copy_delimiter, opt_with, copy_options),
	sequence(COPY, '(', SelectStmt, ')', TO, opt_program, copy_file_name, opt_with, copy_options),
	sequence(COPY, FROM, DATABASE, ColId, TO, ColId, copy_database_flag),
));

// statements/copy.y line 60
export const copy_database_flag = rule(() => choice(nothing, sequence('(', SCHEMA, ')'), sequence('(', DATA, ')')));

// statements/copy.y line 66
export const copy_from = rule(() => choice(FROM, TO));

// statements/copy.y line 72
export const copy_delimiter = rule(() => optional(sequence(opt_using, DELIMITERS, Sconst)));

// statements/copy.y line 81
export const copy_generic_opt_arg_list = rule(() => list(copy_generic_opt_arg_list_item, { separator: ',' }));

// statements/copy.y line 93
export const opt_using = rule(() => optional(USING));

// statements/copy.y line 99
export const opt_as = rule(() => optional(AS));

// statements/copy.y line 104
export const opt_program = rule(() => optional(PROGRAM));

// statements/copy.y line 110
export const copy_options = rule(() => choice(copy_opt_list, sequence('(', generic_opt_list, ')')));

// statements/copy.y line 114
export const opt_oids = rule(() => optional(sequence(WITH, OIDS)));

// statements/copy.y line 123
export const copy_opt_list = rule(() => optional(sequence(copy_opt_list, copy_opt_item)));

// statements/copy.y line 129
export const opt_binary = rule(() => optional(BINARY));

// statements/copy.y line 138
export const copy_opt_item = rule(() => choice(
	BINARY,
	OIDS,
	FREEZE,
	sequence(DELIMITER, opt_as, Sconst),
	sequence(NULL, opt_as, Sconst),
	CSV,
	HEADER,
	sequence(QUOTE, opt_as, Sconst),
	sequence(ESCAPE, opt_as, Sconst),
	sequence(FORCE, QUOTE, columnList),
	sequence(FORCE, QUOTE, '*'),
	sequence(PARTITION, BY, columnList),
	sequence(PARTITION, BY, '*'),
	sequence(FORCE, NOT, NULL, columnList),
	sequence(FORCE, NULL, columnList),
	sequence(ENCODING, Sconst),
));

// statements/copy.y line 206
export const copy_generic_opt_arg_list_item = rule(() => opt_boolean_or_string);

// statements/copy.y line 210
export const copy_file_name = rule(() => choice(
	Sconst,
	STDIN,
	STDOUT,
	sequence(IDENT, '.', ColId),
	IDENT,
	sequence('(', a_expr, ')'),
	param_expr,
));

/*****************************************************************************
 *
 *		QUERY :
 *				CREATE TABLE relname
 *
 *****************************************************************************/
// statements/create.y line 7
export const CreateStmt = rule(() => choice(
	sequence(CREATE, OptTemp, TABLE, qualified_name, '(', OptTableElementList, ')', OptPartitionSortedOptions, OptWith, OnCommitOption),
	sequence(CREATE, OptTemp, TABLE, IF, NOT, EXISTS, qualified_name, '(', OptTableElementList, ')', OptPartitionSortedOptions, OptWith, OnCommitOption),
	sequence(CREATE, OR, REPLACE, OptTemp, TABLE, qualified_name, '(', OptTableElementList, ')', OptPartitionSortedOptions, OptWith, OnCommitOption),
));

// statements/create.y line 84
export const ConstraintAttributeSpec = rule(() => choice(
	nothing,
	sequence(ConstraintAttributeSpec, ConstraintAttributeElem),
));

// statements/create.y line 114
export const def_arg = rule(() => choice(func_type, reserved_keyword, qual_all_Op, NumericOnly, Sconst, NONE));

// statements/create.y line 123
export const OptParenthesizedSeqOptList = rule(() => optional(sequence('(', SeqOptList, ')')));

// statements/create.y line 127
export const generic_option_arg = rule(() => Sconst);

// statements/create.y line 132
export const key_action = rule(() => choice(
	sequence(NO, ACTION),
	RESTRICT,
	CASCADE,
	sequence(SET, NULL),
	sequence(SET, DEFAULT),
));

// statements/create.y line 141
export const ColConstraint = rule(() => choice(
	sequence(CONSTRAINT, name, ColConstraintElem),
	ColConstraintElem,
	ConstraintAttr,
	sequence(COLLATE, any_name),
));

// statements/create.y line 167
export const ColConstraintElem = rule(() => choice(
	sequence(NOT, NULL),
	NULL,
	sequence(UNIQUE, opt_definition),
	sequence(PRIMARY, KEY, opt_definition),
	sequence(CHECK, '(', a_expr, ')', opt_no_inherit),
	sequence(USING, COMPRESSION, name),
	sequence(DEFAULT, b_expr),
	sequence(REFERENCES, qualified_name, opt_column_list, key_match, key_actions),
));

// statements/create.y line 248
export const GeneratedColumnType = rule(() => choice(VIRTUAL, STORED));

// statements/create.y line 253
export const opt_GeneratedColumnType = rule(() => optional(GeneratedColumnType));

// statements/create.y line 258
export const GeneratedConstraintElem = rule(() => choice(
	sequence(GENERATED, generated_when, AS, IDENTITY, OptParenthesizedSeqOptList),
	sequence(GENERATED, generated_when, AS, '(', a_expr, ')', opt_GeneratedColumnType),
	sequence(AS, '(', a_expr, ')', opt_GeneratedColumnType),
));

// statements/create.y line 304
export const generic_option_elem = rule(() => sequence(generic_option_name, generic_option_arg));

// statements/create.y line 312
export const key_update = rule(() => sequence(ON, UPDATE, key_action));

// statements/create.y line 316
export const key_actions = rule(() => optional(choice(
	key_update,
	key_delete,
	sequence(key_update, key_delete),
	sequence(key_delete, key_update),
)));

// statements/create.y line 329
export const OnCommitOption = rule(() => optional(choice(
	sequence(ON, COMMIT, DROP),
	sequence(ON, COMMIT, DELETE, ROWS),
	sequence(ON, COMMIT, PRESERVE, ROWS),
)));

// statements/create.y line 336
export const reloptions = rule(() => sequence('(', reloption_list, ')'));

// statements/create.y line 340
export const opt_no_inherit = rule(() => optional(sequence(NO, INHERIT)));

// statements/create.y line 345
export const TableConstraint = rule(() => choice(sequence(CONSTRAINT, name, ConstraintElem), ConstraintElem));

// statements/create.y line 357
export const TableLikeOption = rule(() => choice(
	COMMENTS, CONSTRAINTS, DEFAULTS, IDENTITY, INDEXES, STATISTICS, STORAGE, ALL,
));

// statements/create.y line 370
export const reloption_list = rule(() => list(reloption_elem, { separator: ',' }));

// statements/create.y line 375
export const ExistingIndex = rule(() => sequence(USING, INDEX, index_name));

// statements/create.y line 379
export const ConstraintAttr = rule(() => choice(
	DEFERRABLE,
	sequence(NOT, DEFERRABLE),
	sequence(INITIALLY, DEFERRED),
	sequence(INITIALLY, IMMEDIATE),
));

/* New non-terminal to handle PARTITIONED BY and SORTED BY in any order */
// statements/create.y line 411
export const OptPartitionSortedOptions = rule(() => optional(sequence(OptPartitionSortedOptions, OptPartitionSortedOption)));

// statements/create.y line 416
export const OptPartitionSortedOption = rule(() => choice(
	sequence(PARTITIONED, BY, '(', expr_list_opt_comma, ')'),
	sequence(SORTED, BY, '(', expr_list_opt_comma, ')'),
));

// statements/create.y line 427
export const OptWith = rule(() => optional(choice(
	sequence(WITH, reloptions),
	sequence(WITH, OIDS),
	sequence(WITHOUT, OIDS),
)));

// statements/create.y line 434
export const definition = rule(() => sequence('(', def_list, ')'));

// statements/create.y line 438
export const TableLikeOptionList = rule(() => optional(choice(
	sequence(TableLikeOptionList, INCLUDING, TableLikeOption),
	sequence(TableLikeOptionList, EXCLUDING, TableLikeOption),
)));

// statements/create.y line 445
export const generic_option_name = rule(() => ColLabel);

// statements/create.y line 450
export const ConstraintAttributeElem = rule(() => choice(
	sequence(NOT, DEFERRABLE),
	DEFERRABLE,
	sequence(INITIALLY, IMMEDIATE),
	sequence(INITIALLY, DEFERRED),
	sequence(NOT, VALID),
	sequence(NO, INHERIT),
));

// statements/create.y line 460
export const regularColumnDef = rule(() => sequence(Typename, ColQualList));

// statements/create.y line 480
export const generatedColumnDef = rule(() => sequence(opt_Typename, GeneratedConstraintElem, ColQualList));

// statements/create.y line 507
export const columnDef = rule(() => choice(sequence(ColId, regularColumnDef), sequence(ColId, generatedColumnDef)));

// statements/create.y line 525
export const def_list = rule(() => list(def_elem, { separator: ',' }));

// statements/create.y line 530
export const index_name = rule(() => ColId);

// statements/create.y line 533
export const TableElement = rule(() => choice(columnDef, TableLikeClause, TableConstraint));

// statements/create.y line 540
export const def_elem = rule(() => choice(sequence(ColLabel, '=', def_arg), ColLabel));

// statements/create.y line 551
export const opt_definition = rule(() => optional(sequence(WITH, definition)));

// statements/create.y line 557
export const OptTableElementList = rule(() => optional(choice(TableElementList, sequence(TableElementList, ','))));

// statements/create.y line 564
export const columnElem = rule(() => ColId);

// statements/create.y line 571
export const opt_column_list = rule(() => optional(sequence('(', columnList, ')')));

// statements/create.y line 577
export const ColQualList = rule(() => optional(sequence(ColQualList, ColConstraint)));

// statements/create.y line 583
export const key_delete = rule(() => sequence(ON, DELETE, key_action));

// statements/create.y line 587
export const reloption_elem = rule(() => choice(
	sequence(ColLabel, '=', a_expr),
	ColLabel,
	sequence(ColLabel, '.', ColLabel, '=', def_arg),
	sequence(ColLabel, '.', ColLabel),
	sequence(Sconst, '=', a_expr), /* for table options with quoted key CREATE .. WITH ('filesize.bytes'= 2048)*/
	Sconst,
));

// statements/create.y line 615
export const columnList = rule(() => list(columnElem, { separator: ',' }));

// statements/create.y line 620
export const columnList_opt_comma = rule(() => choice(columnList, sequence(columnList, ',')));

// statements/create.y line 626
export const func_type = rule(() => choice(
	Typename,
	sequence(type_function_name, attrs, '%', TYPE),
	sequence(SETOF, type_function_name, attrs, '%', TYPE),
));

// statements/create.y line 643
export const ConstraintElem = rule(() => choice(
	sequence(CHECK, '(', a_expr, ')', ConstraintAttributeSpec),
	sequence(UNIQUE, '(', columnList_opt_comma, ')', opt_definition, ConstraintAttributeSpec),
	sequence(UNIQUE, ExistingIndex, ConstraintAttributeSpec),
	sequence(PRIMARY, KEY, '(', columnList_opt_comma, ')', opt_definition, ConstraintAttributeSpec),
	sequence(PRIMARY, KEY, ExistingIndex, ConstraintAttributeSpec),
	sequence(FOREIGN, KEY, '(', columnList_opt_comma, ')', REFERENCES, qualified_name, opt_column_list, key_match, key_actions, ConstraintAttributeSpec),
));

// statements/create.y line 735
export const TableElementList = rule(() => list(TableElement, { separator: ',' }));

// statements/create.y line 747
export const key_match = rule(() => optional(choice(
	sequence(MATCH, FULL),
	sequence(MATCH, PARTIAL),
	sequence(MATCH, SIMPLE),
)));

// statements/create.y line 770
export const TableLikeClause = rule(() => sequence(LIKE, qualified_name, TableLikeOptionList));

// statements/create.y line 781
export const OptTemp = rule(() => optional(choice(
	TEMPORARY,
	TEMP,
	sequence(LOCAL, TEMPORARY),
	sequence(LOCAL, TEMP),
	sequence(GLOBAL, TEMPORARY),
	sequence(GLOBAL, TEMP),
	UNLOGGED,
)));

// statements/create.y line 803
export const generated_when = rule(() => choice(ALWAYS, sequence(BY, DEFAULT)));

/*****************************************************************************
 *
 *		QUERY :
 *				CREATE TABLE relname AS PGSelectStmt [ WITH [NO] DATA ]
 *
 *
 * Note: SELECT ... INTO is a now-deprecated alternative for this.
 *
 *****************************************************************************/
// statements/create_as.y line 10
export const CreateAsStmt = rule(() => choice(
	sequence(CREATE, OptTemp, TABLE, create_as_target, AS, SelectStmt, opt_with_data),
	sequence(CREATE, OptTemp, TABLE, IF, NOT, EXISTS, create_as_target, AS, SelectStmt, opt_with_data),
	sequence(CREATE, OR, REPLACE, OptTemp, TABLE, create_as_target, AS, SelectStmt, opt_with_data),
));

// statements/create_as.y line 53
export const opt_with_data = rule(() => optional(choice(sequence(WITH, DATA), sequence(WITH, NO, DATA))));

// statements/create_as.y line 60
export const create_as_target = rule(() => sequence(qualified_name, opt_column_list, OptPartitionSortedOptions, OptWith, OnCommitOption));

/*****************************************************************************
 *
 * CREATE FUNCTION stmt
 *
  *****************************************************************************/
// statements/create_function.y line 6
export const CreateFunctionStmt = rule(() => choice(
	sequence(CREATE, OptTemp, macro_alias, qualified_name, table_macro_list),
	sequence(CREATE, OptTemp, macro_alias, IF, NOT, EXISTS, qualified_name, table_macro_list),
	sequence(CREATE, OR, REPLACE, OptTemp, macro_alias, qualified_name, table_macro_list),
	sequence(CREATE, OptTemp, macro_alias, qualified_name, macro_definition_list),
	sequence(CREATE, OptTemp, macro_alias, IF, NOT, EXISTS, qualified_name, macro_definition_list),
	sequence(CREATE, OR, REPLACE, OptTemp, macro_alias, qualified_name, macro_definition_list),
));

// statements/create_function.y line 63
export const table_macro_definition = rule(() => sequence(param_list, AS, TABLE, select_no_parens));

// statements/create_function.y line 73
export const table_macro_definition_parens = rule(() => sequence(param_list, AS, TABLE, select_with_parens));

// statements/create_function.y line 83
export const table_macro_list_internal = rule(() => list(table_macro_definition_parens, { separator: ',' }));

// statements/create_function.y line 94
export const table_macro_list = rule(() => choice(table_macro_definition, table_macro_list_internal));

// statements/create_function.y line 102
export const macro_definition = rule(() => sequence(param_list, AS, a_expr));

// statements/create_function.y line 112
export const macro_definition_list = rule(() => list(macro_definition, { separator: ',' }));

// statements/create_function.y line 123
export const macro_alias = rule(() => choice(FUNCTION, MACRO));

// statements/create_function.y line 129
export const param_list = rule(() => choice(
	sequence('(', ')'),
	sequence('(', MacroParameterList, ',', ')'),
	sequence('(', MacroParameterList, ')'),
));

// statements/create_function.y line 144
export const MacroParameterList = rule(() => list(MacroParameter, { separator: ',' }));

// statements/create_function.y line 155
export const MacroParameter = rule(() => choice(
	sequence(param_name, opt_Typename),
	sequence(param_name, opt_Typename, ':=', a_expr),
	sequence(param_name, opt_Typename, '=>', a_expr),
));

/*****************************************************************************
 *
 * Manipulate a schema
 *
 *****************************************************************************/
// statements/create_schema.y line 6
export const CreateSchemaStmt = rule(() => choice(
	sequence(CREATE, SCHEMA, qualified_name, OptSchemaEltList),
	sequence(CREATE, SCHEMA, IF, NOT, EXISTS, qualified_name, OptSchemaEltList),
	sequence(CREATE, OR, REPLACE, SCHEMA, qualified_name, OptSchemaEltList),
));

// statements/create_schema.y line 72
export const OptSchemaEltList = rule(() => optional(sequence(OptSchemaEltList, schema_stmt)));

// statements/create_schema.y line 84
export const schema_stmt = rule(() => choice(CreateStmt, IndexStmt, CreateSeqStmt, ViewStmt));

/*****************************************************************************
 *
 * Create a secret
 *
 *****************************************************************************/
// statements/create_secret.y line 6
export const CreateSecretStmt = rule(() => choice(
	sequence(CREATE, opt_persist, SECRET, opt_secret_name, opt_storage_specifier, '(', create_secret_generic_opt_list, ')'),
	sequence(CREATE, opt_persist, SECRET, IF, NOT, EXISTS, opt_secret_name, opt_storage_specifier, '(', create_secret_generic_opt_list, ')'),
	sequence(CREATE, OR, REPLACE, opt_persist, SECRET, opt_secret_name, opt_storage_specifier, '(', create_secret_generic_opt_list, ')'),
));

// statements/create_secret.y line 39
export const opt_secret_name = rule(() => choice(nothing, ColId));

// statements/create_secret.y line 44
export const opt_persist = rule(() => choice(nothing, TEMPORARY, PERSISTENT));

// statements/create_secret.y line 50
export const opt_storage_specifier = rule(() => choice(nothing, sequence(IN, IDENT)));

// statements/create_secret.y line 56
export const create_secret_generic_opt_arg = rule(() => a_expr);

// statements/create_secret.y line 60
export const create_secret_generic_opt_elem = rule(() => sequence(ColLabel, create_secret_generic_opt_arg));

// statements/create_secret.y line 67
export const create_secret_generic_opt_list = rule(() => list(create_secret_generic_opt_elem, { separator: ',' }));

/*****************************************************************************
 *
 *		QUERY :
 *				CREATE SEQUENCE seqname
 *				ALTER SEQUENCE seqname
 *
 *****************************************************************************/
// statements/create_sequence.y line 8
export const CreateSeqStmt = rule(() => choice(
	sequence(CREATE, OptTemp, SEQUENCE, qualified_name, OptSeqOptList),
	sequence(CREATE, OptTemp, SEQUENCE, IF, NOT, EXISTS, qualified_name, OptSeqOptList),
	sequence(CREATE, OR, REPLACE, OptTemp, SEQUENCE, qualified_name, OptSeqOptList),
));

// statements/create_sequence.y line 42
export const OptSeqOptList = rule(() => optional(SeqOptList));

/*****************************************************************************
 *
 * Create Type Statement
 *
 *****************************************************************************/
// statements/create_type.y line 6
export const CreateTypeStmt = rule(() => choice(
	sequence(CREATE, OptTemp, TYPE, qualified_name, AS, create_type_value),
	sequence(CREATE, OptTemp, TYPE, IF, NOT, EXISTS, qualified_name, AS, create_type_value),
	sequence(CREATE, OR, REPLACE, OptTemp, TYPE, qualified_name, AS, create_type_value),
));

// statements/create_type.y line 33
export const create_type_value = rule(() => choice(
	sequence(ENUM, select_with_parens),
	sequence(ENUM, '(', opt_enum_val_list, ')'),
	Typename,
));

// statements/create_type.y line 67
export const opt_enum_val_list = rule(() => optional(enum_val_list));

// statements/create_type.y line 72
export const enum_val_list = rule(() => list(Sconst, { separator: ',' }));

/*****************************************************************************
 *
 *		QUERY:
 *				DEALLOCATE [PREPARE] <plan_name>
 *
 *****************************************************************************/
// statements/deallocate.y line 7
export const DeallocateStmt = rule(() => choice(
	sequence(DEALLOCATE, name),
	sequence(DEALLOCATE, PREPARE, name),
	sequence(DEALLOCATE, ALL),
	sequence(DEALLOCATE, PREPARE, ALL),
));

/*****************************************************************************
 *
 *		QUERY:
 *				DELETE STATEMENTS
 *
 *****************************************************************************/
// statements/delete.y line 7
export const DeleteStmt = rule(() => choice(
	sequence(opt_with_clause, DELETE, FROM, relation_expr_opt_alias, using_clause, where_or_current_clause, returning_clause),
	sequence(TRUNCATE, opt_table, relation_expr_opt_alias),
));

// statements/delete.y line 31
export const relation_expr_opt_alias = rule(() => choice(
	bindsLike(UMINUS, relation_expr),
	sequence(relation_expr, ColId),
	sequence(relation_expr, AS, ColId),
));

// statements/delete.y line 52
export const where_or_current_clause = rule(() => optional(sequence(WHERE, a_expr)));

// statements/delete.y line 59
export const using_clause = rule(() => optional(sequence(USING, from_list_opt_comma)));

/*****************************************************************************
 *
 *		QUERY:
 *
 *		DROP itemtype [ IF EXISTS ] itemname [, itemname ...]
 *           [ RESTRICT | CASCADE ]
 *
 *****************************************************************************/
// statements/drop.y line 9
export const DropStmt = rule(() => choice(
	sequence(DROP, drop_type_any_name, IF, EXISTS, any_name_list, opt_drop_behavior),
	sequence(DROP, drop_type_any_name, any_name_list, opt_drop_behavior),
	sequence(DROP, drop_type_name, IF, EXISTS, name_list, opt_drop_behavior),
	sequence(DROP, drop_type_name, name_list, opt_drop_behavior),
	sequence(DROP, drop_type_name_on_any_name, name, ON, any_name, opt_drop_behavior),
	sequence(DROP, drop_type_name_on_any_name, IF, EXISTS, name, ON, any_name, opt_drop_behavior),
));

// statements/drop.y line 72
export const drop_type_any_name = rule(() => choice(
	TABLE,
	SEQUENCE,
	FUNCTION,
	MACRO,
	sequence(MACRO, TABLE),
	VIEW,
	sequence(MATERIALIZED, VIEW),
	INDEX,
	sequence(FOREIGN, TABLE),
	COLLATION,
	CONVERSION,
	SCHEMA,
	STATISTICS,
	sequence(TEXT, SEARCH, PARSER),
	sequence(TEXT, SEARCH, DICTIONARY),
	sequence(TEXT, SEARCH, TEMPLATE),
	sequence(TEXT, SEARCH, CONFIGURATION),
	TYPE,
));

// statements/drop.y line 94
export const drop_type_name = rule(() => choice(
	sequence(ACCESS, METHOD),
	sequence(EVENT, TRIGGER),
	EXTENSION,
	sequence(FOREIGN, DATA, WRAPPER),
	PUBLICATION,
	SERVER,
));

// statements/drop.y line 104
export const any_name_list = rule(() => list(any_name, { separator: ',' }));

// statements/drop.y line 110
export const opt_drop_behavior = rule(() => optional(choice(CASCADE, RESTRICT)));

// statements/drop.y line 117
export const drop_type_name_on_any_name = rule(() => choice(POLICY, RULE, TRIGGER));

// statements/drop.y line 122
export const type_name_list = rule(() => list(Typename, { separator: ',' }));

/*****************************************************************************
 *
 * Drop a secret
 *
 *****************************************************************************/
// statements/drop_secret.y line 6
export const DropSecretStmt = rule(() => choice(
	sequence(DROP, opt_persist, SECRET, ColId, opt_storage_drop_specifier),
	sequence(DROP, opt_persist, SECRET, IF, EXISTS, ColId, opt_storage_drop_specifier),
));

// statements/drop_secret.y line 27
export const opt_storage_drop_specifier = rule(() => choice(nothing, sequence(FROM, IDENT)));

/*****************************************************************************
 *
 * EXECUTE <plan_name> [(params, ...)]
 * CREATE TABLE <name> AS EXECUTE <plan_name> [(params, ...)]
 *
 *****************************************************************************/
// statements/execute.y line 7
export const ExecuteStmt = rule(() => choice(
	sequence(EXECUTE, name, execute_param_clause),
	sequence(CREATE, OptTemp, TABLE, create_as_target, AS, EXECUTE, name, execute_param_clause, opt_with_data),
	sequence(CREATE, OptTemp, TABLE, IF, NOT, EXISTS, create_as_target, AS, EXECUTE, name, execute_param_clause, opt_with_data),
));

// statements/execute.y line 51
export const execute_param_expr = rule(() => choice(a_expr, sequence(param_name, ':=', a_expr)));

// statements/execute.y line 65
export const execute_param_list = rule(() => list(execute_param_expr, { separator: ',' }));

// statements/execute.y line 75
export const execute_param_clause = rule(() => optional(sequence('(', execute_param_list, ')')));

/*****************************************************************************
 *
 *		QUERY:
 *				EXPLAIN [ANALYZE] [VERBOSE] query
 *				EXPLAIN ( options ) query
 *
 *****************************************************************************/
// statements/explain.y line 8
export const ExplainStmt = rule(() => choice(
	sequence(EXPLAIN, ExplainableStmt),
	sequence(EXPLAIN, analyze_keyword, opt_verbose, ExplainableStmt),
	sequence(EXPLAIN, VERBOSE, ExplainableStmt),
	sequence(EXPLAIN, '(', explain_option_list, ')', ExplainableStmt),
));

// statements/explain.y line 43
export const opt_verbose = rule(() => optional(VERBOSE));

// statements/explain.y line 49
export const explain_option_arg = rule(() => optional(choice(opt_boolean_or_string, NumericOnly)));

// statements/explain.y line 56
export const ExplainableStmt = rule(() => choice(
	AlterObjectSchemaStmt, AlterSeqStmt, AlterTableStmt, CallStmt, CheckPointStmt, CopyStmt, CreateAsStmt,
	CreateFunctionStmt, CreateSchemaStmt, CreateSeqStmt, CreateStmt, CreateTypeStmt, DeallocateStmt, DeleteStmt,
	DropStmt, ExecuteStmt, IndexStmt, InsertStmt, LoadStmt, MergeIntoStmt, PragmaStmt, PrepareStmt, RenameStmt,
	SelectStmt, TransactionStmt, UpdateStmt, UpdateExtensionsStmt, VacuumStmt, VariableResetStmt, VariableSetStmt,
	VariableShowStmt, ViewStmt,
));

// statements/explain.y line 92
export const NonReservedWord = rule(() => choice(IDENT, unreserved_keyword, other_keyword));

// statements/explain.y line 98
export const NonReservedWord_or_Sconst = rule(() => choice(NonReservedWord, Sconst));

// statements/explain.y line 104
export const explain_option_list = rule(() => list(explain_option_elem, { separator: ',' }));

// statements/explain.y line 116
export const analyze_keyword = rule(() => choice(
	ANALYZE,
	ANALYSE, /* British */
));

// statements/explain.y line 122
export const opt_boolean_or_string = rule(() => choice(
	TRUE,
	FALSE,
	ON,
	/*
	 * OFF is also accepted as a boolean value, but is handled by
	 * the NonReservedWord rule.  The action for booleans and strings
	 * is the same, so we don't need to distinguish them here.
	 */
	NonReservedWord_or_Sconst,
));

// statements/explain.y line 135
export const explain_option_elem = rule(() => sequence(explain_option_name, explain_option_arg));

// statements/explain.y line 143
export const explain_option_name = rule(() => choice(NonReservedWord, analyze_keyword));

/*****************************************************************************
 *
 * EXPORT/IMPORT stmt
 *
 *****************************************************************************/
// statements/export.y line 6
export const ExportStmt = rule(() => choice(
	sequence(EXPORT, DATABASE, Sconst, copy_options),
	sequence(EXPORT, DATABASE, ColId, TO, Sconst, copy_options),
));

// statements/export.y line 32
export const ImportStmt = rule(() => sequence(IMPORT, DATABASE, Sconst));

/*****************************************************************************
 *
 *		QUERY: CREATE INDEX
 *
 * Note: we cannot put TABLESPACE clause after WHERE clause unless we are
 * willing to make TABLESPACE a fully reserved word.
 *****************************************************************************/
// statements/index.y line 8
export const IndexStmt = rule(() => choice(
	sequence(CREATE, opt_unique, INDEX, opt_concurrently, opt_index_name, ON, qualified_name, access_method_clause, '(', index_params, ')', opt_reloptions, where_clause),
	sequence(CREATE, opt_unique, INDEX, opt_concurrently, IF, NOT, EXISTS, index_name, ON, qualified_name, access_method_clause, '(', index_params, ')', opt_reloptions, where_clause),
));

// statements/index.y line 61
export const access_method = rule(() => ColId);

// statements/index.y line 65
export const access_method_clause = rule(() => optional(sequence(USING, access_method)));

// statements/index.y line 71
export const opt_concurrently = rule(() => optional(CONCURRENTLY));

// statements/index.y line 77
export const opt_index_name = rule(() => optional(index_name));

// statements/index.y line 83
export const opt_reloptions = rule(() => optional(sequence(WITH, reloptions)));

// statements/index.y line 88
export const opt_unique = rule(() => optional(UNIQUE));

/*****************************************************************************
 *
 *		QUERY:
 *				INSERT STATEMENTS
 *
 *****************************************************************************/

// statements/insert.y line 8
export const InsertStmt = rule(() => sequence(opt_with_clause, INSERT, opt_or_action, INTO, insert_target, opt_by_name_or_position, insert_rest, opt_on_conflict, returning_clause));

// statements/insert.y line 22
export const insert_rest = rule(() => choice(
	SelectStmt,
	sequence(OVERRIDING, override_kind, VALUE, SelectStmt),
	sequence('(', insert_column_list, ')', SelectStmt),
	sequence('(', insert_column_list, ')', OVERRIDING, override_kind, VALUE, SelectStmt),
	sequence(DEFAULT, VALUES),
));

// statements/insert.y line 58
export const insert_target = rule(() => choice(qualified_name, sequence(qualified_name, AS, ColId)));

// statements/insert.y line 70
export const opt_by_name_or_position = rule(() => optional(choice(sequence(BY, NAME), sequence(BY, POSITION))));

// statements/insert.y line 76
export const opt_conf_expr = rule(() => optional(choice(
	sequence('(', index_params, ')', where_clause),
	sequence(ON, CONSTRAINT, name),
)));

// statements/insert.y line 101
export const opt_with_clause = rule(() => optional(with_clause));

// statements/insert.y line 107
export const insert_column_item = rule(() => sequence(ColId, opt_indirection));

// statements/insert.y line 119
export const set_clause = rule(() => choice(
	sequence(set_target, '=', a_expr),
	sequence('(', set_target_list, ')', '=', a_expr),
));

// statements/insert.y line 149
export const opt_or_action = rule(() => optional(choice(sequence(OR, REPLACE), sequence(OR, IGNORE))));

// statements/insert.y line 165
export const opt_on_conflict = rule(() => optional(choice(
	sequence(ON, CONFLICT, opt_conf_expr, DO, UPDATE, SET, set_clause_list_opt_comma, where_clause),
	sequence(ON, CONFLICT, opt_conf_expr, DO, NOTHING),
)));

// statements/insert.y line 192
export const index_elem = rule(() => choice(
	sequence(ColId, opt_collate, opt_class, opt_asc_desc, opt_nulls_order),
	sequence(func_expr_windowless, opt_collate, opt_class, opt_asc_desc, opt_nulls_order),
	sequence('(', a_expr, ')', opt_collate, opt_class, opt_asc_desc, opt_nulls_order),
));

// statements/insert.y line 228
export const returning_clause = rule(() => optional(sequence(RETURNING, target_list)));

// statements/insert.y line 235
export const override_kind = rule(() => choice(USER, SYSTEM));

// statements/insert.y line 241
export const set_target_list = rule(() => list(set_target, { separator: ',' }));

// statements/insert.y line 249
export const opt_collate = rule(() => optional(sequence(COLLATE, any_name)));

// statements/insert.y line 254
export const opt_class = rule(() => optional(any_name));

// statements/insert.y line 259
export const insert_column_list = rule(() => list(insert_column_item, { separator: ',' }));

// statements/insert.y line 267
export const set_clause_list = rule(() => list(set_clause, { separator: ',' }));

// statements/insert.y line 272
export const set_clause_list_opt_comma = rule(() => choice(set_clause_list, sequence(set_clause_list, ',')));

// statements/insert.y line 277
export const index_params = rule(() => list(index_elem, { separator: ',' }));

// statements/insert.y line 282
export const set_target = rule(() => sequence(ColId, opt_indirection));

/*****************************************************************************
 *
 *		QUERY:
 *				LOAD "filename"
 *
 *****************************************************************************/
// statements/load.y line 7
export const LoadStmt = rule(() => choice(
	sequence(LOAD, file_name),
	sequence(opt_force, INSTALL, file_name, opt_ext_version),
	sequence(opt_force, INSTALL, file_name, FROM, ColId, opt_ext_version),
	sequence(opt_force, INSTALL, file_name, FROM, Sconst, opt_ext_version),
));

// statements/load.y line 46
export const opt_force = rule(() => choice(nothing, FORCE));

// statements/load.y line 49
export const file_name = rule(() => choice(Sconst, ColId));

// statements/load.y line 52
export const opt_ext_version = rule(() => choice(nothing, sequence(VERSION, Sconst), sequence(VERSION, ColId)));

/*****************************************************************************
 *
 *		QUERY:
 *				MERGE INTO
 *
 *****************************************************************************/
// statements/merge_into.y line 7
export const MergeIntoStmt = rule(() => sequence(opt_with_clause, MERGE, INTO, relation_expr_opt_alias, USING, table_ref, join_qual, merge_match_list, returning_clause));

// statements/merge_into.y line 28
export const opt_and_clause = rule(() => optional(sequence(AND, a_expr)));

// statements/merge_into.y line 33
export const opt_insert_column_list = rule(() => optional(sequence('(', insert_column_list, ')')));

// statements/merge_into.y line 38
export const opt_star_expr = rule(() => optional('*'));

// statements/merge_into.y line 42
export const matched_clause_action = rule(() => choice(
	sequence(UPDATE, SET, set_clause_list_opt_comma),
	sequence(UPDATE, SET, '*'),
	sequence(UPDATE, opt_by_name_or_position),
	DELETE,
	sequence(INSERT, opt_insert_column_list, VALUES, '(', expr_list_opt_comma, ')'),
	sequence(INSERT, opt_by_name_or_position, opt_star_expr),
	sequence(INSERT, DEFAULT, VALUES),
	sequence(DO, NOTHING),
	sequence(ERROR, opt_error_message),
));

// statements/merge_into.y line 110
export const opt_error_message = rule(() => optional(a_expr));

// statements/merge_into.y line 115
export const matched_clause = rule(() => sequence(WHEN, MATCHED, opt_and_clause, THEN, matched_clause_action));

// statements/merge_into.y line 125
export const opt_source_or_target = rule(() => optional(choice(sequence(BY, SOURCE), sequence(BY, TARGET))));

// statements/merge_into.y line 131
export const not_matched_clause = rule(() => sequence(WHEN, NOT, MATCHED, opt_source_or_target, opt_and_clause, THEN, matched_clause_action));

// statements/merge_into.y line 141
export const matched_or_not_matched_clause = rule(() => choice(matched_clause, not_matched_clause));

// statements/merge_into.y line 145
export const merge_match_list = rule(() => choice(
	matched_or_not_matched_clause,
	sequence(matched_or_not_matched_clause, merge_match_list),
));

/*****************************************************************************
 *
 * PRAGMA stmt
 *
 *****************************************************************************/
// statements/pragma.y line 6
export const PragmaStmt = rule(() => choice(
	sequence(PRAGMA, ColId),
	sequence(PRAGMA, ColId, '=', var_list),
	sequence(PRAGMA, ColId, '(', func_arg_list, ')'),
));

/*****************************************************************************
 *
 *		QUERY:
 *				PREPARE <plan_name> [(args, ...)] AS <query>
 *
 *****************************************************************************/
// statements/prepare.y line 7
export const PrepareStmt = rule(() => sequence(PREPARE, name, prep_type_clause, AS, PreparableStmt));

// statements/prepare.y line 18
export const prep_type_clause = rule(() => optional(sequence('(', type_list, ')')));

// statements/prepare.y line 22
export const PreparableStmt = rule(() => choice(
	SelectStmt,
	InsertStmt,
	UpdateStmt,
	CopyStmt,
	DeleteStmt,
	VariableShowStmt, /* by default all are $$=$1 */
));

/*****************************************************************************
 *
 * ALTER THING name RENAME TO newname
 *
 *****************************************************************************/
// statements/rename.y line 6
export const RenameStmt = rule(() => choice(
	sequence(ALTER, SCHEMA, name, RENAME, TO, name),
	sequence(ALTER, TABLE, relation_expr, RENAME, TO, name),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, RENAME, TO, name),
	sequence(ALTER, SEQUENCE, qualified_name, RENAME, TO, name),
	sequence(ALTER, SEQUENCE, IF, EXISTS, qualified_name, RENAME, TO, name),
	sequence(ALTER, VIEW, qualified_name, RENAME, TO, name),
	sequence(ALTER, VIEW, IF, EXISTS, qualified_name, RENAME, TO, name),
	sequence(ALTER, INDEX, qualified_name, RENAME, TO, name),
	sequence(ALTER, INDEX, IF, EXISTS, qualified_name, RENAME, TO, name),
	sequence(ALTER, TABLE, relation_expr, RENAME, opt_column, qualified_column, TO, name),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, RENAME, opt_column, qualified_column, TO, name),
	sequence(ALTER, TABLE, relation_expr, RENAME, CONSTRAINT, name, TO, name),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, RENAME, CONSTRAINT, name, TO, name),
));

// statements/rename.y line 140
export const opt_column = rule(() => optional(COLUMN));

/*****************************************************************************
 *
 *		QUERY:
 *				SELECT STATEMENTS
 *
 *****************************************************************************/

/* A complete SELECT statement looks like this.
 *
 * The rule returns either a single PGSelectStmt node or a tree of them,
 * representing a set-operation tree.
 *
 * There is an ambiguity when a sub-SELECT is within an a_expr and there
 * are excess parentheses: do the parentheses belong to the sub-SELECT or
 * to the surrounding a_expr?  We don't really care, but bison wants to know.
 * To resolve the ambiguity, we are careful to define the grammar so that
 * the decision is staved off as long as possible: as long as we can keep
 * absorbing parentheses into the sub-SELECT, we will do so, and only when
 * it's no longer possible to do that will we decide that parens belong to
 * the expression.	For example, in "SELECT (((SELECT 2)) + 3)" the extra
 * parentheses are treated as part of the sub-select.  The necessity of doing
 * it that way is shown by "SELECT (((SELECT 2)) UNION SELECT 2)".	Had we
 * parsed "((SELECT 2))" as an a_expr, it'd be too late to go back to the
 * SELECT viewpoint when we see the UNION.
 *
 * This approach is implemented by defining a nonterminal select_with_parens,
 * which represents a SELECT with at least one outer layer of parentheses,
 * and being careful to use select_with_parens, never '(' PGSelectStmt ')',
 * in the expression grammar.  We will then have shift-reduce conflicts
 * which we can resolve in favor of always treating '(' <select> ')' as
 * a select_with_parens.  To resolve the conflicts, the productions that
 * conflict with the select_with_parens productions are manually given
 * precedences lower than the precedence of ')', thereby ensuring that we
 * shift ')' (and then reduce to select_with_parens) rather than trying to
 * reduce the inner <select> nonterminal to something else.  We use UMINUS
 * precedence for this, which is a fairly arbitrary choice.
 *
 * To be able to define select_with_parens itself without ambiguity, we need
 * a nonterminal select_no_parens that represents a SELECT structure with no
 * outermost parentheses.  This is a little bit tedious, but it works.
 *
 * In non-expression contexts, we use PGSelectStmt which can represent a SELECT
 * with or without outer parentheses.
 */

// statements/select.y line 47
export const SelectStmt = rule(() => choice(bindsLike(UMINUS, select_no_parens), bindsLike(UMINUS, select_with_parens)));

// statements/select.y line 51
export const select_with_parens = rule(() => choice(
	sequence('(', select_no_parens, ')'),
	sequence('(', select_with_parens, ')'),
	sequence('(', VariableShowStmt, ')'),
));

/*
 * This rule parses the equivalent of the standard's <query expression>.
 * The duplicative productions are annoying, but hard to get rid of without
 * creating shift/reduce conflicts.
 *
 *	The locking clause (FOR UPDATE etc) may be before or after LIMIT/OFFSET.
 *	In <=7.2.X, LIMIT/OFFSET had to be after FOR UPDATE
 *	We now support both orderings, but prefer LIMIT/OFFSET before the locking
 * clause.
 *	2002-08-28 bjm
 */
// statements/select.y line 71
export const select_no_parens = rule(() => choice(
	simple_select,
	sequence(select_clause, sort_clause),
	sequence(select_clause, opt_sort_clause, for_locking_clause, opt_select_limit),
	sequence(select_clause, opt_sort_clause, select_limit, opt_for_locking_clause),
	sequence(with_clause, select_clause),
	sequence(with_clause, select_clause, sort_clause),
	sequence(with_clause, select_clause, opt_sort_clause, for_locking_clause, opt_select_limit),
	sequence(with_clause, select_clause, opt_sort_clause, select_limit, opt_for_locking_clause),
));

// statements/select.y line 130
export const select_clause = rule(() => choice(simple_select, select_with_parens));

/*
 * This rule parses SELECT statements that can appear within set operations,
 * including UNION, INTERSECT and EXCEPT.  '(' and ')' can be used to specify
 * the ordering of the set operations.	Without '(' and ')' we want the
 * operations to be ordered per the precedence specs at the head of this file.
 *
 * As with select_no_parens, simple_select cannot have outer parentheses,
 * but can have parenthesized subclauses.
 *
 * Note that sort clauses cannot be included at this level --- SQL requires
 *		SELECT foo UNION SELECT bar ORDER BY baz
 * to be parsed as
 *		(SELECT foo UNION SELECT bar) ORDER BY baz
 * not
 *		SELECT foo UNION (SELECT bar ORDER BY baz)
 * Likewise for WITH, FOR UPDATE and LIMIT.  Therefore, those clauses are
 * described as part of the select_no_parens production, not simple_select.
 * This does not limit functionality, because you can reintroduce these
 * clauses inside parentheses.
 *
 * NOTE: only the leftmost component PGSelectStmt should have INTO.
 * However, this is not checked by the grammar; parse analysis must check it.
 */
// statements/select.y line 158
export const opt_select = rule(() => optional(sequence(SELECT, opt_all_clause, opt_target_list_opt_comma)));

// statements/select.y line 171
export const simple_select = rule(() => choice(
	sequence(SELECT, opt_all_clause, opt_target_list_opt_comma, into_clause, from_clause, where_clause, group_clause, having_clause, window_clause, qualify_clause, sample_clause),
	sequence(SELECT, distinct_clause, target_list_opt_comma, into_clause, from_clause, where_clause, group_clause, having_clause, window_clause, qualify_clause, sample_clause),
	sequence(FROM, from_list, opt_select, into_clause, where_clause, group_clause, having_clause, window_clause, qualify_clause, sample_clause),
	sequence(FROM, from_list, SELECT, distinct_clause, target_list_opt_comma, into_clause, where_clause, group_clause, having_clause, window_clause, qualify_clause, sample_clause),
	values_clause_opt_comma,
	sequence(TABLE, relation_expr),
	sequence(select_clause, UNION, all_or_distinct, by_name, select_clause),
	sequence(select_clause, UNION, all_or_distinct, select_clause),
	sequence(select_clause, INTERSECT, all_or_distinct, select_clause),
	sequence(select_clause, EXCEPT, all_or_distinct, select_clause),
	sequence(pivot_keyword, table_ref, USING, target_list_opt_comma),
	sequence(pivot_keyword, table_ref, USING, target_list_opt_comma, GROUP, BY, name_list_opt_comma_opt_bracket),
	sequence(pivot_keyword, table_ref, GROUP, BY, name_list_opt_comma_opt_bracket),
	sequence(pivot_keyword, table_ref, ON, pivot_column_list),
	sequence(pivot_keyword, table_ref, ON, pivot_column_list, GROUP, BY, name_list_opt_comma_opt_bracket),
	sequence(pivot_keyword, table_ref, ON, pivot_column_list, USING, target_list_opt_comma),
	sequence(pivot_keyword, table_ref, ON, pivot_column_list, USING, target_list_opt_comma, GROUP, BY, name_list_opt_comma_opt_bracket),
	sequence(unpivot_keyword, table_ref, ON, target_list_opt_comma, INTO, NAME, name, value_or_values, name_list_opt_comma_opt_bracket),
	sequence(unpivot_keyword, table_ref, ON, target_list_opt_comma),
));

// statements/select.y line 383
export const value_or_values = rule(() => choice(VALUE, VALUES));

// statements/select.y line 387
export const pivot_keyword = rule(() => choice(PIVOT, PIVOT_WIDER));

// statements/select.y line 391
export const unpivot_keyword = rule(() => choice(UNPIVOT, PIVOT_LONGER));

// statements/select.y line 395
export const pivot_column_entry = rule(() => choice(
	b_expr,
	sequence(b_expr, IN, '(', select_no_parens, ')'),
	single_pivot_value,
));

// statements/select.y line 412
export const pivot_column_list_internal = rule(() => list(pivot_column_entry, { separator: ',' }));

// statements/select.y line 417
export const pivot_column_list = rule(() => choice(
	pivot_column_list_internal,
	sequence(pivot_column_list_internal, ','),
));

/*
 * SQL standard WITH clause looks like:
 *
 * WITH [ RECURSIVE ] <query name> [ (<column>,...) ]
 *		AS (query) [ SEARCH or CYCLE clause ]
 *
 * We don't currently support the SEARCH or CYCLE clause.
 *
 * Recognizing WITH_LA here allows a CTE to be named TIME or ORDINALITY.
 */
// statements/select.y line 432
export const with_clause = rule(() => choice(
	sequence(WITH, cte_list),
	sequence(WITH_LA, cte_list),
	sequence(WITH, RECURSIVE, cte_list),
));

// statements/select.y line 456
export const cte_list = rule(() => list(common_table_expr, { separator: ',' }));

// statements/select.y line 461
export const common_table_expr = rule(() => sequence(name, opt_name_list, opt_on_key, AS, opt_materialized, '(', PreparableStmt, ')'));

// statements/select.y line 474
export const opt_on_key = rule(() => optional(sequence(USING, KEY, '(', target_list_opt_comma, ')')));

// statements/select.y line 479
export const column_ref_list_opt_comma = rule(() => choice(column_ref_list, sequence(column_ref_list, ',')));

// statements/select.y line 484
export const column_ref_list = rule(() => list(columnref, { separator: ',' }));

// statements/select.y line 489
export const opt_materialized = rule(() => optional(choice(MATERIALIZED, sequence(NOT, MATERIALIZED))));

// statements/select.y line 495
export const into_clause = rule(() => optional(sequence(INTO, OptTempTableName)));

/*
 * Redundancy here is needed to avoid shift/reduce conflicts,
 * since TEMP is not a reserved word.  See also OptTemp.
 */
// statements/select.y line 514
export const OptTempTableName = rule(() => choice(
	sequence(TEMPORARY, opt_table, qualified_name),
	sequence(TEMP, opt_table, qualified_name),
	sequence(LOCAL, TEMPORARY, opt_table, qualified_name),
	sequence(LOCAL, TEMP, opt_table, qualified_name),
	sequence(GLOBAL, TEMPORARY, opt_table, qualified_name),
	sequence(GLOBAL, TEMP, opt_table, qualified_name),
	sequence(UNLOGGED, opt_table, qualified_name),
	sequence(TABLE, qualified_name),
	qualified_name,
));

// statements/select.y line 568
export const opt_table = rule(() => optional(TABLE));

// statements/select.y line 572
export const all_or_distinct = rule(() => optional(choice(ALL, DISTINCT)));

// statements/select.y line 578
export const by_name = rule(() => sequence(BY, NAME));

/* We use (NIL) as a placeholder to indicate that all target expressions
 * should be placed in the DISTINCT list during parsetree analysis.
 */
// statements/select.y line 585
export const distinct_clause = rule(() => choice(DISTINCT, sequence(DISTINCT, ON, '(', expr_list_opt_comma, ')')));

// statements/select.y line 590
export const opt_all_clause = rule(() => optional(ALL));

// statements/select.y line 595
export const opt_ignore_nulls = rule(() => optional(choice(sequence(IGNORE, NULLS), sequence(RESPECT, NULLS))));

// statements/select.y line 601
export const opt_sort_clause = rule(() => optional(sort_clause));

// statements/select.y line 606
export const sort_clause = rule(() => choice(
	sequence(ORDER, BY, sortby_list),
	sequence(ORDER, BY, ALL, opt_asc_desc, opt_nulls_order),
));

// statements/select.y line 623
export const sortby_list = rule(() => list(sortby, { separator: ',' }));

// statements/select.y line 628
export const sortby = rule(() => choice(
	sequence(a_expr, USING, qual_all_Op, opt_nulls_order),
	sequence(a_expr, opt_asc_desc, opt_nulls_order),
));

// statements/select.y line 648
export const opt_asc_desc = rule(() => optional(choice(ASC, DESC)));

// statements/select.y line 653
export const opt_nulls_order = rule(() => optional(choice(sequence(NULLS_LA, FIRST), sequence(NULLS_LA, LAST))));

// statements/select.y line 658
export const select_limit = rule(() => choice(
	sequence(limit_clause, offset_clause),
	sequence(offset_clause, limit_clause),
	limit_clause,
	offset_clause,
));

// statements/select.y line 665
export const opt_select_limit = rule(() => optional(select_limit));

// statements/select.y line 670
export const limit_clause = rule(() => choice(
	sequence(LIMIT, select_limit_value),
	sequence(LIMIT, select_limit_value, ',', select_offset_value),
	/* SQL:2008 syntax */
	/* to avoid shift/reduce conflicts, handle the optional value with
	 * a separate production rather than an opt_ expression.  The fact
	 * that ONLY is fully reserved means that this way, we defer any
	 * decision about what rule reduces ROW or ROWS to the point where
	 * we can see the ONLY token in the lookahead slot.
	 */
	sequence(FETCH, first_or_next, select_fetch_first_value, row_or_rows, ONLY),
	sequence(FETCH, first_or_next, row_or_rows, ONLY),
));

// statements/select.y line 695
export const offset_clause = rule(() => choice(
	sequence(OFFSET, select_offset_value),
	/* SQL:2008 syntax */
	sequence(OFFSET, select_fetch_first_value, row_or_rows),
));

// statements/select.y line 703
export const sample_value = rule(() => choice(FCONST, ICONST, param_expr));

/*
 * SAMPLE clause
 */
// statements/select.y line 718
export const sample_count = rule(() => choice(
	sequence(sample_value, '%'),
	sequence(sample_value, PERCENT),
	sample_value,
	sequence(sample_value, ROWS),
));

// statements/select.y line 737
export const sample_clause = rule(() => optional(sequence(USING, SAMPLE, tablesample_entry)));

/*
 * TABLESAMPLE decoration in a FROM item
 */
// statements/select.y line 749
export const opt_sample_func = rule(() => optional(ColId));

// statements/select.y line 754
export const tablesample_entry = rule(() => choice(
	sequence(opt_sample_func, '(', sample_count, ')', opt_repeatable_clause),
	sample_count,
	sequence(sample_count, '(', ColId, ')'),
	sequence(sample_count, '(', ColId, ',', ICONST, ')'),
));

// statements/select.y line 775
export const tablesample_clause = rule(() => sequence(TABLESAMPLE, tablesample_entry));

// statements/select.y line 782
export const opt_tablesample_clause = rule(() => optional(tablesample_clause));

// statements/select.y line 788
export const opt_repeatable_clause = rule(() => optional(sequence(REPEATABLE, '(', ICONST, ')')));

// statements/select.y line 794
export const at_unit = rule(() => choice(TIMESTAMP, VERSION));

// statements/select.y line 799
export const at_specifier = rule(() => sequence(at_unit, '=>', a_expr));

// statements/select.y line 809
export const opt_at_clause = rule(() => optional(sequence(AT, '(', at_specifier, ')')));

// statements/select.y line 815
export const select_limit_value = rule(() => choice(
	a_expr,
	ALL,
	sequence(a_expr, '%'),
	sequence(FCONST, PERCENT),
	sequence(ICONST, PERCENT),
));

// statements/select.y line 830
export const select_offset_value = rule(() => a_expr);

/*
 * Allowing full expressions without parentheses causes various parsing
 * problems with the trailing ROW/ROWS key words.  SQL spec only calls for
 * <simple value specification>, which is either a literal or a parameter (but
 * an <SQL parameter reference> could be an identifier, bringing up conflicts
 * with ROW/ROWS). We solve this by leveraging the presence of ONLY (see above)
 * to determine whether the expression is missing rather than trying to make it
 * optional in this rule.
 *
 * c_expr covers almost all the spec-required cases (and more), but it doesn't
 * cover signed numeric literals, which are allowed by the spec. So we include
 * those here explicitly. We need FCONST as well as ICONST because values that
 * don't fit in the platform's "long", but do fit in bigint, should still be
 * accepted here. (This is possible in 64-bit Windows as well as all 32-bit
 * builds.)
 */
// statements/select.y line 850
export const select_fetch_first_value = rule(() => choice(
	c_expr,
	sequence('+', I_or_F_const),
	sequence('-', I_or_F_const),
));

// statements/select.y line 858
export const I_or_F_const = rule(() => choice(Iconst, FCONST));

/* noise words */
// statements/select.y line 864
export const row_or_rows = rule(() => choice(ROW, ROWS));

// statements/select.y line 868
export const first_or_next = rule(() => choice(FIRST, NEXT));

/*
 * This syntax for group_clause tries to follow the spec quite closely.
 * However, the spec allows only column references, not expressions,
 * which introduces an ambiguity between implicit row constructors
 * (a,b) and lists of column references.
 *
 * We handle this by using the a_expr production for what the spec calls
 * <ordinary grouping set>, which in the spec represents either one column
 * reference or a parenthesized list of column references. Then, we check the
 * top node of the a_expr to see if it's an implicit PGRowExpr, and if so, just
 * grab and use the list, discarding the node. (this is done in parse analysis,
 * not here)
 *
 * (we abuse the row_format field of PGRowExpr to distinguish implicit and
 * explicit row constructors; it's debatable if anyone sanely wants to use them
 * in a group clause, but if they have a reason to, we make it possible.)
 *
 * Each item in the group_clause list is either an expression tree or a
 * PGGroupingSet node of some type.
 */
// statements/select.y line 893
export const group_clause = rule(() => optional(choice(
	sequence(GROUP, BY, group_by_list_opt_comma),
	sequence(GROUP, BY, ALL),
)));

// statements/select.y line 903
export const group_by_list = rule(() => list(group_by_item, { separator: ',' }));

// statements/select.y line 908
export const group_by_list_opt_comma = rule(() => choice(group_by_list, sequence(group_by_list, ',')));

// statements/select.y line 913
export const group_by_item = rule(() => choice(
	a_expr, empty_grouping_set, cube_clause, rollup_clause, grouping_sets_clause,
));

// statements/select.y line 921
export const empty_grouping_set = rule(() => sequence('(', ')'));

/*
 * These hacks rely on setting precedence of CUBE and ROLLUP below that of '(',
 * so that they shift in these rules rather than reducing the conflicting
 * unreserved_keyword rule.
 */

// statements/select.y line 934
export const rollup_clause = rule(() => sequence(ROLLUP, '(', expr_list_opt_comma, ')'));

// statements/select.y line 941
export const cube_clause = rule(() => sequence(CUBE, '(', expr_list_opt_comma, ')'));

// statements/select.y line 948
export const grouping_sets_clause = rule(() => sequence(GROUPING, SETS, '(', group_by_list_opt_comma, ')'));

// statements/select.y line 955
export const grouping_or_grouping_id = rule(() => choice(GROUPING, GROUPING_ID));

// statements/select.y line 960
export const having_clause = rule(() => optional(sequence(HAVING, a_expr)));

// statements/select.y line 965
export const qualify_clause = rule(() => optional(sequence(QUALIFY, a_expr)));

// statements/select.y line 970
export const for_locking_clause = rule(() => choice(for_locking_items, sequence(FOR, READ, ONLY)));

// statements/select.y line 975
export const opt_for_locking_clause = rule(() => optional(for_locking_clause));

// statements/select.y line 980
export const for_locking_items = rule(() => list(for_locking_item));

// statements/select.y line 985
export const for_locking_item = rule(() => sequence(for_locking_strength, locked_rels_list, opt_nowait_or_skip));

// statements/select.y line 996
export const for_locking_strength = rule(() => choice(
	sequence(FOR, UPDATE),
	sequence(FOR, NO, KEY, UPDATE),
	sequence(FOR, SHARE),
	sequence(FOR, KEY, SHARE),
));

// statements/select.y line 1003
export const locked_rels_list = rule(() => optional(sequence(OF, qualified_name_list)));

// statements/select.y line 1009
export const opt_nowait_or_skip = rule(() => optional(choice(NOWAIT, sequence(SKIP, LOCKED))));

/*
 * We should allow ROW '(' expr_list ')' too, but that seems to require
 * making VALUES a fully reserved word, which will probably break more apps
 * than allowing the noise-word is worth.
 */
// statements/select.y line 1020
export const values_clause = rule(() => choice(
	sequence(VALUES, '(', expr_list_opt_comma, ')'),
	sequence(values_clause, ',', '(', expr_list_opt_comma, ')'),
));

// statements/select.y line 1035
export const values_clause_opt_comma = rule(() => choice(values_clause, sequence(values_clause, ',')));

/*****************************************************************************
 *
 *	clauses common to all Optimizable Stmts:
 *		from_clause		- allow list of both JOIN expressions and table names
 *		where_clause	- qualifications for joins or restrictions
 *
 *****************************************************************************/

// statements/select.y line 1049
export const from_clause = rule(() => optional(sequence(FROM, from_list_opt_comma)));

// statements/select.y line 1054
export const from_list = rule(() => list(table_ref, { separator: ',' }));

// statements/select.y line 1059
export const from_list_opt_comma = rule(() => choice(from_list, sequence(from_list, ',')));

// statements/select.y line 1064
export const alias_prefix_colon_clause = rule(() => sequence(ColIdOrString, SINGLE_COLON));

/*
 * table_ref is where an alias clause can be attached.
 */
// statements/select.y line 1076
export const table_ref = rule(() => choice(
	sequence(relation_expr, opt_alias_clause, opt_at_clause, opt_tablesample_clause),
	sequence(alias_prefix_colon_clause, relation_expr, opt_at_clause, opt_tablesample_clause),
	sequence(func_table, func_alias_clause, opt_tablesample_clause),
	sequence(alias_prefix_colon_clause, func_table, opt_tablesample_clause),
	sequence(values_clause_opt_comma, alias_clause, opt_tablesample_clause),
	sequence(LATERAL, func_table, func_alias_clause),
	sequence(select_with_parens, opt_alias_clause, opt_tablesample_clause),
	sequence(alias_prefix_colon_clause, select_with_parens, opt_tablesample_clause),
	sequence(LATERAL, select_with_parens, opt_alias_clause),
	joined_table,
	sequence('(', joined_table, ')', alias_clause),
	sequence(alias_prefix_colon_clause, '(', joined_table, ')'),
	sequence(table_ref, PIVOT, '(', target_list_opt_comma, FOR, pivot_value_list, opt_pivot_group_by, ')', opt_alias_clause),
	sequence(table_ref, UNPIVOT, opt_include_nulls, '(', unpivot_header, FOR, unpivot_value_list, ')', opt_alias_clause),
));

// statements/select.y line 1189
export const opt_pivot_group_by = rule(() => optional(sequence(GROUP, BY, name_list_opt_comma)));

// statements/select.y line 1193
export const opt_include_nulls = rule(() => optional(choice(sequence(INCLUDE, NULLS), sequence(EXCLUDE, NULLS))));

// statements/select.y line 1198
export const single_pivot_value = rule(() => choice(
	sequence(b_expr, IN, '(', target_list_opt_comma, ')'),
	sequence(b_expr, IN, ColIdOrString),
));

// statements/select.y line 1216
export const pivot_header = rule(() => choice(d_expr, indirection_expr, sequence('(', c_expr_list_opt_comma, ')')));

// statements/select.y line 1221
export const pivot_value = rule(() => choice(
	sequence(pivot_header, IN, '(', target_list_opt_comma, ')'),
	sequence(pivot_header, IN, ColIdOrString),
));

// statements/select.y line 1239
export const pivot_value_list = rule(() => list(pivot_value));

// statements/select.y line 1249
export const unpivot_header = rule(() => choice(ColIdOrString, sequence('(', name_list_opt_comma, ')')));

// statements/select.y line 1254
export const unpivot_value = rule(() => sequence(unpivot_header, IN, '(', target_list_opt_comma, ')'));

// statements/select.y line 1264
export const unpivot_value_list = rule(() => list(unpivot_value));

/*
 * It may seem silly to separate joined_table from table_ref, but there is
 * method in SQL's madness: if you don't do it this way you get reduce-
 * reduce conflicts, because it's not clear to the parser generator whether
 * to expect alias_clause after ')' or not.  For the same reason we must
 * treat 'JOIN' and 'join_type JOIN' separately, rather than allowing
 * join_type to expand to empty; if we try it, the parser generator can't
 * figure out when to reduce an empty join_type right after table_ref.
 *
 * Note that a CROSS JOIN is the same as an unqualified
 * INNER JOIN, and an INNER JOIN/ON has the same shape
 * but a qualification expression to limit membership.
 * A NATURAL JOIN implicitly matches column names between
 * tables and the shape is determined by which columns are
 * in common. We'll collect columns during the later transformations.
 * A POSITIONAL JOIN implicitly matches row numbers and is more like a table.
 */

// statements/select.y line 1292
export const joined_table = rule(() => choice(
	sequence('(', joined_table, ')'),
	sequence(table_ref, CROSS, JOIN, table_ref),
	sequence(table_ref, join_type, JOIN, table_ref, join_qual),
	sequence(table_ref, JOIN, table_ref, join_qual),
	sequence(table_ref, NATURAL, join_type, JOIN, table_ref),
	sequence(table_ref, NATURAL, JOIN, table_ref),
	sequence(table_ref, ASOF, join_type, JOIN, table_ref, join_qual),
	sequence(table_ref, ASOF, JOIN, table_ref, join_qual),
	sequence(table_ref, POSITIONAL, JOIN, table_ref),
	sequence(table_ref, ANTI, JOIN, table_ref, join_qual),
	sequence(table_ref, SEMI, JOIN, table_ref, join_qual),
));

// statements/select.y line 1438
export const alias_clause = rule(() => choice(
	sequence(AS, ColIdOrString, '(', name_list_opt_comma, ')'),
	sequence(AS, ColIdOrString),
	sequence(ColId, '(', name_list_opt_comma, ')'),
	ColId,
));

// statements/select.y line 1463
export const opt_alias_clause = rule(() => optional(alias_clause));

/*
 * func_alias_clause can include both an PGAlias and a coldeflist, so we make it
 * return a 2-element list that gets disassembled by calling production.
 */
// statements/select.y line 1471
export const func_alias_clause = rule(() => optional(choice(
	alias_clause,
	sequence(AS, '(', TableFuncElementList, ')'),
	sequence(AS, ColIdOrString, '(', TableFuncElementList, ')'),
	sequence(ColId, '(', TableFuncElementList, ')'),
)));

// statements/select.y line 1498
export const join_type = rule(() => choice(
	sequence(FULL, join_outer),
	sequence(LEFT, join_outer),
	sequence(RIGHT, join_outer),
	SEMI,
	ANTI,
	INNER,
));

/* OUTER is just noise... */
// statements/select.y line 1507
export const join_outer = rule(() => optional(OUTER));

/* JOIN qualification clauses
 * Possibilities are:
 *	USING ( column list ) allows only unqualified column names,
 *						  which must match between tables.
 *	ON expr allows more general qualifications.
 *
 * We return USING as a PGList node, while an ON-expr will not be a List.
 */

// statements/select.y line 1520
export const join_qual = rule(() => choice(sequence(USING, '(', name_list_opt_comma, ')'), sequence(ON, a_expr)));

// statements/select.y line 1525
export const relation_expr = rule(() => choice(
	qualified_name,
	sequence(qualified_name, '*'),
	sequence(ONLY, qualified_name),
	sequence(ONLY, '(', qualified_name, ')'),
));

/*
 * Given "UPDATE foo set set ...", we have to decide without looking any
 * further ahead whether the first "set" is an alias or the UPDATE's SET
 * keyword.  Since "set" is allowed as a column name both interpretations
 * are feasible.  We resolve the shift/reduce conflict by giving the first
 * production a higher precedence than the SET token
 * has, causing the parser to prefer to reduce, in effect assuming that the
 * SET is not an alias.
 */

/*
 * func_table represents a function invocation in a FROM list. It can be
 * a plain function call, like "foo(...)", or a ROWS FROM expression with
 * one or more function calls, "ROWS FROM (foo(...), bar(...))",
 * optionally with WITH ORDINALITY attached.
 * In the ROWS FROM syntax, a column list can be given for each
 * function, for example:
 *     ROWS FROM (foo() AS (foo_res_a text, foo_res_b text),
 *                bar() AS (bar_res_a text, bar_res_b text))
 * It's also possible to attach a column list to the PGRangeFunction
 * as a whole, but that's handled by the table_ref production.
 */
// statements/select.y line 1579
export const func_table = rule(() => choice(
	sequence(func_expr_windowless, opt_ordinality),
	sequence(ROWS, FROM, '(', rowsfrom_list, ')', opt_ordinality),
));

// statements/select.y line 1603
export const rowsfrom_item = rule(() => sequence(func_expr_windowless, opt_col_def_list));

// statements/select.y line 1607
export const rowsfrom_list = rule(() => list(rowsfrom_item, { separator: ',' }));

// statements/select.y line 1612
export const opt_col_def_list = rule(() => optional(sequence(AS, '(', TableFuncElementList, ')')));

// statements/select.y line 1616
export const opt_ordinality = rule(() => optional(sequence(WITH_LA, ORDINALITY)));

// statements/select.y line 1621
export const where_clause = rule(() => optional(sequence(WHERE, a_expr)));

/* variant for UPDATE and DELETE */
// statements/select.y line 1627
export const TableFuncElementList = rule(() => list(TableFuncElement, { separator: ',' }));

// statements/select.y line 1638
export const TableFuncElement = rule(() => sequence(ColIdOrString, Typename, opt_collate_clause));

// statements/select.y line 1658
export const opt_collate_clause = rule(() => optional(sequence(COLLATE, any_name)));

/*****************************************************************************
 *
 *	Type syntax
 *		SQL introduces a large amount of type-specific syntax.
 *		Define individual clauses to handle these cases, and use
 *		 the generic case to handle regular type-extensible Postgres syntax.
 *		- thomas 1997-10-10
 *
 *****************************************************************************/

// statements/select.y line 1680
export const colid_type_list = rule(() => choice(
	sequence(ColId, Typename),
	sequence(colid_type_list, ',', ColId, Typename),
));

// statements/select.y line 1688
export const RowOrStruct = rule(() => choice(ROW, STRUCT));

// statements/select.y line 1690
export const opt_Typename = rule(() => optional(Typename));

// statements/select.y line 1694
export const Typename = rule(() => choice(
	sequence(SimpleTypename, opt_array_bounds),
	sequence(qualified_typename, opt_array_bounds),
	sequence(SETOF, SimpleTypename, opt_array_bounds),
	/* SQL standard syntax, currently only one-dimensional */
	sequence(SimpleTypename, ARRAY, '[', Iconst, ']'),
	sequence(qualified_typename, ARRAY, '[', Iconst, ']'),
	sequence(SETOF, SimpleTypename, ARRAY, '[', Iconst, ']'),
	sequence(SETOF, qualified_typename, ARRAY, '[', Iconst, ']'),
	sequence(SimpleTypename, ARRAY),
	sequence(qualified_typename, ARRAY),
	sequence(SETOF, SimpleTypename, ARRAY),
	sequence(SETOF, qualified_typename, ARRAY),
	sequence(RowOrStruct, '(', colid_type_list, ')', opt_array_bounds),
	sequence(MAP, '(', type_list, ')', opt_array_bounds),
	sequence(UNION, '(', colid_type_list, ')', opt_array_bounds),
));

// statements/select.y line 1778
export const qualified_typename = rule(() => choice(
	sequence(IDENT, '.', IDENT),
	sequence(qualified_typename, '.', IDENT),
));

// statements/select.y line 1783
export const opt_array_bounds = rule(() => optional(choice(
	sequence(opt_array_bounds, '[', ']'),
	sequence(opt_array_bounds, '[', Iconst, ']'),
)));

// statements/select.y line 1792
export const SimpleTypename = rule(() => choice(
	GenericType,
	Numeric,
	Bit,
	Character,
	ConstDatetime,
	sequence(ConstInterval, opt_interval),
	sequence(ConstInterval, '(', Iconst, ')'),
));

/* We have a separate ConstTypename to allow defaulting fixed-length
 * types such as CHAR() and BIT() to an unspecified length.
 * SQL9x requires that these default to a length of one, but this
 * makes no sense for constructs like CHAR 'hi' and BIT '0101',
 * where there is an obvious better choice to make.
 * Note that ConstInterval is not included here since it must
 * be pushed up higher in the rules to accommodate the postfix
 * options (e.g. INTERVAL '1' YEAR). Likewise, we have to handle
 * the generic-type-name case in AExprConst to avoid premature
 * reduce/reduce conflicts against function names.
 */
// statements/select.y line 1822
export const ConstTypename = rule(() => choice(Numeric, ConstBit, ConstCharacter, ConstDatetime));

/*
 * GenericType covers all type names that don't have special syntax mandated
 * by the standard, including qualified names.  We also allow type modifiers.
 * To avoid parsing conflicts against function invocations, the modifiers
 * have to be shown as expr_list here, but parse analysis will only accept
 * constants for them.
 */
// statements/select.y line 1836
export const GenericType = rule(() => sequence(type_name_token, opt_type_modifiers));
// | type_name_token attrs opt_type_modifiers
// 	{
// 		$$ = makeTypeNameFromNameList(lcons(makeString($1), $2));
// 		$$->typmods = $3;
// 		$$->location = @1;
// 	}

// statements/select.y line 1851
export const opt_type_modifiers = rule(() => optional(sequence('(', opt_expr_list_opt_comma, ')')));

/*
 * SQL numeric data types
 */
// statements/select.y line 1858
export const Numeric = rule(() => choice(
	INT,
	INTEGER,
	SMALLINT,
	BIGINT,
	REAL,
	sequence(FLOAT, opt_float),
	sequence(DOUBLE, PRECISION),
	sequence(DECIMAL, opt_type_modifiers),
	sequence(DEC, opt_type_modifiers),
	sequence(NUMERIC, opt_type_modifiers),
	BOOLEAN,
));

// statements/select.y line 1918
export const opt_float = rule(() => optional(sequence('(', Iconst, ')')));

/*
 * SQL bit-field data types
 * The following implements BIT() and BIT VARYING().
 */
// statements/select.y line 1949
export const Bit = rule(() => choice(BitWithLength, BitWithoutLength));

/* ConstBit is like Bit except "BIT" defaults to unspecified length */
/* See notes for ConstCharacter, which addresses same issue for "CHAR" */
// statements/select.y line 1961
export const ConstBit = rule(() => choice(BitWithLength, BitWithoutLength));

// statements/select.y line 1972
export const BitWithLength = rule(() => sequence(BIT, opt_varying, '(', expr_list_opt_comma, ')'));

// statements/select.y line 1984
export const BitWithoutLength = rule(() => sequence(BIT, opt_varying));

/*
 * SQL character data types
 * The following implements CHAR() and VARCHAR().
 */
// statements/select.y line 2006
export const Character = rule(() => choice(CharacterWithLength, CharacterWithoutLength));

// statements/select.y line 2016
export const ConstCharacter = rule(() => choice(CharacterWithLength, CharacterWithoutLength));

// statements/select.y line 2033
export const CharacterWithLength = rule(() => sequence(character, '(', Iconst, ')'));

// statements/select.y line 2041
export const CharacterWithoutLength = rule(() => character);

// statements/select.y line 2051
export const character = rule(() => choice(
	sequence(CHARACTER, opt_varying),
	sequence(CHAR, opt_varying),
	VARCHAR,
	sequence(NATIONAL, CHARACTER, opt_varying),
	sequence(NATIONAL, CHAR, opt_varying),
	sequence(NCHAR, opt_varying),
));

// statements/select.y line 2065
export const opt_varying = rule(() => optional(VARYING));

/*
 * SQL date/time types
 */
// statements/select.y line 2073
export const ConstDatetime = rule(() => choice(
	sequence(TIMESTAMP, '(', Iconst, ')', opt_timezone),
	sequence(TIMESTAMP, opt_timezone),
	sequence(TIME, '(', Iconst, ')', opt_timezone),
	sequence(TIME, opt_timezone),
));

// statements/select.y line 2110
export const ConstInterval = rule(() => INTERVAL);

// statements/select.y line 2118
export const opt_timezone = rule(() => optional(choice(sequence(WITH_LA, TIME, ZONE), sequence(WITHOUT, TIME, ZONE))));

// statements/select.y line 2124
export const year_keyword = rule(() => choice(YEAR, YEARS));

// statements/select.y line 2127
export const month_keyword = rule(() => choice(MONTH, MONTHS));

// statements/select.y line 2130
export const day_keyword = rule(() => choice(DAY, DAYS));

// statements/select.y line 2133
export const hour_keyword = rule(() => choice(HOUR, HOURS));

// statements/select.y line 2136
export const minute_keyword = rule(() => choice(MINUTE, MINUTES));

// statements/select.y line 2139
export const second_keyword = rule(() => choice(SECOND, SECONDS));

// statements/select.y line 2142
export const millisecond_keyword = rule(() => choice(MILLISECOND, MILLISECONDS));

// statements/select.y line 2145
export const microsecond_keyword = rule(() => choice(MICROSECOND, MICROSECONDS));

// statements/select.y line 2148
export const week_keyword = rule(() => choice(WEEK, WEEKS));

// statements/select.y line 2151
export const quarter_keyword = rule(() => choice(QUARTER, QUARTERS));

// statements/select.y line 2154
export const decade_keyword = rule(() => choice(DECADE, DECADES));

// statements/select.y line 2157
export const century_keyword = rule(() => choice(CENTURY, CENTURIES));

// statements/select.y line 2160
export const millennium_keyword = rule(() => choice(MILLENNIUM, MILLENNIA));

// statements/select.y line 2163
export const opt_interval = rule(() => optional(choice(
	year_keyword,
	month_keyword,
	day_keyword,
	hour_keyword,
	minute_keyword,
	second_keyword,
	millisecond_keyword,
	microsecond_keyword,
	week_keyword,
	quarter_keyword,
	decade_keyword,
	century_keyword,
	millennium_keyword,
	sequence(year_keyword, TO, month_keyword),
	sequence(day_keyword, TO, hour_keyword),
	sequence(day_keyword, TO, minute_keyword),
	sequence(day_keyword, TO, second_keyword),
	sequence(hour_keyword, TO, minute_keyword),
	sequence(hour_keyword, TO, second_keyword),
	sequence(minute_keyword, TO, second_keyword),
)));

/*****************************************************************************
 *
 *	expression grammar
 *
 *****************************************************************************/

/*
 * General expressions
 * This is the heart of the expression syntax.
 *
 * We have two expression types: a_expr is the unrestricted kind, and
 * b_expr is a subset that must be used in some places to avoid shift/reduce
 * conflicts.  For example, we can't do BETWEEN as "BETWEEN a_expr AND a_expr"
 * because that use of AND conflicts with AND as a boolean operator.  So,
 * b_expr is used in BETWEEN and we remove boolean keywords from b_expr.
 *
 * Note that '(' a_expr ')' is a b_expr, so an unrestricted expression can
 * always be used by surrounding it with parens.
 *
 * c_expr is all the productions that are common to a_expr and b_expr;
 * it's factored out just to eliminate redundant coding.
 *
 * Be careful of productions involving more than one terminal token.
 * By default, bison will assign such productions the precedence of their
 * last terminal, but in nearly all cases you want it to be the precedence
 * of the first terminal instead; otherwise you will not get the behavior
 * you expect!  So we use %prec annotations freely to set precedences.
 */
// statements/select.y line 2261
export const a_expr = rule(() => choice(
	c_expr,
	sequence(a_expr, '::', Typename),
	sequence(a_expr, COLLATE, any_name),
	bindsLike(AT, sequence(a_expr, AT, TIME, ZONE, a_expr)),
	/*
	 * These operators must be called out explicitly in order to make use
	 * of bison's automatic operator-precedence handling.  All other
	 * operator names are handled by the generic productions using "Op",
	 * below; and all those operators will have the same precedence.
	 *
	 * If you add more explicitly-known operators, be sure to add them
	 * also to b_expr and to the MathOp list below.
	 */
	bindsLike(UMINUS, sequence('+', a_expr)),
	bindsLike(UMINUS, sequence('-', a_expr)),
	sequence(a_expr, '+', a_expr),
	sequence(a_expr, '-', a_expr),
	sequence(a_expr, '*', a_expr),
	sequence(a_expr, '/', a_expr),
	sequence(a_expr, '//', a_expr),
	sequence(a_expr, '%', a_expr),
	sequence(a_expr, '^', a_expr),
	sequence(a_expr, '**', a_expr),
	sequence(a_expr, '<', a_expr),
	sequence(a_expr, '>', a_expr),
	sequence(a_expr, '=', a_expr),
	sequence(a_expr, '<=', a_expr),
	sequence(a_expr, '>=', a_expr),
	sequence(a_expr, '<>', a_expr),
	bindsLike(Op, sequence(a_expr, qual_Op, a_expr)),
	bindsLike(Op, sequence(qual_Op, a_expr)),
	bindsLike(POSTFIXOP, sequence(a_expr, qual_Op)),
	sequence(a_expr, AND, a_expr),
	sequence(a_expr, OR, a_expr),
	sequence(NOT, a_expr),
	bindsLike(NOT, sequence(NOT_LA, a_expr)),
	bindsLike(GLOB, sequence(a_expr, GLOB, a_expr)),
	sequence(a_expr, LIKE, a_expr),
	bindsLike(LIKE, sequence(a_expr, LIKE, a_expr, ESCAPE, a_expr)),
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, LIKE, a_expr)),
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, LIKE, a_expr, ESCAPE, a_expr)),
	sequence(a_expr, ILIKE, a_expr),
	bindsLike(ILIKE, sequence(a_expr, ILIKE, a_expr, ESCAPE, a_expr)),
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, ILIKE, a_expr)),
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, ILIKE, a_expr, ESCAPE, a_expr)),
	bindsLike(SIMILAR, sequence(a_expr, SIMILAR, TO, a_expr)),
	bindsLike(SIMILAR, sequence(a_expr, SIMILAR, TO, a_expr, ESCAPE, a_expr)),
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, SIMILAR, TO, a_expr)),
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, SIMILAR, TO, a_expr, ESCAPE, a_expr)),
	/* PGNullTest clause
	 * Define SQL-style Null test clause.
	 * Allow two forms described in the standard:
	 *	a IS NULL
	 *	a IS NOT NULL
	 * Allow two SQL extensions
	 *	a ISNULL
	 *	a NOTNULL
	 */
	bindsLike(IS, sequence(a_expr, IS, NULL)),
	sequence(a_expr, ISNULL),
	bindsLike(IS, sequence(a_expr, IS, NOT, NULL)),
	sequence(a_expr, NOT, NULL),
	sequence(a_expr, NOTNULL),
	sequence(LAMBDA, name_list, SINGLE_COLON, a_expr),
	sequence(a_expr, '->', a_expr),
	bindsLike(Op, sequence(a_expr, '->>', a_expr)),
	sequence(row, OVERLAPS, row),
	bindsLike(IS, sequence(a_expr, IS, TRUE)),
	bindsLike(IS, sequence(a_expr, IS, NOT, TRUE)),
	bindsLike(IS, sequence(a_expr, IS, FALSE)),
	bindsLike(IS, sequence(a_expr, IS, NOT, FALSE)),
	bindsLike(IS, sequence(a_expr, IS, UNKNOWN)),
	bindsLike(IS, sequence(a_expr, IS, NOT, UNKNOWN)),
	bindsLike(IS, sequence(a_expr, IS, DISTINCT, FROM, a_expr)),
	bindsLike(IS, sequence(a_expr, IS, NOT, DISTINCT, FROM, a_expr)),
	bindsLike(IS, sequence(a_expr, IS, OF, '(', type_list, ')')),
	bindsLike(IS, sequence(a_expr, IS, NOT, OF, '(', type_list, ')')),
	bindsLike(BETWEEN, sequence(a_expr, BETWEEN, opt_asymmetric, b_expr, AND, a_expr)),
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, BETWEEN, opt_asymmetric, b_expr, AND, a_expr)),
	bindsLike(BETWEEN, sequence(a_expr, BETWEEN, SYMMETRIC, b_expr, AND, a_expr)),
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, BETWEEN, SYMMETRIC, b_expr, AND, a_expr)),
	sequence(a_expr, IN, in_expr),
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, IN, in_expr)),
	bindsLike(Op, sequence(a_expr, subquery_Op, sub_type, select_with_parens)),
	bindsLike(Op, sequence(a_expr, subquery_Op, sub_type, '(', a_expr, ')')),
	DEFAULT,
	sequence(COLUMNS, '(', a_expr, ')'),
	sequence(UNPACK, '(', a_expr, ')'),
	sequence('*', COLUMNS, '(', a_expr, ')'),
	sequence('*', opt_except_list, opt_replace_list, opt_rename_list),
	sequence(ColId, '.', '*', opt_except_list, opt_replace_list, opt_rename_list),
));

/*
 * Restricted expressions
 *
 * b_expr is a subset of the complete expression syntax defined by a_expr.
 *
 * Presently, AND, NOT, IS, and IN are the a_expr keywords that would
 * cause trouble in the places where b_expr is used.  For simplicity, we
 * just eliminate all the boolean-keyword-operator productions from b_expr.
 */
// statements/select.y line 2731
export const b_expr = rule(() => choice(
	c_expr,
	sequence(b_expr, '::', Typename),
	bindsLike(UMINUS, sequence('+', b_expr)),
	bindsLike(UMINUS, sequence('-', b_expr)),
	sequence(b_expr, '+', b_expr),
	sequence(b_expr, '-', b_expr),
	sequence(b_expr, '*', b_expr),
	sequence(b_expr, '/', b_expr),
	sequence(b_expr, '//', b_expr),
	sequence(b_expr, '%', b_expr),
	sequence(b_expr, '^', b_expr),
	sequence(b_expr, '**', b_expr),
	sequence(b_expr, '<', b_expr),
	sequence(b_expr, '>', b_expr),
	sequence(b_expr, '=', b_expr),
	sequence(b_expr, '<=', b_expr),
	sequence(b_expr, '>=', b_expr),
	sequence(b_expr, '<>', b_expr),
	bindsLike(Op, sequence(b_expr, qual_Op, b_expr)),
	bindsLike(Op, sequence(qual_Op, b_expr)),
	bindsLike(POSTFIXOP, sequence(b_expr, qual_Op)),
	bindsLike(IS, sequence(b_expr, IS, DISTINCT, FROM, b_expr)),
	bindsLike(IS, sequence(b_expr, IS, NOT, DISTINCT, FROM, b_expr)),
	bindsLike(IS, sequence(b_expr, IS, OF, '(', type_list, ')')),
	bindsLike(IS, sequence(b_expr, IS, NOT, OF, '(', type_list, ')')),
));

/*
 * Productions that can be used in both a_expr and b_expr.
 *
 * Note: productions that refer recursively to a_expr or b_expr mostly
 * cannot appear here.	However, it's OK to refer to a_exprs that occur
 * inside parentheses, such as function arguments; that cannot introduce
 * ambiguity to the b_expr syntax.
 */
// statements/select.y line 2799
export const c_expr = rule(() => choice(d_expr, sequence(indirection_expr_or_a_expr, opt_extended_indirection)));

// statements/select.y line 2814
export const d_expr = rule(() => choice(
	columnref_opt_indirection,
	AexprConst,
	bindsLike(UMINUS, select_with_parens),
	sequence(select_with_parens, indirection),
	sequence(EXISTS, select_with_parens),
	sequence(grouping_or_grouping_id, '(', expr_list_opt_comma, ')'),
));

// statements/select.y line 2871
export const indirection_expr_or_a_expr = rule(() => choice(sequence('(', a_expr, ')'), indirection_expr, row));

// statements/select.y line 2886
export const param_expr = rule(() => choice('?', PARAM, sequence('$', ColLabel)));

// statements/select.y line 2904
export const indirection_expr = rule(() => choice(
	param_expr,
	struct_expr,
	map_expr,
	func_expr,
	case_expr,
	list_expr,
	list_comprehension,
	sequence(ARRAY, select_with_parens),
	sequence(ARRAY, '[', opt_expr_list_opt_comma, ']'),
	sequence('#', ICONST),
));

// statements/select.y line 2937
export const list_expr = rule(() => sequence('[', opt_expr_list_opt_comma, ']'));

// statements/select.y line 2943
export const struct_expr = rule(() => sequence('{', dict_arguments_opt_comma, '}'));

// statements/select.y line 2950
export const map_expr = rule(() => sequence(MAP, '{', opt_map_arguments_opt_comma, '}'));

// statements/select.y line 2970
export const func_application = rule(() => choice(
	sequence(func_name, '(', ')'),
	sequence(func_name, '(', sort_clause, opt_ignore_nulls, ')'),
	sequence(func_name, '(', func_arg_list, opt_sort_clause, opt_ignore_nulls, ')'),
	sequence(func_name, '(', VARIADIC, func_arg_expr, opt_sort_clause, opt_ignore_nulls, ')'),
	sequence(func_name, '(', func_arg_list, ',', VARIADIC, func_arg_expr, opt_sort_clause, opt_ignore_nulls, ')'),
	sequence(func_name, '(', ALL, func_arg_list, opt_sort_clause, opt_ignore_nulls, ')'),
	sequence(func_name, '(', DISTINCT, func_arg_list, opt_sort_clause, opt_ignore_nulls, ')'),
));

/*
 * func_expr and its cousin func_expr_windowless are split out from c_expr just
 * so that we have classifications for "everything that is a function call or
 * looks like one".  This isn't very important, but it saves us having to
 * document which variants are legal in places like "FROM function()" or the
 * backwards-compatible functional-index syntax for CREATE INDEX.
 * (Note that many of the special SQL functions wouldn't actually make any
 * sense as functional index entries, but we ignore that consideration here.)
 */
// statements/select.y line 3035
export const func_expr = rule(() => choice(
	sequence(func_application, within_group_clause, filter_clause, export_clause, over_clause),
	func_expr_common_subexpr,
));

/*
 * As func_expr but does not accept WINDOW functions directly
 * (but they can still be contained in arguments for functions etc).
 * Use this when window expressions are not allowed, where needed to
 * disambiguate the grammar (e.g. in CREATE INDEX).
 */
// statements/select.y line 3081
export const func_expr_windowless = rule(() => choice(func_application, func_expr_common_subexpr));

/*
 * Special expressions that are considered to be functions.
 */
// statements/select.y line 3089
export const func_expr_common_subexpr = rule(() => choice(
	sequence(COLLATION, FOR, '(', a_expr, ')'),
	sequence(CAST, '(', a_expr, AS, Typename, ')'),
	sequence(TRY_CAST, '(', a_expr, AS, Typename, ')'),
	sequence(EXTRACT, '(', extract_list, ')'),
	sequence(OVERLAY, '(', overlay_list, ')'),
	sequence(POSITION, '(', position_list, ')'),
	sequence(SUBSTRING, '(', substr_list, ')'),
	sequence(TREAT, '(', a_expr, AS, Typename, ')'),
	sequence(TRIM, '(', BOTH, trim_list, ')'),
	sequence(TRIM, '(', LEADING, trim_list, ')'),
	sequence(TRIM, '(', TRAILING, trim_list, ')'),
	sequence(TRIM, '(', trim_list, ')'),
	sequence(NULLIF, '(', a_expr, ',', a_expr, ')'),
	sequence(COALESCE, '(', expr_list_opt_comma, ')'),
));

// statements/select.y line 3172
export const list_comprehension = rule(() => choice(
	sequence('[', a_expr, FOR, name_list, IN, a_expr, ']'),
	sequence('[', a_expr, FOR, name_list, IN, c_expr, IF, a_expr, ']'),
));

/* We allow several variants for SQL and other compatibility. */
/*
 * Aggregate decoration clauses
 */
// statements/select.y line 3241
export const within_group_clause = rule(() => optional(sequence(WITHIN, GROUP, '(', sort_clause, ')')));

// statements/select.y line 3246
export const filter_clause = rule(() => optional(choice(
	sequence(FILTER, '(', WHERE, a_expr, ')'),
	sequence(FILTER, '(', a_expr, ')'),
)));

// statements/select.y line 3252
export const export_clause = rule(() => optional(EXPORT_STATE));

/*
 * Window Definitions
 */
// statements/select.y line 3260
export const window_clause = rule(() => optional(sequence(WINDOW, window_definition_list)));

// statements/select.y line 3265
export const window_definition_list = rule(() => list(window_definition, { separator: ',' }));

// statements/select.y line 3271
export const window_definition = rule(() => sequence(ColId, AS, window_specification));

// statements/select.y line 3280
export const over_clause = rule(() => optional(choice(sequence(OVER, window_specification), sequence(OVER, ColId))));

// statements/select.y line 3299
export const window_specification = rule(() => sequence('(', opt_existing_window_name, opt_partition_clause, opt_sort_clause, opt_frame_clause, ')'));

/*
 * If we see PARTITION, RANGE, ROWS or GROUPS as the first token after the '('
 * of a window_specification, we want the assumption to be that there is
 * no existing_window_name; but those keywords are unreserved and so could
 * be ColIds.  We fix this by making them have the same precedence as IDENT
 * and giving the empty production here a slightly higher precedence, so
 * that the shift/reduce conflict is resolved in favor of reducing the rule.
 * These keywords are thus precluded from being an existing_window_name but
 * are not reserved for any other purpose.
 */
// statements/select.y line 3326
export const opt_existing_window_name = rule(() => choice(ColId, bindsLike(Op, nothing)));

// statements/select.y line 3330
export const opt_partition_clause = rule(() => optional(sequence(PARTITION, BY, expr_list)));

/*
 * For frame clauses, we return a PGWindowDef, but only some fields are used:
 * frameOptions, startOffset, and endOffset.
 */
// statements/select.y line 3338
export const opt_frame_clause = rule(() => optional(choice(
	sequence(RANGE, frame_extent, opt_window_exclusion_clause),
	sequence(ROWS, frame_extent, opt_window_exclusion_clause),
	sequence(GROUPS, frame_extent, opt_window_exclusion_clause),
)));

// statements/select.y line 3374
export const frame_extent = rule(() => choice(frame_bound, sequence(BETWEEN, frame_bound, AND, frame_bound)));

/*
 * This is used for both frame start and frame end, with output set up on
 * the assumption it's frame start; the frame_extent productions must reject
 * invalid cases.
 */
// statements/select.y line 3437
export const frame_bound = rule(() => choice(
	sequence(UNBOUNDED, PRECEDING),
	sequence(UNBOUNDED, FOLLOWING),
	sequence(CURRENT, ROW),
	sequence(a_expr, PRECEDING),
	sequence(a_expr, FOLLOWING),
));

// statements/select.y line 3485
export const opt_window_exclusion_clause = rule(() => optional(choice(
	sequence(EXCLUDE, CURRENT, ROW),
	sequence(EXCLUDE, GROUP),
	sequence(EXCLUDE, TIES),
	sequence(EXCLUDE, NO, OTHERS),
)));

/*
 * Supporting nonterminals for expressions.
 */

/* Explicit row production.
 *
 * SQL99 allows an optional ROW keyword, so we can now do single-element rows
 * without conflicting with the parenthesized a_expr production.  Without the
 * ROW keyword, there must be more than one a_expr inside the parens.
 */
// statements/select.y line 3504
export const qualified_row = rule(() => choice(sequence(ROW, '(', expr_list_opt_comma, ')'), sequence(ROW, '(', ')')));

// statements/select.y line 3508
export const row = rule(() => choice(qualified_row, sequence('(', expr_list, ',', a_expr, ')')));

// statements/select.y line 3512
export const dict_arg = rule(() => sequence(ColIdOrString, SINGLE_COLON, a_expr));

// statements/select.y line 3522
export const dict_arguments = rule(() => list(dict_arg, { separator: ',' }));

// statements/select.y line 3527
export const dict_arguments_opt_comma = rule(() => choice(dict_arguments, sequence(dict_arguments, ',')));

// statements/select.y line 3532
export const map_arg = rule(() => sequence(a_expr, SINGLE_COLON, a_expr));

// statements/select.y line 3539
export const map_arguments = rule(() => list(map_arg, { separator: ',' }));

// statements/select.y line 3545
export const map_arguments_opt_comma = rule(() => choice(map_arguments, sequence(map_arguments, ',')));

// statements/select.y line 3551
export const opt_map_arguments_opt_comma = rule(() => optional(map_arguments_opt_comma));

// statements/select.y line 3556
export const sub_type = rule(() => choice(ANY, SOME, ALL));

// statements/select.y line 3561
export const all_Op = rule(() => choice(Op, MathOp));

// statements/select.y line 3565
export const MathOp = rule(() => choice('+', '-', '*', '/', '//', '%', '^', '**', '<', '>', '=', '<=', '>=', '<>'));

// statements/select.y line 3581
export const qual_Op = rule(() => choice(Op, sequence(OPERATOR, '(', any_operator, ')')));

// statements/select.y line 3587
export const qual_all_Op = rule(() => choice(all_Op, sequence(OPERATOR, '(', any_operator, ')')));

// statements/select.y line 3594
export const subquery_Op = rule(() => choice(
	all_Op,
	sequence(OPERATOR, '(', any_operator, ')'),
	LIKE,
	sequence(NOT_LA, LIKE),
	GLOB,
	sequence(NOT_LA, GLOB),
	ILIKE,
	sequence(NOT_LA, ILIKE),
));
/* cannot put SIMILAR TO here, because SIMILAR TO is a hack.
 * the regular expression is preprocessed by a function (similar_escape),
 * and the ~ operator for posix regular expressions is used.
 *        x SIMILAR TO y     ->    x ~ similar_escape(y)
 * this transformation is made on the fly by the parser upwards.
 * however the PGSubLink structure which handles any/some/all stuff
 * is not ready for such a thing.
 */

// statements/select.y line 3622
export const any_operator = rule(() => choice(all_Op, sequence(ColId, '.', any_operator)));

// statements/select.y line 3629
export const c_expr_list = rule(() => list(c_expr, { separator: ',' }));

// statements/select.y line 3640
export const c_expr_list_opt_comma = rule(() => choice(c_expr_list, sequence(c_expr_list, ',')));

// statements/select.y line 3652
export const expr_list = rule(() => list(a_expr, { separator: ',' }));

// statements/select.y line 3662
export const expr_list_opt_comma = rule(() => choice(expr_list, sequence(expr_list, ',')));

// statements/select.y line 3674
export const opt_expr_list_opt_comma = rule(() => optional(expr_list_opt_comma));

/* function arguments can have names */
// statements/select.y line 3688
export const func_arg_list = rule(() => list(func_arg_expr, { separator: ',' }));

// statements/select.y line 3698
export const func_arg_expr = rule(() => choice(
	a_expr,
	sequence(param_name, ':=', a_expr),
	sequence(param_name, '=>', a_expr),
));

// statements/select.y line 3722
export const type_list = rule(() => list(Typename, { separator: ',' }));

// statements/select.y line 3726
export const extract_list = rule(() => optional(sequence(extract_arg, FROM, a_expr)));

/* Allow delimited string Sconst in extract_arg as an SQL extension.
 * - thomas 2001-04-12
 */
// statements/select.y line 3737
export const extract_arg = rule(() => choice(
	IDENT, year_keyword, month_keyword, day_keyword, hour_keyword, minute_keyword, second_keyword, millisecond_keyword,
	microsecond_keyword, week_keyword, quarter_keyword, decade_keyword, century_keyword, millennium_keyword, Sconst,
));

/* OVERLAY() arguments
 * SQL99 defines the OVERLAY() function:
 * o overlay(text placing text from int for int)
 * o overlay(text placing text from int)
 * and similarly for binary strings
 */
// statements/select.y line 3761
export const overlay_list = rule(() => choice(
	sequence(a_expr, overlay_placing, substr_from, substr_for),
	sequence(a_expr, overlay_placing, substr_from),
));

// statements/select.y line 3772
export const overlay_placing = rule(() => sequence(PLACING, a_expr));

/* position_list uses b_expr not a_expr to avoid conflict with general IN */

// statements/select.y line 3779
export const position_list = rule(() => optional(sequence(b_expr, IN, b_expr)));

/* SUBSTRING() arguments
 * SQL9x defines a specific syntax for arguments to SUBSTRING():
 * o substring(text from int for int)
 * o substring(text from int) get entire string from starting point "int"
 * o substring(text for int) get first "int" characters of string
 * o substring(text from pattern) get entire string matching pattern
 * o substring(text from pattern for escape) same with specified escape char
 * We also want to support generic substring functions which accept
 * the usual generic list of arguments. So we will accept both styles
 * here, and convert the SQL9x style to the generic list for further
 * processing. - thomas 2000-11-28
 */
// statements/select.y line 3796
export const substr_list = rule(() => optional(choice(
	sequence(a_expr, substr_from, substr_for),
	sequence(a_expr, substr_for, substr_from),
	sequence(a_expr, substr_from),
	sequence(a_expr, substr_for),
	expr_list,
)));

// statements/select.y line 3833
export const substr_from = rule(() => sequence(FROM, a_expr));

// statements/select.y line 3837
export const substr_for = rule(() => sequence(FOR, a_expr));

// statements/select.y line 3840
export const trim_list = rule(() => choice(
	sequence(a_expr, FROM, expr_list_opt_comma),
	sequence(FROM, expr_list_opt_comma),
	expr_list_opt_comma,
));

// statements/select.y line 3845
export const in_expr = rule(() => choice(
	select_with_parens,
	sequence('(', expr_list_opt_comma, ')'),
	columnref_opt_indirection,
	indirection_expr,
));

/*
 * Define SQL-style CASE clause.
 * - Full specification
 *	CASE WHEN a = b THEN c ... ELSE d END
 * - Implicit argument
 *	CASE a WHEN b THEN c ... ELSE d END
 */
// statements/select.y line 3864
export const case_expr = rule(() => sequence(CASE, case_arg, when_clause_list, case_default, END));

/* There must be at least one */
// statements/select.y line 3876
export const when_clause_list = rule(() => list(when_clause));

// statements/select.y line 3882
export const when_clause = rule(() => sequence(WHEN, a_expr, THEN, a_expr));

// statements/select.y line 3893
export const case_default = rule(() => optional(sequence(ELSE, a_expr)));

// statements/select.y line 3898
export const case_arg = rule(() => optional(a_expr));

// statements/select.y line 3902
export const columnrefList = rule(() => list(columnref, { separator: ',' }));

// statements/select.y line 3907
export const columnref = rule(() => ColId);

// statements/select.y line 3913
export const columnref_opt_indirection = rule(() => choice(ColId, sequence(ColId, indirection)));

// statements/select.y line 3923
export const indirection_el_2 = continueRule(indirection_el, () => choice(
	sequence('[', a_expr, ']'),
	sequence('[', opt_slice_bound, SINGLE_COLON, opt_slice_bound, ']'),
	sequence('[', opt_slice_bound, SINGLE_COLON, opt_slice_bound, SINGLE_COLON, opt_slice_bound, ']'),
	sequence('[', opt_slice_bound, SINGLE_COLON, '-', SINGLE_COLON, opt_slice_bound, ']'),
));

// statements/select.y line 3957
export const opt_slice_bound = rule(() => optional(a_expr));

// statements/select.y line 3963
export const opt_indirection = rule(() => choice(nothing, sequence(opt_indirection, indirection_el)));

// statements/select.y line 3968
export const opt_func_arguments = rule(() => choice(nothing, sequence('(', ')'), sequence('(', func_arg_list, ')')));

// statements/select.y line 3974
export const extended_indirection_el = rule(() => choice(
	sequence('.', attr_name, opt_func_arguments),
	sequence('[', a_expr, ']'),
	sequence('[', opt_slice_bound, SINGLE_COLON, opt_slice_bound, ']'),
	sequence('[', opt_slice_bound, SINGLE_COLON, opt_slice_bound, SINGLE_COLON, opt_slice_bound, ']'),
	sequence('[', opt_slice_bound, SINGLE_COLON, '-', SINGLE_COLON, opt_slice_bound, ']'),
));

// statements/select.y line 4018
export const extended_indirection = rule(() => list(extended_indirection_el));

// statements/select.y line 4023
export const opt_extended_indirection = rule(() => choice(
	nothing,
	sequence(opt_extended_indirection, extended_indirection_el),
));

// statements/select.y line 4030
export const opt_asymmetric = rule(() => optional(ASYMMETRIC));

/*****************************************************************************
 *
 *	target list for SELECT
 *
 *****************************************************************************/

// statements/select.y line 4041
export const opt_target_list_opt_comma = rule(() => optional(target_list_opt_comma));

// statements/select.y line 4045
export const target_list = rule(() => list(target_el, { separator: ',' }));

// statements/select.y line 4050
export const target_list_opt_comma = rule(() => choice(target_list, sequence(target_list, ',')));

// statements/select.y line 4055
export const target_el = rule(() => choice(
	sequence(a_expr, AS, ColLabelOrString),
	/*
	 * We support omitting AS only for column labels that aren't
	 * any known keyword.  There is an ambiguity against postfix
	 * operators: is "a ! b" an infix expression, or a postfix
	 * expression and a column label?  We prefer to resolve this
	 * as an infix expression, which we accomplish by assigning
	 * IDENT a precedence higher than POSTFIXOP.
	 */
	sequence(a_expr, IDENT),
	a_expr,
	sequence(ColId, SINGLE_COLON, a_expr),
));

// statements/select.y line 4097
export const except_list = rule(() => choice(
	sequence(EXCLUDE, '(', except_name_list_opt_comma, ')'),
	sequence(EXCLUDE, except_name),
));

// statements/select.y line 4101
export const except_name = rule(() => list(ColIdOrString, { separator: '.' }));

// statements/select.y line 4112
export const except_name_list = rule(() => list(except_name, { separator: ',' }));

// statements/select.y line 4118
export const except_name_list_opt_comma = rule(() => choice(except_name_list, sequence(except_name_list, ',')));

// statements/select.y line 4124
export const opt_except_list = rule(() => optional(except_list));

// statements/select.y line 4128
export const replace_list_el = rule(() => sequence(a_expr, AS, ColId));

// statements/select.y line 4131
export const replace_list = rule(() => list(replace_list_el, { separator: ',' }));

// statements/select.y line 4136
export const replace_list_opt_comma = rule(() => choice(replace_list, sequence(replace_list, ',')));

// statements/select.y line 4141
export const opt_replace_list = rule(() => optional(choice(
	sequence(REPLACE, '(', replace_list_opt_comma, ')'),
	sequence(REPLACE, replace_list_el),
)));

// statements/select.y line 4146
export const rename_list_el = rule(() => sequence(except_name, AS, ColId));

// statements/select.y line 4149
export const rename_list = rule(() => list(rename_list_el, { separator: ',' }));

// statements/select.y line 4154
export const rename_list_opt_comma = rule(() => choice(rename_list, sequence(rename_list, ',')));

// statements/select.y line 4158
export const opt_rename_list = rule(() => optional(choice(
	sequence(RENAME, '(', rename_list_opt_comma, ')'),
	sequence(RENAME, rename_list_el),
)));

/*****************************************************************************
 *
 *	Names and constants
 *
 *****************************************************************************/

// statements/select.y line 4169
export const qualified_name_list = rule(() => list(qualified_name, { separator: ',' }));

// statements/select.y line 4175
export const name_list = rule(() => list(name, { separator: ',' }));

// statements/select.y line 4182
export const name_list_opt_comma = rule(() => choice(name_list, sequence(name_list, ',')));

// statements/select.y line 4187
export const name_list_opt_comma_opt_bracket = rule(() => choice(
	name_list_opt_comma,
	sequence('(', name_list_opt_comma, ')'),
));

// statements/select.y line 4192
export const name = rule(() => ColIdOrString);

/*
 * The production for a qualified func_name has to exactly match the
 * production for a qualified columnref, because we cannot tell which we
 * are parsing until we see what comes after it ('(' or Sconst for a func_name,
 * anything else for a columnref).  Therefore we allow 'indirection' which
 * may contain subscripts, and reject that case in the C code.  (If we
 * ever implement SQL99-like methods, such syntax may actually become legal!)
 */
// statements/select.y line 4203
export const func_name = rule(() => choice(function_name_token, sequence(ColId, indirection)));

/*
 * Constants
 */
// statements/select.y line 4217
export const AexprConst = rule(() => choice(
	Iconst,
	FCONST,
	sequence(Sconst, opt_indirection),
	BCONST,
	XCONST,
	sequence(func_name, Sconst),
	sequence(func_name, '(', func_arg_list, opt_sort_clause, opt_ignore_nulls, ')', Sconst),
	sequence(ConstTypename, Sconst),
	sequence(ConstInterval, '(', a_expr, ')', opt_interval),
	sequence(ConstInterval, Iconst, opt_interval),
	sequence(ConstInterval, Sconst, opt_interval),
	TRUE,
	FALSE,
	NULL,
));

// statements/select.y line 4325
export const Iconst = rule(() => ICONST);

/* Role specifications */
/*
 * Name classification hierarchy.
 *
 * IDENT is the lexeme returned by the lexer for identifiers that match
 * no known keyword.  In most cases, we can accept certain keywords as
 * names, not only IDENTs.	We prefer to accept as many such keywords
 * as possible to minimize the impact of "reserved words" on programmers.
 * So, we divide names into several possible classes.  The classification
 * is chosen in part to make keywords acceptable as names wherever possible.
 */

/* Type/function identifier --- names that can be type or function names.
 */
// statements/select.y line 4342
export const type_function_name = rule(() => choice(IDENT, unreserved_keyword, type_func_name_keyword));

// statements/select.y line 4347
export const function_name_token = rule(() => choice(IDENT, unreserved_keyword, func_name_keyword));

// statements/select.y line 4352
export const type_name_token = rule(() => choice(IDENT, unreserved_keyword, type_name_keyword));

// statements/select.y line 4357
export const any_name = rule(() => choice(ColId, sequence(ColId, attrs)));

// statements/select.y line 4361
export const attrs = rule(() => choice(sequence('.', attr_name), sequence(attrs, '.', attr_name)));

// statements/select.y line 4367
export const opt_name_list = rule(() => optional(sequence('(', name_list_opt_comma, ')')));

// statements/select.y line 4372
export const param_name = rule(() => type_function_name);

// statements/select.y line 4376
export const ColLabelOrString = rule(() => choice(ColLabel, SCONST));

// statements/transaction.y line 1
export const TransactionStmt = rule(() => choice(
	sequence(ABORT, opt_transaction),
	sequence(BEGIN, opt_transaction, opt_transaction_type),
	sequence(START, opt_transaction, opt_transaction_type),
	sequence(COMMIT, opt_transaction),
	sequence(END, opt_transaction),
	sequence(ROLLBACK, opt_transaction),
));

// statements/transaction.y line 51
export const opt_transaction = rule(() => optional(choice(WORK, TRANSACTION)));

// statements/transaction.y line 56
export const opt_transaction_type = rule(() => optional(choice(sequence(READ, ONLY), sequence(READ, WRITE))));

/*****************************************************************************
 *
 *		QUERY:
 *				PGUpdateStmt (UPDATE)
 *
 *****************************************************************************/
// statements/update.y line 7
export const UpdateStmt = rule(() => sequence(opt_with_clause, UPDATE, relation_expr_opt_alias, SET, set_clause_list_opt_comma, from_clause, where_or_current_clause, returning_clause));

/*****************************************************************************
 *
 *		QUERY:
 *				PGUpdateExtensionsStmt (UPDATE EXTENSIONS)
 *
 *****************************************************************************/
// statements/update_extensions.y line 7
export const UpdateExtensionsStmt = rule(() => sequence(opt_with_clause, UPDATE, EXTENSIONS, opt_column_list));

// statements/use.y line 1
export const UseStmt = rule(() => sequence(USE, qualified_name));

/*****************************************************************************
 *
 *		QUERY:
 *				VACUUM
 *				ANALYZE
 *
 *****************************************************************************/
// statements/vacuum.y line 8
export const VacuumStmt = rule(() => choice(
	sequence(VACUUM, opt_full, opt_freeze, opt_verbose),
	sequence(VACUUM, opt_full, opt_freeze, opt_verbose, qualified_name, opt_name_list),
	sequence(VACUUM, opt_full, opt_freeze, opt_verbose, AnalyzeStmt),
	sequence(VACUUM, '(', vacuum_option_list, ')'),
	sequence(VACUUM, '(', vacuum_option_list, ')', qualified_name, opt_name_list),
));

// statements/vacuum.y line 69
export const vacuum_option_elem = rule(() => choice(analyze_keyword, VERBOSE, FREEZE, FULL, IDENT));

// statements/vacuum.y line 87
export const opt_full = rule(() => optional(FULL));

// statements/vacuum.y line 92
export const vacuum_option_list = rule(() => list(vacuum_option_elem, { separator: ',' }));

// statements/vacuum.y line 98
export const opt_freeze = rule(() => optional(FREEZE));

// statements/variable_reset.y line 1
export const VariableResetStmt = rule(() => choice(
	sequence(RESET, reset_rest),
	sequence(RESET, LOCAL, reset_rest),
	sequence(RESET, SESSION, reset_rest),
	sequence(RESET, GLOBAL, reset_rest),
	sequence(RESET, VARIABLE, reset_rest),
));

// statements/variable_reset.y line 30
export const generic_reset = rule(() => choice(var_name, ALL));

// statements/variable_reset.y line 47
export const reset_rest = rule(() => choice(
	generic_reset,
	sequence(TIME, ZONE),
	sequence(TRANSACTION, ISOLATION, LEVEL),
));

/*****************************************************************************
 *
 * Set PG internal variable
 *	  SET name TO 'var_value'
 * Include SQL syntax (thomas 1997-10-22):
 *	  SET TIME ZONE 'var_value'
 *
 *****************************************************************************/
// statements/variable_set.y line 9
export const VariableSetStmt = rule(() => choice(
	sequence(SET, set_rest),
	sequence(SET, LOCAL, set_rest),
	sequence(SET, SESSION, set_rest),
	sequence(SET, GLOBAL, set_rest),
	sequence(SET, VARIABLE, set_rest),
));

// statements/variable_set.y line 43
export const set_rest = rule(() => choice(
	generic_set, /* Generic SET syntaxes: */
	sequence(var_name, FROM, CURRENT),
	/* Special syntaxes mandated by SQL standard: */
	sequence(TIME, ZONE, zone_value),
	sequence(SCHEMA, Sconst),
));

// statements/variable_set.y line 75
export const generic_set = rule(() => choice(sequence(var_name, TO, var_list), sequence(var_name, '=', var_list)));

// statements/variable_set.y line 95
export const var_value = rule(() => a_expr);

// statements/variable_set.y line 100
export const zone_value = rule(() => choice(
	Sconst,
	IDENT,
	sequence(ConstInterval, Sconst, opt_interval),
	sequence(ConstInterval, '(', Iconst, ')', Sconst),
	NumericOnly,
	DEFAULT,
	LOCAL,
));

// statements/variable_set.y line 137
export const var_list = rule(() => list(var_value, { separator: ',' }));

/* allows SET or RESET without LOCAL */
// statements/variable_show.y line 2
export const VariableShowStmt = rule(() => choice(
	sequence(show_or_describe, SelectStmt),
	sequence(SUMMARIZE, SelectStmt),
	sequence(SUMMARIZE, qualified_name),
	sequence(show_or_describe, TABLES, FROM, qualified_name),
	sequence(show_or_describe, qualified_name),
	sequence(show_or_describe, TIME, ZONE),
	sequence(show_or_describe, TRANSACTION, ISOLATION, LEVEL),
	sequence(show_or_describe, ALL, opt_tables),
	show_or_describe,
));

// statements/variable_show.y line 69
export const describe_or_desc = rule(() => choice(DESCRIBE, DESC));

// statements/variable_show.y line 71
export const show_or_describe = rule(() => choice(SHOW, describe_or_desc));

// statements/variable_show.y line 73
export const opt_tables = rule(() => optional(TABLES));

// statements/variable_show.y line 75
export const var_name = rule(() => list(ColId, { separator: '.' }));

/*****************************************************************************
 *
 *	QUERY:
 *		CREATE [ OR REPLACE ] [ TEMP ] VIEW <viewname> '('target-list ')'
 *			AS <query> [ WITH [ CASCADED | LOCAL ] CHECK OPTION ]
 *
 *****************************************************************************/
// statements/view.y line 8
export const ViewStmt = rule(() => choice(
	sequence(CREATE, OptTemp, VIEW, qualified_name, opt_column_list, opt_reloptions, AS, SelectStmt, opt_check_option),
	sequence(CREATE, OptTemp, VIEW, IF, NOT, EXISTS, qualified_name, opt_column_list, opt_reloptions, AS, SelectStmt, opt_check_option),
	sequence(CREATE, OR, REPLACE, OptTemp, VIEW, qualified_name, opt_column_list, opt_reloptions, AS, SelectStmt, opt_check_option),
	sequence(CREATE, OptTemp, RECURSIVE, VIEW, qualified_name, '(', columnList, ')', opt_reloptions, AS, SelectStmt, opt_check_option),
	sequence(CREATE, OR, REPLACE, OptTemp, RECURSIVE, VIEW, qualified_name, '(', columnList, ')', opt_reloptions, AS, SelectStmt, opt_check_option),
));

// statements/view.y line 86
export const opt_check_option = rule(() => optional(choice(
	sequence(WITH, CHECK, OPTION),
	sequence(WITH, CASCADED, CHECK, OPTION),
	sequence(WITH, LOCAL, CHECK, OPTION),
)));

// keywords/unreserved_keywords.list
export const unreserved_keyword = rule(() => choice(
	ABORT, ABSOLUTE, ACCESS, ACTION, ADD, ADMIN, AFTER, AGGREGATE, ALSO, ALTER, ALWAYS, ASSERTION, ASSIGNMENT, ATTACH,
	ATTRIBUTE, BACKWARD, BEFORE, BEGIN, CACHE, CALL, CALLED, CASCADE, CASCADED, CATALOG, CENTURIES, CENTURY, CHAIN,
	CHARACTERISTICS, CHECKPOINT, CLASS, CLOSE, CLUSTER, COMMENT, COMMENTS, COMMIT, COMMITTED, COMPRESSION,
	CONFIGURATION, CONFLICT, CONNECTION, CONSTRAINTS, CONTENT, CONTINUE, CONVERSION, COPY, COST, CSV, CUBE, CURRENT,
	CURSOR, CYCLE, DATA, DATABASE, DAY, DAYS, DEALLOCATE, DECADE, DECADES, DECLARE, DEFAULTS, DEFERRED, DEFINER, DELETE,
	DELIMITER, DELIMITERS, DEPENDS, DETACH, DICTIONARY, DISABLE, DISCARD, DOCUMENT, DOMAIN, DOUBLE, DROP, EACH, ENABLE,
	ENCODING, ENCRYPTED, ENUM, ERROR, ESCAPE, EVENT, EXCLUDE, EXCLUDING, EXCLUSIVE, EXECUTE, EXPLAIN, EXPORT,
	EXPORT_STATE, EXTENSION, EXTENSIONS, EXTERNAL, FAMILY, FILTER, FIRST, FOLLOWING, FORCE, FORWARD, FUNCTION,
	FUNCTIONS, GLOBAL, GRANT, GRANTED, GROUPS, HANDLER, HEADER, HOLD, HOUR, HOURS, IDENTITY, IF, IGNORE, IMMEDIATE,
	IMMUTABLE, IMPLICIT, IMPORT, INCLUDE, INCLUDING, INCREMENT, INDEX, INDEXES, INHERIT, INHERITS, INLINE, INPUT,
	INSENSITIVE, INSERT, INSTALL, INSTEAD, INVOKER, ISOLATION, JSON, KEY, LABEL, LANGUAGE, LARGE, LAST, LEAKPROOF,
	LEVEL, LISTEN, LOAD, LOCAL, LOCATION, LOCK, LOCKED, LOGGED, MACRO, MAPPING, MATCH, MATCHED, MATERIALIZED, MAXVALUE,
	MERGE, METHOD, MICROSECOND, MICROSECONDS, MILLENNIA, MILLENNIUM, MILLISECOND, MILLISECONDS, MINUTE, MINUTES,
	MINVALUE, MODE, MONTH, MONTHS, MOVE, NAME, NAMES, NEW, NEXT, NO, NOTHING, NOTIFY, NOWAIT, NULLS, OBJECT, OF, OFF,
	OIDS, OLD, OPERATOR, OPTION, OPTIONS, ORDINALITY, OTHERS, OVER, OVERRIDING, OWNED, OWNER, PARALLEL, PARSER, PARTIAL,
	PARTITION, PARTITIONED, PASSING, PASSWORD, PERCENT, PERSISTENT, PLANS, POLICY, PRAGMA, PRECEDING, PREPARE, PREPARED,
	PRESERVE, PRIOR, PRIVILEGES, PROCEDURAL, PROCEDURE, PROGRAM, PUBLICATION, QUARTER, QUARTERS, QUOTE, RANGE, READ,
	REASSIGN, RECHECK, RECURSIVE, REF, REFERENCING, REFRESH, REINDEX, RELATIVE, RELEASE, RENAME, REPEATABLE, REPLACE,
	REPLICA, RESET, RESPECT, RESTART, RESTRICT, RETURNS, REVOKE, ROLE, ROLLBACK, ROLLUP, ROWS, RULE, SAMPLE, SAVEPOINT,
	SCHEMA, SCHEMAS, SCOPE, SCROLL, SEARCH, SECOND, SECONDS, SECRET, SECURITY, SEQUENCE, SEQUENCES, SERIALIZABLE,
	SERVER, SESSION, SET, SETS, SHARE, SIMPLE, SKIP, SNAPSHOT, SORTED, SOURCE, SQL, STABLE, STANDALONE, START,
	STATEMENT, STATISTICS, STDIN, STDOUT, STORAGE, STORED, STRICT, STRIP, SUBSCRIPTION, SYSID, SYSTEM, TABLES,
	TABLESPACE, TARGET, TEMP, TEMPLATE, TEMPORARY, TEXT, TIES, TRANSACTION, TRANSFORM, TRIGGER, TRUNCATE, TRUSTED, TYPE,
	TYPES, UNBOUNDED, UNCOMMITTED, UNENCRYPTED, UNKNOWN, UNLISTEN, UNLOGGED, UNTIL, UPDATE, USE, USER, VACUUM, VALID,
	VALIDATE, VALIDATOR, VALUE, VARIABLE, VARYING, VERSION, VIEW, VIEWS, VIRTUAL, VOLATILE, WEEK, WEEKS, WHITESPACE,
	WITHIN, WITHOUT, WORK, WRAPPER, WRITE, XML, YEAR, YEARS, YES, ZONE,
));

// keywords/column_name_keywords.list
export const col_name_keyword = rule(() => choice(
	BETWEEN, BIGINT, BIT, BOOLEAN, CHAR, CHARACTER, COALESCE, COLUMNS, DEC, DECIMAL, EXISTS, EXTRACT, FLOAT, GENERATED,
	GROUPING, GROUPING_ID, INOUT, INT, INTEGER, INTERVAL, MAP, NATIONAL, NCHAR, NONE, NULLIF, NUMERIC, OUT, OVERLAY,
	POSITION, PRECISION, REAL, ROW, SETOF, SMALLINT, STRUCT, SUBSTRING, TIME, TIMESTAMP, TREAT, TRIM, TRY_CAST, VALUES,
	VARCHAR, XMLATTRIBUTES, XMLCONCAT, XMLELEMENT, XMLEXISTS, XMLFOREST, XMLNAMESPACES, XMLPARSE, XMLPI, XMLROOT,
	XMLSERIALIZE, XMLTABLE,
));

// keywords/func_name_keywords.list
export const func_name_keyword = rule(() => choice(
	ASOF, AT, AUTHORIZATION, BINARY, COLLATION, CONCURRENTLY, CROSS, FREEZE, FULL, GENERATED, GLOB, ILIKE, INNER, IS,
	ISNULL, JOIN, LEFT, LIKE, MAP, NATURAL, NOTNULL, OUTER, OVERLAPS, POSITIONAL, RIGHT, SIMILAR, STRUCT, TABLESAMPLE,
	VERBOSE,
));

// keywords/type_name_keywords.list
export const type_name_keyword = rule(() => choice(
	ANTI, ASOF, AT, AUTHORIZATION, BINARY, BY, COLLATION, COLUMNS, CONCURRENTLY, CROSS, FREEZE, FULL, GLOB, ILIKE,
	INNER, IS, ISNULL, JOIN, LEFT, LIKE, NATURAL, NOTNULL, OUTER, OVERLAPS, POSITIONAL, RIGHT, SEMI, SIMILAR,
	TABLESAMPLE, TRY_CAST, UNPACK, VERBOSE,
));

// keywords/column_name_keywords.list, keywords/func_name_keywords.list, keywords/type_name_keywords.list
export const other_keyword = rule(() => choice(
	ANTI, ASOF, AT, AUTHORIZATION, BETWEEN, BIGINT, BINARY, BIT, BOOLEAN, BY, CHARACTER, CHAR, COALESCE, COLLATION,
	COLUMNS, CONCURRENTLY, CROSS, DEC, DECIMAL, EXISTS, EXTRACT, FLOAT, FREEZE, FULL, GENERATED, GLOB, GROUPING,
	GROUPING_ID, ILIKE, INNER, INOUT, INTEGER, INTERVAL, INT, IS, ISNULL, JOIN, LEFT, LIKE, MAP, NATIONAL, NATURAL,
	NCHAR, NONE, NOTNULL, NULLIF, NUMERIC, OUTER, OUT, OVERLAPS, OVERLAY, POSITION, POSITIONAL, PRECISION, REAL, RIGHT,
	ROW, SEMI, SETOF, SIMILAR, SMALLINT, STRUCT, SUBSTRING, TABLESAMPLE, TIME, TIMESTAMP, TREAT, TRIM, TRY_CAST, UNPACK,
	VALUES, VARCHAR, VERBOSE, XMLATTRIBUTES, XMLCONCAT, XMLELEMENT, XMLEXISTS, XMLFOREST, XMLNAMESPACES, XMLPARSE,
	XMLPI, XMLROOT, XMLSERIALIZE, XMLTABLE,
));

// keywords/func_name_keywords.list, keywords/type_name_keywords.list
export const type_func_name_keyword = rule(() => choice(
	ANTI, ASOF, AT, AUTHORIZATION, BINARY, BY, COLLATION, COLUMNS, CONCURRENTLY, CROSS, FREEZE, FULL, GENERATED, GLOB,
	ILIKE, INNER, IS, ISNULL, JOIN, LEFT, LIKE, MAP, NATURAL, NOTNULL, OUTER, OVERLAPS, POSITIONAL, RIGHT, SEMI,
	SIMILAR, STRUCT, TABLESAMPLE, TRY_CAST, UNPACK, VERBOSE,
));

// keywords/reserved_keywords.list
export const reserved_keyword = rule(() => choice(
	ALL, ANALYSE, ANALYZE, AND, ANY, ARRAY, AS, ASC, ASYMMETRIC, BOTH, CASE, CAST, CHECK, COLLATE, COLUMN, CONSTRAINT,
	CREATE, DEFAULT, DEFERRABLE, DESC, DESCRIBE, DISTINCT, DO, ELSE, END, EXCEPT, FALSE, FETCH, FOR, FOREIGN, FROM,
	GROUP, HAVING, IN, INITIALLY, INTERSECT, INTO, LAMBDA, LATERAL, LEADING, LIMIT, NOT, NULL, OFFSET, ON, ONLY, OR,
	ORDER, PIVOT, PIVOT_LONGER, PIVOT_WIDER, PLACING, PRIMARY, QUALIFY, REFERENCES, RETURNING, SELECT, SHOW, SOME,
	SUMMARIZE, SYMMETRIC, TABLE, THEN, TO, TRAILING, TRUE, UNION, UNIQUE, UNPIVOT, USING, VARIADIC, WHEN, WHERE, WINDOW,
	WITH,
));

/** The grammar of the legacy parser of DuckDB. The places of the declarations in this file give the numbers of the tokens and the rules. */
export const duckdbGrammar: BaseGrammar = baseGrammar({
	modules: [duckdb],
	start: stmtblock,
	precedence,
	expectedConflicts: 0,
	keywordCategories: {
		unreserved: { 'bare label': [unreserved_keyword], 'as label': [unreserved_keyword] },
		column_name: { 'bare label': [col_name_keyword, other_keyword], 'as label': [col_name_keyword, other_keyword] },
		type_function_name: { 'bare label': [func_name_keyword, type_name_keyword, other_keyword, type_func_name_keyword], 'as label': [func_name_keyword, type_name_keyword, other_keyword, type_func_name_keyword] },
		reserved: { 'bare label': [reserved_keyword], 'as label': [reserved_keyword] },
	},
	statementRules: [stmt],
	modes: [],
});
