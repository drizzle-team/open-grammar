// This file is written by `bun run grammar:import` from dialects/postgres/upstream/REL_19_0/gram.y, kwlist.h and scan.l. Do not edit it.
import { baseGrammar, bindsLike, choice, keyword, left, list, nonAssociative, nothing, optional, precedenceName, right, rule, sequence, token, type BaseGrammar } from '../../../generator/rules.ts';
import * as postgres from './postgres.ts';

/*
 * Non-keyword token types.  These are hard-wired into the "flex" lexer.
 * They must be listed first so that their numeric codes do not depend on
 * the set of keywords.  PL/pgSQL depends on this so that it can share the
 * same lexer.  If you add/change tokens here, fix PL/pgSQL to match!
 *
 * UIDENT and USCONST are reduced to IDENT and SCONST in parser.c, so that
 * they need no productions here; but we must assign token codes to them.
 *
 * DOT_DOT is unused in the core SQL grammar, and so will always provoke
 * parse errors.  It is needed by PL/pgSQL.
 */
export const IDENT = token('IDENT');
export const UIDENT = token('UIDENT');
export const FCONST = token('FCONST');
export const SCONST = token('SCONST');
export const USCONST = token('USCONST');
export const BCONST = token('BCONST');
export const XCONST = token('XCONST');
export const Op = token('Op');
export const ICONST = token('ICONST');
export const PARAM = token('PARAM');
export const TYPECAST = token('TYPECAST', '::');
export const DOT_DOT = token('DOT_DOT', '..');
export const COLON_EQUALS = token('COLON_EQUALS', ':=');
export const EQUALS_GREATER = token('EQUALS_GREATER', '=>');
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
export const ABORT = keyword('abort', 'unreserved', 'bare label', 'ABORT_P');
export const ABSENT = keyword('absent', 'unreserved', 'bare label');
export const ABSOLUTE = keyword('absolute', 'unreserved', 'bare label', 'ABSOLUTE_P');
export const ACCESS = keyword('access', 'unreserved', 'bare label');
export const ACTION = keyword('action', 'unreserved', 'bare label');
export const ADD = keyword('add', 'unreserved', 'bare label', 'ADD_P');
export const ADMIN = keyword('admin', 'unreserved', 'bare label');
export const AFTER = keyword('after', 'unreserved', 'bare label');
export const AGGREGATE = keyword('aggregate', 'unreserved', 'bare label');
export const ALL = keyword('all', 'reserved', 'bare label');
export const ALSO = keyword('also', 'unreserved', 'bare label');
export const ALTER = keyword('alter', 'unreserved', 'bare label');
export const ALWAYS = keyword('always', 'unreserved', 'bare label');
export const ANALYSE = keyword('analyse', 'reserved', 'bare label');
export const ANALYZE = keyword('analyze', 'reserved', 'bare label');
export const AND = keyword('and', 'reserved', 'bare label');
export const ANY = keyword('any', 'reserved', 'bare label');
export const ARRAY = keyword('array', 'reserved', 'as label');
export const AS = keyword('as', 'reserved', 'as label');
export const ASC = keyword('asc', 'reserved', 'bare label');
export const ASENSITIVE = keyword('asensitive', 'unreserved', 'bare label');
export const ASSERTION = keyword('assertion', 'unreserved', 'bare label');
export const ASSIGNMENT = keyword('assignment', 'unreserved', 'bare label');
export const ASYMMETRIC = keyword('asymmetric', 'reserved', 'bare label');
export const ATOMIC = keyword('atomic', 'unreserved', 'bare label');
export const AT = keyword('at', 'unreserved', 'bare label');
export const ATTACH = keyword('attach', 'unreserved', 'bare label');
export const ATTRIBUTE = keyword('attribute', 'unreserved', 'bare label');
export const AUTHORIZATION = keyword('authorization', 'type_function_name', 'bare label');
export const BACKWARD = keyword('backward', 'unreserved', 'bare label');
export const BEFORE = keyword('before', 'unreserved', 'bare label');
export const BEGIN = keyword('begin', 'unreserved', 'bare label', 'BEGIN_P');
export const BETWEEN = keyword('between', 'column_name', 'bare label');
export const BIGINT = keyword('bigint', 'column_name', 'bare label');
export const BINARY = keyword('binary', 'type_function_name', 'bare label');
export const BIT = keyword('bit', 'column_name', 'bare label');
export const BOOLEAN = keyword('boolean', 'column_name', 'bare label', 'BOOLEAN_P');
export const BOTH = keyword('both', 'reserved', 'bare label');
export const BREADTH = keyword('breadth', 'unreserved', 'bare label');
export const BY = keyword('by', 'unreserved', 'bare label');
export const CACHE = keyword('cache', 'unreserved', 'bare label');
export const CALL = keyword('call', 'unreserved', 'bare label');
export const CALLED = keyword('called', 'unreserved', 'bare label');
export const CASCADE = keyword('cascade', 'unreserved', 'bare label');
export const CASCADED = keyword('cascaded', 'unreserved', 'bare label');
export const CASE = keyword('case', 'reserved', 'bare label');
export const CAST = keyword('cast', 'reserved', 'bare label');
export const CATALOG = keyword('catalog', 'unreserved', 'bare label', 'CATALOG_P');
export const CHAIN = keyword('chain', 'unreserved', 'bare label');
export const CHAR = keyword('char', 'column_name', 'as label', 'CHAR_P');
export const CHARACTER = keyword('character', 'column_name', 'as label');
export const CHARACTERISTICS = keyword('characteristics', 'unreserved', 'bare label');
export const CHECK = keyword('check', 'reserved', 'bare label');
export const CHECKPOINT = keyword('checkpoint', 'unreserved', 'bare label');
export const CLASS = keyword('class', 'unreserved', 'bare label');
export const CLOSE = keyword('close', 'unreserved', 'bare label');
export const CLUSTER = keyword('cluster', 'unreserved', 'bare label');
export const COALESCE = keyword('coalesce', 'column_name', 'bare label');
export const COLLATE = keyword('collate', 'reserved', 'bare label');
export const COLLATION = keyword('collation', 'type_function_name', 'bare label');
export const COLUMN = keyword('column', 'reserved', 'bare label');
export const COLUMNS = keyword('columns', 'unreserved', 'bare label');
export const COMMENT = keyword('comment', 'unreserved', 'bare label');
export const COMMENTS = keyword('comments', 'unreserved', 'bare label');
export const COMMIT = keyword('commit', 'unreserved', 'bare label');
export const COMMITTED = keyword('committed', 'unreserved', 'bare label');
export const COMPRESSION = keyword('compression', 'unreserved', 'bare label');
export const CONCURRENTLY = keyword('concurrently', 'type_function_name', 'bare label');
export const CONDITIONAL = keyword('conditional', 'unreserved', 'bare label');
export const CONFIGURATION = keyword('configuration', 'unreserved', 'bare label');
export const CONFLICT = keyword('conflict', 'unreserved', 'bare label');
export const CONNECTION = keyword('connection', 'unreserved', 'bare label');
export const CONSTRAINT = keyword('constraint', 'reserved', 'bare label');
export const CONSTRAINTS = keyword('constraints', 'unreserved', 'bare label');
export const CONTENT = keyword('content', 'unreserved', 'bare label', 'CONTENT_P');
export const CONTINUE = keyword('continue', 'unreserved', 'bare label', 'CONTINUE_P');
export const CONVERSION = keyword('conversion', 'unreserved', 'bare label', 'CONVERSION_P');
export const COPY = keyword('copy', 'unreserved', 'bare label');
export const COST = keyword('cost', 'unreserved', 'bare label');
export const CREATE = keyword('create', 'reserved', 'as label');
export const CROSS = keyword('cross', 'type_function_name', 'bare label');
export const CSV = keyword('csv', 'unreserved', 'bare label');
export const CUBE = keyword('cube', 'unreserved', 'bare label');
export const CURRENT = keyword('current', 'unreserved', 'bare label', 'CURRENT_P');
export const CURRENT_CATALOG = keyword('current_catalog', 'reserved', 'bare label');
export const CURRENT_DATE = keyword('current_date', 'reserved', 'bare label');
export const CURRENT_ROLE = keyword('current_role', 'reserved', 'bare label');
export const CURRENT_SCHEMA = keyword('current_schema', 'type_function_name', 'bare label');
export const CURRENT_TIME = keyword('current_time', 'reserved', 'bare label');
export const CURRENT_TIMESTAMP = keyword('current_timestamp', 'reserved', 'bare label');
export const CURRENT_USER = keyword('current_user', 'reserved', 'bare label');
export const CURSOR = keyword('cursor', 'unreserved', 'bare label');
export const CYCLE = keyword('cycle', 'unreserved', 'bare label');
export const DATA = keyword('data', 'unreserved', 'bare label', 'DATA_P');
export const DATABASE = keyword('database', 'unreserved', 'bare label');
export const DAY = keyword('day', 'unreserved', 'as label', 'DAY_P');
export const DEALLOCATE = keyword('deallocate', 'unreserved', 'bare label');
export const DEC = keyword('dec', 'column_name', 'bare label');
export const DECIMAL = keyword('decimal', 'column_name', 'bare label', 'DECIMAL_P');
export const DECLARE = keyword('declare', 'unreserved', 'bare label');
export const DEFAULT = keyword('default', 'reserved', 'bare label');
export const DEFAULTS = keyword('defaults', 'unreserved', 'bare label');
export const DEFERRABLE = keyword('deferrable', 'reserved', 'bare label');
export const DEFERRED = keyword('deferred', 'unreserved', 'bare label');
export const DEFINER = keyword('definer', 'unreserved', 'bare label');
export const DELETE = keyword('delete', 'unreserved', 'bare label', 'DELETE_P');
export const DELIMITER = keyword('delimiter', 'unreserved', 'bare label');
export const DELIMITERS = keyword('delimiters', 'unreserved', 'bare label');
export const DEPENDS = keyword('depends', 'unreserved', 'bare label');
export const DEPTH = keyword('depth', 'unreserved', 'bare label');
export const DESC = keyword('desc', 'reserved', 'bare label');
export const DETACH = keyword('detach', 'unreserved', 'bare label');
export const DICTIONARY = keyword('dictionary', 'unreserved', 'bare label');
export const DISABLE = keyword('disable', 'unreserved', 'bare label', 'DISABLE_P');
export const DISCARD = keyword('discard', 'unreserved', 'bare label');
export const DISTINCT = keyword('distinct', 'reserved', 'bare label');
export const DO = keyword('do', 'reserved', 'bare label');
export const DOCUMENT = keyword('document', 'unreserved', 'bare label', 'DOCUMENT_P');
export const DOMAIN = keyword('domain', 'unreserved', 'bare label', 'DOMAIN_P');
export const DOUBLE = keyword('double', 'unreserved', 'bare label', 'DOUBLE_P');
export const DROP = keyword('drop', 'unreserved', 'bare label');
export const EACH = keyword('each', 'unreserved', 'bare label');
export const ELSE = keyword('else', 'reserved', 'bare label');
export const EMPTY = keyword('empty', 'unreserved', 'bare label', 'EMPTY_P');
export const ENABLE = keyword('enable', 'unreserved', 'bare label', 'ENABLE_P');
export const ENCODING = keyword('encoding', 'unreserved', 'bare label');
export const ENCRYPTED = keyword('encrypted', 'unreserved', 'bare label');
export const END = keyword('end', 'reserved', 'bare label', 'END_P');
export const ENFORCED = keyword('enforced', 'unreserved', 'bare label');
export const ENUM = keyword('enum', 'unreserved', 'bare label', 'ENUM_P');
export const ERROR = keyword('error', 'unreserved', 'bare label', 'ERROR_P');
export const ESCAPE = keyword('escape', 'unreserved', 'bare label');
export const EVENT = keyword('event', 'unreserved', 'bare label');
export const EXCEPT = keyword('except', 'reserved', 'as label');
export const EXCLUDE = keyword('exclude', 'unreserved', 'bare label');
export const EXCLUDING = keyword('excluding', 'unreserved', 'bare label');
export const EXCLUSIVE = keyword('exclusive', 'unreserved', 'bare label');
export const EXECUTE = keyword('execute', 'unreserved', 'bare label');
export const EXISTS = keyword('exists', 'column_name', 'bare label');
export const EXPLAIN = keyword('explain', 'unreserved', 'bare label');
export const EXPRESSION = keyword('expression', 'unreserved', 'bare label');
export const EXTENSION = keyword('extension', 'unreserved', 'bare label');
export const EXTERNAL = keyword('external', 'unreserved', 'bare label');
export const EXTRACT = keyword('extract', 'column_name', 'bare label');
export const FALSE = keyword('false', 'reserved', 'bare label', 'FALSE_P');
export const FAMILY = keyword('family', 'unreserved', 'bare label');
export const FETCH = keyword('fetch', 'reserved', 'as label');
export const FILTER = keyword('filter', 'unreserved', 'as label');
export const FINALIZE = keyword('finalize', 'unreserved', 'bare label');
export const FIRST = keyword('first', 'unreserved', 'bare label', 'FIRST_P');
export const FLOAT = keyword('float', 'column_name', 'bare label', 'FLOAT_P');
export const FOLLOWING = keyword('following', 'unreserved', 'bare label');
export const FOR = keyword('for', 'reserved', 'as label');
export const FORCE = keyword('force', 'unreserved', 'bare label');
export const FOREIGN = keyword('foreign', 'reserved', 'bare label');
export const FORMAT = keyword('format', 'unreserved', 'bare label');
export const FORWARD = keyword('forward', 'unreserved', 'bare label');
export const FREEZE = keyword('freeze', 'type_function_name', 'bare label');
export const FROM = keyword('from', 'reserved', 'as label');
export const FULL = keyword('full', 'type_function_name', 'bare label');
export const FUNCTION = keyword('function', 'unreserved', 'bare label');
export const FUNCTIONS = keyword('functions', 'unreserved', 'bare label');
export const GENERATED = keyword('generated', 'unreserved', 'bare label');
export const GLOBAL = keyword('global', 'unreserved', 'bare label');
export const GRANT = keyword('grant', 'reserved', 'as label');
export const GRANTED = keyword('granted', 'unreserved', 'bare label');
export const GREATEST = keyword('greatest', 'column_name', 'bare label');
export const GROUP = keyword('group', 'reserved', 'as label', 'GROUP_P');
export const GROUPING = keyword('grouping', 'column_name', 'bare label');
export const GROUPS = keyword('groups', 'unreserved', 'bare label');
export const HANDLER = keyword('handler', 'unreserved', 'bare label');
export const HAVING = keyword('having', 'reserved', 'as label');
export const HEADER = keyword('header', 'unreserved', 'bare label', 'HEADER_P');
export const HOLD = keyword('hold', 'unreserved', 'bare label');
export const HOUR = keyword('hour', 'unreserved', 'as label', 'HOUR_P');
export const IDENTITY = keyword('identity', 'unreserved', 'bare label', 'IDENTITY_P');
export const IF = keyword('if', 'unreserved', 'bare label', 'IF_P');
export const IGNORE = keyword('ignore', 'unreserved', 'as label', 'IGNORE_P');
export const ILIKE = keyword('ilike', 'type_function_name', 'bare label');
export const IMMEDIATE = keyword('immediate', 'unreserved', 'bare label');
export const IMMUTABLE = keyword('immutable', 'unreserved', 'bare label');
export const IMPLICIT = keyword('implicit', 'unreserved', 'bare label', 'IMPLICIT_P');
export const IMPORT = keyword('import', 'unreserved', 'bare label', 'IMPORT_P');
export const IN = keyword('in', 'reserved', 'bare label', 'IN_P');
export const INCLUDE = keyword('include', 'unreserved', 'bare label');
export const INCLUDING = keyword('including', 'unreserved', 'bare label');
export const INCREMENT = keyword('increment', 'unreserved', 'bare label');
export const INDENT = keyword('indent', 'unreserved', 'bare label');
export const INDEX = keyword('index', 'unreserved', 'bare label');
export const INDEXES = keyword('indexes', 'unreserved', 'bare label');
export const INHERIT = keyword('inherit', 'unreserved', 'bare label');
export const INHERITS = keyword('inherits', 'unreserved', 'bare label');
export const INITIALLY = keyword('initially', 'reserved', 'bare label');
export const INLINE = keyword('inline', 'unreserved', 'bare label', 'INLINE_P');
export const INNER = keyword('inner', 'type_function_name', 'bare label', 'INNER_P');
export const INOUT = keyword('inout', 'column_name', 'bare label');
export const INPUT = keyword('input', 'unreserved', 'bare label', 'INPUT_P');
export const INSENSITIVE = keyword('insensitive', 'unreserved', 'bare label');
export const INSERT = keyword('insert', 'unreserved', 'bare label');
export const INSTEAD = keyword('instead', 'unreserved', 'bare label');
export const INT = keyword('int', 'column_name', 'bare label', 'INT_P');
export const INTEGER = keyword('integer', 'column_name', 'bare label');
export const INTERSECT = keyword('intersect', 'reserved', 'as label');
export const INTERVAL = keyword('interval', 'column_name', 'bare label');
export const INTO = keyword('into', 'reserved', 'as label');
export const INVOKER = keyword('invoker', 'unreserved', 'bare label');
export const IS = keyword('is', 'type_function_name', 'bare label');
export const ISNULL = keyword('isnull', 'type_function_name', 'as label');
export const ISOLATION = keyword('isolation', 'unreserved', 'bare label');
export const JOIN = keyword('join', 'type_function_name', 'bare label');
export const JSON = keyword('json', 'column_name', 'bare label');
export const JSON_ARRAY = keyword('json_array', 'column_name', 'bare label');
export const JSON_ARRAYAGG = keyword('json_arrayagg', 'column_name', 'bare label');
export const JSON_EXISTS = keyword('json_exists', 'column_name', 'bare label');
export const JSON_OBJECT = keyword('json_object', 'column_name', 'bare label');
export const JSON_OBJECTAGG = keyword('json_objectagg', 'column_name', 'bare label');
export const JSON_QUERY = keyword('json_query', 'column_name', 'bare label');
export const JSON_SCALAR = keyword('json_scalar', 'column_name', 'bare label');
export const JSON_SERIALIZE = keyword('json_serialize', 'column_name', 'bare label');
export const JSON_TABLE = keyword('json_table', 'column_name', 'bare label');
export const JSON_VALUE = keyword('json_value', 'column_name', 'bare label');
export const KEEP = keyword('keep', 'unreserved', 'bare label');
export const KEY = keyword('key', 'unreserved', 'bare label');
export const KEYS = keyword('keys', 'unreserved', 'bare label');
export const LABEL = keyword('label', 'unreserved', 'bare label');
export const LANGUAGE = keyword('language', 'unreserved', 'bare label');
export const LARGE = keyword('large', 'unreserved', 'bare label', 'LARGE_P');
export const LAST = keyword('last', 'unreserved', 'bare label', 'LAST_P');
export const LATERAL = keyword('lateral', 'reserved', 'bare label', 'LATERAL_P');
export const LEADING = keyword('leading', 'reserved', 'bare label');
export const LEAKPROOF = keyword('leakproof', 'unreserved', 'bare label');
export const LEAST = keyword('least', 'column_name', 'bare label');
export const LEFT = keyword('left', 'type_function_name', 'bare label');
export const LEVEL = keyword('level', 'unreserved', 'bare label');
export const LIKE = keyword('like', 'type_function_name', 'bare label');
export const LIMIT = keyword('limit', 'reserved', 'as label');
export const LISTEN = keyword('listen', 'unreserved', 'bare label');
export const LOAD = keyword('load', 'unreserved', 'bare label');
export const LOCAL = keyword('local', 'unreserved', 'bare label');
export const LOCALTIME = keyword('localtime', 'reserved', 'bare label');
export const LOCALTIMESTAMP = keyword('localtimestamp', 'reserved', 'bare label');
export const LOCATION = keyword('location', 'unreserved', 'bare label');
export const LOCK = keyword('lock', 'unreserved', 'bare label', 'LOCK_P');
export const LOCKED = keyword('locked', 'unreserved', 'bare label');
export const LOGGED = keyword('logged', 'unreserved', 'bare label');
export const LSN = keyword('lsn', 'unreserved', 'bare label', 'LSN_P');
export const MAPPING = keyword('mapping', 'unreserved', 'bare label');
export const MATCH = keyword('match', 'unreserved', 'bare label');
export const MATCHED = keyword('matched', 'unreserved', 'bare label');
export const MATERIALIZED = keyword('materialized', 'unreserved', 'bare label');
export const MAXVALUE = keyword('maxvalue', 'unreserved', 'bare label');
export const MERGE = keyword('merge', 'unreserved', 'bare label');
export const MERGE_ACTION = keyword('merge_action', 'column_name', 'bare label');
export const METHOD = keyword('method', 'unreserved', 'bare label');
export const MINUTE = keyword('minute', 'unreserved', 'as label', 'MINUTE_P');
export const MINVALUE = keyword('minvalue', 'unreserved', 'bare label');
export const MODE = keyword('mode', 'unreserved', 'bare label');
export const MONTH = keyword('month', 'unreserved', 'as label', 'MONTH_P');
export const MOVE = keyword('move', 'unreserved', 'bare label');
export const NAME = keyword('name', 'unreserved', 'bare label', 'NAME_P');
export const NAMES = keyword('names', 'unreserved', 'bare label');
export const NATIONAL = keyword('national', 'column_name', 'bare label');
export const NATURAL = keyword('natural', 'type_function_name', 'bare label');
export const NCHAR = keyword('nchar', 'column_name', 'bare label');
export const NESTED = keyword('nested', 'unreserved', 'bare label');
export const NEW = keyword('new', 'unreserved', 'bare label');
export const NEXT = keyword('next', 'unreserved', 'bare label');
export const NFC = keyword('nfc', 'unreserved', 'bare label');
export const NFD = keyword('nfd', 'unreserved', 'bare label');
export const NFKC = keyword('nfkc', 'unreserved', 'bare label');
export const NFKD = keyword('nfkd', 'unreserved', 'bare label');
export const NO = keyword('no', 'unreserved', 'bare label');
export const NONE = keyword('none', 'column_name', 'bare label');
export const NORMALIZE = keyword('normalize', 'column_name', 'bare label');
export const NORMALIZED = keyword('normalized', 'unreserved', 'bare label');
export const NOT = keyword('not', 'reserved', 'bare label');
export const NOTHING = keyword('nothing', 'unreserved', 'bare label');
export const NOTIFY = keyword('notify', 'unreserved', 'bare label');
export const NOTNULL = keyword('notnull', 'type_function_name', 'as label');
export const NOWAIT = keyword('nowait', 'unreserved', 'bare label');
export const NULL = keyword('null', 'reserved', 'bare label', 'NULL_P');
export const NULLIF = keyword('nullif', 'column_name', 'bare label');
export const NULLS = keyword('nulls', 'unreserved', 'bare label', 'NULLS_P');
export const NUMERIC = keyword('numeric', 'column_name', 'bare label');
export const OBJECT = keyword('object', 'unreserved', 'bare label', 'OBJECT_P');
export const OBJECTS = keyword('objects', 'unreserved', 'bare label', 'OBJECTS_P');
export const OF = keyword('of', 'unreserved', 'bare label');
export const OFF = keyword('off', 'unreserved', 'bare label');
export const OFFSET = keyword('offset', 'reserved', 'as label');
export const OIDS = keyword('oids', 'unreserved', 'bare label');
export const OLD = keyword('old', 'unreserved', 'bare label');
export const OMIT = keyword('omit', 'unreserved', 'bare label');
export const ON = keyword('on', 'reserved', 'as label');
export const ONLY = keyword('only', 'reserved', 'bare label');
export const OPERATOR = keyword('operator', 'unreserved', 'bare label');
export const OPTION = keyword('option', 'unreserved', 'bare label');
export const OPTIONS = keyword('options', 'unreserved', 'bare label');
export const OR = keyword('or', 'reserved', 'bare label');
export const ORDER = keyword('order', 'reserved', 'as label');
export const ORDINALITY = keyword('ordinality', 'unreserved', 'bare label');
export const OTHERS = keyword('others', 'unreserved', 'bare label');
export const OUT = keyword('out', 'column_name', 'bare label', 'OUT_P');
export const OUTER = keyword('outer', 'type_function_name', 'bare label', 'OUTER_P');
export const OVER = keyword('over', 'unreserved', 'as label');
export const OVERLAPS = keyword('overlaps', 'type_function_name', 'as label');
export const OVERLAY = keyword('overlay', 'column_name', 'bare label');
export const OVERRIDING = keyword('overriding', 'unreserved', 'bare label');
export const OWNED = keyword('owned', 'unreserved', 'bare label');
export const OWNER = keyword('owner', 'unreserved', 'bare label');
export const PARALLEL = keyword('parallel', 'unreserved', 'bare label');
export const PARAMETER = keyword('parameter', 'unreserved', 'bare label');
export const PARSER = keyword('parser', 'unreserved', 'bare label');
export const PARTIAL = keyword('partial', 'unreserved', 'bare label');
export const PARTITION = keyword('partition', 'unreserved', 'bare label');
export const PASSING = keyword('passing', 'unreserved', 'bare label');
export const PASSWORD = keyword('password', 'unreserved', 'bare label');
export const PATH = keyword('path', 'unreserved', 'bare label');
export const PERIOD = keyword('period', 'unreserved', 'bare label');
export const PLACING = keyword('placing', 'reserved', 'bare label');
export const PLAN = keyword('plan', 'unreserved', 'bare label');
export const PLANS = keyword('plans', 'unreserved', 'bare label');
export const POLICY = keyword('policy', 'unreserved', 'bare label');
export const POSITION = keyword('position', 'column_name', 'bare label');
export const PRECEDING = keyword('preceding', 'unreserved', 'bare label');
export const PRECISION = keyword('precision', 'column_name', 'as label');
export const PRESERVE = keyword('preserve', 'unreserved', 'bare label');
export const PREPARE = keyword('prepare', 'unreserved', 'bare label');
export const PREPARED = keyword('prepared', 'unreserved', 'bare label');
export const PRIMARY = keyword('primary', 'reserved', 'bare label');
export const PRIOR = keyword('prior', 'unreserved', 'bare label');
export const PRIVILEGES = keyword('privileges', 'unreserved', 'bare label');
export const PROCEDURAL = keyword('procedural', 'unreserved', 'bare label');
export const PROCEDURE = keyword('procedure', 'unreserved', 'bare label');
export const PROCEDURES = keyword('procedures', 'unreserved', 'bare label');
export const PROGRAM = keyword('program', 'unreserved', 'bare label');
export const PUBLICATION = keyword('publication', 'unreserved', 'bare label');
export const QUOTE = keyword('quote', 'unreserved', 'bare label');
export const QUOTES = keyword('quotes', 'unreserved', 'bare label');
export const RANGE = keyword('range', 'unreserved', 'bare label');
export const READ = keyword('read', 'unreserved', 'bare label');
export const REAL = keyword('real', 'column_name', 'bare label');
export const REASSIGN = keyword('reassign', 'unreserved', 'bare label');
export const RECURSIVE = keyword('recursive', 'unreserved', 'bare label');
export const REF = keyword('ref', 'unreserved', 'bare label', 'REF_P');
export const REFERENCES = keyword('references', 'reserved', 'bare label');
export const REFERENCING = keyword('referencing', 'unreserved', 'bare label');
export const REFRESH = keyword('refresh', 'unreserved', 'bare label');
export const REINDEX = keyword('reindex', 'unreserved', 'bare label');
export const RELATIVE = keyword('relative', 'unreserved', 'bare label', 'RELATIVE_P');
export const RELEASE = keyword('release', 'unreserved', 'bare label');
export const RENAME = keyword('rename', 'unreserved', 'bare label');
export const REPACK = keyword('repack', 'unreserved', 'bare label');
export const REPEATABLE = keyword('repeatable', 'unreserved', 'bare label');
export const REPLACE = keyword('replace', 'unreserved', 'bare label');
export const REPLICA = keyword('replica', 'unreserved', 'bare label');
export const RESET = keyword('reset', 'unreserved', 'bare label');
export const RESPECT = keyword('respect', 'unreserved', 'as label', 'RESPECT_P');
export const RESTART = keyword('restart', 'unreserved', 'bare label');
export const RESTRICT = keyword('restrict', 'unreserved', 'bare label');
export const RETURN = keyword('return', 'unreserved', 'bare label');
export const RETURNING = keyword('returning', 'reserved', 'as label');
export const RETURNS = keyword('returns', 'unreserved', 'bare label');
export const REVOKE = keyword('revoke', 'unreserved', 'bare label');
export const RIGHT = keyword('right', 'type_function_name', 'bare label');
export const ROLE = keyword('role', 'unreserved', 'bare label');
export const ROLLBACK = keyword('rollback', 'unreserved', 'bare label');
export const ROLLUP = keyword('rollup', 'unreserved', 'bare label');
export const ROUTINE = keyword('routine', 'unreserved', 'bare label');
export const ROUTINES = keyword('routines', 'unreserved', 'bare label');
export const ROW = keyword('row', 'column_name', 'bare label');
export const ROWS = keyword('rows', 'unreserved', 'bare label');
export const RULE = keyword('rule', 'unreserved', 'bare label');
export const SAVEPOINT = keyword('savepoint', 'unreserved', 'bare label');
export const SCALAR = keyword('scalar', 'unreserved', 'bare label');
export const SCHEMA = keyword('schema', 'unreserved', 'bare label');
export const SCHEMAS = keyword('schemas', 'unreserved', 'bare label');
export const SCROLL = keyword('scroll', 'unreserved', 'bare label');
export const SEARCH = keyword('search', 'unreserved', 'bare label');
export const SECOND = keyword('second', 'unreserved', 'as label', 'SECOND_P');
export const SECURITY = keyword('security', 'unreserved', 'bare label');
export const SELECT = keyword('select', 'reserved', 'bare label');
export const SEQUENCE = keyword('sequence', 'unreserved', 'bare label');
export const SEQUENCES = keyword('sequences', 'unreserved', 'bare label');
export const SERIALIZABLE = keyword('serializable', 'unreserved', 'bare label');
export const SERVER = keyword('server', 'unreserved', 'bare label');
export const SESSION = keyword('session', 'unreserved', 'bare label');
export const SESSION_USER = keyword('session_user', 'reserved', 'bare label');
export const SET = keyword('set', 'unreserved', 'bare label');
export const SETS = keyword('sets', 'unreserved', 'bare label');
export const SETOF = keyword('setof', 'column_name', 'bare label');
export const SHARE = keyword('share', 'unreserved', 'bare label');
export const SHOW = keyword('show', 'unreserved', 'bare label');
export const SIMILAR = keyword('similar', 'type_function_name', 'bare label');
export const SIMPLE = keyword('simple', 'unreserved', 'bare label');
export const SKIP = keyword('skip', 'unreserved', 'bare label');
export const SMALLINT = keyword('smallint', 'column_name', 'bare label');
export const SNAPSHOT = keyword('snapshot', 'unreserved', 'bare label');
export const SOME = keyword('some', 'reserved', 'bare label');
export const SOURCE = keyword('source', 'unreserved', 'bare label');
export const SQL = keyword('sql', 'unreserved', 'bare label', 'SQL_P');
export const STABLE = keyword('stable', 'unreserved', 'bare label');
export const STANDALONE = keyword('standalone', 'unreserved', 'bare label', 'STANDALONE_P');
export const START = keyword('start', 'unreserved', 'bare label');
export const STATEMENT = keyword('statement', 'unreserved', 'bare label');
export const STATISTICS = keyword('statistics', 'unreserved', 'bare label');
export const STDIN = keyword('stdin', 'unreserved', 'bare label');
export const STDOUT = keyword('stdout', 'unreserved', 'bare label');
export const STORAGE = keyword('storage', 'unreserved', 'bare label');
export const STORED = keyword('stored', 'unreserved', 'bare label');
export const STRICT = keyword('strict', 'unreserved', 'bare label', 'STRICT_P');
export const STRING = keyword('string', 'unreserved', 'bare label', 'STRING_P');
export const STRIP = keyword('strip', 'unreserved', 'bare label', 'STRIP_P');
export const SUBSCRIPTION = keyword('subscription', 'unreserved', 'bare label');
export const SUBSTRING = keyword('substring', 'column_name', 'bare label');
export const SUPPORT = keyword('support', 'unreserved', 'bare label');
export const SYMMETRIC = keyword('symmetric', 'reserved', 'bare label');
export const SYSID = keyword('sysid', 'unreserved', 'bare label');
export const SYSTEM = keyword('system', 'unreserved', 'bare label', 'SYSTEM_P');
export const SYSTEM_USER = keyword('system_user', 'reserved', 'bare label');
export const TABLE = keyword('table', 'reserved', 'bare label');
export const TABLES = keyword('tables', 'unreserved', 'bare label');
export const TABLESAMPLE = keyword('tablesample', 'type_function_name', 'bare label');
export const TABLESPACE = keyword('tablespace', 'unreserved', 'bare label');
export const TARGET = keyword('target', 'unreserved', 'bare label');
export const TEMP = keyword('temp', 'unreserved', 'bare label');
export const TEMPLATE = keyword('template', 'unreserved', 'bare label');
export const TEMPORARY = keyword('temporary', 'unreserved', 'bare label');
export const TEXT = keyword('text', 'unreserved', 'bare label', 'TEXT_P');
export const THEN = keyword('then', 'reserved', 'bare label');
export const TIES = keyword('ties', 'unreserved', 'bare label');
export const TIME = keyword('time', 'column_name', 'bare label');
export const TIMESTAMP = keyword('timestamp', 'column_name', 'bare label');
export const TO = keyword('to', 'reserved', 'as label');
export const TRAILING = keyword('trailing', 'reserved', 'bare label');
export const TRANSACTION = keyword('transaction', 'unreserved', 'bare label');
export const TRANSFORM = keyword('transform', 'unreserved', 'bare label');
export const TREAT = keyword('treat', 'column_name', 'bare label');
export const TRIGGER = keyword('trigger', 'unreserved', 'bare label');
export const TRIM = keyword('trim', 'column_name', 'bare label');
export const TRUE = keyword('true', 'reserved', 'bare label', 'TRUE_P');
export const TRUNCATE = keyword('truncate', 'unreserved', 'bare label');
export const TRUSTED = keyword('trusted', 'unreserved', 'bare label');
export const TYPE = keyword('type', 'unreserved', 'bare label', 'TYPE_P');
export const TYPES = keyword('types', 'unreserved', 'bare label', 'TYPES_P');
export const UESCAPE = keyword('uescape', 'unreserved', 'bare label');
export const UNBOUNDED = keyword('unbounded', 'unreserved', 'bare label');
export const UNCONDITIONAL = keyword('unconditional', 'unreserved', 'bare label');
export const UNCOMMITTED = keyword('uncommitted', 'unreserved', 'bare label');
export const UNENCRYPTED = keyword('unencrypted', 'unreserved', 'bare label');
export const UNION = keyword('union', 'reserved', 'as label');
export const UNIQUE = keyword('unique', 'reserved', 'bare label');
export const UNKNOWN = keyword('unknown', 'unreserved', 'bare label');
export const UNLISTEN = keyword('unlisten', 'unreserved', 'bare label');
export const UNLOGGED = keyword('unlogged', 'unreserved', 'bare label');
export const UNTIL = keyword('until', 'unreserved', 'bare label');
export const UPDATE = keyword('update', 'unreserved', 'bare label');
export const USER = keyword('user', 'reserved', 'bare label');
export const USING = keyword('using', 'reserved', 'bare label');
export const VACUUM = keyword('vacuum', 'unreserved', 'bare label');
export const VALID = keyword('valid', 'unreserved', 'bare label');
export const VALIDATE = keyword('validate', 'unreserved', 'bare label');
export const VALIDATOR = keyword('validator', 'unreserved', 'bare label');
export const VALUE = keyword('value', 'unreserved', 'bare label', 'VALUE_P');
export const VALUES = keyword('values', 'column_name', 'bare label');
export const VARCHAR = keyword('varchar', 'column_name', 'bare label');
export const VARIADIC = keyword('variadic', 'reserved', 'bare label');
export const VARYING = keyword('varying', 'unreserved', 'as label');
export const VERBOSE = keyword('verbose', 'type_function_name', 'bare label');
export const VERSION = keyword('version', 'unreserved', 'bare label', 'VERSION_P');
export const VIEW = keyword('view', 'unreserved', 'bare label');
export const VIEWS = keyword('views', 'unreserved', 'bare label');
export const VIRTUAL = keyword('virtual', 'unreserved', 'bare label');
export const VOLATILE = keyword('volatile', 'unreserved', 'bare label');
export const WAIT = keyword('wait', 'unreserved', 'bare label');
export const WHEN = keyword('when', 'reserved', 'bare label');
export const WHERE = keyword('where', 'reserved', 'as label');
export const WHITESPACE = keyword('whitespace', 'unreserved', 'bare label', 'WHITESPACE_P');
export const WINDOW = keyword('window', 'reserved', 'as label');
export const WITH = keyword('with', 'reserved', 'as label');
export const WITHIN = keyword('within', 'unreserved', 'as label');
export const WITHOUT = keyword('without', 'unreserved', 'as label');
export const WORK = keyword('work', 'unreserved', 'bare label');
export const WRAPPER = keyword('wrapper', 'unreserved', 'bare label');
export const WRITE = keyword('write', 'unreserved', 'bare label');
export const XML = keyword('xml', 'unreserved', 'bare label', 'XML_P');
export const XMLATTRIBUTES = keyword('xmlattributes', 'column_name', 'bare label');
export const XMLCONCAT = keyword('xmlconcat', 'column_name', 'bare label');
export const XMLELEMENT = keyword('xmlelement', 'column_name', 'bare label');
export const XMLEXISTS = keyword('xmlexists', 'column_name', 'bare label');
export const XMLFOREST = keyword('xmlforest', 'column_name', 'bare label');
export const XMLNAMESPACES = keyword('xmlnamespaces', 'column_name', 'bare label');
export const XMLPARSE = keyword('xmlparse', 'column_name', 'bare label');
export const XMLPI = keyword('xmlpi', 'column_name', 'bare label');
export const XMLROOT = keyword('xmlroot', 'column_name', 'bare label');
export const XMLSERIALIZE = keyword('xmlserialize', 'column_name', 'bare label');
export const XMLTABLE = keyword('xmltable', 'column_name', 'bare label');
export const YEAR = keyword('year', 'unreserved', 'as label', 'YEAR_P');
export const YES = keyword('yes', 'unreserved', 'bare label', 'YES_P');
export const ZONE = keyword('zone', 'unreserved', 'bare label');

/*
 * The grammar thinks these are keywords, but they are not in the kwlist.h
 * list and so can never be entered directly.  The filter in parser.c
 * creates these tokens when required (based on looking one token ahead).
 *
 * NOT_LA exists so that productions such as NOT LIKE can be given the same
 * precedence as LIKE; otherwise they'd effectively have the same precedence
 * as NOT, at least with respect to their left-hand subexpression.
 * FORMAT_LA, NULLS_LA, WITH_LA, and WITHOUT_LA are needed to make the grammar
 * LALR(1).
 */
export const FORMAT_LA = token('FORMAT_LA');
export const NOT_LA = token('NOT_LA');
export const NULLS_LA = token('NULLS_LA');
export const WITH_LA = token('WITH_LA');
export const WITHOUT_LA = token('WITHOUT_LA');

/*
 * The grammar likewise thinks these tokens are keywords, but they are never
 * generated by the scanner.  Rather, they can be injected by parser.c as
 * the initial token of the string (using the lookahead-token mechanism
 * implemented there).  This provides a way to tell the grammar to parse
 * something other than the usual list of SQL commands.
 */
export const MODE_TYPE_NAME = token('MODE_TYPE_NAME');
export const MODE_PLPGSQL_EXPR = token('MODE_PLPGSQL_EXPR');
export const MODE_PLPGSQL_ASSIGN1 = token('MODE_PLPGSQL_ASSIGN1');
export const MODE_PLPGSQL_ASSIGN2 = token('MODE_PLPGSQL_ASSIGN2');
export const MODE_PLPGSQL_ASSIGN3 = token('MODE_PLPGSQL_ASSIGN3');

export const UMINUS = precedenceName('UMINUS');

/* Precedence: lowest to highest */
export const precedence = [
	left(UNION, EXCEPT),
	left(INTERSECT),
	left(OR),
	left(AND),
	right(NOT),
	nonAssociative(IS, ISNULL, NOTNULL), /* IS sets precedence for IS NULL, etc */
	nonAssociative('<', '>', '=', '<=', '>=', '<>'),
	nonAssociative(BETWEEN, IN, LIKE, ILIKE, SIMILAR, NOT_LA),
	nonAssociative(ESCAPE), /* ESCAPE must be just above LIKE/ILIKE/SIMILAR */

	/*
	 * Sometimes it is necessary to assign precedence to keywords that are not
	 * really part of the operator hierarchy, in order to resolve grammar
	 * ambiguities.  It's best to avoid doing so whenever possible, because such
	 * assignments have global effect and may hide ambiguities besides the one
	 * you intended to solve.  (Attaching a precedence to a single rule with
	 * %prec is far safer and should be preferred.)  If you must give precedence
	 * to a new keyword, try very hard to give it the same precedence as IDENT.
	 * If the keyword has IDENT's precedence then it clearly acts the same as
	 * non-keywords and other similar keywords, thus reducing the risk of
	 * unexpected precedence effects.
	 *
	 * We used to need to assign IDENT an explicit precedence just less than Op,
	 * to support target_el without AS.  While that's not really necessary since
	 * we removed postfix operators, we continue to do so because it provides a
	 * reference point for a precedence level that we can assign to other
	 * keywords that lack a natural precedence level.
	 *
	 * We need to do this for PARTITION, RANGE, ROWS, and GROUPS to support
	 * opt_existing_window_name (see comment there).
	 *
	 * The frame_bound productions UNBOUNDED PRECEDING and UNBOUNDED FOLLOWING
	 * are even messier: since UNBOUNDED is an unreserved keyword (per spec!),
	 * there is no principled way to distinguish these from the productions
	 * a_expr PRECEDING/FOLLOWING.  We hack this up by giving UNBOUNDED slightly
	 * lower precedence than PRECEDING and FOLLOWING.  At present this doesn't
	 * appear to cause UNBOUNDED to be treated differently from other unreserved
	 * keywords anywhere else in the grammar, but it's definitely risky.  We can
	 * blame any funny behavior of UNBOUNDED on the SQL standard, though.
	 *
	 * To support CUBE and ROLLUP in GROUP BY without reserving them, we give them
	 * an explicit priority lower than '(', so that a rule with CUBE '(' will shift
	 * rather than reducing a conflicting rule that takes CUBE as a function name.
	 * Using the same precedence as IDENT seems right for the reasons given above.
	 *
	 * SET is likewise assigned the same precedence as IDENT, to support the
	 * relation_expr_opt_alias production (see comment there).
	 *
	 * KEYS, OBJECT_P, SCALAR, VALUE_P, WITH, and WITHOUT are similarly assigned
	 * the same precedence as IDENT.  This allows resolving conflicts in the
	 * json_predicate_type_constraint and json_key_uniqueness_constraint_opt
	 * productions (see comments there).
	 *
	 * Like the UNBOUNDED PRECEDING/FOLLOWING case, NESTED is assigned a lower
	 * precedence than PATH to fix ambiguity in the json_table production.
	 */
	nonAssociative(UNBOUNDED, NESTED), /* ideally would have same precedence as IDENT */
	nonAssociative(IDENT, PARTITION, RANGE, ROWS, GROUPS, PRECEDING, FOLLOWING, CUBE, ROLLUP, SET, KEYS, OBJECT, SCALAR, VALUE, WITH, WITHOUT, PATH),
	left(Op, OPERATOR), /* multi-character ops and user-defined operators */
	left('+', '-'),
	left('*', '/', '%'),
	left('^'),
	/* Unary Operators */
	left(AT), /* sets precedence for AT TIME ZONE, AT LOCAL */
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
	left(JOIN, CROSS, LEFT, FULL, RIGHT, INNER, NATURAL),
];

/*
 *	The target production for the whole parse.
 *
 * Ordinarily we parse a list of statements, but if we see one of the
 * special MODE_XXX symbols as first token, we parse something else.
 * The options here correspond to enum RawParseMode, which see for details.
 */
// gram.y line 923
export const parse_toplevel = rule(() => choice(
	stmtmulti,
	sequence(MODE_TYPE_NAME, Typename),
	sequence(MODE_PLPGSQL_EXPR, PLpgSQL_Expr),
	sequence(MODE_PLPGSQL_ASSIGN1, PLAssignStmt),
	sequence(MODE_PLPGSQL_ASSIGN2, PLAssignStmt),
	sequence(MODE_PLPGSQL_ASSIGN3, PLAssignStmt),
));

/*
 * At top level, we wrap each stmt with a RawStmt node carrying start location
 * and length of the stmt's text.
 * We also take care to discard empty statements entirely (which among other
 * things dodges the problem of assigning them a location).
 */
// gram.y line 970
export const stmtmulti = rule(() => choice(sequence(stmtmulti, ';', toplevel_stmt), toplevel_stmt));

/*
 * toplevel_stmt includes BEGIN and END.  stmt does not include them, because
 * those words have different meanings in function bodies.
 */
// gram.y line 995
export const toplevel_stmt = rule(() => choice(stmt, TransactionStmtLegacy));

// gram.y line 1000
export const stmt = rule(() => optional(choice(
	AlterEventTrigStmt, AlterCollationStmt, AlterDatabaseStmt, AlterDatabaseSetStmt, AlterDefaultPrivilegesStmt,
	AlterDomainStmt, AlterEnumStmt, AlterExtensionStmt, AlterExtensionContentsStmt, AlterFdwStmt,
	AlterForeignServerStmt, AlterFunctionStmt, AlterGroupStmt, AlterObjectDependsStmt, AlterObjectSchemaStmt,
	AlterOwnerStmt, AlterOperatorStmt, AlterTypeStmt, AlterPolicyStmt, AlterSeqStmt, AlterSystemStmt, AlterTableStmt,
	AlterTblSpcStmt, AlterCompositeTypeStmt, AlterPublicationStmt, AlterRoleSetStmt, AlterRoleStmt,
	AlterSubscriptionStmt, AlterStatsStmt, AlterTSConfigurationStmt, AlterTSDictionaryStmt, AlterUserMappingStmt,
	AnalyzeStmt, CallStmt, CheckPointStmt, ClosePortalStmt, CommentStmt, ConstraintsSetStmt, CopyStmt, CreateAmStmt,
	CreateAsStmt, CreateAssertionStmt, CreateCastStmt, CreateConversionStmt, CreateDomainStmt, CreateExtensionStmt,
	CreateFdwStmt, CreateForeignServerStmt, CreateForeignTableStmt, CreateFunctionStmt, CreateGroupStmt,
	CreateMatViewStmt, CreateOpClassStmt, CreateOpFamilyStmt, CreatePublicationStmt, AlterOpFamilyStmt,
	CreatePolicyStmt, CreatePLangStmt, CreateSchemaStmt, CreateSeqStmt, CreateStmt, CreateSubscriptionStmt,
	CreateStatsStmt, CreateTableSpaceStmt, CreateTransformStmt, CreateTrigStmt, CreateEventTrigStmt, CreateRoleStmt,
	CreateUserStmt, CreateUserMappingStmt, CreatedbStmt, DeallocateStmt, DeclareCursorStmt, DefineStmt, DeleteStmt,
	DiscardStmt, DoStmt, DropCastStmt, DropOpClassStmt, DropOpFamilyStmt, DropOwnedStmt, DropStmt, DropSubscriptionStmt,
	DropTableSpaceStmt, DropTransformStmt, DropRoleStmt, DropUserMappingStmt, DropdbStmt, ExecuteStmt, ExplainStmt,
	FetchStmt, GrantStmt, GrantRoleStmt, ImportForeignSchemaStmt, IndexStmt, InsertStmt, ListenStmt, RefreshMatViewStmt,
	LoadStmt, LockStmt, MergeStmt, NotifyStmt, PrepareStmt, ReassignOwnedStmt, ReindexStmt, RemoveAggrStmt,
	RemoveFuncStmt, RemoveOperStmt, RenameStmt, RepackStmt, RevokeStmt, RevokeRoleStmt, RuleStmt, SecLabelStmt,
	SelectStmt, TransactionStmt, TruncateStmt, UnlistenStmt, UpdateStmt, VacuumStmt, VariableResetStmt, VariableSetStmt,
	VariableShowStmt, ViewStmt, WaitStmt,
)));

/*
 * Generic supporting productions for DDL
 */
// gram.y line 1133
export const opt_single_name = rule(() => optional(ColId));

// gram.y line 1138
export const opt_qualified_name = rule(() => optional(any_name));

// gram.y line 1143
export const opt_concurrently = rule(() => optional(CONCURRENTLY));

// gram.y line 1148
export const opt_usingindex = rule(() => optional(sequence(USING, INDEX)));

// gram.y line 1153
export const opt_drop_behavior = rule(() => optional(choice(CASCADE, RESTRICT)));

// gram.y line 1159
export const opt_utility_option_list = rule(() => optional(sequence('(', utility_option_list, ')')));

// gram.y line 1164
export const utility_option_list = rule(() => list(utility_option_elem, { separator: ',' }));

// gram.y line 1175
export const utility_option_elem = rule(() => sequence(utility_option_name, utility_option_arg));

// gram.y line 1182
export const utility_option_name = rule(() => choice(NonReservedWord, analyze_keyword, FORMAT_LA));

// gram.y line 1188
export const utility_option_arg = rule(() => optional(choice(opt_boolean_or_string, NumericOnly)));

/*****************************************************************************
 *
 * CALL statement
 *
 *****************************************************************************/

// gram.y line 1200
export const CallStmt = rule(() => sequence(CALL, func_application));

/*****************************************************************************
 *
 * Create a new Postgres DBMS role
 *
 *****************************************************************************/

// gram.y line 1215
export const CreateRoleStmt = rule(() => sequence(CREATE, ROLE, RoleId, opt_with, OptRoleList));

// gram.y line 1228
export const opt_with = rule(() => optional(choice(WITH, WITH_LA)));

/*
 * Options for CREATE ROLE and ALTER ROLE (also used by CREATE/ALTER USER
 * for backwards compatibility).  Note: the only option required by SQL99
 * is "WITH ADMIN name".
 */
// gram.y line 1238
export const OptRoleList = rule(() => optional(sequence(OptRoleList, CreateOptRoleElem)));

// gram.y line 1243
export const AlterOptRoleList = rule(() => optional(sequence(AlterOptRoleList, AlterOptRoleElem)));

// gram.y line 1248
export const AlterOptRoleElem = rule(() => choice(
	sequence(PASSWORD, Sconst),
	sequence(PASSWORD, NULL),
	sequence(ENCRYPTED, PASSWORD, Sconst),
	sequence(UNENCRYPTED, PASSWORD, Sconst),
	INHERIT,
	sequence(CONNECTION, LIMIT, SignedIconst),
	sequence(VALID, UNTIL, Sconst),
	/*	Supported but not documented for roles, for use by ALTER GROUP. */
	sequence(USER, role_list),
	IDENT,
));

// gram.y line 1340
export const CreateOptRoleElem = rule(() => choice(
	AlterOptRoleElem,
	/* The following are not supported by ALTER ROLE/USER/GROUP */
	sequence(SYSID, Iconst),
	sequence(ADMIN, role_list),
	sequence(ROLE, role_list),
	sequence(IN, ROLE, role_list),
	sequence(IN, GROUP, role_list),
));

/*****************************************************************************
 *
 * Create a new Postgres DBMS user (role with implied login ability)
 *
 *****************************************************************************/

// gram.y line 1372
export const CreateUserStmt = rule(() => sequence(CREATE, USER, RoleId, opt_with, OptRoleList));

/*****************************************************************************
 *
 * Alter a postgresql DBMS role
 *
 *****************************************************************************/

// gram.y line 1391
export const AlterRoleStmt = rule(() => choice(
	sequence(ALTER, ROLE, RoleSpec, opt_with, AlterOptRoleList),
	sequence(ALTER, USER, RoleSpec, opt_with, AlterOptRoleList),
));

// gram.y line 1412
export const opt_in_database = rule(() => choice(nothing, sequence(IN, DATABASE, name)));

// gram.y line 1417
export const AlterRoleSetStmt = rule(() => choice(
	sequence(ALTER, ROLE, RoleSpec, opt_in_database, SetResetClause),
	sequence(ALTER, ROLE, ALL, opt_in_database, SetResetClause),
	sequence(ALTER, USER, RoleSpec, opt_in_database, SetResetClause),
	sequence(ALTER, USER, ALL, opt_in_database, SetResetClause),
));

/*****************************************************************************
 *
 * Drop a postgresql DBMS role
 *
 * XXX Ideally this would have CASCADE/RESTRICT options, but a role
 * might own objects in multiple databases, and there is presently no way to
 * implement cascading to other databases.  So we always behave as RESTRICT.
 *****************************************************************************/

// gram.y line 1466
export const DropRoleStmt = rule(() => choice(
	sequence(DROP, ROLE, role_list),
	sequence(DROP, ROLE, IF, EXISTS, role_list),
	sequence(DROP, USER, role_list),
	sequence(DROP, USER, IF, EXISTS, role_list),
	sequence(DROP, GROUP, role_list),
	sequence(DROP, GROUP, IF, EXISTS, role_list),
));

/*****************************************************************************
 *
 * Create a postgresql group (role without login ability)
 *
 *****************************************************************************/

// gram.y line 1524
export const CreateGroupStmt = rule(() => sequence(CREATE, GROUP, RoleId, opt_with, OptRoleList));

/*****************************************************************************
 *
 * Alter a postgresql group
 *
 *****************************************************************************/

// gram.y line 1543
export const AlterGroupStmt = rule(() => sequence(ALTER, GROUP, RoleSpec, add_drop, USER, role_list));

// gram.y line 1556
export const add_drop = rule(() => choice(ADD, DROP));

/*****************************************************************************
 *
 * Manipulate a schema
 *
 *****************************************************************************/

// gram.y line 1567
export const CreateSchemaStmt = rule(() => choice(
	sequence(CREATE, SCHEMA, opt_single_name, AUTHORIZATION, RoleSpec, OptSchemaEltList),
	sequence(CREATE, SCHEMA, ColId, OptSchemaEltList),
	sequence(CREATE, SCHEMA, IF, NOT, EXISTS, opt_single_name, AUTHORIZATION, RoleSpec, OptSchemaEltList),
	sequence(CREATE, SCHEMA, IF, NOT, EXISTS, ColId, OptSchemaEltList),
));

// gram.y line 1624
export const OptSchemaEltList = rule(() => optional(sequence(OptSchemaEltList, schema_stmt)));

/*
 *	schema_stmt are the ones that can show up inside a CREATE SCHEMA
 *	statement (in addition to by themselves).
 */
// gram.y line 1637
export const schema_stmt = rule(() => choice(CreateStmt, IndexStmt, CreateSeqStmt, CreateTrigStmt, GrantStmt, ViewStmt));

/*****************************************************************************
 *
 * Set PG internal variable
 *	  SET name TO 'var_value'
 * Include SQL syntax (thomas 1997-10-22):
 *	  SET TIME ZONE 'var_value'
 *
 *****************************************************************************/

// gram.y line 1656
export const VariableSetStmt = rule(() => choice(
	sequence(SET, set_rest),
	sequence(SET, LOCAL, set_rest),
	sequence(SET, SESSION, set_rest),
));

// gram.y line 1680
export const set_rest = rule(() => choice(
	sequence(TRANSACTION, transaction_mode_list),
	sequence(SESSION, CHARACTERISTICS, AS, TRANSACTION, transaction_mode_list),
	set_rest_more,
));

// gram.y line 1706
export const generic_set = rule(() => choice(
	sequence(var_name, TO, var_list),
	sequence(var_name, '=', var_list),
	sequence(var_name, TO, NULL),
	sequence(var_name, '=', NULL),
	sequence(var_name, TO, DEFAULT),
	sequence(var_name, '=', DEFAULT),
));

// gram.y line 1767
export const set_rest_more = rule(() => choice(
	generic_set, /* Generic SET syntaxes: */
	sequence(var_name, FROM, CURRENT),
	/* Special syntaxes mandated by SQL standard: */
	sequence(TIME, ZONE, zone_value),
	sequence(CATALOG, Sconst),
	sequence(SCHEMA, Sconst),
	sequence(NAMES, opt_encoding),
	sequence(ROLE, NonReservedWord_or_Sconst),
	sequence(SESSION, AUTHORIZATION, NonReservedWord_or_Sconst),
	sequence(SESSION, AUTHORIZATION, DEFAULT),
	sequence(XML, OPTION, document_or_content),
	/* Special syntaxes invented by PostgreSQL: */
	sequence(TRANSACTION, SNAPSHOT, Sconst),
));

// gram.y line 1877
export const var_name = rule(() => list(ColId, { separator: '.' }));

// gram.y line 1882
export const var_list = rule(() => list(var_value, { separator: ',' }));

// gram.y line 1886
export const var_value = rule(() => choice(opt_boolean_or_string, NumericOnly));

// gram.y line 1892
export const iso_level = rule(() => choice(
	sequence(READ, UNCOMMITTED),
	sequence(READ, COMMITTED),
	sequence(REPEATABLE, READ),
	SERIALIZABLE,
));

// gram.y line 1898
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

/* Timezone values can be:
 * - a string such as 'pst8pdt'
 * - an identifier such as "pst8pdt"
 * - an integer or floating point number
 * - a time interval per SQL99
 * ColId gives reduce/reduce errors against ConstInterval and LOCAL,
 * so use IDENT (meaning we reject anything that is a key word).
 */
// gram.y line 1918
export const zone_value = rule(() => choice(
	Sconst,
	IDENT,
	sequence(ConstInterval, Sconst, opt_interval),
	sequence(ConstInterval, '(', Iconst, ')', Sconst),
	NumericOnly,
	DEFAULT,
	LOCAL,
));

// gram.y line 1957
export const opt_encoding = rule(() => optional(choice(Sconst, DEFAULT)));

// gram.y line 1963
export const NonReservedWord_or_Sconst = rule(() => choice(NonReservedWord, Sconst));

// gram.y line 1968
export const VariableResetStmt = rule(() => sequence(RESET, reset_rest));

// gram.y line 1972
export const reset_rest = rule(() => choice(
	generic_reset,
	sequence(TIME, ZONE),
	sequence(TRANSACTION, ISOLATION, LEVEL),
	sequence(SESSION, AUTHORIZATION),
));

// gram.y line 2003
export const generic_reset = rule(() => choice(var_name, ALL));

/* SetResetClause allows SET or RESET without LOCAL */
// gram.y line 2024
export const SetResetClause = rule(() => choice(sequence(SET, set_rest), VariableResetStmt));

/* SetResetClause allows SET or RESET without LOCAL */
// gram.y line 2030
export const FunctionSetResetClause = rule(() => choice(sequence(SET, set_rest_more), VariableResetStmt));

// gram.y line 2036
export const VariableShowStmt = rule(() => choice(
	sequence(SHOW, var_name),
	sequence(SHOW, TIME, ZONE),
	sequence(SHOW, TRANSACTION, ISOLATION, LEVEL),
	sequence(SHOW, SESSION, AUTHORIZATION),
	sequence(SHOW, ALL),
));

// gram.y line 2075
export const ConstraintsSetStmt = rule(() => sequence(SET, CONSTRAINTS, constraints_set_list, constraints_set_mode));

// gram.y line 2086
export const constraints_set_list = rule(() => choice(ALL, qualified_name_list));

// gram.y line 2091
export const constraints_set_mode = rule(() => choice(DEFERRED, IMMEDIATE));

/*
 * Checkpoint statement
 */
// gram.y line 2100
export const CheckPointStmt = rule(() => sequence(CHECKPOINT, opt_utility_option_list));

/*****************************************************************************
 *
 * DISCARD { ALL | TEMP | PLANS | SEQUENCES }
 *
 *****************************************************************************/

// gram.y line 2117
export const DiscardStmt = rule(() => choice(
	sequence(DISCARD, ALL),
	sequence(DISCARD, TEMP),
	sequence(DISCARD, TEMPORARY),
	sequence(DISCARD, PLANS),
	sequence(DISCARD, SEQUENCES),
));

/*****************************************************************************
 *
 *	ALTER [ TABLE | INDEX | SEQUENCE | VIEW | MATERIALIZED VIEW | FOREIGN TABLE ] variations
 *
 * Note: we accept all subcommands for each of the variants, and sort
 * out what's really legal at execution time.
 *****************************************************************************/

// gram.y line 2165
export const AlterTableStmt = rule(() => choice(
	sequence(ALTER, TABLE, relation_expr, alter_table_cmds),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, alter_table_cmds),
	sequence(ALTER, TABLE, relation_expr, partition_cmd),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, partition_cmd),
	sequence(ALTER, TABLE, ALL, IN, TABLESPACE, name, SET, TABLESPACE, name, opt_nowait),
	sequence(ALTER, TABLE, ALL, IN, TABLESPACE, name, OWNED, BY, role_list, SET, TABLESPACE, name, opt_nowait),
	sequence(ALTER, INDEX, qualified_name, alter_table_cmds),
	sequence(ALTER, INDEX, IF, EXISTS, qualified_name, alter_table_cmds),
	sequence(ALTER, INDEX, qualified_name, index_partition_cmd),
	sequence(ALTER, INDEX, ALL, IN, TABLESPACE, name, SET, TABLESPACE, name, opt_nowait),
	sequence(ALTER, INDEX, ALL, IN, TABLESPACE, name, OWNED, BY, role_list, SET, TABLESPACE, name, opt_nowait),
	sequence(ALTER, SEQUENCE, qualified_name, alter_table_cmds),
	sequence(ALTER, SEQUENCE, IF, EXISTS, qualified_name, alter_table_cmds),
	sequence(ALTER, VIEW, qualified_name, alter_table_cmds),
	sequence(ALTER, VIEW, IF, EXISTS, qualified_name, alter_table_cmds),
	sequence(ALTER, MATERIALIZED, VIEW, qualified_name, alter_table_cmds),
	sequence(ALTER, MATERIALIZED, VIEW, IF, EXISTS, qualified_name, alter_table_cmds),
	sequence(ALTER, MATERIALIZED, VIEW, ALL, IN, TABLESPACE, name, SET, TABLESPACE, name, opt_nowait),
	sequence(ALTER, MATERIALIZED, VIEW, ALL, IN, TABLESPACE, name, OWNED, BY, role_list, SET, TABLESPACE, name, opt_nowait),
	sequence(ALTER, FOREIGN, TABLE, relation_expr, alter_table_cmds),
	sequence(ALTER, FOREIGN, TABLE, IF, EXISTS, relation_expr, alter_table_cmds),
));

// gram.y line 2390
export const alter_table_cmds = rule(() => list(alter_table_cmd, { separator: ',' }));

// gram.y line 2395
export const partition_cmd = rule(() => choice(
	/* ALTER TABLE <name> ATTACH PARTITION <table_name> FOR VALUES */
	sequence(ATTACH, PARTITION, qualified_name, PartitionBoundSpec),
	/* ALTER TABLE <name> DETACH PARTITION <partition_name> [CONCURRENTLY] */
	sequence(DETACH, PARTITION, qualified_name, opt_concurrently),
	sequence(DETACH, PARTITION, qualified_name, FINALIZE),
));

/* ALTER INDEX <name> ATTACH PARTITION <index_name> */
// gram.y line 2438
export const index_partition_cmd = rule(() => sequence(ATTACH, PARTITION, qualified_name));

// gram.y line 2455
export const alter_table_cmd = rule(() => choice(
	/* ALTER TABLE <name> ADD <coldef> */
	sequence(ADD, columnDef),
	/* ALTER TABLE <name> ADD IF NOT EXISTS <coldef> */
	sequence(ADD, IF, NOT, EXISTS, columnDef),
	/* ALTER TABLE <name> ADD COLUMN <coldef> */
	sequence(ADD, COLUMN, columnDef),
	/* ALTER TABLE <name> ADD COLUMN IF NOT EXISTS <coldef> */
	sequence(ADD, COLUMN, IF, NOT, EXISTS, columnDef),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> {SET DEFAULT <expr>|DROP DEFAULT} */
	sequence(ALTER, opt_column, ColId, alter_column_default),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> DROP NOT NULL */
	sequence(ALTER, opt_column, ColId, DROP, NOT, NULL),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> SET NOT NULL */
	sequence(ALTER, opt_column, ColId, SET, NOT, NULL),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> SET EXPRESSION AS <expr> */
	sequence(ALTER, opt_column, ColId, SET, EXPRESSION, AS, '(', a_expr, ')'),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> DROP EXPRESSION */
	sequence(ALTER, opt_column, ColId, DROP, EXPRESSION),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> DROP EXPRESSION IF EXISTS */
	sequence(ALTER, opt_column, ColId, DROP, EXPRESSION, IF, EXISTS),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> SET STATISTICS */
	sequence(ALTER, opt_column, ColId, SET, STATISTICS, set_statistics_value),
	/* ALTER TABLE <name> ALTER [COLUMN] <colnum> SET STATISTICS */
	sequence(ALTER, opt_column, Iconst, SET, STATISTICS, set_statistics_value),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> SET ( column_parameter = value [, ... ] ) */
	sequence(ALTER, opt_column, ColId, SET, reloptions),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> RESET ( column_parameter [, ... ] ) */
	sequence(ALTER, opt_column, ColId, RESET, reloptions),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> SET STORAGE <storagemode> */
	sequence(ALTER, opt_column, ColId, SET, column_storage),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> SET COMPRESSION <cm> */
	sequence(ALTER, opt_column, ColId, SET, column_compression),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> ADD GENERATED ... AS IDENTITY ... */
	sequence(ALTER, opt_column, ColId, ADD, GENERATED, generated_when, AS, IDENTITY, OptParenthesizedSeqOptList),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> SET <sequence options>/RESET */
	sequence(ALTER, opt_column, ColId, alter_identity_column_option_list),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> DROP IDENTITY */
	sequence(ALTER, opt_column, ColId, DROP, IDENTITY),
	/* ALTER TABLE <name> ALTER [COLUMN] <colname> DROP IDENTITY IF EXISTS */
	sequence(ALTER, opt_column, ColId, DROP, IDENTITY, IF, EXISTS),
	/* ALTER TABLE <name> DROP [COLUMN] IF EXISTS <colname> [RESTRICT|CASCADE] */
	sequence(DROP, opt_column, IF, EXISTS, ColId, opt_drop_behavior),
	/* ALTER TABLE <name> DROP [COLUMN] <colname> [RESTRICT|CASCADE] */
	sequence(DROP, opt_column, ColId, opt_drop_behavior),
	/*
	 * ALTER TABLE <name> ALTER [COLUMN] <colname> [SET DATA] TYPE <typename>
	 *		[ USING <expression> ]
	 */
	sequence(ALTER, opt_column, ColId, opt_set_data, TYPE, Typename, opt_collate_clause, alter_using),
	/* ALTER FOREIGN TABLE <name> ALTER [COLUMN] <colname> OPTIONS */
	sequence(ALTER, opt_column, ColId, alter_generic_options),
	/* ALTER TABLE <name> ADD CONSTRAINT ... */
	sequence(ADD, TableConstraint),
	/* ALTER TABLE <name> ALTER CONSTRAINT ... */
	sequence(ALTER, CONSTRAINT, name, ConstraintAttributeSpec),
	/* ALTER TABLE <name> ALTER CONSTRAINT INHERIT */
	sequence(ALTER, CONSTRAINT, name, INHERIT),
	/* ALTER TABLE <name> VALIDATE CONSTRAINT ... */
	sequence(VALIDATE, CONSTRAINT, name),
	/* ALTER TABLE <name> DROP CONSTRAINT IF EXISTS <name> [RESTRICT|CASCADE] */
	sequence(DROP, CONSTRAINT, IF, EXISTS, name, opt_drop_behavior),
	/* ALTER TABLE <name> DROP CONSTRAINT <name> [RESTRICT|CASCADE] */
	sequence(DROP, CONSTRAINT, name, opt_drop_behavior),
	/* ALTER TABLE <name> SET WITHOUT OIDS, for backward compat */
	sequence(SET, WITHOUT, OIDS),
	/* ALTER TABLE <name> CLUSTER ON <indexname> */
	sequence(CLUSTER, ON, name),
	/* ALTER TABLE <name> SET WITHOUT CLUSTER */
	sequence(SET, WITHOUT, CLUSTER),
	/* ALTER TABLE <name> SET LOGGED */
	sequence(SET, LOGGED),
	/* ALTER TABLE <name> SET UNLOGGED */
	sequence(SET, UNLOGGED),
	/* ALTER TABLE <name> ENABLE TRIGGER <trig> */
	sequence(ENABLE, TRIGGER, name),
	/* ALTER TABLE <name> ENABLE ALWAYS TRIGGER <trig> */
	sequence(ENABLE, ALWAYS, TRIGGER, name),
	/* ALTER TABLE <name> ENABLE REPLICA TRIGGER <trig> */
	sequence(ENABLE, REPLICA, TRIGGER, name),
	/* ALTER TABLE <name> ENABLE TRIGGER ALL */
	sequence(ENABLE, TRIGGER, ALL),
	/* ALTER TABLE <name> ENABLE TRIGGER USER */
	sequence(ENABLE, TRIGGER, USER),
	/* ALTER TABLE <name> DISABLE TRIGGER <trig> */
	sequence(DISABLE, TRIGGER, name),
	/* ALTER TABLE <name> DISABLE TRIGGER ALL */
	sequence(DISABLE, TRIGGER, ALL),
	/* ALTER TABLE <name> DISABLE TRIGGER USER */
	sequence(DISABLE, TRIGGER, USER),
	/* ALTER TABLE <name> ENABLE RULE <rule> */
	sequence(ENABLE, RULE, name),
	/* ALTER TABLE <name> ENABLE ALWAYS RULE <rule> */
	sequence(ENABLE, ALWAYS, RULE, name),
	/* ALTER TABLE <name> ENABLE REPLICA RULE <rule> */
	sequence(ENABLE, REPLICA, RULE, name),
	/* ALTER TABLE <name> DISABLE RULE <rule> */
	sequence(DISABLE, RULE, name),
	/* ALTER TABLE <name> INHERIT <parent> */
	sequence(INHERIT, qualified_name),
	/* ALTER TABLE <name> NO INHERIT <parent> */
	sequence(NO, INHERIT, qualified_name),
	/* ALTER TABLE <name> OF <type_name> */
	sequence(OF, any_name),
	/* ALTER TABLE <name> NOT OF */
	sequence(NOT, OF),
	/* ALTER TABLE <name> OWNER TO RoleSpec */
	sequence(OWNER, TO, RoleSpec),
	/* ALTER TABLE <name> SET ACCESS METHOD { <amname> | DEFAULT } */
	sequence(SET, ACCESS, METHOD, set_access_method_name),
	/* ALTER TABLE <name> SET TABLESPACE <tablespacename> */
	sequence(SET, TABLESPACE, name),
	/* ALTER TABLE <name> SET (...) */
	sequence(SET, reloptions),
	/* ALTER TABLE <name> RESET (...) */
	sequence(RESET, reloptions),
	/* ALTER TABLE <name> REPLICA IDENTITY */
	sequence(REPLICA, IDENTITY, replica_identity),
	/* ALTER TABLE <name> ENABLE ROW LEVEL SECURITY */
	sequence(ENABLE, ROW, LEVEL, SECURITY),
	/* ALTER TABLE <name> DISABLE ROW LEVEL SECURITY */
	sequence(DISABLE, ROW, LEVEL, SECURITY),
	/* ALTER TABLE <name> FORCE ROW LEVEL SECURITY */
	sequence(FORCE, ROW, LEVEL, SECURITY),
	/* ALTER TABLE <name> NO FORCE ROW LEVEL SECURITY */
	sequence(NO, FORCE, ROW, LEVEL, SECURITY),
	alter_generic_options,
));

// gram.y line 3081
export const alter_column_default = rule(() => choice(sequence(SET, DEFAULT, a_expr), sequence(DROP, DEFAULT)));

// gram.y line 3086
export const opt_collate_clause = rule(() => optional(sequence(COLLATE, any_name)));

// gram.y line 3099
export const alter_using = rule(() => optional(sequence(USING, a_expr)));

// gram.y line 3104
export const replica_identity = rule(() => choice(NOTHING, FULL, DEFAULT, sequence(USING, INDEX, name)));

// gram.y line 3139
export const reloptions = rule(() => sequence('(', reloption_list, ')'));

// gram.y line 3143
export const opt_reloptions = rule(() => optional(sequence(WITH, reloptions)));

// gram.y line 3147
export const reloption_list = rule(() => list(reloption_elem, { separator: ',' }));

/* This should match def_elem and also allow qualified names */
// gram.y line 3153
export const reloption_elem = rule(() => choice(
	sequence(ColLabel, '=', def_arg),
	ColLabel,
	sequence(ColLabel, '.', ColLabel, '=', def_arg),
	sequence(ColLabel, '.', ColLabel),
));

// gram.y line 3173
export const alter_identity_column_option_list = rule(() => list(alter_identity_column_option));

// gram.y line 3180
export const alter_identity_column_option = rule(() => choice(
	RESTART,
	sequence(RESTART, opt_with, NumericOnly),
	sequence(SET, SeqOptElem),
	sequence(SET, GENERATED, generated_when),
));

// gram.y line 3206
export const set_statistics_value = rule(() => choice(SignedIconst, DEFAULT));

// gram.y line 3211
export const set_access_method_name = rule(() => choice(ColId, DEFAULT));

// gram.y line 3216
export const PartitionBoundSpec = rule(() => choice(
	/* a HASH partition */
	sequence(FOR, VALUES, WITH, '(', hash_partbound, ')'),
	/* a LIST partition */
	sequence(FOR, VALUES, IN, '(', expr_list, ')'),
	/* a RANGE partition */
	sequence(FOR, VALUES, FROM, '(', expr_list, ')', TO, '(', expr_list, ')'),
	/* a DEFAULT partition */
	DEFAULT,
));

// gram.y line 3311
export const hash_partbound_elem = rule(() => sequence(NonReservedWord, Iconst));

// gram.y line 3318
export const hash_partbound = rule(() => list(hash_partbound_elem, { separator: ',' }));

/*****************************************************************************
 *
 *	ALTER TYPE
 *
 * really variants of the ALTER TABLE subcommands with different spellings
 *****************************************************************************/

// gram.y line 3336
export const AlterCompositeTypeStmt = rule(() => sequence(ALTER, TYPE, any_name, alter_type_cmds));

// gram.y line 3349
export const alter_type_cmds = rule(() => list(alter_type_cmd, { separator: ',' }));

// gram.y line 3354
export const alter_type_cmd = rule(() => choice(
	/* ALTER TYPE <name> ADD ATTRIBUTE <coldef> [RESTRICT|CASCADE] */
	sequence(ADD, ATTRIBUTE, TableFuncElement, opt_drop_behavior),
	/* ALTER TYPE <name> DROP ATTRIBUTE IF EXISTS <attname> [RESTRICT|CASCADE] */
	sequence(DROP, ATTRIBUTE, IF, EXISTS, ColId, opt_drop_behavior),
	/* ALTER TYPE <name> DROP ATTRIBUTE <attname> [RESTRICT|CASCADE] */
	sequence(DROP, ATTRIBUTE, ColId, opt_drop_behavior),
	/* ALTER TYPE <name> ALTER ATTRIBUTE <attname> [SET DATA] TYPE <typename> [RESTRICT|CASCADE] */
	sequence(ALTER, ATTRIBUTE, ColId, opt_set_data, TYPE, Typename, opt_collate_clause, opt_drop_behavior),
));

/*****************************************************************************
 *
 *		QUERY :
 *				close <portalname>
 *
 *****************************************************************************/

// gram.y line 3414
export const ClosePortalStmt = rule(() => choice(sequence(CLOSE, cursor_name), sequence(CLOSE, ALL)));

/*****************************************************************************
 *
 *		QUERY :
 *				COPY relname [(columnList)] FROM/TO file [WITH] [(options)]
 *				COPY ( query ) TO file	[WITH] [(options)]
 *
 *				where 'query' can be one of:
 *				{ SELECT | UPDATE | INSERT | DELETE | MERGE }
 *
 *				and 'file' can be one of:
 *				{ PROGRAM 'command' | STDIN | STDOUT | 'filename' }
 *
 *				In the preferred syntax the options are comma-separated
 *				and use generic identifiers instead of keywords.  The pre-9.0
 *				syntax had a hard-wired, space-separated set of options.
 *
 *				Really old syntax, from versions 7.2 and prior:
 *				COPY [ BINARY ] table FROM/TO file
 *					[ [ USING ] DELIMITERS 'delimiter' ] ]
 *					[ WITH NULL AS 'null string' ]
 *				This option placement is not supported with COPY (query...).
 *
 *****************************************************************************/

// gram.y line 3456
export const CopyStmt = rule(() => choice(
	sequence(COPY, opt_binary, qualified_name, opt_column_list, copy_from, opt_program, copy_file_name, copy_delimiter, opt_with, copy_options, where_clause),
	sequence(COPY, '(', PreparableStmt, ')', TO, opt_program, copy_file_name, opt_with, copy_options),
));

// gram.y line 3515
export const copy_from = rule(() => choice(FROM, TO));

// gram.y line 3520
export const opt_program = rule(() => optional(PROGRAM));

/*
 * copy_file_name NULL indicates stdio is used. Whether stdin or stdout is
 * used depends on the direction. (It really doesn't make sense to copy from
 * stdout. We silently correct the "typo".)		 - AY 9/94
 */
// gram.y line 3530
export const copy_file_name = rule(() => choice(Sconst, STDIN, STDOUT));

// gram.y line 3536
export const copy_options = rule(() => choice(copy_opt_list, sequence('(', copy_generic_opt_list, ')')));

/* old COPY option syntax */
// gram.y line 3541
export const copy_opt_list = rule(() => optional(sequence(copy_opt_list, copy_opt_item)));

// gram.y line 3546
export const copy_opt_item = rule(() => choice(
	BINARY,
	FREEZE,
	sequence(DELIMITER, opt_as, Sconst),
	sequence(NULL, opt_as, Sconst),
	CSV,
	JSON,
	HEADER,
	sequence(QUOTE, opt_as, Sconst),
	sequence(ESCAPE, opt_as, Sconst),
	sequence(FORCE, QUOTE, columnList),
	sequence(FORCE, QUOTE, '*'),
	sequence(FORCE, NOT, NULL, columnList),
	sequence(FORCE, NOT, NULL, '*'),
	sequence(FORCE, NULL, columnList),
	sequence(FORCE, NULL, '*'),
	sequence(ENCODING, Sconst),
));

/* The following exist for backward compatibility with very old versions */

// gram.y line 3615
export const opt_binary = rule(() => optional(BINARY));

// gram.y line 3623
export const copy_delimiter = rule(() => optional(sequence(opt_using, DELIMITERS, Sconst)));

// gram.y line 3631
export const opt_using = rule(() => optional(USING));

/* new COPY option syntax */
// gram.y line 3637
export const copy_generic_opt_list = rule(() => list(copy_generic_opt_elem, { separator: ',' }));

// gram.y line 3648
export const copy_generic_opt_elem = rule(() => choice(
	sequence(ColLabel, copy_generic_opt_arg),
	sequence(FORMAT_LA, copy_generic_opt_arg),
));

// gram.y line 3659
export const copy_generic_opt_arg = rule(() => optional(choice(
	opt_boolean_or_string,
	NumericOnly,
	'*',
	DEFAULT,
	sequence('(', copy_generic_opt_arg_list, ')'),
)));

// gram.y line 3668
export const copy_generic_opt_arg_list = rule(() => list(copy_generic_opt_arg_list_item, { separator: ',' }));

/* beware of emitting non-string list elements here; see commands/define.c */
// gram.y line 3680
export const copy_generic_opt_arg_list_item = rule(() => opt_boolean_or_string);

/*****************************************************************************
 *
 *		QUERY :
 *				CREATE TABLE relname
 *
 *****************************************************************************/

// gram.y line 3692
export const CreateStmt = rule(() => choice(
	sequence(CREATE, OptTemp, TABLE, qualified_name, '(', OptTableElementList, ')', OptInherit, OptPartitionSpec, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace),
	sequence(CREATE, OptTemp, TABLE, IF, NOT, EXISTS, qualified_name, '(', OptTableElementList, ')', OptInherit, OptPartitionSpec, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace),
	sequence(CREATE, OptTemp, TABLE, qualified_name, OF, any_name, OptTypedTableElementList, OptPartitionSpec, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace),
	sequence(CREATE, OptTemp, TABLE, IF, NOT, EXISTS, qualified_name, OF, any_name, OptTypedTableElementList, OptPartitionSpec, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace),
	sequence(CREATE, OptTemp, TABLE, qualified_name, PARTITION, OF, qualified_name, OptTypedTableElementList, PartitionBoundSpec, OptPartitionSpec, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace),
	sequence(CREATE, OptTemp, TABLE, IF, NOT, EXISTS, qualified_name, PARTITION, OF, qualified_name, OptTypedTableElementList, PartitionBoundSpec, OptPartitionSpec, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace),
));

/*
 * Redundancy here is needed to avoid shift/reduce conflicts,
 * since TEMP is not a reserved word.  See also OptTempTableName.
 *
 * NOTE: we accept both GLOBAL and LOCAL options.  They currently do nothing,
 * but future versions might consider GLOBAL to request SQL-spec-compliant
 * temp table behavior, so warn about that.  Since we have no modules the
 * LOCAL keyword is really meaningless; furthermore, some other products
 * implement LOCAL as meaning the same as our default temp table behavior,
 * so we'll probably continue to treat LOCAL as a noise word.
 */
// gram.y line 3829
export const OptTemp = rule(() => optional(choice(
	TEMPORARY,
	TEMP,
	sequence(LOCAL, TEMPORARY),
	sequence(LOCAL, TEMP),
	sequence(GLOBAL, TEMPORARY),
	sequence(GLOBAL, TEMP),
	UNLOGGED,
)));

// gram.y line 3851
export const OptTableElementList = rule(() => optional(TableElementList));

// gram.y line 3856
export const OptTypedTableElementList = rule(() => optional(sequence('(', TypedTableElementList, ')')));

// gram.y line 3861
export const TableElementList = rule(() => list(TableElement, { separator: ',' }));

// gram.y line 3872
export const TypedTableElementList = rule(() => list(TypedTableElement, { separator: ',' }));

// gram.y line 3883
export const TableElement = rule(() => choice(columnDef, TableLikeClause, TableConstraint));

// gram.y line 3889
export const TypedTableElement = rule(() => choice(columnOptions, TableConstraint));

// gram.y line 3894
export const columnDef = rule(() => sequence(ColId, Typename, opt_column_storage, opt_column_compression, create_generic_options, ColQualList));

// gram.y line 3918
export const columnOptions = rule(() => choice(
	sequence(ColId, ColQualList),
	sequence(ColId, WITH, OPTIONS, ColQualList),
));

// gram.y line 3958
export const column_compression = rule(() => choice(sequence(COMPRESSION, ColId), sequence(COMPRESSION, DEFAULT)));

// gram.y line 3963
export const opt_column_compression = rule(() => optional(column_compression));

// gram.y line 3968
export const column_storage = rule(() => choice(sequence(STORAGE, ColId), sequence(STORAGE, DEFAULT)));

// gram.y line 3973
export const opt_column_storage = rule(() => optional(column_storage));

// gram.y line 3978
export const ColQualList = rule(() => optional(sequence(ColQualList, ColConstraint)));

// gram.y line 3983
export const ColConstraint = rule(() => choice(
	sequence(CONSTRAINT, name, ColConstraintElem),
	ColConstraintElem,
	ConstraintAttr,
	sequence(COLLATE, any_name),
));

/* DEFAULT NULL is already the default for Postgres.
 * But define it here and carry it forward into the system
 * to make it explicit.
 * - thomas 1998-09-13
 *
 * WITH NULL and NULL are not SQL-standard syntax elements,
 * so leave them out. Use DEFAULT NULL to explicitly indicate
 * that a column may have that value. WITH NULL leads to
 * shift/reduce conflicts with WITH TIME ZONE anyway.
 * - thomas 1999-01-08
 *
 * DEFAULT expression must be b_expr not a_expr to prevent shift/reduce
 * conflict on NOT (since NOT might start a subsequent NOT NULL constraint,
 * or be part of a_expr NOT LIKE or similar constructs).
 */
// gram.y line 4025
export const ColConstraintElem = rule(() => choice(
	sequence(NOT, NULL, opt_no_inherit),
	NULL,
	sequence(UNIQUE, opt_unique_null_treatment, opt_definition, OptConsTableSpace),
	sequence(PRIMARY, KEY, opt_definition, OptConsTableSpace),
	sequence(CHECK, '(', a_expr, ')', opt_no_inherit),
	sequence(DEFAULT, b_expr),
	sequence(GENERATED, generated_when, AS, IDENTITY, OptParenthesizedSeqOptList),
	sequence(GENERATED, generated_when, AS, '(', a_expr, ')', opt_virtual_or_stored),
	sequence(REFERENCES, qualified_name, opt_column_list, key_match, key_actions),
));

// gram.y line 4150
export const opt_unique_null_treatment = rule(() => optional(choice(
	sequence(NULLS, DISTINCT),
	sequence(NULLS, NOT, DISTINCT),
)));

// gram.y line 4156
export const generated_when = rule(() => choice(ALWAYS, sequence(BY, DEFAULT)));

// gram.y line 4161
export const opt_virtual_or_stored = rule(() => optional(choice(STORED, VIRTUAL)));

/*
 * ConstraintAttr represents constraint attributes, which we parse as if
 * they were independent constraint clauses, in order to avoid shift/reduce
 * conflicts (since NOT might start either an independent NOT NULL clause
 * or an attribute).  parse_utilcmd.c is responsible for attaching the
 * attribute information to the preceding "real" constraint node, and for
 * complaining if attribute clauses appear in the wrong place or wrong
 * combinations.
 *
 * See also ConstraintAttributeSpec, which can be used in places where
 * there is no parsing conflict.  (Note: currently, NOT VALID and NO INHERIT
 * are allowed clauses in ConstraintAttributeSpec, but not here.  Someday we
 * might need to allow them here too, but for the moment it doesn't seem
 * useful in the statements that use ConstraintAttr.)
 */
// gram.y line 4182
export const ConstraintAttr = rule(() => choice(
	DEFERRABLE,
	sequence(NOT, DEFERRABLE),
	sequence(INITIALLY, DEFERRED),
	sequence(INITIALLY, IMMEDIATE),
	ENFORCED,
	sequence(NOT, ENFORCED),
));

// gram.y line 4234
export const TableLikeClause = rule(() => sequence(LIKE, qualified_name, TableLikeOptionList));

// gram.y line 4246
export const TableLikeOptionList = rule(() => optional(choice(
	sequence(TableLikeOptionList, INCLUDING, TableLikeOption),
	sequence(TableLikeOptionList, EXCLUDING, TableLikeOption),
)));

// gram.y line 4252
export const TableLikeOption = rule(() => choice(
	COMMENTS, COMPRESSION, CONSTRAINTS, DEFAULTS, IDENTITY, GENERATED, INDEXES, STATISTICS, STORAGE, ALL,
));

/* ConstraintElem specifies constraint syntax which is not embedded into
 *	a column definition. ColConstraintElem specifies the embedded form.
 * - thomas 1997-12-03
 */
// gram.y line 4270
export const TableConstraint = rule(() => choice(sequence(CONSTRAINT, name, ConstraintElem), ConstraintElem));

// gram.y line 4282
export const ConstraintElem = rule(() => choice(
	sequence(CHECK, '(', a_expr, ')', ConstraintAttributeSpec),
	sequence(NOT, NULL, ColId, ConstraintAttributeSpec),
	sequence(UNIQUE, opt_unique_null_treatment, '(', columnList, opt_without_overlaps, ')', opt_c_include, opt_definition, OptConsTableSpace, ConstraintAttributeSpec),
	sequence(UNIQUE, ExistingIndex, ConstraintAttributeSpec),
	sequence(PRIMARY, KEY, '(', columnList, opt_without_overlaps, ')', opt_c_include, opt_definition, OptConsTableSpace, ConstraintAttributeSpec),
	sequence(PRIMARY, KEY, ExistingIndex, ConstraintAttributeSpec),
	sequence(EXCLUDE, access_method_clause, '(', ExclusionConstraintList, ')', opt_c_include, opt_definition, OptConsTableSpace, OptWhereClause, ConstraintAttributeSpec),
	sequence(FOREIGN, KEY, '(', columnList, optionalPeriodName, ')', REFERENCES, qualified_name, opt_column_and_period_list, key_match, key_actions, ConstraintAttributeSpec),
));

/*
 * DomainConstraint is separate from TableConstraint because the syntax for
 * NOT NULL constraints is different.  For table constraints, we need to
 * accept a column name, but for domain constraints, we don't.  (We could
 * accept something like NOT NULL VALUE, but that seems weird.)  CREATE DOMAIN
 * (which uses ColQualList) has for a long time accepted NOT NULL without a
 * column name, so it makes sense that ALTER DOMAIN (which uses
 * DomainConstraint) does as well.  None of these syntaxes are per SQL
 * standard; we are just living with the bits of inconsistency that have built
 * up over time.
 */
// gram.y line 4443
export const DomainConstraint = rule(() => choice(
	sequence(CONSTRAINT, name, DomainConstraintElem),
	DomainConstraintElem,
));

// gram.y line 4455
export const DomainConstraintElem = rule(() => choice(
	sequence(CHECK, '(', a_expr, ')', ConstraintAttributeSpec),
	sequence(NOT, NULL, ConstraintAttributeSpec),
));

// gram.y line 4487
export const opt_no_inherit = rule(() => optional(sequence(NO, INHERIT)));

// gram.y line 4491
export const opt_without_overlaps = rule(() => optional(sequence(WITHOUT, OVERLAPS)));

// gram.y line 4496
export const opt_column_list = rule(() => optional(sequence('(', columnList, ')')));

// gram.y line 4501
export const columnList = rule(() => list(columnElem, { separator: ',' }));

// gram.y line 4506
export const optionalPeriodName = rule(() => optional(sequence(',', PERIOD, columnElem)));

// gram.y line 4511
export const opt_column_and_period_list = rule(() => optional(sequence('(', columnList, optionalPeriodName, ')')));

// gram.y line 4516
export const columnElem = rule(() => ColId);

// gram.y line 4522
export const opt_c_include = rule(() => optional(sequence(INCLUDE, '(', columnList, ')')));

// gram.y line 4526
export const key_match = rule(() => optional(choice(
	sequence(MATCH, FULL),
	sequence(MATCH, PARTIAL),
	sequence(MATCH, SIMPLE),
)));

// gram.y line 4548
export const ExclusionConstraintList = rule(() => list(ExclusionConstraintElem, { separator: ',' }));

// gram.y line 4554
export const ExclusionConstraintElem = rule(() => choice(
	sequence(index_elem, WITH, any_operator),
	/* allow OPERATOR() decoration for the benefit of ruleutils.c */
	sequence(index_elem, WITH, OPERATOR, '(', any_operator, ')'),
));

// gram.y line 4565
export const OptWhereClause = rule(() => optional(sequence(WHERE, '(', a_expr, ')')));

// gram.y line 4570
export const key_actions = rule(() => optional(choice(
	key_update,
	key_delete,
	sequence(key_update, key_delete),
	sequence(key_delete, key_update),
)));

// gram.y line 4621
export const key_update = rule(() => sequence(ON, UPDATE, key_action));

// gram.y line 4633
export const key_delete = rule(() => sequence(ON, DELETE, key_action));

// gram.y line 4639
export const key_action = rule(() => choice(
	sequence(NO, ACTION),
	RESTRICT,
	CASCADE,
	sequence(SET, NULL, opt_column_list),
	sequence(SET, DEFAULT, opt_column_list),
));

// gram.y line 4682
export const OptInherit = rule(() => optional(sequence(INHERITS, '(', qualified_name_list, ')')));

/* Optional partition key specification */
// gram.y line 4687
export const OptPartitionSpec = rule(() => optional(PartitionSpec));

// gram.y line 4691
export const PartitionSpec = rule(() => sequence(PARTITION, BY, ColId, '(', part_params, ')'));

// gram.y line 4703
export const part_params = rule(() => list(part_elem, { separator: ',' }));

// gram.y line 4707
export const part_elem = rule(() => choice(
	sequence(ColId, opt_collate, opt_qualified_name),
	sequence(func_expr_windowless, opt_collate, opt_qualified_name),
	sequence('(', a_expr, ')', opt_collate, opt_qualified_name),
));

// gram.y line 4742
export const table_access_method_clause = rule(() => optional(sequence(USING, name)));

/* WITHOUT OIDS is legacy only */
// gram.y line 4748
export const OptWith = rule(() => optional(choice(sequence(WITH, reloptions), sequence(WITHOUT, OIDS))));

// gram.y line 4754
export const OnCommitOption = rule(() => optional(choice(
	sequence(ON, COMMIT, DROP),
	sequence(ON, COMMIT, DELETE, ROWS),
	sequence(ON, COMMIT, PRESERVE, ROWS),
)));

// gram.y line 4760
export const OptTableSpace = rule(() => optional(sequence(TABLESPACE, name)));

// gram.y line 4764
export const OptConsTableSpace = rule(() => optional(sequence(USING, INDEX, TABLESPACE, name)));

// gram.y line 4768
export const ExistingIndex = rule(() => sequence(USING, INDEX, name));

/*****************************************************************************
 *
 *		QUERY :
 *				CREATE STATISTICS [[IF NOT EXISTS] stats_name] [(stat types)]
 *					ON expression-list FROM from_list
 *
 * Note: the expectation here is that the clauses after ON are a subset of
 * SELECT syntax, allowing for expressions and joined tables, and probably
 * someday a WHERE clause.  Much less than that is currently implemented,
 * but the grammar accepts it and then we'll throw FEATURE_NOT_SUPPORTED
 * errors as necessary at execution.
 *
 * Statistics name is optional unless IF NOT EXISTS is specified.
 *
 *****************************************************************************/

// gram.y line 4787
export const CreateStatsStmt = rule(() => choice(
	sequence(CREATE, STATISTICS, opt_qualified_name, opt_name_list, ON, stats_params, FROM, from_list),
	sequence(CREATE, STATISTICS, IF, NOT, EXISTS, any_name, opt_name_list, ON, stats_params, FROM, from_list),
));

/*
 * Statistics attributes can be either simple column references, or arbitrary
 * expressions in parens.  For compatibility with index attributes permitted
 * in CREATE INDEX, we allow an expression that's just a function call to be
 * written without parens.
 */

// gram.y line 4823
export const stats_params = rule(() => list(stats_param, { separator: ',' }));

// gram.y line 4827
export const stats_param = rule(() => choice(ColId, func_expr_windowless, sequence('(', a_expr, ')')));

/*****************************************************************************
 *
 *		QUERY :
 *				ALTER STATISTICS [IF EXISTS] stats_name
 *					SET STATISTICS  <SignedIconst>
 *
 *****************************************************************************/

// gram.y line 4855
export const AlterStatsStmt = rule(() => choice(
	sequence(ALTER, STATISTICS, any_name, SET, STATISTICS, set_statistics_value),
	sequence(ALTER, STATISTICS, IF, EXISTS, any_name, SET, STATISTICS, set_statistics_value),
));

/*****************************************************************************
 *
 *		QUERY :
 *				CREATE TABLE relname AS SelectStmt [ WITH [NO] DATA ]
 *
 *
 * Note: SELECT ... INTO is a now-deprecated alternative for this.
 *
 *****************************************************************************/

// gram.y line 4886
export const CreateAsStmt = rule(() => choice(
	sequence(CREATE, OptTemp, TABLE, create_as_target, AS, SelectStmt, opt_with_data),
	sequence(CREATE, OptTemp, TABLE, IF, NOT, EXISTS, create_as_target, AS, SelectStmt, opt_with_data),
));

// gram.y line 4917
export const create_as_target = rule(() => sequence(qualified_name, opt_column_list, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace));

// gram.y line 4933
export const opt_with_data = rule(() => optional(choice(sequence(WITH, DATA), sequence(WITH, NO, DATA))));

/*****************************************************************************
 *
 *		QUERY :
 *				CREATE MATERIALIZED VIEW relname AS SelectStmt
 *
 *****************************************************************************/

// gram.y line 4947
export const CreateMatViewStmt = rule(() => choice(
	sequence(CREATE, OptNoLog, MATERIALIZED, VIEW, create_mv_target, AS, SelectStmt, opt_with_data),
	sequence(CREATE, OptNoLog, MATERIALIZED, VIEW, IF, NOT, EXISTS, create_mv_target, AS, SelectStmt, opt_with_data),
));

// gram.y line 4978
export const create_mv_target = rule(() => sequence(qualified_name, opt_column_list, table_access_method_clause, opt_reloptions, OptTableSpace));

// gram.y line 4993
export const OptNoLog = rule(() => optional(UNLOGGED));

/*****************************************************************************
 *
 *		QUERY :
 *				REFRESH MATERIALIZED VIEW qualified_name
 *
 *****************************************************************************/

// gram.y line 5005
export const RefreshMatViewStmt = rule(() => sequence(REFRESH, MATERIALIZED, VIEW, opt_concurrently, qualified_name, opt_with_data));

/*****************************************************************************
 *
 *		QUERY :
 *				CREATE SEQUENCE seqname
 *				ALTER SEQUENCE seqname
 *
 *****************************************************************************/

// gram.y line 5026
export const CreateSeqStmt = rule(() => choice(
	sequence(CREATE, OptTemp, SEQUENCE, qualified_name, OptSeqOptList),
	sequence(CREATE, OptTemp, SEQUENCE, IF, NOT, EXISTS, qualified_name, OptSeqOptList),
));

// gram.y line 5051
export const AlterSeqStmt = rule(() => choice(
	sequence(ALTER, SEQUENCE, qualified_name, SeqOptList),
	sequence(ALTER, SEQUENCE, IF, EXISTS, qualified_name, SeqOptList),
));

// gram.y line 5073
export const OptSeqOptList = rule(() => optional(SeqOptList));

// gram.y line 5077
export const OptParenthesizedSeqOptList = rule(() => optional(sequence('(', SeqOptList, ')')));

// gram.y line 5081
export const SeqOptList = rule(() => list(SeqOptElem));

// gram.y line 5085
export const SeqOptElem = rule(() => choice(
	sequence(AS, SimpleTypename),
	sequence(CACHE, NumericOnly),
	CYCLE,
	sequence(NO, CYCLE),
	sequence(INCREMENT, opt_by, NumericOnly),
	LOGGED,
	sequence(MAXVALUE, NumericOnly),
	sequence(MINVALUE, NumericOnly),
	sequence(NO, MAXVALUE),
	sequence(NO, MINVALUE),
	sequence(OWNED, BY, any_name),
	sequence(SEQUENCE, NAME, any_name),
	sequence(START, opt_with, NumericOnly),
	RESTART,
	sequence(RESTART, opt_with, NumericOnly),
	UNLOGGED,
));

// gram.y line 5151
export const opt_by = rule(() => optional(BY));

// gram.y line 5155
export const NumericOnly = rule(() => choice(FCONST, sequence('+', FCONST), sequence('-', FCONST), SignedIconst));

// gram.y line 5168
export const NumericOnly_list = rule(() => list(NumericOnly, { separator: ',' }));

/*****************************************************************************
 *
 *		QUERIES :
 *				CREATE [OR REPLACE] [TRUSTED] [PROCEDURAL] LANGUAGE ...
 *				DROP [PROCEDURAL] LANGUAGE ...
 *
 *****************************************************************************/

// gram.y line 5180
export const CreatePLangStmt = rule(() => choice(
	sequence(CREATE, opt_or_replace, opt_trusted, opt_procedural, LANGUAGE, name),
	sequence(CREATE, opt_or_replace, opt_trusted, opt_procedural, LANGUAGE, name, HANDLER, handler_name, opt_inline_handler, opt_validator),
));

// gram.y line 5212
export const opt_trusted = rule(() => optional(TRUSTED));

/* This ought to be just func_name, but that causes reduce/reduce conflicts
 * (CREATE LANGUAGE is the only place where func_name isn't followed by '(').
 * Work around by using simple names, instead.
 */
// gram.y line 5221
export const handler_name = rule(() => choice(name, sequence(name, attrs)));

// gram.y line 5226
export const opt_inline_handler = rule(() => optional(sequence(INLINE, handler_name)));

// gram.y line 5231
export const validator_clause = rule(() => choice(sequence(VALIDATOR, handler_name), sequence(NO, VALIDATOR)));

// gram.y line 5236
export const opt_validator = rule(() => optional(validator_clause));

// gram.y line 5241
export const opt_procedural = rule(() => optional(PROCEDURAL));

/*****************************************************************************
 *
 *		QUERY:
 *             CREATE TABLESPACE tablespace LOCATION '/path/to/tablespace/'
 *
 *****************************************************************************/

// gram.y line 5253
export const CreateTableSpaceStmt = rule(() => sequence(CREATE, TABLESPACE, name, OptTableSpaceOwner, LOCATION, Sconst, opt_reloptions));

// gram.y line 5265
export const OptTableSpaceOwner = rule(() => optional(sequence(OWNER, RoleSpec)));

/*****************************************************************************
 *
 *		QUERY :
 *				DROP TABLESPACE <tablespace>
 *
 *		No need for drop behaviour as we cannot implement dependencies for
 *		objects in other databases; we can only support RESTRICT.
 *
 ****************************************************************************/

// gram.y line 5279
export const DropTableSpaceStmt = rule(() => choice(
	sequence(DROP, TABLESPACE, name),
	sequence(DROP, TABLESPACE, IF, EXISTS, name),
));

/*****************************************************************************
 *
 *		QUERY:
 *             CREATE EXTENSION extension
 *             [ WITH ] [ SCHEMA schema ] [ VERSION version ]
 *
 *****************************************************************************/

// gram.y line 5305
export const CreateExtensionStmt = rule(() => choice(
	sequence(CREATE, EXTENSION, name, opt_with, create_extension_opt_list),
	sequence(CREATE, EXTENSION, IF, NOT, EXISTS, name, opt_with, create_extension_opt_list),
));

// gram.y line 5325
export const create_extension_opt_list = rule(() => optional(sequence(create_extension_opt_list, create_extension_opt_item)));

// gram.y line 5332
export const create_extension_opt_item = rule(() => choice(
	sequence(SCHEMA, name),
	sequence(VERSION, NonReservedWord_or_Sconst),
	sequence(FROM, NonReservedWord_or_Sconst),
	CASCADE,
));

/*****************************************************************************
 *
 * ALTER EXTENSION name UPDATE [ TO version ]
 *
 *****************************************************************************/

// gram.y line 5360
export const AlterExtensionStmt = rule(() => sequence(ALTER, EXTENSION, name, UPDATE, alter_extension_opt_list));

// gram.y line 5370
export const alter_extension_opt_list = rule(() => optional(sequence(alter_extension_opt_list, alter_extension_opt_item)));

// gram.y line 5377
export const alter_extension_opt_item = rule(() => sequence(TO, NonReservedWord_or_Sconst));

/*****************************************************************************
 *
 * ALTER EXTENSION name ADD/DROP object-identifier
 *
 *****************************************************************************/

// gram.y line 5390
export const AlterExtensionContentsStmt = rule(() => choice(
	sequence(ALTER, EXTENSION, name, add_drop, object_type_name, name),
	sequence(ALTER, EXTENSION, name, add_drop, object_type_any_name, any_name),
	sequence(ALTER, EXTENSION, name, add_drop, AGGREGATE, aggregate_with_argtypes),
	sequence(ALTER, EXTENSION, name, add_drop, CAST, '(', Typename, AS, Typename, ')'),
	sequence(ALTER, EXTENSION, name, add_drop, DOMAIN, Typename),
	sequence(ALTER, EXTENSION, name, add_drop, FUNCTION, function_with_argtypes),
	sequence(ALTER, EXTENSION, name, add_drop, OPERATOR, operator_with_argtypes),
	sequence(ALTER, EXTENSION, name, add_drop, OPERATOR, CLASS, any_name, USING, name),
	sequence(ALTER, EXTENSION, name, add_drop, OPERATOR, FAMILY, any_name, USING, name),
	sequence(ALTER, EXTENSION, name, add_drop, PROCEDURE, function_with_argtypes),
	sequence(ALTER, EXTENSION, name, add_drop, ROUTINE, function_with_argtypes),
	sequence(ALTER, EXTENSION, name, add_drop, TRANSFORM, FOR, Typename, LANGUAGE, name),
	sequence(ALTER, EXTENSION, name, add_drop, TYPE, Typename),
));

/*****************************************************************************
 *
 *		QUERY:
 *             CREATE FOREIGN DATA WRAPPER name options
 *
 *****************************************************************************/

// gram.y line 5530
export const CreateFdwStmt = rule(() => sequence(CREATE, FOREIGN, DATA, WRAPPER, name, opt_fdw_options, create_generic_options));

// gram.y line 5541
export const fdw_option = rule(() => choice(
	sequence(HANDLER, handler_name),
	sequence(NO, HANDLER),
	sequence(VALIDATOR, handler_name),
	sequence(NO, VALIDATOR),
	sequence(CONNECTION, handler_name),
	sequence(NO, CONNECTION),
));

// gram.y line 5550
export const fdw_options = rule(() => list(fdw_option));

// gram.y line 5555
export const opt_fdw_options = rule(() => optional(fdw_options));

/*****************************************************************************
 *
 *		QUERY :
 *				ALTER FOREIGN DATA WRAPPER name options
 *
 ****************************************************************************/

// gram.y line 5567
export const AlterFdwStmt = rule(() => choice(
	sequence(ALTER, FOREIGN, DATA, WRAPPER, name, opt_fdw_options, alter_generic_options),
	sequence(ALTER, FOREIGN, DATA, WRAPPER, name, fdw_options),
));

/* Options definition for CREATE FDW, SERVER and USER MAPPING */
// gram.y line 5588
export const create_generic_options = rule(() => optional(sequence(OPTIONS, '(', generic_option_list, ')')));

// gram.y line 5593
export const generic_option_list = rule(() => list(generic_option_elem, { separator: ',' }));

/* Options definition for ALTER FDW, SERVER and USER MAPPING */
// gram.y line 5605
export const alter_generic_options = rule(() => sequence(OPTIONS, '(', alter_generic_option_list, ')'));

// gram.y line 5609
export const alter_generic_option_list = rule(() => list(alter_generic_option_elem, { separator: ',' }));

// gram.y line 5620
export const alter_generic_option_elem = rule(() => choice(
	generic_option_elem,
	sequence(SET, generic_option_elem),
	sequence(ADD, generic_option_elem),
	sequence(DROP, generic_option_name),
));

// gram.y line 5641
export const generic_option_elem = rule(() => sequence(generic_option_name, generic_option_arg));

// gram.y line 5648
export const generic_option_name = rule(() => ColLabel);

/* We could use def_arg here, but the spec only requires string literals */
// gram.y line 5653
export const generic_option_arg = rule(() => Sconst);

/*****************************************************************************
 *
 *		QUERY:
 *             CREATE SERVER name [TYPE] [VERSION] [OPTIONS]
 *
 *****************************************************************************/

// gram.y line 5664
export const CreateForeignServerStmt = rule(() => choice(
	sequence(CREATE, SERVER, name, opt_type, opt_foreign_server_version, FOREIGN, DATA, WRAPPER, name, create_generic_options),
	sequence(CREATE, SERVER, IF, NOT, EXISTS, name, opt_type, opt_foreign_server_version, FOREIGN, DATA, WRAPPER, name, create_generic_options),
));

// gram.y line 5692
export const opt_type = rule(() => optional(sequence(TYPE, Sconst)));

// gram.y line 5698
export const foreign_server_version = rule(() => choice(sequence(VERSION, Sconst), sequence(VERSION, NULL)));

// gram.y line 5703
export const opt_foreign_server_version = rule(() => optional(foreign_server_version));

/*****************************************************************************
 *
 *		QUERY :
 *				ALTER SERVER name [VERSION] [OPTIONS]
 *
 ****************************************************************************/

// gram.y line 5715
export const AlterForeignServerStmt = rule(() => choice(
	sequence(ALTER, SERVER, name, foreign_server_version, alter_generic_options),
	sequence(ALTER, SERVER, name, foreign_server_version),
	sequence(ALTER, SERVER, name, alter_generic_options),
));

/*****************************************************************************
 *
 *		QUERY:
 *             CREATE FOREIGN TABLE relname (...) SERVER name (...)
 *
 *****************************************************************************/

// gram.y line 5751
export const CreateForeignTableStmt = rule(() => choice(
	sequence(CREATE, FOREIGN, TABLE, qualified_name, '(', OptTableElementList, ')', OptInherit, SERVER, name, create_generic_options),
	sequence(CREATE, FOREIGN, TABLE, IF, NOT, EXISTS, qualified_name, '(', OptTableElementList, ')', OptInherit, SERVER, name, create_generic_options),
	sequence(CREATE, FOREIGN, TABLE, qualified_name, PARTITION, OF, qualified_name, OptTypedTableElementList, PartitionBoundSpec, SERVER, name, create_generic_options),
	sequence(CREATE, FOREIGN, TABLE, IF, NOT, EXISTS, qualified_name, PARTITION, OF, qualified_name, OptTypedTableElementList, PartitionBoundSpec, SERVER, name, create_generic_options),
));

/*****************************************************************************
 *
 *		QUERY:
 *				IMPORT FOREIGN SCHEMA remote_schema
 *				[ { LIMIT TO | EXCEPT } ( table_list ) ]
 *				FROM SERVER server_name INTO local_schema [ OPTIONS (...) ]
 *
 ****************************************************************************/

// gram.y line 5849
export const ImportForeignSchemaStmt = rule(() => sequence(IMPORT, FOREIGN, SCHEMA, name, import_qualification, FROM, SERVER, name, INTO, name, create_generic_options));

// gram.y line 5865
export const import_qualification_type = rule(() => choice(sequence(LIMIT, TO), EXCEPT));

// gram.y line 5870
export const import_qualification = rule(() => optional(sequence(import_qualification_type, '(', relation_expr_list, ')')));

/*****************************************************************************
 *
 *		QUERY:
 *             CREATE USER MAPPING FOR auth_ident SERVER name [OPTIONS]
 *
 *****************************************************************************/

// gram.y line 5895
export const CreateUserMappingStmt = rule(() => choice(
	sequence(CREATE, USER, MAPPING, FOR, auth_ident, SERVER, name, create_generic_options),
	sequence(CREATE, USER, MAPPING, IF, NOT, EXISTS, FOR, auth_ident, SERVER, name, create_generic_options),
));

/* User mapping authorization identifier */
// gram.y line 5918
export const auth_ident = rule(() => choice(RoleSpec, USER));

/*****************************************************************************
 *
 *		QUERY :
 *				DROP USER MAPPING FOR auth_ident SERVER name
 *
 * XXX you'd think this should have a CASCADE/RESTRICT option, even if it's
 * only pro forma; but the SQL standard doesn't show one.
 ****************************************************************************/

// gram.y line 5931
export const DropUserMappingStmt = rule(() => choice(
	sequence(DROP, USER, MAPPING, FOR, auth_ident, SERVER, name),
	sequence(DROP, USER, MAPPING, IF, EXISTS, FOR, auth_ident, SERVER, name),
));

/*****************************************************************************
 *
 *		QUERY :
 *				ALTER USER MAPPING FOR auth_ident SERVER name OPTIONS
 *
 ****************************************************************************/

// gram.y line 5958
export const AlterUserMappingStmt = rule(() => sequence(ALTER, USER, MAPPING, FOR, auth_ident, SERVER, name, alter_generic_options));

/*****************************************************************************
 *
 *		QUERIES:
 *				CREATE POLICY name ON table
 *					[AS { PERMISSIVE | RESTRICTIVE } ]
 *					[FOR { SELECT | INSERT | UPDATE | DELETE } ]
 *					[TO role, ...]
 *					[USING (qual)] [WITH CHECK (with check qual)]
 *				ALTER POLICY name ON table [TO role, ...]
 *					[USING (qual)] [WITH CHECK (with check qual)]
 *
 *****************************************************************************/

// gram.y line 5982
export const CreatePolicyStmt = rule(() => sequence(CREATE, POLICY, name, ON, qualified_name, RowSecurityDefaultPermissive, RowSecurityDefaultForCmd, RowSecurityDefaultToRole, RowSecurityOptionalExpr, RowSecurityOptionalWithCheck));

// gram.y line 6000
export const AlterPolicyStmt = rule(() => sequence(ALTER, POLICY, name, ON, qualified_name, RowSecurityOptionalToRole, RowSecurityOptionalExpr, RowSecurityOptionalWithCheck));

// gram.y line 6015
export const RowSecurityOptionalExpr = rule(() => optional(sequence(USING, '(', a_expr, ')')));

// gram.y line 6020
export const RowSecurityOptionalWithCheck = rule(() => optional(sequence(WITH, CHECK, '(', a_expr, ')')));

// gram.y line 6025
export const RowSecurityDefaultToRole = rule(() => optional(sequence(TO, role_list)));

// gram.y line 6030
export const RowSecurityOptionalToRole = rule(() => optional(sequence(TO, role_list)));

// gram.y line 6035
export const RowSecurityDefaultPermissive = rule(() => optional(sequence(AS, IDENT)));

// gram.y line 6053
export const RowSecurityDefaultForCmd = rule(() => optional(sequence(FOR, row_security_cmd)));

// gram.y line 6058
export const row_security_cmd = rule(() => choice(ALL, SELECT, INSERT, UPDATE, DELETE));

/*****************************************************************************
 *
 *		QUERY:
 *             CREATE ACCESS METHOD name HANDLER handler_name
 *
 *****************************************************************************/

// gram.y line 6073
export const CreateAmStmt = rule(() => sequence(CREATE, ACCESS, METHOD, name, TYPE, am_type, HANDLER, handler_name));

// gram.y line 6084
export const am_type = rule(() => choice(INDEX, TABLE));

/*****************************************************************************
 *
 *		QUERIES :
 *				CREATE TRIGGER ...
 *
 *****************************************************************************/

// gram.y line 6096
export const CreateTrigStmt = rule(() => choice(
	sequence(CREATE, opt_or_replace, TRIGGER, name, TriggerActionTime, TriggerEvents, ON, qualified_name, TriggerReferencing, TriggerForSpec, TriggerWhen, EXECUTE, FUNCTION_or_PROCEDURE, func_name, '(', TriggerFuncArgs, ')'),
	sequence(CREATE, opt_or_replace, CONSTRAINT, TRIGGER, name, AFTER, TriggerEvents, ON, qualified_name, OptConstrFromTable, ConstraintAttributeSpec, FOR, EACH, ROW, TriggerWhen, EXECUTE, FUNCTION_or_PROCEDURE, func_name, '(', TriggerFuncArgs, ')'),
));

// gram.y line 6172
export const TriggerActionTime = rule(() => choice(BEFORE, AFTER, sequence(INSTEAD, OF)));

// gram.y line 6178
export const TriggerEvents = rule(() => list(TriggerOneEvent, { separator: OR }));

// gram.y line 6202
export const TriggerOneEvent = rule(() => choice(INSERT, DELETE, UPDATE, sequence(UPDATE, OF, columnList), TRUNCATE));

// gram.y line 6215
export const TriggerReferencing = rule(() => optional(sequence(REFERENCING, TriggerTransitions)));

// gram.y line 6220
export const TriggerTransitions = rule(() => list(TriggerTransition));

// gram.y line 6225
export const TriggerTransition = rule(() => sequence(TransitionOldOrNew, TransitionRowOrTable, opt_as, TransitionRelName));

// gram.y line 6237
export const TransitionOldOrNew = rule(() => choice(NEW, OLD));

// gram.y line 6242
export const TransitionRowOrTable = rule(() => choice(
	TABLE,
	/*
	 * According to the standard, lack of a keyword here implies ROW.
	 * Support for that would require prohibiting ROW entirely here,
	 * reserving the keyword ROW, and/or requiring AS (instead of
	 * allowing it to be optional, as the standard specifies) as the
	 * next token.  Requiring ROW seems cleanest and easiest to
	 * explain.
	 */
	ROW,
));

// gram.y line 6255
export const TransitionRelName = rule(() => ColId);

// gram.y line 6259
export const TriggerForSpec = rule(() => optional(sequence(FOR, TriggerForOptEach, TriggerForType)));

// gram.y line 6274
export const TriggerForOptEach = rule(() => optional(EACH));

// gram.y line 6279
export const TriggerForType = rule(() => choice(ROW, STATEMENT));

// gram.y line 6284
export const TriggerWhen = rule(() => optional(sequence(WHEN, '(', a_expr, ')')));

// gram.y line 6289
export const FUNCTION_or_PROCEDURE = rule(() => choice(FUNCTION, PROCEDURE));

// gram.y line 6294
export const TriggerFuncArgs = rule(() => optional(choice(
	TriggerFuncArg,
	sequence(TriggerFuncArgs, ',', TriggerFuncArg),
)));

// gram.y line 6300
export const TriggerFuncArg = rule(() => choice(Iconst, FCONST, Sconst, ColLabel));

// gram.y line 6310
export const OptConstrFromTable = rule(() => optional(sequence(FROM, qualified_name)));

// gram.y line 6315
export const ConstraintAttributeSpec = rule(() => choice(
	nothing,
	sequence(ConstraintAttributeSpec, ConstraintAttributeElem),
));

// gram.y line 6345
export const ConstraintAttributeElem = rule(() => choice(
	sequence(NOT, DEFERRABLE),
	DEFERRABLE,
	sequence(INITIALLY, IMMEDIATE),
	sequence(INITIALLY, DEFERRED),
	sequence(NOT, VALID),
	sequence(NO, INHERIT),
	sequence(NOT, ENFORCED),
	ENFORCED,
));

/*****************************************************************************
 *
 *		QUERIES :
 *				CREATE EVENT TRIGGER ...
 *				ALTER EVENT TRIGGER ...
 *
 *****************************************************************************/

// gram.y line 6365
export const CreateEventTrigStmt = rule(() => choice(
	sequence(CREATE, EVENT, TRIGGER, name, ON, ColLabel, EXECUTE, FUNCTION_or_PROCEDURE, func_name, '(', ')'),
	sequence(CREATE, EVENT, TRIGGER, name, ON, ColLabel, WHEN, event_trigger_when_list, EXECUTE, FUNCTION_or_PROCEDURE, func_name, '(', ')'),
));

// gram.y line 6391
export const event_trigger_when_list = rule(() => list(event_trigger_when_item, { separator: AND }));

// gram.y line 6398
export const event_trigger_when_item = rule(() => sequence(ColId, IN, '(', event_trigger_value_list, ')'));

// gram.y line 6403
export const event_trigger_value_list = rule(() => list(SCONST, { separator: ',' }));

// gram.y line 6410
export const AlterEventTrigStmt = rule(() => sequence(ALTER, EVENT, TRIGGER, name, enable_trigger));

// gram.y line 6421
export const enable_trigger = rule(() => choice(ENABLE, sequence(ENABLE, REPLICA), sequence(ENABLE, ALWAYS), DISABLE));

/*****************************************************************************
 *
 *		QUERY :
 *				CREATE ASSERTION ...
 *
 *****************************************************************************/

// gram.y line 6435
export const CreateAssertionStmt = rule(() => sequence(CREATE, ASSERTION, any_name, CHECK, '(', a_expr, ')', ConstraintAttributeSpec));

/*****************************************************************************
 *
 *		QUERY :
 *				define (aggregate,operator,type)
 *
 *****************************************************************************/

// gram.y line 6455
export const DefineStmt = rule(() => choice(
	sequence(CREATE, opt_or_replace, AGGREGATE, func_name, aggr_args, definition),
	sequence(CREATE, opt_or_replace, AGGREGATE, func_name, old_aggr_definition),
	sequence(CREATE, OPERATOR, any_operator, definition),
	sequence(CREATE, TYPE, any_name, definition),
	sequence(CREATE, TYPE, any_name),
	sequence(CREATE, TYPE, any_name, AS, '(', OptTableFuncElementList, ')'),
	sequence(CREATE, TYPE, any_name, AS, ENUM, '(', opt_enum_val_list, ')'),
	sequence(CREATE, TYPE, any_name, AS, RANGE, definition),
	sequence(CREATE, TEXT, SEARCH, PARSER, any_name, definition),
	sequence(CREATE, TEXT, SEARCH, DICTIONARY, any_name, definition),
	sequence(CREATE, TEXT, SEARCH, TEMPLATE, any_name, definition),
	sequence(CREATE, TEXT, SEARCH, CONFIGURATION, any_name, definition),
	sequence(CREATE, COLLATION, any_name, definition),
	sequence(CREATE, COLLATION, IF, NOT, EXISTS, any_name, definition),
	sequence(CREATE, COLLATION, any_name, FROM, any_name),
	sequence(CREATE, COLLATION, IF, NOT, EXISTS, any_name, FROM, any_name),
));

// gram.y line 6624
export const definition = rule(() => sequence('(', def_list, ')'));

// gram.y line 6627
export const def_list = rule(() => list(def_elem, { separator: ',' }));

// gram.y line 6631
export const def_elem = rule(() => choice(sequence(ColLabel, '=', def_arg), ColLabel));

/* Note: any simple identifier will be returned as a type name! */
// gram.y line 6642
export const def_arg = rule(() => choice(func_type, reserved_keyword, qual_all_Op, NumericOnly, Sconst, NONE));

// gram.y line 6650
export const old_aggr_definition = rule(() => sequence('(', old_aggr_list, ')'));

// gram.y line 6653
export const old_aggr_list = rule(() => list(old_aggr_elem, { separator: ',' }));

/*
 * Must use IDENT here to avoid reduce/reduce conflicts; fortunately none of
 * the item names needed in old aggregate definitions are likely to become
 * SQL keywords.
 */
// gram.y line 6662
export const old_aggr_elem = rule(() => sequence(IDENT, '=', def_arg));

// gram.y line 6668
export const opt_enum_val_list = rule(() => optional(enum_val_list));

// gram.y line 6673
export const enum_val_list = rule(() => list(Sconst, { separator: ',' }));

/*****************************************************************************
 *
 *	ALTER TYPE enumtype ADD ...
 *
 *****************************************************************************/

// gram.y line 6685
export const AlterEnumStmt = rule(() => choice(
	sequence(ALTER, TYPE, any_name, ADD, VALUE, opt_if_not_exists, Sconst),
	sequence(ALTER, TYPE, any_name, ADD, VALUE, opt_if_not_exists, Sconst, BEFORE, Sconst),
	sequence(ALTER, TYPE, any_name, ADD, VALUE, opt_if_not_exists, Sconst, AFTER, Sconst),
	sequence(ALTER, TYPE, any_name, RENAME, VALUE, Sconst, TO, Sconst),
	sequence(ALTER, TYPE, any_name, DROP, VALUE, Sconst),
));

// gram.y line 6763
export const opt_if_not_exists = rule(() => optional(sequence(IF, NOT, EXISTS)));

/*****************************************************************************
 *
 *		QUERIES :
 *				CREATE OPERATOR CLASS ...
 *				CREATE OPERATOR FAMILY ...
 *				ALTER OPERATOR FAMILY ...
 *				DROP OPERATOR CLASS ...
 *				DROP OPERATOR FAMILY ...
 *
 *****************************************************************************/

// gram.y line 6779
export const CreateOpClassStmt = rule(() => sequence(CREATE, OPERATOR, CLASS, any_name, opt_default, FOR, TYPE, Typename, USING, name, opt_opfamily, AS, opclass_item_list));

// gram.y line 6795
export const opclass_item_list = rule(() => list(opclass_item, { separator: ',' }));

// gram.y line 6800
export const opclass_item = rule(() => choice(
	sequence(OPERATOR, Iconst, any_operator, opclass_purpose),
	sequence(OPERATOR, Iconst, operator_with_argtypes, opclass_purpose),
	sequence(FUNCTION, Iconst, function_with_argtypes),
	sequence(FUNCTION, Iconst, '(', type_list, ')', function_with_argtypes),
	sequence(STORAGE, Typename),
));

// gram.y line 6853
export const opt_default = rule(() => optional(DEFAULT));

// gram.y line 6857
export const opt_opfamily = rule(() => optional(sequence(FAMILY, any_name)));

// gram.y line 6861
export const opclass_purpose = rule(() => optional(choice(sequence(FOR, SEARCH), sequence(FOR, ORDER, BY, any_name))));

// gram.y line 6867
export const CreateOpFamilyStmt = rule(() => sequence(CREATE, OPERATOR, FAMILY, any_name, USING, name));

// gram.y line 6878
export const AlterOpFamilyStmt = rule(() => choice(
	sequence(ALTER, OPERATOR, FAMILY, any_name, USING, name, ADD, opclass_item_list),
	sequence(ALTER, OPERATOR, FAMILY, any_name, USING, name, DROP, opclass_drop_list),
));

// gram.y line 6901
export const opclass_drop_list = rule(() => list(opclass_drop, { separator: ',' }));

// gram.y line 6906
export const opclass_drop = rule(() => choice(
	sequence(OPERATOR, Iconst, '(', type_list, ')'),
	sequence(FUNCTION, Iconst, '(', type_list, ')'),
));

// gram.y line 6928
export const DropOpClassStmt = rule(() => choice(
	sequence(DROP, OPERATOR, CLASS, any_name, USING, name, opt_drop_behavior),
	sequence(DROP, OPERATOR, CLASS, IF, EXISTS, any_name, USING, name, opt_drop_behavior),
));

// gram.y line 6953
export const DropOpFamilyStmt = rule(() => choice(
	sequence(DROP, OPERATOR, FAMILY, any_name, USING, name, opt_drop_behavior),
	sequence(DROP, OPERATOR, FAMILY, IF, EXISTS, any_name, USING, name, opt_drop_behavior),
));

/*****************************************************************************
 *
 *		QUERY:
 *
 *		DROP OWNED BY username [, username ...] [ RESTRICT | CASCADE ]
 *		REASSIGN OWNED BY username [, username ...] TO username
 *
 *****************************************************************************/
// gram.y line 6987
export const DropOwnedStmt = rule(() => sequence(DROP, OWNED, BY, role_list, opt_drop_behavior));

// gram.y line 6998
export const ReassignOwnedStmt = rule(() => sequence(REASSIGN, OWNED, BY, role_list, TO, RoleSpec));

/*****************************************************************************
 *
 *		QUERY:
 *
 *		DROP itemtype [ IF EXISTS ] itemname [, itemname ...]
 *           [ RESTRICT | CASCADE ]
 *
 *****************************************************************************/

// gram.y line 7018
export const DropStmt = rule(() => choice(
	sequence(DROP, object_type_any_name, IF, EXISTS, any_name_list, opt_drop_behavior),
	sequence(DROP, object_type_any_name, any_name_list, opt_drop_behavior),
	sequence(DROP, drop_type_name, IF, EXISTS, name_list, opt_drop_behavior),
	sequence(DROP, drop_type_name, name_list, opt_drop_behavior),
	sequence(DROP, object_type_name_on_any_name, name, ON, any_name, opt_drop_behavior),
	sequence(DROP, object_type_name_on_any_name, IF, EXISTS, name, ON, any_name, opt_drop_behavior),
	sequence(DROP, TYPE, type_name_list, opt_drop_behavior),
	sequence(DROP, TYPE, IF, EXISTS, type_name_list, opt_drop_behavior),
	sequence(DROP, DOMAIN, type_name_list, opt_drop_behavior),
	sequence(DROP, DOMAIN, IF, EXISTS, type_name_list, opt_drop_behavior),
	sequence(DROP, INDEX, CONCURRENTLY, any_name_list, opt_drop_behavior),
	sequence(DROP, INDEX, CONCURRENTLY, IF, EXISTS, any_name_list, opt_drop_behavior),
));

/* object types taking any_name/any_name_list */
// gram.y line 7153
export const object_type_any_name = rule(() => choice(
	TABLE,
	SEQUENCE,
	VIEW,
	sequence(MATERIALIZED, VIEW),
	INDEX,
	sequence(FOREIGN, TABLE),
	COLLATION,
	CONVERSION,
	STATISTICS,
	sequence(TEXT, SEARCH, PARSER),
	sequence(TEXT, SEARCH, DICTIONARY),
	sequence(TEXT, SEARCH, TEMPLATE),
	sequence(TEXT, SEARCH, CONFIGURATION),
));

/*
 * object types taking name/name_list
 *
 * DROP handles some of them separately
 */

// gram.y line 7175
export const object_type_name = rule(() => choice(drop_type_name, DATABASE, ROLE, SUBSCRIPTION, TABLESPACE));

// gram.y line 7183
export const drop_type_name = rule(() => choice(
	sequence(ACCESS, METHOD),
	sequence(EVENT, TRIGGER),
	EXTENSION,
	sequence(FOREIGN, DATA, WRAPPER),
	sequence(opt_procedural, LANGUAGE),
	PUBLICATION,
	SCHEMA,
	SERVER,
));

/* object types attached to a table */
// gram.y line 7195
export const object_type_name_on_any_name = rule(() => choice(POLICY, RULE, TRIGGER));

// gram.y line 7201
export const any_name_list = rule(() => list(any_name, { separator: ',' }));

// gram.y line 7206
export const any_name = rule(() => choice(ColId, sequence(ColId, attrs)));

// gram.y line 7210
export const attrs = rule(() => choice(sequence('.', attr_name), sequence(attrs, '.', attr_name)));

// gram.y line 7216
export const type_name_list = rule(() => list(Typename, { separator: ',' }));

/*****************************************************************************
 *
 *		QUERY:
 *				truncate table relname1, relname2, ...
 *
 *****************************************************************************/

// gram.y line 7228
export const TruncateStmt = rule(() => sequence(TRUNCATE, opt_table, relation_expr_list, opt_restart_seqs, opt_drop_behavior));

// gram.y line 7240
export const opt_restart_seqs = rule(() => optional(choice(sequence(CONTINUE, IDENTITY), sequence(RESTART, IDENTITY))));

/*****************************************************************************
 *
 * COMMENT ON <object> IS <text>
 *
 *****************************************************************************/

// gram.y line 7252
export const CommentStmt = rule(() => choice(
	sequence(COMMENT, ON, object_type_any_name, any_name, IS, comment_text),
	sequence(COMMENT, ON, COLUMN, any_name, IS, comment_text),
	sequence(COMMENT, ON, object_type_name, name, IS, comment_text),
	sequence(COMMENT, ON, TYPE, Typename, IS, comment_text),
	sequence(COMMENT, ON, DOMAIN, Typename, IS, comment_text),
	sequence(COMMENT, ON, AGGREGATE, aggregate_with_argtypes, IS, comment_text),
	sequence(COMMENT, ON, FUNCTION, function_with_argtypes, IS, comment_text),
	sequence(COMMENT, ON, OPERATOR, operator_with_argtypes, IS, comment_text),
	sequence(COMMENT, ON, CONSTRAINT, name, ON, any_name, IS, comment_text),
	sequence(COMMENT, ON, CONSTRAINT, name, ON, DOMAIN, any_name, IS, comment_text),
	sequence(COMMENT, ON, object_type_name_on_any_name, name, ON, any_name, IS, comment_text),
	sequence(COMMENT, ON, PROCEDURE, function_with_argtypes, IS, comment_text),
	sequence(COMMENT, ON, ROUTINE, function_with_argtypes, IS, comment_text),
	sequence(COMMENT, ON, TRANSFORM, FOR, Typename, LANGUAGE, name, IS, comment_text),
	sequence(COMMENT, ON, OPERATOR, CLASS, any_name, USING, name, IS, comment_text),
	sequence(COMMENT, ON, OPERATOR, FAMILY, any_name, USING, name, IS, comment_text),
	sequence(COMMENT, ON, LARGE, OBJECT, NumericOnly, IS, comment_text),
	sequence(COMMENT, ON, CAST, '(', Typename, AS, Typename, ')', IS, comment_text),
));

// gram.y line 7422
export const comment_text = rule(() => choice(Sconst, NULL));

/*****************************************************************************
 *
 *  SECURITY LABEL [FOR <provider>] ON <object> IS <label>
 *
 *  As with COMMENT ON, <object> can refer to various types of database
 *  objects (e.g. TABLE, COLUMN, etc.).
 *
 *****************************************************************************/

// gram.y line 7437
export const SecLabelStmt = rule(() => choice(
	sequence(SECURITY, LABEL, opt_provider, ON, object_type_any_name, any_name, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, COLUMN, any_name, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, object_type_name, name, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, TYPE, Typename, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, DOMAIN, Typename, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, AGGREGATE, aggregate_with_argtypes, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, FUNCTION, function_with_argtypes, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, LARGE, OBJECT, NumericOnly, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, PROCEDURE, function_with_argtypes, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, ROUTINE, function_with_argtypes, IS, security_label),
));

// gram.y line 7550
export const opt_provider = rule(() => optional(sequence(FOR, NonReservedWord_or_Sconst)));

// gram.y line 7554
export const security_label = rule(() => choice(Sconst, NULL));

/*****************************************************************************
 *
 *		QUERY:
 *			fetch/move
 *
 *****************************************************************************/

// gram.y line 7565
export const FetchStmt = rule(() => choice(sequence(FETCH, fetch_args), sequence(MOVE, fetch_args)));

// gram.y line 7581
export const fetch_args = rule(() => choice(
	cursor_name,
	sequence(from_in, cursor_name),
	sequence(SignedIconst, opt_from_in, cursor_name),
	sequence(NEXT, opt_from_in, cursor_name),
	sequence(PRIOR, opt_from_in, cursor_name),
	sequence(FIRST, opt_from_in, cursor_name),
	sequence(LAST, opt_from_in, cursor_name),
	sequence(ABSOLUTE, SignedIconst, opt_from_in, cursor_name),
	sequence(RELATIVE, SignedIconst, opt_from_in, cursor_name),
	sequence(ALL, opt_from_in, cursor_name),
	sequence(FORWARD, opt_from_in, cursor_name),
	sequence(FORWARD, SignedIconst, opt_from_in, cursor_name),
	sequence(FORWARD, ALL, opt_from_in, cursor_name),
	sequence(BACKWARD, opt_from_in, cursor_name),
	sequence(BACKWARD, SignedIconst, opt_from_in, cursor_name),
	sequence(BACKWARD, ALL, opt_from_in, cursor_name),
));

// gram.y line 7759
export const from_in = rule(() => choice(FROM, IN));

// gram.y line 7763
export const opt_from_in = rule(() => optional(from_in));

/*****************************************************************************
 *
 * GRANT and REVOKE statements
 *
 *****************************************************************************/

// gram.y line 7774
export const GrantStmt = rule(() => sequence(GRANT, privileges, ON, privilege_target, TO, grantee_list, opt_grant_grant_option, opt_granted_by));

// gram.y line 7791
export const RevokeStmt = rule(() => choice(
	sequence(REVOKE, privileges, ON, privilege_target, FROM, grantee_list, opt_granted_by, opt_drop_behavior),
	sequence(REVOKE, GRANT, OPTION, FOR, privileges, ON, privilege_target, FROM, grantee_list, opt_granted_by, opt_drop_behavior),
));

/*
 * Privilege names are represented as strings; the validity of the privilege
 * names gets checked at execution.  This is a bit annoying but we have little
 * choice because of the syntactic conflict with lists of role names in
 * GRANT/REVOKE.  What's more, we have to call out in the "privilege"
 * production any reserved keywords that need to be usable as privilege names.
 */

/* either ALL [PRIVILEGES] or a list of individual privileges */
// gram.y line 7836
export const privileges = rule(() => choice(
	privilege_list,
	ALL,
	sequence(ALL, PRIVILEGES),
	sequence(ALL, '(', columnList, ')'),
	sequence(ALL, PRIVILEGES, '(', columnList, ')'),
));

// gram.y line 7860
export const privilege_list = rule(() => list(privilege, { separator: ',' }));

// gram.y line 7864
export const privilege = rule(() => choice(
	sequence(SELECT, opt_column_list),
	sequence(REFERENCES, opt_column_list),
	sequence(CREATE, opt_column_list),
	sequence(ALTER, SYSTEM),
	sequence(ColId, opt_column_list),
));

// gram.y line 7905
export const parameter_name_list = rule(() => list(parameter_name, { separator: ',' }));

// gram.y line 7916
export const parameter_name = rule(() => list(ColId, { separator: '.' }));

/* Don't bother trying to fold the first two rules into one using
 * opt_table.  You're going to get conflicts.
 */
// gram.y line 7931
export const privilege_target = rule(() => choice(
	qualified_name_list,
	sequence(TABLE, qualified_name_list),
	sequence(SEQUENCE, qualified_name_list),
	sequence(FOREIGN, DATA, WRAPPER, name_list),
	sequence(FOREIGN, SERVER, name_list),
	sequence(FUNCTION, function_with_argtypes_list),
	sequence(PROCEDURE, function_with_argtypes_list),
	sequence(ROUTINE, function_with_argtypes_list),
	sequence(DATABASE, name_list),
	sequence(DOMAIN, any_name_list),
	sequence(LANGUAGE, name_list),
	sequence(LARGE, OBJECT, NumericOnly_list),
	sequence(PARAMETER, parameter_name_list),
	sequence(SCHEMA, name_list),
	sequence(TABLESPACE, name_list),
	sequence(TYPE, any_name_list),
	sequence(ALL, TABLES, IN, SCHEMA, name_list),
	sequence(ALL, SEQUENCES, IN, SCHEMA, name_list),
	sequence(ALL, FUNCTIONS, IN, SCHEMA, name_list),
	sequence(ALL, PROCEDURES, IN, SCHEMA, name_list),
	sequence(ALL, ROUTINES, IN, SCHEMA, name_list),
));

// gram.y line 8123
export const grantee_list = rule(() => list(grantee, { separator: ',' }));

// gram.y line 8128
export const grantee = rule(() => choice(RoleSpec, sequence(GROUP, RoleSpec)));

// gram.y line 8134
export const opt_grant_grant_option = rule(() => optional(sequence(WITH, GRANT, OPTION)));

/*****************************************************************************
 *
 * GRANT and REVOKE ROLE statements
 *
 *****************************************************************************/

// gram.y line 8145
export const GrantRoleStmt = rule(() => choice(
	sequence(GRANT, privilege_list, TO, role_list, opt_granted_by),
	sequence(GRANT, privilege_list, TO, role_list, WITH, grant_role_opt_list, opt_granted_by),
));

// gram.y line 8170
export const RevokeRoleStmt = rule(() => choice(
	sequence(REVOKE, privilege_list, FROM, role_list, opt_granted_by, opt_drop_behavior),
	sequence(REVOKE, ColId, OPTION, FOR, privilege_list, FROM, role_list, opt_granted_by, opt_drop_behavior),
));

// gram.y line 8200
export const grant_role_opt_list = rule(() => choice(sequence(grant_role_opt_list, ',', grant_role_opt), grant_role_opt));

// gram.y line 8205
export const grant_role_opt = rule(() => sequence(ColLabel, grant_role_opt_value));

// gram.y line 8212
export const grant_role_opt_value = rule(() => choice(OPTION, TRUE, FALSE));

// gram.y line 8218
export const opt_granted_by = rule(() => optional(sequence(GRANTED, BY, RoleSpec)));

/*****************************************************************************
 *
 * ALTER DEFAULT PRIVILEGES statement
 *
 *****************************************************************************/

// gram.y line 8228
export const AlterDefaultPrivilegesStmt = rule(() => sequence(ALTER, DEFAULT, PRIVILEGES, DefACLOptionList, DefACLAction));

// gram.y line 8239
export const DefACLOptionList = rule(() => optional(sequence(DefACLOptionList, DefACLOption)));

// gram.y line 8244
export const DefACLOption = rule(() => choice(
	sequence(IN, SCHEMA, name_list),
	sequence(FOR, ROLE, role_list),
	sequence(FOR, USER, role_list),
));

/*
 * This should match GRANT/REVOKE, except that individual target objects
 * are not mentioned and we only allow a subset of object types.
 */
// gram.y line 8263
export const DefACLAction = rule(() => choice(
	sequence(GRANT, privileges, ON, defacl_privilege_target, TO, grantee_list, opt_grant_grant_option),
	sequence(REVOKE, privileges, ON, defacl_privilege_target, FROM, grantee_list, opt_drop_behavior),
	sequence(REVOKE, GRANT, OPTION, FOR, privileges, ON, defacl_privilege_target, FROM, grantee_list, opt_drop_behavior),
));

// gram.y line 8310
export const defacl_privilege_target = rule(() => choice(
	TABLES,
	FUNCTIONS,
	ROUTINES,
	SEQUENCES,
	TYPES,
	SCHEMAS,
	sequence(LARGE, OBJECTS),
));

/*****************************************************************************
 *
 *		QUERY: CREATE INDEX
 *
 * Note: we cannot put TABLESPACE clause after WHERE clause unless we are
 * willing to make TABLESPACE a fully reserved word.
 *****************************************************************************/

// gram.y line 8329
export const IndexStmt = rule(() => choice(
	sequence(CREATE, opt_unique, INDEX, opt_concurrently, opt_single_name, ON, relation_expr, access_method_clause, '(', index_params, ')', opt_include, opt_unique_null_treatment, opt_reloptions, OptTableSpace, where_clause),
	sequence(CREATE, opt_unique, INDEX, opt_concurrently, IF, NOT, EXISTS, name, ON, relation_expr, access_method_clause, '(', index_params, ')', opt_include, opt_unique_null_treatment, opt_reloptions, OptTableSpace, where_clause),
));

// gram.y line 8395
export const opt_unique = rule(() => optional(UNIQUE));

// gram.y line 8400
export const access_method_clause = rule(() => optional(sequence(USING, name)));

// gram.y line 8405
export const index_params = rule(() => list(index_elem, { separator: ',' }));

// gram.y line 8410
export const index_elem_options = rule(() => choice(
	sequence(opt_collate, opt_qualified_name, opt_asc_desc, opt_nulls_order),
	sequence(opt_collate, any_name, reloptions, opt_asc_desc, opt_nulls_order),
));

/*
 * Index attributes can be either simple column references, or arbitrary
 * expressions in parens.  For backwards-compatibility reasons, we allow
 * an expression that's just a function call to be written without parens.
 */
// gram.y line 8444
export const index_elem = rule(() => choice(
	sequence(ColId, index_elem_options),
	sequence(func_expr_windowless, index_elem_options),
	sequence('(', a_expr, ')', index_elem_options),
));

// gram.y line 8464
export const opt_include = rule(() => optional(sequence(INCLUDE, '(', index_including_params, ')')));

// gram.y line 8468
export const index_including_params = rule(() => list(index_elem, { separator: ',' }));

// gram.y line 8472
export const opt_collate = rule(() => optional(sequence(COLLATE, any_name)));

// gram.y line 8477
export const opt_asc_desc = rule(() => optional(choice(ASC, DESC)));

// gram.y line 8482
export const opt_nulls_order = rule(() => optional(choice(sequence(NULLS_LA, FIRST), sequence(NULLS_LA, LAST))));

/*****************************************************************************
 *
 *		QUERY:
 *				create [or replace] function <fname>
 *						[(<type-1> { , <type-n>})]
 *						returns <type-r>
 *						as <filename or code in language as appropriate>
 *						language <lang> [with parameters]
 *
 *****************************************************************************/

// gram.y line 8499
export const CreateFunctionStmt = rule(() => choice(
	sequence(CREATE, opt_or_replace, FUNCTION, func_name, func_args_with_defaults, RETURNS, func_return, opt_createfunc_opt_list, opt_routine_body),
	sequence(CREATE, opt_or_replace, FUNCTION, func_name, func_args_with_defaults, RETURNS, TABLE, '(', table_func_column_list, ')', opt_createfunc_opt_list, opt_routine_body),
	sequence(CREATE, opt_or_replace, FUNCTION, func_name, func_args_with_defaults, opt_createfunc_opt_list, opt_routine_body),
	sequence(CREATE, opt_or_replace, PROCEDURE, func_name, func_args_with_defaults, opt_createfunc_opt_list, opt_routine_body),
));

// gram.y line 8559
export const opt_or_replace = rule(() => optional(sequence(OR, REPLACE)));

// gram.y line 8564
export const func_args = rule(() => choice(sequence('(', func_args_list, ')'), sequence('(', ')')));

// gram.y line 8568
export const func_args_list = rule(() => list(func_arg, { separator: ',' }));

// gram.y line 8573
export const function_with_argtypes_list = rule(() => list(function_with_argtypes, { separator: ',' }));

// gram.y line 8579
export const function_with_argtypes = rule(() => choice(
	sequence(func_name, func_args),
	/*
	 * Because of reduce/reduce conflicts, we can't use func_name
	 * below, but we can write it out the long way, which actually
	 * allows more cases.
	 */
	type_func_name_keyword,
	ColId,
	sequence(ColId, indirection),
));

/*
 * func_args_with_defaults is separate because we only want to accept
 * defaults in CREATE FUNCTION, not in ALTER etc.
 */
// gram.y line 8625
export const func_args_with_defaults = rule(() => choice(
	sequence('(', func_args_with_defaults_list, ')'),
	sequence('(', ')'),
));

// gram.y line 8630
export const func_args_with_defaults_list = rule(() => list(func_arg_with_default, { separator: ',' }));

/*
 * The style with arg_class first is SQL99 standard, but Oracle puts
 * param_name first; accept both since it's likely people will try both
 * anyway.  Don't bother trying to save productions by letting arg_class
 * have an empty alternative ... you'll get shift/reduce conflicts.
 *
 * We can catch over-specified arguments here if we want to,
 * but for now better to silently swallow typmod, etc.
 * - thomas 2000-03-22
 */
// gram.y line 8646
export const func_arg = rule(() => choice(
	sequence(arg_class, param_name, func_type),
	sequence(param_name, arg_class, func_type),
	sequence(param_name, func_type),
	sequence(arg_class, func_type),
	func_type,
));

/* INOUT is SQL99 standard, IN OUT is for Oracle compatibility */
// gram.y line 8705
export const arg_class = rule(() => choice(IN, OUT, INOUT, sequence(IN, OUT), VARIADIC));

/*
 * Ideally param_name should be ColId, but that causes too many conflicts.
 */
// gram.y line 8715
export const param_name = rule(() => type_function_name);

// gram.y line 8718
export const func_return = rule(() => func_type);

/*
 * We would like to make the %TYPE productions here be ColId attrs etc,
 * but that causes reduce/reduce conflicts.  type_function_name
 * is next best choice.
 */
// gram.y line 8734
export const func_type = rule(() => choice(
	Typename,
	sequence(type_function_name, attrs, '%', TYPE),
	sequence(SETOF, type_function_name, attrs, '%', TYPE),
));

// gram.y line 8750
export const func_arg_with_default = rule(() => choice(
	func_arg,
	sequence(func_arg, DEFAULT, a_expr),
	sequence(func_arg, '=', a_expr),
));

/* Aggregate args can be most things that function args can be */
// gram.y line 8768
export const aggr_arg = rule(() => func_arg);

/*
 * The SQL standard offers no guidance on how to declare aggregate argument
 * lists, since it doesn't have CREATE AGGREGATE etc.  We accept these cases:
 *
 * (*)									- normal agg with no args
 * (aggr_arg,...)						- normal agg with args
 * (ORDER BY aggr_arg,...)				- ordered-set agg with no direct args
 * (aggr_arg,... ORDER BY aggr_arg,...)	- ordered-set agg with direct args
 *
 * The zero-argument case is spelled with '*' for consistency with COUNT(*).
 *
 * An additional restriction is that if the direct-args list ends in a
 * VARIADIC item, the ordered-args list must contain exactly one item that
 * is also VARIADIC with the same type.  This allows us to collapse the two
 * VARIADIC items into one, which is necessary to represent the aggregate in
 * pg_proc.  We check this at the grammar stage so that we can return a list
 * in which the second VARIADIC item is already discarded, avoiding extra work
 * in cases such as DROP AGGREGATE.
 *
 * The return value of this production is a two-element list, in which the
 * first item is a sublist of FunctionParameter nodes (with any duplicate
 * VARIADIC item already dropped, as per above) and the second is an Integer
 * node, containing -1 if there was no ORDER BY and otherwise the number
 * of argument declarations before the ORDER BY.  (If this number is equal
 * to the first sublist's length, then we dropped a duplicate VARIADIC item.)
 * This representation is passed as-is to CREATE AGGREGATE; for operations
 * on existing aggregates, we can just apply extractArgTypes to the first
 * sublist.
 */
// gram.y line 8810
export const aggr_args = rule(() => choice(
	sequence('(', '*', ')'),
	sequence('(', aggr_args_list, ')'),
	sequence('(', ORDER, BY, aggr_args_list, ')'),
	sequence('(', aggr_args_list, ORDER, BY, aggr_args_list, ')'),
));

// gram.y line 8829
export const aggr_args_list = rule(() => list(aggr_arg, { separator: ',' }));

// gram.y line 8834
export const aggregate_with_argtypes = rule(() => sequence(func_name, aggr_args));

// gram.y line 8846
export const aggregate_with_argtypes_list = rule(() => list(aggregate_with_argtypes, { separator: ',' }));

// gram.y line 8852
export const opt_createfunc_opt_list = rule(() => optional(createfunc_opt_list));

/* Must be at least one to prevent conflict */
// gram.y line 8857
export const createfunc_opt_list = rule(() => list(createfunc_opt_item));

/*
 * Options common to both CREATE FUNCTION and ALTER FUNCTION
 */
// gram.y line 8866
export const common_func_opt_item = rule(() => choice(
	sequence(CALLED, ON, NULL, INPUT),
	sequence(RETURNS, NULL, ON, NULL, INPUT),
	STRICT,
	IMMUTABLE,
	STABLE,
	VOLATILE,
	sequence(EXTERNAL, SECURITY, DEFINER),
	sequence(EXTERNAL, SECURITY, INVOKER),
	sequence(SECURITY, DEFINER),
	sequence(SECURITY, INVOKER),
	LEAKPROOF,
	sequence(NOT, LEAKPROOF),
	sequence(COST, NumericOnly),
	sequence(ROWS, NumericOnly),
	sequence(SUPPORT, any_name),
	FunctionSetResetClause,
	sequence(PARALLEL, ColId),
));

// gram.y line 8938
export const createfunc_opt_item = rule(() => choice(
	sequence(AS, func_as),
	sequence(LANGUAGE, NonReservedWord_or_Sconst),
	sequence(TRANSFORM, transform_type_list),
	WINDOW,
	common_func_opt_item,
));

// gram.y line 8961
export const func_as = rule(() => choice(Sconst, sequence(Sconst, ',', Sconst)));

// gram.y line 8968
export const ReturnStmt = rule(() => sequence(RETURN, a_expr));

// gram.y line 8977
export const opt_routine_body = rule(() => optional(choice(
	ReturnStmt,
	sequence(BEGIN, ATOMIC, routine_body_stmt_list, END),
)));

// gram.y line 8998
export const routine_body_stmt_list = rule(() => optional(sequence(routine_body_stmt_list, routine_body_stmt, ';')));

// gram.y line 9013
export const routine_body_stmt = rule(() => choice(stmt, ReturnStmt));

// gram.y line 9018
export const transform_type_list = rule(() => choice(
	sequence(FOR, TYPE, Typename),
	sequence(transform_type_list, ',', FOR, TYPE, Typename),
));

// gram.y line 9023
export const opt_definition = rule(() => optional(sequence(WITH, definition)));

// gram.y line 9028
export const table_func_column = rule(() => sequence(param_name, func_type));

// gram.y line 9041
export const table_func_column_list = rule(() => list(table_func_column, { separator: ',' }));

/*****************************************************************************
 * ALTER FUNCTION / ALTER PROCEDURE / ALTER ROUTINE
 *
 * RENAME and OWNER subcommands are already provided by the generic
 * ALTER infrastructure, here we just specify alterations that can
 * only be applied to functions.
 *
 *****************************************************************************/
// gram.y line 9060
export const AlterFunctionStmt = rule(() => choice(
	sequence(ALTER, FUNCTION, function_with_argtypes, alterfunc_opt_list, opt_restrict),
	sequence(ALTER, PROCEDURE, function_with_argtypes, alterfunc_opt_list, opt_restrict),
	sequence(ALTER, ROUTINE, function_with_argtypes, alterfunc_opt_list, opt_restrict),
));

/* At least one option must be specified */
// gram.y line 9090
export const alterfunc_opt_list = rule(() => list(common_func_opt_item));

/* Ignored, merely for SQL compliance */
// gram.y line 9097
export const opt_restrict = rule(() => optional(RESTRICT));

/*****************************************************************************
 *
 *		QUERY:
 *
 *		DROP FUNCTION funcname (arg1, arg2, ...) [ RESTRICT | CASCADE ]
 *		DROP PROCEDURE procname (arg1, arg2, ...) [ RESTRICT | CASCADE ]
 *		DROP ROUTINE routname (arg1, arg2, ...) [ RESTRICT | CASCADE ]
 *		DROP AGGREGATE aggname (arg1, ...) [ RESTRICT | CASCADE ]
 *		DROP OPERATOR opname (leftoperand_typ, rightoperand_typ) [ RESTRICT | CASCADE ]
 *
 *****************************************************************************/

// gram.y line 9115
export const RemoveFuncStmt = rule(() => choice(
	sequence(DROP, FUNCTION, function_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, FUNCTION, IF, EXISTS, function_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, PROCEDURE, function_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, PROCEDURE, IF, EXISTS, function_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, ROUTINE, function_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, ROUTINE, IF, EXISTS, function_with_argtypes_list, opt_drop_behavior),
));

// gram.y line 9184
export const RemoveAggrStmt = rule(() => choice(
	sequence(DROP, AGGREGATE, aggregate_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, AGGREGATE, IF, EXISTS, aggregate_with_argtypes_list, opt_drop_behavior),
));

// gram.y line 9209
export const RemoveOperStmt = rule(() => choice(
	sequence(DROP, OPERATOR, operator_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, OPERATOR, IF, EXISTS, operator_with_argtypes_list, opt_drop_behavior),
));

// gram.y line 9234
export const oper_argtypes = rule(() => choice(
	sequence('(', Typename, ')'),
	sequence('(', Typename, ',', Typename, ')'),
	sequence('(', NONE, ',', Typename, ')'), /* left unary */
	sequence('(', Typename, ',', NONE, ')'), /* right unary */
));

// gram.y line 9251
export const any_operator = rule(() => choice(all_Op, sequence(ColId, '.', any_operator)));

// gram.y line 9258
export const operator_with_argtypes_list = rule(() => list(operator_with_argtypes, { separator: ',' }));

// gram.y line 9264
export const operator_with_argtypes = rule(() => sequence(any_operator, oper_argtypes));

/*****************************************************************************
 *
 *		DO <anonymous code block> [ LANGUAGE language ]
 *
 * We use a DefElem list for future extensibility, and to allow flexibility
 * in the clause order.
 *
 *****************************************************************************/

// gram.y line 9284
export const DoStmt = rule(() => sequence(DO, dostmt_opt_list));

// gram.y line 9293
export const dostmt_opt_list = rule(() => list(dostmt_opt_item));

// gram.y line 9298
export const dostmt_opt_item = rule(() => choice(Sconst, sequence(LANGUAGE, NonReservedWord_or_Sconst)));

/*****************************************************************************
 *
 *		CREATE CAST / DROP CAST
 *
 *****************************************************************************/

// gram.y line 9315
export const CreateCastStmt = rule(() => choice(
	sequence(CREATE, CAST, '(', Typename, AS, Typename, ')', WITH, FUNCTION, function_with_argtypes, cast_context),
	sequence(CREATE, CAST, '(', Typename, AS, Typename, ')', WITHOUT, FUNCTION, cast_context),
	sequence(CREATE, CAST, '(', Typename, AS, Typename, ')', WITH, INOUT, cast_context),
));

// gram.y line 9353
export const cast_context = rule(() => optional(choice(sequence(AS, IMPLICIT), sequence(AS, ASSIGNMENT))));

// gram.y line 9359
export const DropCastStmt = rule(() => sequence(DROP, CAST, opt_if_exists, '(', Typename, AS, Typename, ')', opt_drop_behavior));

// gram.y line 9372
export const opt_if_exists = rule(() => optional(sequence(IF, EXISTS)));

/*****************************************************************************
 *
 *		CREATE TRANSFORM / DROP TRANSFORM
 *
 *****************************************************************************/

// gram.y line 9383
export const CreateTransformStmt = rule(() => sequence(CREATE, opt_or_replace, TRANSFORM, FOR, Typename, LANGUAGE, name, '(', transform_element_list, ')'));

// gram.y line 9396
export const transform_element_list = rule(() => choice(
	sequence(FROM, SQL, WITH, FUNCTION, function_with_argtypes, ',', TO, SQL, WITH, FUNCTION, function_with_argtypes),
	sequence(TO, SQL, WITH, FUNCTION, function_with_argtypes, ',', FROM, SQL, WITH, FUNCTION, function_with_argtypes),
	sequence(FROM, SQL, WITH, FUNCTION, function_with_argtypes),
	sequence(TO, SQL, WITH, FUNCTION, function_with_argtypes),
));

// gram.y line 9415
export const DropTransformStmt = rule(() => sequence(DROP, TRANSFORM, opt_if_exists, FOR, Typename, LANGUAGE, name, opt_drop_behavior));

/*****************************************************************************
 *
 *		QUERY:
 *
 *		REINDEX [ (options) ] {INDEX | TABLE | SCHEMA} [CONCURRENTLY] <name>
 *		REINDEX [ (options) ] {DATABASE | SYSTEM} [CONCURRENTLY] [<name>]
 *****************************************************************************/

// gram.y line 9436
export const ReindexStmt = rule(() => choice(
	sequence(REINDEX, opt_utility_option_list, reindex_target_relation, opt_concurrently, qualified_name),
	sequence(REINDEX, opt_utility_option_list, SCHEMA, opt_concurrently, name),
	sequence(REINDEX, opt_utility_option_list, reindex_target_all, opt_concurrently, opt_single_name),
));

// gram.y line 9477
export const reindex_target_relation = rule(() => choice(INDEX, TABLE));

// gram.y line 9481
export const reindex_target_all = rule(() => choice(SYSTEM, DATABASE));

/*****************************************************************************
 *
 * ALTER TABLESPACE
 *
 *****************************************************************************/

// gram.y line 9492
export const AlterTblSpcStmt = rule(() => choice(
	sequence(ALTER, TABLESPACE, name, SET, reloptions),
	sequence(ALTER, TABLESPACE, name, RESET, reloptions),
));

/*****************************************************************************
 *
 * ALTER THING name RENAME TO newname
 *
 *****************************************************************************/

// gram.y line 9521
export const RenameStmt = rule(() => choice(
	sequence(ALTER, AGGREGATE, aggregate_with_argtypes, RENAME, TO, name),
	sequence(ALTER, COLLATION, any_name, RENAME, TO, name),
	sequence(ALTER, CONVERSION, any_name, RENAME, TO, name),
	sequence(ALTER, DATABASE, name, RENAME, TO, name),
	sequence(ALTER, DOMAIN, any_name, RENAME, TO, name),
	sequence(ALTER, DOMAIN, any_name, RENAME, CONSTRAINT, name, TO, name),
	sequence(ALTER, FOREIGN, DATA, WRAPPER, name, RENAME, TO, name),
	sequence(ALTER, FUNCTION, function_with_argtypes, RENAME, TO, name),
	sequence(ALTER, GROUP, RoleId, RENAME, TO, RoleId),
	sequence(ALTER, opt_procedural, LANGUAGE, name, RENAME, TO, name),
	sequence(ALTER, OPERATOR, CLASS, any_name, USING, name, RENAME, TO, name),
	sequence(ALTER, OPERATOR, FAMILY, any_name, USING, name, RENAME, TO, name),
	sequence(ALTER, POLICY, name, ON, qualified_name, RENAME, TO, name),
	sequence(ALTER, POLICY, IF, EXISTS, name, ON, qualified_name, RENAME, TO, name),
	sequence(ALTER, PROCEDURE, function_with_argtypes, RENAME, TO, name),
	sequence(ALTER, PUBLICATION, name, RENAME, TO, name),
	sequence(ALTER, ROUTINE, function_with_argtypes, RENAME, TO, name),
	sequence(ALTER, SCHEMA, name, RENAME, TO, name),
	sequence(ALTER, SERVER, name, RENAME, TO, name),
	sequence(ALTER, SUBSCRIPTION, name, RENAME, TO, name),
	sequence(ALTER, TABLE, relation_expr, RENAME, TO, name),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, RENAME, TO, name),
	sequence(ALTER, SEQUENCE, qualified_name, RENAME, TO, name),
	sequence(ALTER, SEQUENCE, IF, EXISTS, qualified_name, RENAME, TO, name),
	sequence(ALTER, VIEW, qualified_name, RENAME, TO, name),
	sequence(ALTER, VIEW, IF, EXISTS, qualified_name, RENAME, TO, name),
	sequence(ALTER, MATERIALIZED, VIEW, qualified_name, RENAME, TO, name),
	sequence(ALTER, MATERIALIZED, VIEW, IF, EXISTS, qualified_name, RENAME, TO, name),
	sequence(ALTER, INDEX, qualified_name, RENAME, TO, name),
	sequence(ALTER, INDEX, IF, EXISTS, qualified_name, RENAME, TO, name),
	sequence(ALTER, FOREIGN, TABLE, relation_expr, RENAME, TO, name),
	sequence(ALTER, FOREIGN, TABLE, IF, EXISTS, relation_expr, RENAME, TO, name),
	sequence(ALTER, TABLE, relation_expr, RENAME, opt_column, name, TO, name),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, RENAME, opt_column, name, TO, name),
	sequence(ALTER, VIEW, qualified_name, RENAME, opt_column, name, TO, name),
	sequence(ALTER, VIEW, IF, EXISTS, qualified_name, RENAME, opt_column, name, TO, name),
	sequence(ALTER, MATERIALIZED, VIEW, qualified_name, RENAME, opt_column, name, TO, name),
	sequence(ALTER, MATERIALIZED, VIEW, IF, EXISTS, qualified_name, RENAME, opt_column, name, TO, name),
	sequence(ALTER, TABLE, relation_expr, RENAME, CONSTRAINT, name, TO, name),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, RENAME, CONSTRAINT, name, TO, name),
	sequence(ALTER, FOREIGN, TABLE, relation_expr, RENAME, opt_column, name, TO, name),
	sequence(ALTER, FOREIGN, TABLE, IF, EXISTS, relation_expr, RENAME, opt_column, name, TO, name),
	sequence(ALTER, RULE, name, ON, qualified_name, RENAME, TO, name),
	sequence(ALTER, TRIGGER, name, ON, qualified_name, RENAME, TO, name),
	sequence(ALTER, EVENT, TRIGGER, name, RENAME, TO, name),
	sequence(ALTER, ROLE, RoleId, RENAME, TO, RoleId),
	sequence(ALTER, USER, RoleId, RENAME, TO, RoleId),
	sequence(ALTER, TABLESPACE, name, RENAME, TO, name),
	sequence(ALTER, STATISTICS, any_name, RENAME, TO, name),
	sequence(ALTER, TEXT, SEARCH, PARSER, any_name, RENAME, TO, name),
	sequence(ALTER, TEXT, SEARCH, DICTIONARY, any_name, RENAME, TO, name),
	sequence(ALTER, TEXT, SEARCH, TEMPLATE, any_name, RENAME, TO, name),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, RENAME, TO, name),
	sequence(ALTER, TYPE, any_name, RENAME, TO, name),
	sequence(ALTER, TYPE, any_name, RENAME, ATTRIBUTE, name, TO, name, opt_drop_behavior),
));

// gram.y line 10109
export const opt_column = rule(() => optional(COLUMN));

// gram.y line 10113
export const opt_set_data = rule(() => optional(sequence(SET, DATA)));

/*****************************************************************************
 *
 * ALTER THING name DEPENDS ON EXTENSION name
 *
 *****************************************************************************/

// gram.y line 10123
export const AlterObjectDependsStmt = rule(() => choice(
	sequence(ALTER, FUNCTION, function_with_argtypes, opt_no, DEPENDS, ON, EXTENSION, name),
	sequence(ALTER, PROCEDURE, function_with_argtypes, opt_no, DEPENDS, ON, EXTENSION, name),
	sequence(ALTER, ROUTINE, function_with_argtypes, opt_no, DEPENDS, ON, EXTENSION, name),
	sequence(ALTER, TRIGGER, name, ON, qualified_name, opt_no, DEPENDS, ON, EXTENSION, name),
	sequence(ALTER, MATERIALIZED, VIEW, qualified_name, opt_no, DEPENDS, ON, EXTENSION, name),
	sequence(ALTER, INDEX, qualified_name, opt_no, DEPENDS, ON, EXTENSION, name),
));

// gram.y line 10187
export const opt_no = rule(() => optional(NO));

/*****************************************************************************
 *
 * ALTER THING name SET SCHEMA name
 *
 *****************************************************************************/

// gram.y line 10197
export const AlterObjectSchemaStmt = rule(() => choice(
	sequence(ALTER, AGGREGATE, aggregate_with_argtypes, SET, SCHEMA, name),
	sequence(ALTER, COLLATION, any_name, SET, SCHEMA, name),
	sequence(ALTER, CONVERSION, any_name, SET, SCHEMA, name),
	sequence(ALTER, DOMAIN, any_name, SET, SCHEMA, name),
	sequence(ALTER, EXTENSION, name, SET, SCHEMA, name),
	sequence(ALTER, FUNCTION, function_with_argtypes, SET, SCHEMA, name),
	sequence(ALTER, OPERATOR, operator_with_argtypes, SET, SCHEMA, name),
	sequence(ALTER, OPERATOR, CLASS, any_name, USING, name, SET, SCHEMA, name),
	sequence(ALTER, OPERATOR, FAMILY, any_name, USING, name, SET, SCHEMA, name),
	sequence(ALTER, PROCEDURE, function_with_argtypes, SET, SCHEMA, name),
	sequence(ALTER, ROUTINE, function_with_argtypes, SET, SCHEMA, name),
	sequence(ALTER, TABLE, relation_expr, SET, SCHEMA, name),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, SET, SCHEMA, name),
	sequence(ALTER, STATISTICS, any_name, SET, SCHEMA, name),
	sequence(ALTER, TEXT, SEARCH, PARSER, any_name, SET, SCHEMA, name),
	sequence(ALTER, TEXT, SEARCH, DICTIONARY, any_name, SET, SCHEMA, name),
	sequence(ALTER, TEXT, SEARCH, TEMPLATE, any_name, SET, SCHEMA, name),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, SET, SCHEMA, name),
	sequence(ALTER, SEQUENCE, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, SEQUENCE, IF, EXISTS, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, VIEW, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, VIEW, IF, EXISTS, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, MATERIALIZED, VIEW, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, MATERIALIZED, VIEW, IF, EXISTS, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, FOREIGN, TABLE, relation_expr, SET, SCHEMA, name),
	sequence(ALTER, FOREIGN, TABLE, IF, EXISTS, relation_expr, SET, SCHEMA, name),
	sequence(ALTER, TYPE, any_name, SET, SCHEMA, name),
));

/*****************************************************************************
 *
 * ALTER OPERATOR name SET define
 *
 *****************************************************************************/

// gram.y line 10476
export const AlterOperatorStmt = rule(() => sequence(ALTER, OPERATOR, operator_with_argtypes, SET, '(', operator_def_list, ')'));

// gram.y line 10487
export const operator_def_list = rule(() => list(operator_def_elem, { separator: ',' }));

// gram.y line 10491
export const operator_def_elem = rule(() => choice(
	sequence(ColLabel, '=', NONE),
	sequence(ColLabel, '=', operator_def_arg),
	ColLabel,
));

/* must be similar enough to def_arg to avoid reduce/reduce conflicts */
// gram.y line 10500
export const operator_def_arg = rule(() => choice(func_type, reserved_keyword, qual_all_Op, NumericOnly, Sconst));

/*****************************************************************************
 *
 * ALTER TYPE name SET define
 *
 * We repurpose ALTER OPERATOR's version of "definition" here
 *
 *****************************************************************************/

// gram.y line 10516
export const AlterTypeStmt = rule(() => sequence(ALTER, TYPE, any_name, SET, '(', operator_def_list, ')'));

/*****************************************************************************
 *
 * ALTER THING name OWNER TO newname
 *
 *****************************************************************************/

// gram.y line 10533
export const AlterOwnerStmt = rule(() => choice(
	sequence(ALTER, AGGREGATE, aggregate_with_argtypes, OWNER, TO, RoleSpec),
	sequence(ALTER, COLLATION, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, CONVERSION, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, DATABASE, name, OWNER, TO, RoleSpec),
	sequence(ALTER, DOMAIN, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, FUNCTION, function_with_argtypes, OWNER, TO, RoleSpec),
	sequence(ALTER, opt_procedural, LANGUAGE, name, OWNER, TO, RoleSpec),
	sequence(ALTER, LARGE, OBJECT, NumericOnly, OWNER, TO, RoleSpec),
	sequence(ALTER, OPERATOR, operator_with_argtypes, OWNER, TO, RoleSpec),
	sequence(ALTER, OPERATOR, CLASS, any_name, USING, name, OWNER, TO, RoleSpec),
	sequence(ALTER, OPERATOR, FAMILY, any_name, USING, name, OWNER, TO, RoleSpec),
	sequence(ALTER, PROCEDURE, function_with_argtypes, OWNER, TO, RoleSpec),
	sequence(ALTER, ROUTINE, function_with_argtypes, OWNER, TO, RoleSpec),
	sequence(ALTER, SCHEMA, name, OWNER, TO, RoleSpec),
	sequence(ALTER, TYPE, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, TABLESPACE, name, OWNER, TO, RoleSpec),
	sequence(ALTER, STATISTICS, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, TEXT, SEARCH, DICTIONARY, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, FOREIGN, DATA, WRAPPER, name, OWNER, TO, RoleSpec),
	sequence(ALTER, SERVER, name, OWNER, TO, RoleSpec),
	sequence(ALTER, EVENT, TRIGGER, name, OWNER, TO, RoleSpec),
	sequence(ALTER, PUBLICATION, name, OWNER, TO, RoleSpec),
	sequence(ALTER, SUBSCRIPTION, name, OWNER, TO, RoleSpec),
));

/*****************************************************************************
 *
 * CREATE PUBLICATION name [WITH options]
 *
 * CREATE PUBLICATION FOR ALL pub_all_obj_type [, ...] [WITH options]
 *
 * pub_all_obj_type is one of:
 *
 *		TABLES [EXCEPT (TABLE table [, ...] )]
 *		SEQUENCES
 *
 * CREATE PUBLICATION FOR pub_obj [, ...] [WITH options]
 *
 * pub_obj is one of:
 *
 *		TABLE table [, ...]
 *		TABLES IN SCHEMA schema [, ...]
 *
 *****************************************************************************/

// gram.y line 10772
export const CreatePublicationStmt = rule(() => choice(
	sequence(CREATE, PUBLICATION, name, opt_definition),
	sequence(CREATE, PUBLICATION, name, FOR, pub_all_obj_type_list, opt_definition),
	sequence(CREATE, PUBLICATION, name, FOR, pub_obj_list, opt_definition),
));

/*
 * FOR TABLE and FOR TABLES IN SCHEMA specifications
 *
 * This rule parses publication objects with and without keyword prefixes.
 *
 * The actual type of the object without keyword prefix depends on the previous
 * one with keyword prefix. It will be preprocessed in preprocess_pubobj_list().
 *
 * For the object without keyword prefix, we cannot just use relation_expr here,
 * because some extended expressions in relation_expr cannot be used as a
 * schemaname and we cannot differentiate it. So, we extract the rules from
 * relation_expr here.
 */
// gram.y line 10818
export const PublicationObjSpec = rule(() => choice(
	sequence(TABLE, relation_expr, opt_column_list, OptWhereClause),
	sequence(TABLES, IN, SCHEMA, ColId),
	sequence(TABLES, IN, SCHEMA, CURRENT_SCHEMA),
	sequence(ColId, opt_column_list, OptWhereClause),
	sequence(ColId, indirection, opt_column_list, OptWhereClause),
	/* grammar like tablename * , ONLY tablename, ONLY ( tablename ) */
	sequence(extended_relation_expr, opt_column_list, OptWhereClause),
	CURRENT_SCHEMA,
));

// gram.y line 10896
export const pub_obj_list = rule(() => list(PublicationObjSpec, { separator: ',' }));

// gram.y line 10902
export const opt_pub_except_clause = rule(() => optional(sequence(EXCEPT, '(', TABLE, pub_except_obj_list, ')')));

// gram.y line 10907
export const PublicationAllObjSpec = rule(() => choice(
	sequence(ALL, TABLES, opt_pub_except_clause),
	sequence(ALL, SEQUENCES),
));

// gram.y line 10923
export const pub_all_obj_type_list = rule(() => list(PublicationAllObjSpec, { separator: ',' }));

// gram.y line 10929
export const PublicationExceptObjSpec = rule(() => relation_expr);

// gram.y line 10941
export const pub_except_obj_list = rule(() => choice(
	PublicationExceptObjSpec,
	sequence(pub_except_obj_list, ',', opt_table, PublicationExceptObjSpec),
));

/*****************************************************************************
 *
 * ALTER PUBLICATION name SET ( options )
 *
 * ALTER PUBLICATION name ADD pub_obj [, ...]
 *
 * ALTER PUBLICATION name DROP pub_obj [, ...]
 *
 * ALTER PUBLICATION name SET pub_obj [, ...]
 *
 * ALTER PUBLICATION name SET pub_all_obj_type [, ...]
 *
 * pub_obj is one of:
 *
 *		TABLE table_name [, ...]
 *		TABLES IN SCHEMA schema_name [, ...]
 *
 * pub_all_obj_type is one of:
 *
 *		ALL TABLES [ EXCEPT ( TABLE table_name [, ...] ) ]
 *		ALL SEQUENCES
 *
 *****************************************************************************/

// gram.y line 10971
export const AlterPublicationStmt = rule(() => choice(
	sequence(ALTER, PUBLICATION, name, SET, definition),
	sequence(ALTER, PUBLICATION, name, ADD, pub_obj_list),
	sequence(ALTER, PUBLICATION, name, SET, pub_obj_list),
	sequence(ALTER, PUBLICATION, name, SET, pub_all_obj_type_list),
	sequence(ALTER, PUBLICATION, name, DROP, pub_obj_list),
));

/*****************************************************************************
 *
 * CREATE SUBSCRIPTION name ...
 *
 *****************************************************************************/

// gram.y line 11034
export const CreateSubscriptionStmt = rule(() => choice(
	sequence(CREATE, SUBSCRIPTION, name, CONNECTION, Sconst, PUBLICATION, name_list, opt_definition),
	sequence(CREATE, SUBSCRIPTION, name, SERVER, name, PUBLICATION, name_list, opt_definition),
));

/*****************************************************************************
 *
 * ALTER SUBSCRIPTION name ...
 *
 *****************************************************************************/

// gram.y line 11063
export const AlterSubscriptionStmt = rule(() => choice(
	sequence(ALTER, SUBSCRIPTION, name, SET, definition),
	sequence(ALTER, SUBSCRIPTION, name, CONNECTION, Sconst),
	sequence(ALTER, SUBSCRIPTION, name, SERVER, name),
	sequence(ALTER, SUBSCRIPTION, name, REFRESH, PUBLICATION, opt_definition),
	sequence(ALTER, SUBSCRIPTION, name, REFRESH, SEQUENCES),
	sequence(ALTER, SUBSCRIPTION, name, ADD, PUBLICATION, name_list, opt_definition),
	sequence(ALTER, SUBSCRIPTION, name, DROP, PUBLICATION, name_list, opt_definition),
	sequence(ALTER, SUBSCRIPTION, name, SET, PUBLICATION, name_list, opt_definition),
	sequence(ALTER, SUBSCRIPTION, name, ENABLE),
	sequence(ALTER, SUBSCRIPTION, name, DISABLE),
	sequence(ALTER, SUBSCRIPTION, name, SKIP, definition),
));

/*****************************************************************************
 *
 * DROP SUBSCRIPTION [ IF EXISTS ] name
 *
 *****************************************************************************/

// gram.y line 11186
export const DropSubscriptionStmt = rule(() => choice(
	sequence(DROP, SUBSCRIPTION, name, opt_drop_behavior),
	sequence(DROP, SUBSCRIPTION, IF, EXISTS, name, opt_drop_behavior),
));

/*****************************************************************************
 *
 *		QUERY:	Define Rewrite Rule
 *
 *****************************************************************************/

// gram.y line 11212
export const RuleStmt = rule(() => sequence(CREATE, opt_or_replace, RULE, name, AS, ON, event, TO, qualified_name, where_clause, DO, opt_instead, RuleActionList));

// gram.y line 11229
export const RuleActionList = rule(() => choice(NOTHING, RuleActionStmt, sequence('(', RuleActionMulti, ')')));

/* the thrashing around here is to discard "empty" statements... */
// gram.y line 11236
export const RuleActionMulti = rule(() => choice(
	sequence(RuleActionMulti, ';', RuleActionStmtOrEmpty),
	RuleActionStmtOrEmpty,
));

// gram.y line 11251
export const RuleActionStmt = rule(() => choice(SelectStmt, InsertStmt, UpdateStmt, DeleteStmt, NotifyStmt));

// gram.y line 11259
export const RuleActionStmtOrEmpty = rule(() => optional(RuleActionStmt));

// gram.y line 11264
export const event = rule(() => choice(SELECT, UPDATE, DELETE, INSERT));

// gram.y line 11270
export const opt_instead = rule(() => optional(choice(INSTEAD, ALSO)));

/*****************************************************************************
 *
 *		QUERY:
 *				NOTIFY <identifier> can appear both in rule bodies and
 *				as a query-level command
 *
 *****************************************************************************/

// gram.y line 11285
export const NotifyStmt = rule(() => sequence(NOTIFY, ColId, notify_payload));

// gram.y line 11295
export const notify_payload = rule(() => optional(sequence(',', Sconst)));

// gram.y line 11300
export const ListenStmt = rule(() => sequence(LISTEN, ColId));

// gram.y line 11309
export const UnlistenStmt = rule(() => choice(sequence(UNLISTEN, ColId), sequence(UNLISTEN, '*')));

/*****************************************************************************
 *
 *		Transactions:
 *
 *		BEGIN / COMMIT / ROLLBACK
 *		(also older versions END / ABORT)
 *
 *****************************************************************************/

// gram.y line 11336
export const TransactionStmt = rule(() => choice(
	sequence(ABORT, opt_transaction, opt_transaction_chain),
	sequence(START, TRANSACTION, transaction_mode_list_or_empty),
	sequence(COMMIT, opt_transaction, opt_transaction_chain),
	sequence(ROLLBACK, opt_transaction, opt_transaction_chain),
	sequence(SAVEPOINT, ColId),
	sequence(RELEASE, SAVEPOINT, ColId),
	sequence(RELEASE, ColId),
	sequence(ROLLBACK, opt_transaction, TO, SAVEPOINT, ColId),
	sequence(ROLLBACK, opt_transaction, TO, ColId),
	sequence(PREPARE, TRANSACTION, Sconst),
	sequence(COMMIT, PREPARED, Sconst),
	sequence(ROLLBACK, PREPARED, Sconst),
));

// gram.y line 11450
export const TransactionStmtLegacy = rule(() => choice(
	sequence(BEGIN, opt_transaction, transaction_mode_list_or_empty),
	sequence(END, opt_transaction, opt_transaction_chain),
));

// gram.y line 11472
export const opt_transaction = rule(() => optional(choice(WORK, TRANSACTION)));

// gram.y line 11477
export const transaction_mode_item = rule(() => choice(
	sequence(ISOLATION, LEVEL, iso_level),
	sequence(READ, ONLY),
	sequence(READ, WRITE),
	DEFERRABLE,
	sequence(NOT, DEFERRABLE),
));

/* Syntax with commas is SQL-spec, without commas is Postgres historical */
// gram.y line 11496
export const transaction_mode_list = rule(() => choice(
	transaction_mode_item,
	sequence(transaction_mode_list, ',', transaction_mode_item),
	sequence(transaction_mode_list, transaction_mode_item),
));

// gram.y line 11505
export const transaction_mode_list_or_empty = rule(() => optional(transaction_mode_list));

// gram.y line 11511
export const opt_transaction_chain = rule(() => optional(choice(sequence(AND, CHAIN), sequence(AND, NO, CHAIN))));

/*****************************************************************************
 *
 *	QUERY:
 *		CREATE [ OR REPLACE ] [ TEMP ] VIEW <viewname> '('target-list ')'
 *			AS <query> [ WITH [ CASCADED | LOCAL ] CHECK OPTION ]
 *
 *****************************************************************************/

// gram.y line 11526
export const ViewStmt = rule(() => choice(
	sequence(CREATE, OptTemp, VIEW, qualified_name, opt_column_list, opt_reloptions, AS, SelectStmt, opt_check_option),
	sequence(CREATE, OR, REPLACE, OptTemp, VIEW, qualified_name, opt_column_list, opt_reloptions, AS, SelectStmt, opt_check_option),
	sequence(CREATE, OptTemp, RECURSIVE, VIEW, qualified_name, '(', columnList, ')', opt_reloptions, AS, SelectStmt, opt_check_option),
	sequence(CREATE, OR, REPLACE, OptTemp, RECURSIVE, VIEW, qualified_name, '(', columnList, ')', opt_reloptions, AS, SelectStmt, opt_check_option),
));

// gram.y line 11594
export const opt_check_option = rule(() => optional(choice(
	sequence(WITH, CHECK, OPTION),
	sequence(WITH, CASCADED, CHECK, OPTION),
	sequence(WITH, LOCAL, CHECK, OPTION),
)));

/*****************************************************************************
 *
 *		QUERY:
 *				LOAD "filename"
 *
 *****************************************************************************/

// gram.y line 11608
export const LoadStmt = rule(() => sequence(LOAD, file_name));

/*****************************************************************************
 *
 *		CREATE DATABASE
 *
 *****************************************************************************/

// gram.y line 11624
export const CreatedbStmt = rule(() => sequence(CREATE, DATABASE, name, opt_with, createdb_opt_list));

// gram.y line 11635
export const createdb_opt_list = rule(() => optional(createdb_opt_items));

// gram.y line 11640
export const createdb_opt_items = rule(() => list(createdb_opt_item));

// gram.y line 11645
export const createdb_opt_item = rule(() => choice(
	sequence(createdb_opt_name, opt_equal, NumericOnly),
	sequence(createdb_opt_name, opt_equal, opt_boolean_or_string),
	sequence(createdb_opt_name, opt_equal, DEFAULT),
));

/*
 * Ideally we'd use ColId here, but that causes shift/reduce conflicts against
 * the ALTER DATABASE SET/RESET syntaxes.  Instead call out specific keywords
 * we need, and allow IDENT so that database option names don't have to be
 * parser keywords unless they are already keywords for other reasons.
 *
 * XXX this coding technique is fragile since if someone makes a formerly
 * non-keyword option name into a keyword and forgets to add it here, the
 * option will silently break.  Best defense is to provide a regression test
 * exercising every such option, at least at the syntax level.
 */
// gram.y line 11671
export const createdb_opt_name = rule(() => choice(
	IDENT,
	sequence(CONNECTION, LIMIT),
	ENCODING,
	LOCATION,
	OWNER,
	TABLESPACE,
	TEMPLATE,
));

/*
 *	Though the equals sign doesn't match other WITH options, pg_dump uses
 *	equals for backward compatibility, and it doesn't seem worth removing it.
 */
// gram.y line 11685
export const opt_equal = rule(() => optional('='));

/*****************************************************************************
 *
 *		ALTER DATABASE
 *
 *****************************************************************************/

// gram.y line 11696
export const AlterDatabaseStmt = rule(() => choice(
	sequence(ALTER, DATABASE, name, WITH, createdb_opt_list),
	sequence(ALTER, DATABASE, name, createdb_opt_list),
	sequence(ALTER, DATABASE, name, SET, TABLESPACE, name),
	sequence(ALTER, DATABASE, name, REFRESH, COLLATION, VERSION),
));

// gram.y line 11731
export const AlterDatabaseSetStmt = rule(() => sequence(ALTER, DATABASE, name, SetResetClause));

/*****************************************************************************
 *
 *		DROP DATABASE [ IF EXISTS ] dbname [ [ WITH ] ( options ) ]
 *
 * This is implicitly CASCADE, no need for drop behavior
 *****************************************************************************/

// gram.y line 11750
export const DropdbStmt = rule(() => choice(
	sequence(DROP, DATABASE, name),
	sequence(DROP, DATABASE, IF, EXISTS, name),
	sequence(DROP, DATABASE, name, opt_with, '(', drop_option_list, ')'),
	sequence(DROP, DATABASE, IF, EXISTS, name, opt_with, '(', drop_option_list, ')'),
));

// gram.y line 11788
export const drop_option_list = rule(() => list(drop_option, { separator: ',' }));

/*
 * Currently only the FORCE option is supported, but the syntax is designed
 * to be extensible so that we can add more options in the future if required.
 */
// gram.y line 11803
export const drop_option = rule(() => FORCE);

/*****************************************************************************
 *
 *		ALTER COLLATION
 *
 *****************************************************************************/

// gram.y line 11816
export const AlterCollationStmt = rule(() => sequence(ALTER, COLLATION, any_name, REFRESH, VERSION));

/*****************************************************************************
 *
 *		ALTER SYSTEM
 *
 * This is used to change configuration parameters persistently.
 *****************************************************************************/

// gram.y line 11833
export const AlterSystemStmt = rule(() => choice(
	sequence(ALTER, SYSTEM, SET, generic_set),
	sequence(ALTER, SYSTEM, RESET, generic_reset),
));

/*****************************************************************************
 *
 * Manipulate a domain
 *
 *****************************************************************************/

// gram.y line 11857
export const CreateDomainStmt = rule(() => sequence(CREATE, DOMAIN, any_name, opt_as, Typename, ColQualList));

// gram.y line 11870
export const AlterDomainStmt = rule(() => choice(
	/* ALTER DOMAIN <domain> {SET DEFAULT <expr>|DROP DEFAULT} */
	sequence(ALTER, DOMAIN, any_name, alter_column_default),
	/* ALTER DOMAIN <domain> DROP NOT NULL */
	sequence(ALTER, DOMAIN, any_name, DROP, NOT, NULL),
	/* ALTER DOMAIN <domain> SET NOT NULL */
	sequence(ALTER, DOMAIN, any_name, SET, NOT, NULL),
	/* ALTER DOMAIN <domain> ADD CONSTRAINT ... */
	sequence(ALTER, DOMAIN, any_name, ADD, DomainConstraint),
	/* ALTER DOMAIN <domain> DROP CONSTRAINT <name> [RESTRICT|CASCADE] */
	sequence(ALTER, DOMAIN, any_name, DROP, CONSTRAINT, name, opt_drop_behavior),
	/* ALTER DOMAIN <domain> DROP CONSTRAINT IF EXISTS <name> [RESTRICT|CASCADE] */
	sequence(ALTER, DOMAIN, any_name, DROP, CONSTRAINT, IF, EXISTS, name, opt_drop_behavior),
	/* ALTER DOMAIN <domain> VALIDATE CONSTRAINT <name> */
	sequence(ALTER, DOMAIN, any_name, VALIDATE, CONSTRAINT, name),
));

// gram.y line 11945
export const opt_as = rule(() => optional(AS));

/*****************************************************************************
 *
 * Manipulate a text search dictionary or configuration
 *
 *****************************************************************************/

// gram.y line 11956
export const AlterTSDictionaryStmt = rule(() => sequence(ALTER, TEXT, SEARCH, DICTIONARY, any_name, definition));

// gram.y line 11967
export const AlterTSConfigurationStmt = rule(() => choice(
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, ADD, MAPPING, FOR, name_list, any_with, any_name_list),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, ALTER, MAPPING, FOR, name_list, any_with, any_name_list),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, ALTER, MAPPING, REPLACE, any_name, any_with, any_name),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, ALTER, MAPPING, FOR, name_list, REPLACE, any_name, any_with, any_name),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, DROP, MAPPING, FOR, name_list),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, DROP, MAPPING, IF, EXISTS, FOR, name_list),
));

/* Use this if TIME or ORDINALITY after WITH should be taken as an identifier */
// gram.y line 12039
export const any_with = rule(() => choice(WITH, WITH_LA));

/*****************************************************************************
 *
 * Manipulate a conversion
 *
 *		CREATE [DEFAULT] CONVERSION <conversion_name>
 *		FOR <encoding_name> TO <encoding_name> FROM <func_name>
 *
 *****************************************************************************/

// gram.y line 12053
export const CreateConversionStmt = rule(() => sequence(CREATE, opt_default, CONVERSION, any_name, FOR, Sconst, TO, Sconst, FROM, any_name));

/*****************************************************************************
 *
 *		QUERY:
 *				REPACK [ (options) ] [ <qualified_name> [ <name_list> ] [ USING INDEX <index_name> ] ]
 *
 *			obsolete variants:
 *				CLUSTER (options) [ <qualified_name> [ USING <index_name> ] ]
 *				CLUSTER [VERBOSE] [ <qualified_name> [ USING <index_name> ] ]
 *				CLUSTER [VERBOSE] <index_name> ON <qualified_name> (for pre-8.3)
 *
 *****************************************************************************/

// gram.y line 12080
export const RepackStmt = rule(() => choice(
	sequence(REPACK, opt_utility_option_list, qualified_name, opt_name_list, USING, INDEX, name),
	sequence(REPACK, opt_utility_option_list, qualified_name, opt_name_list, opt_usingindex),
	sequence(REPACK, opt_utility_option_list, opt_usingindex),
	sequence(CLUSTER, '(', utility_option_list, ')', qualified_name, cluster_index_specification),
	sequence(CLUSTER, opt_utility_option_list),
	/* unparenthesized VERBOSE kept for pre-14 compatibility */
	sequence(CLUSTER, opt_verbose, qualified_name, cluster_index_specification),
	/* unparenthesized VERBOSE kept for pre-17 compatibility */
	sequence(CLUSTER, VERBOSE),
	/* kept for pre-8.3 compatibility */
	sequence(CLUSTER, opt_verbose, name, ON, qualified_name),
));

// gram.y line 12179
export const cluster_index_specification = rule(() => optional(sequence(USING, name)));

/*****************************************************************************
 *
 *		QUERY:
 *				VACUUM
 *				ANALYZE
 *
 *****************************************************************************/

// gram.y line 12193
export const VacuumStmt = rule(() => choice(
	sequence(VACUUM, opt_full, opt_freeze, opt_verbose, opt_analyze, opt_vacuum_relation_list),
	sequence(VACUUM, '(', utility_option_list, ')', opt_vacuum_relation_list),
));

// gram.y line 12225
export const AnalyzeStmt = rule(() => choice(
	sequence(analyze_keyword, opt_utility_option_list, opt_vacuum_relation_list),
	sequence(analyze_keyword, VERBOSE, opt_vacuum_relation_list),
));

// gram.y line 12245
export const analyze_keyword = rule(() => choice(
	ANALYZE,
	ANALYSE, /* British */
));

// gram.y line 12250
export const opt_analyze = rule(() => optional(analyze_keyword));

// gram.y line 12255
export const opt_verbose = rule(() => optional(VERBOSE));

// gram.y line 12260
export const opt_full = rule(() => optional(FULL));

// gram.y line 12264
export const opt_freeze = rule(() => optional(FREEZE));

// gram.y line 12268
export const opt_name_list = rule(() => optional(sequence('(', name_list, ')')));

// gram.y line 12273
export const vacuum_relation = rule(() => sequence(relation_expr, opt_name_list));

// gram.y line 12280
export const vacuum_relation_list = rule(() => list(vacuum_relation, { separator: ',' }));

// gram.y line 12287
export const opt_vacuum_relation_list = rule(() => optional(vacuum_relation_list));

/*****************************************************************************
 *
 *		QUERY:
 *				EXPLAIN [ANALYZE] [VERBOSE] query
 *				EXPLAIN ( options ) query
 *
 *****************************************************************************/

// gram.y line 12301
export const ExplainStmt = rule(() => choice(
	sequence(EXPLAIN, ExplainableStmt),
	sequence(EXPLAIN, analyze_keyword, opt_verbose, ExplainableStmt),
	sequence(EXPLAIN, VERBOSE, ExplainableStmt),
	sequence(EXPLAIN, '(', utility_option_list, ')', ExplainableStmt),
));

// gram.y line 12339
export const ExplainableStmt = rule(() => choice(
	SelectStmt,
	InsertStmt,
	UpdateStmt,
	DeleteStmt,
	MergeStmt,
	DeclareCursorStmt,
	CreateAsStmt,
	CreateMatViewStmt,
	RefreshMatViewStmt,
	ExecuteStmt, /* by default all are $$=$1 */
));

/*****************************************************************************
 *
 *		QUERY:
 *				PREPARE <plan_name> [(args, ...)] AS <query>
 *
 *****************************************************************************/

// gram.y line 12359
export const PrepareStmt = rule(() => sequence(PREPARE, name, prep_type_clause, AS, PreparableStmt));

// gram.y line 12370
export const prep_type_clause = rule(() => optional(sequence('(', type_list, ')')));

// gram.y line 12374
export const PreparableStmt = rule(() => choice(
	SelectStmt,
	InsertStmt,
	UpdateStmt,
	DeleteStmt,
	MergeStmt, /* by default all are $$=$1 */
));

/*****************************************************************************
 *
 * EXECUTE <plan_name> [(params, ...)]
 * CREATE TABLE <name> AS EXECUTE <plan_name> [(params, ...)]
 *
 *****************************************************************************/

// gram.y line 12389
export const ExecuteStmt = rule(() => choice(
	sequence(EXECUTE, name, execute_param_clause),
	sequence(CREATE, OptTemp, TABLE, create_as_target, AS, EXECUTE, name, execute_param_clause, opt_with_data),
	sequence(CREATE, OptTemp, TABLE, IF, NOT, EXISTS, create_as_target, AS, EXECUTE, name, execute_param_clause, opt_with_data),
));

// gram.y line 12435
export const execute_param_clause = rule(() => optional(sequence('(', expr_list, ')')));

/*****************************************************************************
 *
 *		QUERY:
 *				DEALLOCATE [PREPARE] <plan_name>
 *
 *****************************************************************************/

// gram.y line 12446
export const DeallocateStmt = rule(() => choice(
	sequence(DEALLOCATE, name),
	sequence(DEALLOCATE, PREPARE, name),
	sequence(DEALLOCATE, ALL),
	sequence(DEALLOCATE, PREPARE, ALL),
));

/*****************************************************************************
 *
 *		QUERY:
 *				INSERT STATEMENTS
 *
 *****************************************************************************/

// gram.y line 12491
export const InsertStmt = rule(() => sequence(opt_with_clause, INSERT, INTO, insert_target, insert_rest, opt_on_conflict, returning_clause));

/*
 * Can't easily make AS optional here, because VALUES in insert_rest would
 * have a shift/reduce conflict with VALUES as an optional alias.  We could
 * easily allow unreserved_keywords as optional aliases, but that'd be an odd
 * divergence from other places.  So just require AS for now.
 */
// gram.y line 12509
export const insert_target = rule(() => choice(qualified_name, sequence(qualified_name, AS, ColId)));

// gram.y line 12521
export const insert_rest = rule(() => choice(
	SelectStmt,
	sequence(OVERRIDING, override_kind, VALUE, SelectStmt),
	sequence('(', insert_column_list, ')', SelectStmt),
	sequence('(', insert_column_list, ')', OVERRIDING, override_kind, VALUE, SelectStmt),
	sequence(DEFAULT, VALUES),
));

// gram.y line 12556
export const override_kind = rule(() => choice(USER, SYSTEM));

// gram.y line 12561
export const insert_column_list = rule(() => list(insert_column_item, { separator: ',' }));

// gram.y line 12568
export const insert_column_item = rule(() => sequence(ColId, opt_indirection));

// gram.y line 12579
export const opt_on_conflict = rule(() => optional(choice(
	sequence(ON, CONFLICT, opt_conf_expr, DO, SELECT, opt_for_locking_strength, where_clause),
	sequence(ON, CONFLICT, opt_conf_expr, DO, UPDATE, SET, set_clause_list, where_clause),
	sequence(ON, CONFLICT, opt_conf_expr, DO, NOTHING),
)));

// gram.y line 12618
export const opt_conf_expr = rule(() => optional(choice(
	sequence('(', index_params, ')', where_clause),
	sequence(ON, CONSTRAINT, name),
)));

// gram.y line 12642
export const returning_clause = rule(() => optional(sequence(RETURNING, returning_with_clause, target_list)));

// gram.y line 12657
export const returning_with_clause = rule(() => optional(sequence(WITH, '(', returning_options, ')')));

// gram.y line 12662
export const returning_options = rule(() => list(returning_option, { separator: ',' }));

// gram.y line 12667
export const returning_option = rule(() => sequence(returning_option_kind, AS, ColId));

// gram.y line 12679
export const returning_option_kind = rule(() => choice(OLD, NEW));

/*****************************************************************************
 *
 *		QUERY:
 *				DELETE STATEMENTS
 *
 *****************************************************************************/

// gram.y line 12692
export const DeleteStmt = rule(() => sequence(opt_with_clause, DELETE, FROM, relation_expr_opt_alias, using_clause, where_or_current_clause, returning_clause));

// gram.y line 12706
export const using_clause = rule(() => optional(sequence(USING, from_list)));

/*****************************************************************************
 *
 *		QUERY:
 *				LOCK TABLE
 *
 *****************************************************************************/

// gram.y line 12719
export const LockStmt = rule(() => sequence(LOCK, opt_table, relation_expr_list, opt_lock, opt_nowait));

// gram.y line 12730
export const opt_lock = rule(() => optional(sequence(IN, lock_type, MODE)));

// gram.y line 12734
export const lock_type = rule(() => choice(
	sequence(ACCESS, SHARE),
	sequence(ROW, SHARE),
	sequence(ROW, EXCLUSIVE),
	sequence(SHARE, UPDATE, EXCLUSIVE),
	SHARE,
	sequence(SHARE, ROW, EXCLUSIVE),
	EXCLUSIVE,
	sequence(ACCESS, EXCLUSIVE),
));

// gram.y line 12744
export const opt_nowait = rule(() => optional(NOWAIT));

// gram.y line 12748
export const opt_nowait_or_skip = rule(() => optional(choice(NOWAIT, sequence(SKIP, LOCKED))));

/*****************************************************************************
 *
 *		QUERY:
 *				UpdateStmt (UPDATE)
 *
 *****************************************************************************/

// gram.y line 12762
export const UpdateStmt = rule(() => sequence(opt_with_clause, UPDATE, relation_expr_opt_alias, SET, set_clause_list, from_clause, where_or_current_clause, returning_clause));

// gram.y line 12780
export const set_clause_list = rule(() => list(set_clause, { separator: ',' }));

// gram.y line 12785
export const set_clause = rule(() => choice(
	sequence(set_target, '=', a_expr),
	sequence('(', set_target_list, ')', '=', a_expr),
));

// gram.y line 12814
export const set_target = rule(() => sequence(ColId, opt_indirection));

// gram.y line 12825
export const set_target_list = rule(() => list(set_target, { separator: ',' }));

/*****************************************************************************
 *
 *		QUERY:
 *				MERGE
 *
 *****************************************************************************/

// gram.y line 12838
export const MergeStmt = rule(() => sequence(opt_with_clause, MERGE, INTO, relation_expr_opt_alias, USING, table_ref, ON, a_expr, merge_when_list, returning_clause));

// gram.y line 12858
export const merge_when_list = rule(() => list(merge_when_clause));

/*
 * A WHEN clause may be WHEN MATCHED, WHEN NOT MATCHED BY SOURCE, or WHEN NOT
 * MATCHED [BY TARGET]. The first two cases match target tuples, and support
 * UPDATE/DELETE/DO NOTHING actions. The third case does not match target
 * tuples, and only supports INSERT/DO NOTHING actions.
 */
// gram.y line 12869
export const merge_when_clause = rule(() => choice(
	sequence(merge_when_tgt_matched, opt_merge_when_condition, THEN, merge_update),
	sequence(merge_when_tgt_matched, opt_merge_when_condition, THEN, merge_delete),
	sequence(merge_when_tgt_not_matched, opt_merge_when_condition, THEN, merge_insert),
	sequence(merge_when_tgt_matched, opt_merge_when_condition, THEN, DO, NOTHING),
	sequence(merge_when_tgt_not_matched, opt_merge_when_condition, THEN, DO, NOTHING),
));

// gram.y line 12913
export const merge_when_tgt_matched = rule(() => choice(
	sequence(WHEN, MATCHED),
	sequence(WHEN, NOT, MATCHED, BY, SOURCE),
));

// gram.y line 12918
export const merge_when_tgt_not_matched = rule(() => choice(
	sequence(WHEN, NOT, MATCHED),
	sequence(WHEN, NOT, MATCHED, BY, TARGET),
));

// gram.y line 12923
export const opt_merge_when_condition = rule(() => optional(sequence(AND, a_expr)));

// gram.y line 12928
export const merge_update = rule(() => sequence(UPDATE, SET, set_clause_list));

// gram.y line 12941
export const merge_delete = rule(() => DELETE);

// gram.y line 12954
export const merge_insert = rule(() => choice(
	sequence(INSERT, merge_values_clause),
	sequence(INSERT, OVERRIDING, override_kind, VALUE, merge_values_clause),
	sequence(INSERT, '(', insert_column_list, ')', merge_values_clause),
	sequence(INSERT, '(', insert_column_list, ')', OVERRIDING, override_kind, VALUE, merge_values_clause),
	sequence(INSERT, DEFAULT, VALUES),
));

// gram.y line 13002
export const merge_values_clause = rule(() => sequence(VALUES, '(', expr_list, ')'));

/*****************************************************************************
 *
 *		QUERY:
 *				CURSOR STATEMENTS
 *
 *****************************************************************************/
// gram.y line 13015
export const DeclareCursorStmt = rule(() => sequence(DECLARE, cursor_name, cursor_options, CURSOR, opt_hold, FOR, SelectStmt));

// gram.y line 13027
export const cursor_name = rule(() => name);

// gram.y line 13030
export const cursor_options = rule(() => choice(
	nothing,
	sequence(cursor_options, NO, SCROLL),
	sequence(cursor_options, SCROLL),
	sequence(cursor_options, BINARY),
	sequence(cursor_options, ASENSITIVE),
	sequence(cursor_options, INSENSITIVE),
));

// gram.y line 13038
export const opt_hold = rule(() => choice(nothing, sequence(WITH, HOLD), sequence(WITHOUT, HOLD)));

/*****************************************************************************
 *
 *		QUERY:
 *				SELECT STATEMENTS
 *
 *****************************************************************************/

/* A complete SELECT statement looks like this.
 *
 * The rule returns either a single SelectStmt node or a tree of them,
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
 * and being careful to use select_with_parens, never '(' SelectStmt ')',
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
 * In non-expression contexts, we use SelectStmt which can represent a SELECT
 * with or without outer parentheses.
 */

// gram.y line 13088
export const SelectStmt = rule(() => choice(bindsLike(UMINUS, select_no_parens), bindsLike(UMINUS, select_with_parens)));

// gram.y line 13092
export const select_with_parens = rule(() => choice(
	sequence('(', select_no_parens, ')'),
	sequence('(', select_with_parens, ')'),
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
// gram.y line 13108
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

// gram.y line 13167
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
 * It might appear that we could fold the first two alternatives into one
 * by using opt_distinct_clause.  However, that causes a shift/reduce conflict
 * against INSERT ... SELECT ... ON CONFLICT.  We avoid the ambiguity by
 * requiring SELECT DISTINCT [ON] to be followed by a non-empty target_list.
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
 * NOTE: only the leftmost component SelectStmt should have INTO.
 * However, this is not checked by the grammar; parse analysis must check it.
 */
// gram.y line 13200
export const simple_select = rule(() => choice(
	sequence(SELECT, opt_all_clause, opt_target_list, into_clause, from_clause, where_clause, group_clause, having_clause, window_clause),
	sequence(SELECT, distinct_clause, target_list, into_clause, from_clause, where_clause, group_clause, having_clause, window_clause),
	values_clause,
	sequence(TABLE, relation_expr),
	sequence(select_clause, UNION, set_quantifier, select_clause),
	sequence(select_clause, INTERSECT, set_quantifier, select_clause),
	sequence(select_clause, EXCEPT, set_quantifier, select_clause),
));

/*
 * SQL standard WITH clause looks like:
 *
 * WITH [ RECURSIVE ] <query name> [ (<column>,...) ]
 *		AS (query) [ SEARCH or CYCLE clause ]
 *
 * Recognizing WITH_LA here allows a CTE to be named TIME or ORDINALITY.
 */
// gram.y line 13276
export const with_clause = rule(() => choice(
	sequence(WITH, cte_list),
	sequence(WITH_LA, cte_list),
	sequence(WITH, RECURSIVE, cte_list),
));

// gram.y line 13300
export const cte_list = rule(() => list(common_table_expr, { separator: ',' }));

// gram.y line 13305
export const common_table_expr = rule(() => sequence(name, opt_name_list, AS, opt_materialized, '(', PreparableStmt, ')', opt_search_clause, opt_cycle_clause));

// gram.y line 13320
export const opt_materialized = rule(() => optional(choice(MATERIALIZED, sequence(NOT, MATERIALIZED))));

// gram.y line 13326
export const opt_search_clause = rule(() => optional(choice(
	sequence(SEARCH, DEPTH, FIRST, BY, columnList, SET, ColId),
	sequence(SEARCH, BREADTH, FIRST, BY, columnList, SET, ColId),
)));

// gram.y line 13353
export const opt_cycle_clause = rule(() => optional(choice(
	sequence(CYCLE, columnList, SET, ColId, TO, AexprConst, DEFAULT, AexprConst, USING, ColId),
	sequence(CYCLE, columnList, SET, ColId, USING, ColId),
)));

// gram.y line 13384
export const opt_with_clause = rule(() => optional(with_clause));

// gram.y line 13389
export const into_clause = rule(() => optional(sequence(INTO, OptTempTableName)));

/*
 * Redundancy here is needed to avoid shift/reduce conflicts,
 * since TEMP is not a reserved word.  See also OptTemp.
 */
// gram.y line 13409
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

// gram.y line 13463
export const opt_table = rule(() => optional(TABLE));

// gram.y line 13467
export const set_quantifier = rule(() => optional(choice(ALL, DISTINCT)));

/* We use (NIL) as a placeholder to indicate that all target expressions
 * should be placed in the DISTINCT list during parsetree analysis.
 */
// gram.y line 13476
export const distinct_clause = rule(() => choice(DISTINCT, sequence(DISTINCT, ON, '(', expr_list, ')')));

// gram.y line 13481
export const opt_all_clause = rule(() => optional(ALL));

// gram.y line 13486
export const opt_distinct_clause = rule(() => choice(distinct_clause, opt_all_clause));

// gram.y line 13491
export const opt_sort_clause = rule(() => optional(sort_clause));

// gram.y line 13496
export const sort_clause = rule(() => sequence(ORDER, BY, sortby_list));

// gram.y line 13500
export const sortby_list = rule(() => list(sortby, { separator: ',' }));

// gram.y line 13505
export const sortby = rule(() => choice(
	sequence(a_expr, USING, qual_all_Op, opt_nulls_order),
	sequence(a_expr, opt_asc_desc, opt_nulls_order),
));

// gram.y line 13526
export const select_limit = rule(() => choice(
	sequence(limit_clause, offset_clause),
	sequence(offset_clause, limit_clause),
	limit_clause,
	offset_clause,
));

// gram.y line 13557
export const opt_select_limit = rule(() => optional(select_limit));

// gram.y line 13562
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
	sequence(FETCH, first_or_next, select_fetch_first_value, row_or_rows, WITH, TIES),
	sequence(FETCH, first_or_next, row_or_rows, ONLY),
	sequence(FETCH, first_or_next, row_or_rows, WITH, TIES),
));

// gram.y line 13641
export const offset_clause = rule(() => choice(
	sequence(OFFSET, select_offset_value),
	/* SQL:2008 syntax */
	sequence(OFFSET, select_fetch_first_value, row_or_rows),
));

// gram.y line 13649
export const select_limit_value = rule(() => choice(a_expr, ALL));

// gram.y line 13658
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
// gram.y line 13678
export const select_fetch_first_value = rule(() => choice(
	c_expr,
	sequence('+', I_or_F_const),
	sequence('-', I_or_F_const),
));

// gram.y line 13686
export const I_or_F_const = rule(() => choice(Iconst, FCONST));

/* noise words */
// gram.y line 13692
export const row_or_rows = rule(() => choice(ROW, ROWS));

// gram.y line 13696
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
 * top node of the a_expr to see if it's an implicit RowExpr, and if so, just
 * grab and use the list, discarding the node. (this is done in parse analysis,
 * not here)
 *
 * (we abuse the row_format field of RowExpr to distinguish implicit and
 * explicit row constructors; it's debatable if anyone sanely wants to use them
 * in a group clause, but if they have a reason to, we make it possible.)
 *
 * Each item in the group_clause list is either an expression tree or a
 * GroupingSet node of some type.
 */
// gram.y line 13721
export const group_clause = rule(() => optional(sequence(GROUP, BY, set_quantifier, group_by_list)));

// gram.y line 13740
export const group_by_list = rule(() => list(group_by_item, { separator: ',' }));

// gram.y line 13745
export const group_by_item = rule(() => choice(
	a_expr, empty_grouping_set, cube_clause, rollup_clause, grouping_sets_clause,
));

// gram.y line 13753
export const empty_grouping_set = rule(() => sequence('(', ')'));

/*
 * These hacks rely on setting precedence of CUBE and ROLLUP below that of '(',
 * so that they shift in these rules rather than reducing the conflicting
 * unreserved_keyword rule.
 */

// gram.y line 13766
export const rollup_clause = rule(() => sequence(ROLLUP, '(', expr_list, ')'));

// gram.y line 13773
export const cube_clause = rule(() => sequence(CUBE, '(', expr_list, ')'));

// gram.y line 13780
export const grouping_sets_clause = rule(() => sequence(GROUPING, SETS, '(', group_by_list, ')'));

// gram.y line 13787
export const having_clause = rule(() => optional(sequence(HAVING, a_expr)));

// gram.y line 13792
export const for_locking_clause = rule(() => choice(for_locking_items, sequence(FOR, READ, ONLY)));

// gram.y line 13797
export const opt_for_locking_clause = rule(() => optional(for_locking_clause));

// gram.y line 13802
export const for_locking_items = rule(() => list(for_locking_item));

// gram.y line 13807
export const for_locking_item = rule(() => sequence(for_locking_strength, locked_rels_list, opt_nowait_or_skip));

// gram.y line 13819
export const for_locking_strength = rule(() => choice(
	sequence(FOR, UPDATE),
	sequence(FOR, NO, KEY, UPDATE),
	sequence(FOR, SHARE),
	sequence(FOR, KEY, SHARE),
));

// gram.y line 13826
export const opt_for_locking_strength = rule(() => optional(for_locking_strength));

// gram.y line 13831
export const locked_rels_list = rule(() => optional(sequence(OF, qualified_name_list)));

/*
 * We should allow ROW '(' expr_list ')' too, but that seems to require
 * making VALUES a fully reserved word, which will probably break more apps
 * than allowing the noise-word is worth.
 */
// gram.y line 13842
export const values_clause = rule(() => choice(
	sequence(VALUES, '(', expr_list, ')'),
	sequence(values_clause, ',', '(', expr_list, ')'),
));

/*****************************************************************************
 *
 *	clauses common to all Optimizable Stmts:
 *		from_clause		- allow list of both JOIN expressions and table names
 *		where_clause	- qualifications for joins or restrictions
 *
 *****************************************************************************/

// gram.y line 13868
export const from_clause = rule(() => optional(sequence(FROM, from_list)));

// gram.y line 13873
export const from_list = rule(() => list(table_ref, { separator: ',' }));

/*
 * table_ref is where an alias clause can be attached.
 */
// gram.y line 13881
export const table_ref = rule(() => choice(
	sequence(relation_expr, opt_alias_clause),
	sequence(relation_expr, opt_alias_clause, tablesample_clause),
	sequence(func_table, func_alias_clause),
	sequence(LATERAL, func_table, func_alias_clause),
	sequence(xmltable, opt_alias_clause),
	sequence(LATERAL, xmltable, opt_alias_clause),
	sequence(select_with_parens, opt_alias_clause),
	sequence(LATERAL, select_with_parens, opt_alias_clause),
	joined_table,
	sequence('(', joined_table, ')', alias_clause),
	sequence(json_table, opt_alias_clause),
	sequence(LATERAL, json_table, opt_alias_clause),
));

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
 */

// gram.y line 13989
export const joined_table = rule(() => choice(
	sequence('(', joined_table, ')'),
	sequence(table_ref, CROSS, JOIN, table_ref),
	sequence(table_ref, join_type, JOIN, table_ref, join_qual),
	sequence(table_ref, JOIN, table_ref, join_qual),
	sequence(table_ref, NATURAL, join_type, JOIN, table_ref),
	sequence(table_ref, NATURAL, JOIN, table_ref),
));

// gram.y line 14080
export const alias_clause = rule(() => choice(
	sequence(AS, ColId, '(', name_list, ')'),
	sequence(AS, ColId),
	sequence(ColId, '(', name_list, ')'),
	ColId,
));

// gram.y line 14105
export const opt_alias_clause = rule(() => optional(alias_clause));

/*
 * The alias clause after JOIN ... USING only accepts the AS ColId spelling,
 * per SQL standard.  (The grammar could parse the other variants, but they
 * don't seem to be useful, and it might lead to parser problems in the
 * future.)
 */
// gram.y line 14115
export const opt_alias_clause_for_join_using = rule(() => optional(sequence(AS, ColId)));

/*
 * func_alias_clause can include both an Alias and a coldeflist, so we make it
 * return a 2-element list that gets disassembled by calling production.
 */
// gram.y line 14129
export const func_alias_clause = rule(() => optional(choice(
	alias_clause,
	sequence(AS, '(', TableFuncElementList, ')'),
	sequence(AS, ColId, '(', TableFuncElementList, ')'),
	sequence(ColId, '(', TableFuncElementList, ')'),
)));

// gram.y line 14158
export const join_type = rule(() => choice(
	sequence(FULL, opt_outer),
	sequence(LEFT, opt_outer),
	sequence(RIGHT, opt_outer),
	INNER,
));

/* OUTER is just noise... */
// gram.y line 14165
export const opt_outer = rule(() => optional(OUTER));

/* JOIN qualification clauses
 * Possibilities are:
 *	USING ( column list ) [ AS alias ]
 *						  allows only unqualified column names,
 *						  which must match between tables.
 *	ON expr allows more general qualifications.
 *
 * We return USING as a two-element List (the first item being a sub-List
 * of the common column names, and the second either an Alias item or NULL).
 * An ON-expr will not be a List, so it can be told apart that way.
 */

// gram.y line 14181
export const join_qual = rule(() => choice(
	sequence(USING, '(', name_list, ')', opt_alias_clause_for_join_using),
	sequence(ON, a_expr),
));

// gram.y line 14192
export const relation_expr = rule(() => choice(qualified_name, extended_relation_expr));

// gram.y line 14206
export const extended_relation_expr = rule(() => choice(
	sequence(qualified_name, '*'),
	sequence(ONLY, qualified_name),
	sequence(ONLY, '(', qualified_name, ')'),
));

// gram.y line 14231
export const relation_expr_list = rule(() => list(relation_expr, { separator: ',' }));

/*
 * Given "UPDATE foo set set ...", we have to decide without looking any
 * further ahead whether the first "set" is an alias or the UPDATE's SET
 * keyword.  Since "set" is allowed as a column name both interpretations
 * are feasible.  We resolve the shift/reduce conflict by giving the first
 * relation_expr_opt_alias production a higher precedence than the SET token
 * has, causing the parser to prefer to reduce, in effect assuming that the
 * SET is not an alias.
 */
// gram.y line 14246
export const relation_expr_opt_alias = rule(() => choice(
	bindsLike(UMINUS, relation_expr),
	sequence(relation_expr, ColId),
	sequence(relation_expr, AS, ColId),
));

/*
 * TABLESAMPLE decoration in a FROM item
 */
// gram.y line 14271
export const tablesample_clause = rule(() => sequence(TABLESAMPLE, func_name, '(', expr_list, ')', opt_repeatable_clause));

// gram.y line 14285
export const opt_repeatable_clause = rule(() => optional(sequence(REPEATABLE, '(', a_expr, ')')));

/*
 * func_table represents a function invocation in a FROM list. It can be
 * a plain function call, like "foo(...)", or a ROWS FROM expression with
 * one or more function calls, "ROWS FROM (foo(...), bar(...))",
 * optionally with WITH ORDINALITY attached.
 * In the ROWS FROM syntax, a column definition list can be given for each
 * function, for example:
 *     ROWS FROM (foo() AS (foo_res_a text, foo_res_b text),
 *                bar() AS (bar_res_a text, bar_res_b text))
 * It's also possible to attach a column definition list to the RangeFunction
 * as a whole, but that's handled by the table_ref production.
 */
// gram.y line 14302
export const func_table = rule(() => choice(
	sequence(func_expr_windowless, opt_ordinality),
	sequence(ROWS, FROM, '(', rowsfrom_list, ')', opt_ordinality),
));

// gram.y line 14326
export const rowsfrom_item = rule(() => sequence(func_expr_windowless, opt_col_def_list));

// gram.y line 14330
export const rowsfrom_list = rule(() => list(rowsfrom_item, { separator: ',' }));

// gram.y line 14335
export const opt_col_def_list = rule(() => optional(sequence(AS, '(', TableFuncElementList, ')')));

// gram.y line 14339
export const opt_ordinality = rule(() => optional(sequence(WITH_LA, ORDINALITY)));

// gram.y line 14344
export const where_clause = rule(() => optional(sequence(WHERE, a_expr)));

/* variant for UPDATE and DELETE */
// gram.y line 14350
export const where_or_current_clause = rule(() => optional(choice(
	sequence(WHERE, a_expr),
	sequence(WHERE, CURRENT, OF, cursor_name),
)));

// gram.y line 14365
export const OptTableFuncElementList = rule(() => optional(TableFuncElementList));

// gram.y line 14370
export const TableFuncElementList = rule(() => list(TableFuncElement, { separator: ',' }));

// gram.y line 14381
export const TableFuncElement = rule(() => sequence(ColId, Typename, opt_collate_clause));

/*
 * XMLTABLE
 */
// gram.y line 14405
export const xmltable = rule(() => choice(
	sequence(XMLTABLE, '(', c_expr, xmlexists_argument, COLUMNS, xmltable_column_list, ')'),
	sequence(XMLTABLE, '(', XMLNAMESPACES, '(', xml_namespace_list, ')', ',', c_expr, xmlexists_argument, COLUMNS, xmltable_column_list, ')'),
));

// gram.y line 14431
export const xmltable_column_list = rule(() => list(xmltable_column_el, { separator: ',' }));

// gram.y line 14435
export const xmltable_column_el = rule(() => choice(
	sequence(ColId, Typename),
	sequence(ColId, Typename, xmltable_column_option_list),
	sequence(ColId, FOR, ORDINALITY),
));

// gram.y line 14520
export const xmltable_column_option_list = rule(() => list(xmltable_column_option_el));

// gram.y line 14527
export const xmltable_column_option_el = rule(() => choice(
	sequence(IDENT, b_expr),
	sequence(DEFAULT, b_expr),
	sequence(NOT, NULL),
	NULL,
	sequence(PATH, b_expr),
));

// gram.y line 14547
export const xml_namespace_list = rule(() => list(xml_namespace_el, { separator: ',' }));

// gram.y line 14554
export const xml_namespace_el = rule(() => choice(sequence(b_expr, AS, ColLabel), sequence(DEFAULT, b_expr)));

// gram.y line 14573
export const json_table = rule(() => sequence(JSON_TABLE, '(', json_value_expr, ',', a_expr, json_table_path_name_opt, json_passing_clause_opt, COLUMNS, '(', json_table_column_definition_list, ')', json_on_error_clause_opt, ')'));

// gram.y line 14601
export const json_table_path_name_opt = rule(() => optional(sequence(AS, name)));

// gram.y line 14606
export const json_table_column_definition_list = rule(() => list(json_table_column_definition, { separator: ',' }));

// gram.y line 14613
export const json_table_column_definition = rule(() => choice(
	sequence(ColId, FOR, ORDINALITY),
	sequence(ColId, Typename, json_table_column_path_clause_opt, json_wrapper_behavior, json_quotes_clause_opt, json_behavior_clause_opt),
	sequence(ColId, Typename, json_format_clause, json_table_column_path_clause_opt, json_wrapper_behavior, json_quotes_clause_opt, json_behavior_clause_opt),
	sequence(ColId, Typename, EXISTS, json_table_column_path_clause_opt, json_on_error_clause_opt),
	sequence(NESTED, path_opt, Sconst, COLUMNS, '(', json_table_column_definition_list, ')'),
	sequence(NESTED, path_opt, Sconst, AS, name, COLUMNS, '(', json_table_column_definition_list, ')'),
));

// gram.y line 14707
export const path_opt = rule(() => optional(PATH));

// gram.y line 14712
export const json_table_column_path_clause_opt = rule(() => optional(sequence(PATH, Sconst)));

/*****************************************************************************
 *
 *	Type syntax
 *		SQL introduces a large amount of type-specific syntax.
 *		Define individual clauses to handle these cases, and use
 *		 the generic case to handle regular type-extensible Postgres syntax.
 *		- thomas 1997-10-10
 *
 *****************************************************************************/

// gram.y line 14729
export const Typename = rule(() => choice(
	sequence(SimpleTypename, opt_array_bounds),
	sequence(SETOF, SimpleTypename, opt_array_bounds),
	/* SQL standard syntax, currently only one-dimensional */
	sequence(SimpleTypename, ARRAY, '[', Iconst, ']'),
	sequence(SETOF, SimpleTypename, ARRAY, '[', Iconst, ']'),
	sequence(SimpleTypename, ARRAY),
	sequence(SETOF, SimpleTypename, ARRAY),
));

// gram.y line 14765
export const opt_array_bounds = rule(() => optional(choice(
	sequence(opt_array_bounds, '[', ']'),
	sequence(opt_array_bounds, '[', Iconst, ']'),
)));

// gram.y line 14774
export const SimpleTypename = rule(() => choice(
	GenericType,
	Numeric,
	Bit,
	Character,
	ConstDatetime,
	sequence(ConstInterval, opt_interval),
	sequence(ConstInterval, '(', Iconst, ')'),
	JsonType,
));

/* We have a separate ConstTypename to allow defaulting fixed-length
 * types such as CHAR() and BIT() to an unspecified length.
 * SQL9x requires that these default to a length of one, but this
 * makes no sense for constructs like CHAR 'hi' and BIT '0101',
 * where there is an obvious better choice to make.
 * Note that ConstInterval is not included here since it must
 * be pushed up higher in the rules to accommodate the postfix
 * options (e.g. INTERVAL '1' YEAR). Likewise, we have to handle
 * the generic-type-name case in AexprConst to avoid premature
 * reduce/reduce conflicts against function names.
 */
// gram.y line 14805
export const ConstTypename = rule(() => choice(Numeric, ConstBit, ConstCharacter, ConstDatetime, JsonType));

/*
 * GenericType covers all type names that don't have special syntax mandated
 * by the standard, including qualified names.  We also allow type modifiers.
 * To avoid parsing conflicts against function invocations, the modifiers
 * have to be shown as expr_list here, but parse analysis will only accept
 * constants for them.
 */
// gram.y line 14820
export const GenericType = rule(() => choice(
	sequence(type_function_name, opt_type_modifiers),
	sequence(type_function_name, attrs, opt_type_modifiers),
));

// gram.y line 14835
export const opt_type_modifiers = rule(() => optional(sequence('(', expr_list, ')')));

/*
 * SQL numeric data types
 */
// gram.y line 14842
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

// gram.y line 14902
export const opt_float = rule(() => optional(sequence('(', Iconst, ')')));

/*
 * SQL bit-field data types
 * The following implements BIT() and BIT VARYING().
 */
// gram.y line 14933
export const Bit = rule(() => choice(BitWithLength, BitWithoutLength));

/* ConstBit is like Bit except "BIT" defaults to unspecified length */
/* See notes for ConstCharacter, which addresses same issue for "CHAR" */
// gram.y line 14945
export const ConstBit = rule(() => choice(BitWithLength, BitWithoutLength));

// gram.y line 14956
export const BitWithLength = rule(() => sequence(BIT, opt_varying, '(', expr_list, ')'));

// gram.y line 14968
export const BitWithoutLength = rule(() => sequence(BIT, opt_varying));

/*
 * SQL character data types
 * The following implements CHAR() and VARCHAR().
 */
// gram.y line 14990
export const Character = rule(() => choice(CharacterWithLength, CharacterWithoutLength));

// gram.y line 15000
export const ConstCharacter = rule(() => choice(CharacterWithLength, CharacterWithoutLength));

// gram.y line 15017
export const CharacterWithLength = rule(() => sequence(character, '(', Iconst, ')'));

// gram.y line 15025
export const CharacterWithoutLength = rule(() => character);

// gram.y line 15035
export const character = rule(() => choice(
	sequence(CHARACTER, opt_varying),
	sequence(CHAR, opt_varying),
	VARCHAR,
	sequence(NATIONAL, CHARACTER, opt_varying),
	sequence(NATIONAL, CHAR, opt_varying),
	sequence(NCHAR, opt_varying),
));

// gram.y line 15049
export const opt_varying = rule(() => optional(VARYING));

/*
 * SQL date/time types
 */
// gram.y line 15057
export const ConstDatetime = rule(() => choice(
	sequence(TIMESTAMP, '(', Iconst, ')', opt_timezone),
	sequence(TIMESTAMP, opt_timezone),
	sequence(TIME, '(', Iconst, ')', opt_timezone),
	sequence(TIME, opt_timezone),
));

// gram.y line 15094
export const ConstInterval = rule(() => INTERVAL);

// gram.y line 15102
export const opt_timezone = rule(() => optional(choice(sequence(WITH_LA, TIME, ZONE), sequence(WITHOUT_LA, TIME, ZONE))));

// gram.y line 15108
export const opt_interval = rule(() => optional(choice(
	YEAR,
	MONTH,
	DAY,
	HOUR,
	MINUTE,
	interval_second,
	sequence(YEAR, TO, MONTH),
	sequence(DAY, TO, HOUR),
	sequence(DAY, TO, MINUTE),
	sequence(DAY, TO, interval_second),
	sequence(HOUR, TO, MINUTE),
	sequence(HOUR, TO, interval_second),
	sequence(MINUTE, TO, interval_second),
)));

// gram.y line 15167
export const interval_second = rule(() => choice(SECOND, sequence(SECOND, '(', Iconst, ')')));

// gram.y line 15179
export const JsonType = rule(() => JSON);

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
// gram.y line 15215
export const a_expr = rule(() => choice(
	c_expr,
	sequence(a_expr, '::', Typename),
	sequence(a_expr, COLLATE, any_name),
	bindsLike(AT, sequence(a_expr, AT, TIME, ZONE, a_expr)),
	bindsLike(AT, sequence(a_expr, AT, LOCAL)),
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
	sequence(a_expr, '%', a_expr),
	sequence(a_expr, '^', a_expr),
	sequence(a_expr, '<', a_expr),
	sequence(a_expr, '>', a_expr),
	sequence(a_expr, '=', a_expr),
	sequence(a_expr, '<=', a_expr),
	sequence(a_expr, '>=', a_expr),
	sequence(a_expr, '<>', a_expr),
	bindsLike(Op, sequence(a_expr, qual_Op, a_expr)),
	bindsLike(Op, sequence(qual_Op, a_expr)),
	sequence(a_expr, AND, a_expr),
	sequence(a_expr, OR, a_expr),
	sequence(NOT, a_expr),
	bindsLike(NOT, sequence(NOT_LA, a_expr)),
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
	/* NullTest clause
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
	sequence(a_expr, NOTNULL),
	sequence(row, OVERLAPS, row),
	bindsLike(IS, sequence(a_expr, IS, TRUE)),
	bindsLike(IS, sequence(a_expr, IS, NOT, TRUE)),
	bindsLike(IS, sequence(a_expr, IS, FALSE)),
	bindsLike(IS, sequence(a_expr, IS, NOT, FALSE)),
	bindsLike(IS, sequence(a_expr, IS, UNKNOWN)),
	bindsLike(IS, sequence(a_expr, IS, NOT, UNKNOWN)),
	bindsLike(IS, sequence(a_expr, IS, DISTINCT, FROM, a_expr)),
	bindsLike(IS, sequence(a_expr, IS, NOT, DISTINCT, FROM, a_expr)),
	bindsLike(BETWEEN, sequence(a_expr, BETWEEN, opt_asymmetric, b_expr, AND, a_expr)),
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, BETWEEN, opt_asymmetric, b_expr, AND, a_expr)),
	bindsLike(BETWEEN, sequence(a_expr, BETWEEN, SYMMETRIC, b_expr, AND, a_expr)),
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, BETWEEN, SYMMETRIC, b_expr, AND, a_expr)),
	sequence(a_expr, IN, select_with_parens),
	sequence(a_expr, IN, '(', expr_list, ')'),
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, IN, select_with_parens)),
	sequence(a_expr, NOT_LA, IN, '(', expr_list, ')'),
	bindsLike(Op, sequence(a_expr, subquery_Op, sub_type, select_with_parens)),
	bindsLike(Op, sequence(a_expr, subquery_Op, sub_type, '(', a_expr, ')')),
	sequence(UNIQUE, opt_unique_null_treatment, select_with_parens),
	bindsLike(IS, sequence(a_expr, IS, DOCUMENT)),
	bindsLike(IS, sequence(a_expr, IS, NOT, DOCUMENT)),
	bindsLike(IS, sequence(a_expr, IS, NORMALIZED)),
	bindsLike(IS, sequence(a_expr, IS, unicode_normal_form, NORMALIZED)),
	bindsLike(IS, sequence(a_expr, IS, NOT, NORMALIZED)),
	bindsLike(IS, sequence(a_expr, IS, NOT, unicode_normal_form, NORMALIZED)),
	bindsLike(IS, sequence(a_expr, IS, json_predicate_type_constraint, json_key_uniqueness_constraint_opt)),
	/*
	 * Required by SQL/JSON, but there are conflicts
	| a_expr
		json_format_clause
		IS  json_predicate_type_constraint
			json_key_uniqueness_constraint_opt		%prec IS
		{
			$$ = makeJsonIsPredicate($1, $2, $4, $5, InvalidOid, @1);
		}
	*/
	bindsLike(IS, sequence(a_expr, IS, NOT, json_predicate_type_constraint, json_key_uniqueness_constraint_opt)),
	/*
	 * Required by SQL/JSON, but there are conflicts
	| a_expr
		json_format_clause
		IS NOT
			json_predicate_type_constraint
			json_key_uniqueness_constraint_opt		%prec IS
		{
			$$ = makeNotExpr(makeJsonIsPredicate($1, $2, $5, $6, InvalidOid, @1), @1);
		}
	*/
	DEFAULT,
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
// gram.y line 15726
export const b_expr = rule(() => choice(
	c_expr,
	sequence(b_expr, '::', Typename),
	bindsLike(UMINUS, sequence('+', b_expr)),
	bindsLike(UMINUS, sequence('-', b_expr)),
	sequence(b_expr, '+', b_expr),
	sequence(b_expr, '-', b_expr),
	sequence(b_expr, '*', b_expr),
	sequence(b_expr, '/', b_expr),
	sequence(b_expr, '%', b_expr),
	sequence(b_expr, '^', b_expr),
	sequence(b_expr, '<', b_expr),
	sequence(b_expr, '>', b_expr),
	sequence(b_expr, '=', b_expr),
	sequence(b_expr, '<=', b_expr),
	sequence(b_expr, '>=', b_expr),
	sequence(b_expr, '<>', b_expr),
	bindsLike(Op, sequence(b_expr, qual_Op, b_expr)),
	bindsLike(Op, sequence(qual_Op, b_expr)),
	bindsLike(IS, sequence(b_expr, IS, DISTINCT, FROM, b_expr)),
	bindsLike(IS, sequence(b_expr, IS, NOT, DISTINCT, FROM, b_expr)),
	bindsLike(IS, sequence(b_expr, IS, DOCUMENT)),
	bindsLike(IS, sequence(b_expr, IS, NOT, DOCUMENT)),
));

/*
 * Productions that can be used in both a_expr and b_expr.
 *
 * Note: productions that refer recursively to a_expr or b_expr mostly
 * cannot appear here.	However, it's OK to refer to a_exprs that occur
 * inside parentheses, such as function arguments; that cannot introduce
 * ambiguity to the b_expr syntax.
 */
// gram.y line 15791
export const c_expr = rule(() => choice(
	columnref,
	AexprConst,
	sequence(PARAM, opt_indirection),
	sequence('(', a_expr, ')', opt_indirection),
	case_expr,
	func_expr,
	bindsLike(UMINUS, select_with_parens),
	sequence(select_with_parens, indirection),
	sequence(EXISTS, select_with_parens),
	sequence(ARRAY, select_with_parens),
	sequence(ARRAY, array_expr),
	explicit_row,
	implicit_row,
	sequence(GROUPING, '(', expr_list, ')'),
));

// gram.y line 15928
export const func_application = rule(() => choice(
	sequence(func_name, '(', ')'),
	sequence(func_name, '(', func_arg_list, opt_sort_clause, ')'),
	sequence(func_name, '(', VARIADIC, func_arg_expr, opt_sort_clause, ')'),
	sequence(func_name, '(', func_arg_list, ',', VARIADIC, func_arg_expr, opt_sort_clause, ')'),
	sequence(func_name, '(', ALL, func_arg_list, opt_sort_clause, ')'),
	sequence(func_name, '(', DISTINCT, func_arg_list, opt_sort_clause, ')'),
	sequence(func_name, '(', '*', ')'),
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
// gram.y line 16017
export const func_expr = rule(() => choice(
	sequence(func_application, within_group_clause, filter_clause, null_treatment, over_clause),
	sequence(json_aggregate_func, filter_clause, over_clause),
	func_expr_common_subexpr,
));

/*
 * Like func_expr but does not accept WINDOW functions directly
 * (but they can still be contained in arguments for functions etc).
 * Use this when window expressions are not allowed, where needed to
 * disambiguate the grammar (e.g. in CREATE INDEX).
 */
// gram.y line 16074
export const func_expr_windowless = rule(() => choice(func_application, func_expr_common_subexpr, json_aggregate_func));

/*
 * Special expressions that are considered to be functions.
 */
// gram.y line 16083
export const func_expr_common_subexpr = rule(() => choice(
	sequence(COLLATION, FOR, '(', a_expr, ')'),
	CURRENT_DATE,
	CURRENT_TIME,
	sequence(CURRENT_TIME, '(', Iconst, ')'),
	CURRENT_TIMESTAMP,
	sequence(CURRENT_TIMESTAMP, '(', Iconst, ')'),
	LOCALTIME,
	sequence(LOCALTIME, '(', Iconst, ')'),
	LOCALTIMESTAMP,
	sequence(LOCALTIMESTAMP, '(', Iconst, ')'),
	CURRENT_ROLE,
	CURRENT_USER,
	SESSION_USER,
	SYSTEM_USER,
	USER,
	CURRENT_CATALOG,
	CURRENT_SCHEMA,
	sequence(CAST, '(', a_expr, AS, Typename, ')'),
	sequence(EXTRACT, '(', extract_list, ')'),
	sequence(NORMALIZE, '(', a_expr, ')'),
	sequence(NORMALIZE, '(', a_expr, ',', unicode_normal_form, ')'),
	sequence(OVERLAY, '(', overlay_list, ')'),
	sequence(OVERLAY, '(', func_arg_list_opt, ')'),
	sequence(POSITION, '(', position_list, ')'),
	sequence(SUBSTRING, '(', substr_list, ')'),
	sequence(SUBSTRING, '(', func_arg_list_opt, ')'),
	sequence(TREAT, '(', a_expr, AS, Typename, ')'),
	sequence(TRIM, '(', BOTH, trim_list, ')'),
	sequence(TRIM, '(', LEADING, trim_list, ')'),
	sequence(TRIM, '(', TRAILING, trim_list, ')'),
	sequence(TRIM, '(', trim_list, ')'),
	sequence(NULLIF, '(', a_expr, ',', a_expr, ')'),
	sequence(COALESCE, '(', expr_list, ')'),
	sequence(GREATEST, '(', expr_list, ')'),
	sequence(LEAST, '(', expr_list, ')'),
	sequence(XMLCONCAT, '(', expr_list, ')'),
	sequence(XMLELEMENT, '(', NAME, ColLabel, ')'),
	sequence(XMLELEMENT, '(', NAME, ColLabel, ',', xml_attributes, ')'),
	sequence(XMLELEMENT, '(', NAME, ColLabel, ',', expr_list, ')'),
	sequence(XMLELEMENT, '(', NAME, ColLabel, ',', xml_attributes, ',', expr_list, ')'),
	sequence(XMLEXISTS, '(', c_expr, xmlexists_argument, ')'),
	sequence(XMLFOREST, '(', labeled_expr_list, ')'),
	sequence(XMLPARSE, '(', document_or_content, a_expr, xml_whitespace_option, ')'),
	sequence(XMLPI, '(', NAME, ColLabel, ')'),
	sequence(XMLPI, '(', NAME, ColLabel, ',', a_expr, ')'),
	sequence(XMLROOT, '(', a_expr, ',', xml_root_version, opt_xml_root_standalone, ')'),
	sequence(XMLSERIALIZE, '(', document_or_content, a_expr, AS, SimpleTypename, xml_indent_option, ')'),
	sequence(JSON_OBJECT, '(', func_arg_list, ')'),
	sequence(JSON_OBJECT, '(', json_name_and_value_list, json_object_constructor_null_clause_opt, json_key_uniqueness_constraint_opt, json_returning_clause_opt, ')'),
	sequence(JSON_OBJECT, '(', json_returning_clause_opt, ')'),
	sequence(JSON_ARRAY, '(', json_value_expr_list, json_array_constructor_null_clause_opt, json_returning_clause_opt, ')'),
	sequence(JSON_ARRAY, '(', select_no_parens, json_format_clause_opt, json_returning_clause_opt, ')'),
	/* json_array_constructor_null_clause_opt */
	sequence(JSON_ARRAY, '(', json_returning_clause_opt, ')'),
	sequence(JSON, '(', json_value_expr, json_key_uniqueness_constraint_opt, ')'),
	sequence(JSON_SCALAR, '(', a_expr, ')'),
	sequence(JSON_SERIALIZE, '(', json_value_expr, json_returning_clause_opt, ')'),
	sequence(MERGE_ACTION, '(', ')'),
	sequence(JSON_QUERY, '(', json_value_expr, ',', a_expr, json_passing_clause_opt, json_returning_clause_opt, json_wrapper_behavior, json_quotes_clause_opt, json_behavior_clause_opt, ')'),
	sequence(JSON_EXISTS, '(', json_value_expr, ',', a_expr, json_passing_clause_opt, json_on_error_clause_opt, ')'),
	sequence(JSON_VALUE, '(', json_value_expr, ',', a_expr, json_passing_clause_opt, json_returning_clause_opt, json_behavior_clause_opt, ')'),
));

/*
 * SQL/XML support
 */
// gram.y line 16549
export const xml_root_version = rule(() => choice(sequence(VERSION, a_expr), sequence(VERSION, NO, VALUE)));

// gram.y line 16555
export const opt_xml_root_standalone = rule(() => optional(choice(
	sequence(',', STANDALONE, YES),
	sequence(',', STANDALONE, NO),
	sequence(',', STANDALONE, NO, VALUE),
)));

// gram.y line 16565
export const xml_attributes = rule(() => sequence(XMLATTRIBUTES, '(', labeled_expr_list, ')'));

// gram.y line 16568
export const labeled_expr_list = rule(() => list(labeled_expr, { separator: ',' }));

// gram.y line 16572
export const labeled_expr = rule(() => choice(sequence(a_expr, AS, ColLabel), a_expr));

// gram.y line 16590
export const document_or_content = rule(() => choice(DOCUMENT, CONTENT));

// gram.y line 16594
export const xml_indent_option = rule(() => optional(choice(INDENT, sequence(NO, INDENT))));

// gram.y line 16599
export const xml_whitespace_option = rule(() => optional(choice(
	sequence(PRESERVE, WHITESPACE),
	sequence(STRIP, WHITESPACE),
)));

/* We allow several variants for SQL and other compatibility. */
// gram.y line 16605
export const xmlexists_argument = rule(() => choice(
	sequence(PASSING, c_expr),
	sequence(PASSING, c_expr, xml_passing_mech),
	sequence(PASSING, xml_passing_mech, c_expr),
	sequence(PASSING, xml_passing_mech, c_expr, xml_passing_mech),
));

// gram.y line 16624
export const xml_passing_mech = rule(() => choice(sequence(BY, REF), sequence(BY, VALUE)));

/*****************************************************************************
 *
 * WAIT FOR LSN
 *
 *****************************************************************************/

// gram.y line 16635
export const WaitStmt = rule(() => sequence(WAIT, FOR, LSN, Sconst, opt_wait_with_clause));

// gram.y line 16646
export const opt_wait_with_clause = rule(() => optional(sequence(WITH, '(', utility_option_list, ')')));

/*
 * Aggregate decoration clauses
 */
// gram.y line 16654
export const within_group_clause = rule(() => optional(sequence(WITHIN, GROUP, '(', sort_clause, ')')));

// gram.y line 16659
export const filter_clause = rule(() => optional(sequence(FILTER, '(', WHERE, a_expr, ')')));

/*
 * Window Definitions
 */
// gram.y line 16668
export const null_treatment = rule(() => optional(choice(sequence(IGNORE, NULLS), sequence(RESPECT, NULLS))));

// gram.y line 16674
export const window_clause = rule(() => optional(sequence(WINDOW, window_definition_list)));

// gram.y line 16679
export const window_definition_list = rule(() => list(window_definition, { separator: ',' }));

// gram.y line 16685
export const window_definition = rule(() => sequence(ColId, AS, window_specification));

// gram.y line 16695
export const over_clause = rule(() => optional(choice(sequence(OVER, window_specification), sequence(OVER, ColId))));

// gram.y line 16715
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
// gram.y line 16743
export const opt_existing_window_name = rule(() => choice(ColId, bindsLike(Op, nothing)));

// gram.y line 16747
export const opt_partition_clause = rule(() => optional(sequence(PARTITION, BY, expr_list)));

/*
 * For frame clauses, we return a WindowDef, but only some fields are used:
 * frameOptions, startOffset, and endOffset.
 */
// gram.y line 16755
export const opt_frame_clause = rule(() => optional(choice(
	sequence(RANGE, frame_extent, opt_window_exclusion_clause),
	sequence(ROWS, frame_extent, opt_window_exclusion_clause),
	sequence(GROUPS, frame_extent, opt_window_exclusion_clause),
)));

// gram.y line 16791
export const frame_extent = rule(() => choice(frame_bound, sequence(BETWEEN, frame_bound, AND, frame_bound)));

/*
 * This is used for both frame start and frame end, with output set up on
 * the assumption it's frame start; the frame_extent productions must reject
 * invalid cases.
 */
// gram.y line 16854
export const frame_bound = rule(() => choice(
	sequence(UNBOUNDED, PRECEDING),
	sequence(UNBOUNDED, FOLLOWING),
	sequence(CURRENT, ROW),
	sequence(a_expr, PRECEDING),
	sequence(a_expr, FOLLOWING),
));

// gram.y line 16902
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
// gram.y line 16921
export const row = rule(() => choice(
	sequence(ROW, '(', expr_list, ')'),
	sequence(ROW, '(', ')'),
	sequence('(', expr_list, ',', a_expr, ')'),
));

// gram.y line 16926
export const explicit_row = rule(() => choice(sequence(ROW, '(', expr_list, ')'), sequence(ROW, '(', ')')));

// gram.y line 16930
export const implicit_row = rule(() => sequence('(', expr_list, ',', a_expr, ')'));

// gram.y line 16933
export const sub_type = rule(() => choice(ANY, SOME, ALL));

// gram.y line 16938
export const all_Op = rule(() => choice(Op, MathOp));

// gram.y line 16942
export const MathOp = rule(() => choice('+', '-', '*', '/', '%', '^', '<', '>', '=', '<=', '>=', '<>'));

// gram.y line 16956
export const qual_Op = rule(() => choice(Op, sequence(OPERATOR, '(', any_operator, ')')));

// gram.y line 16962
export const qual_all_Op = rule(() => choice(all_Op, sequence(OPERATOR, '(', any_operator, ')')));

// gram.y line 16969
export const subquery_Op = rule(() => choice(
	all_Op,
	sequence(OPERATOR, '(', any_operator, ')'),
	LIKE,
	sequence(NOT_LA, LIKE),
	ILIKE,
	sequence(NOT_LA, ILIKE),
));
/* cannot put SIMILAR TO here, because SIMILAR TO is a hack.
 * the regular expression is preprocessed by a function (similar_to_escape),
 * and the ~ operator for posix regular expressions is used.
 *        x SIMILAR TO y     ->    x ~ similar_to_escape(y)
 * this transformation is made on the fly by the parser upwards.
 * however the SubLink structure which handles any/some/all stuff
 * is not ready for such a thing.
 */

// gram.y line 16992
export const expr_list = rule(() => list(a_expr, { separator: ',' }));

/* function arguments can have names */
// gram.y line 17003
export const func_arg_list = rule(() => list(func_arg_expr, { separator: ',' }));

// gram.y line 17013
export const func_arg_expr = rule(() => choice(
	a_expr,
	sequence(param_name, ':=', a_expr),
	sequence(param_name, '=>', a_expr),
));

// gram.y line 17039
export const func_arg_list_opt = rule(() => optional(func_arg_list));

// gram.y line 17043
export const type_list = rule(() => list(Typename, { separator: ',' }));

// gram.y line 17047
export const array_expr = rule(() => choice(
	sequence('[', expr_list, ']'),
	sequence('[', array_expr_list, ']'),
	sequence('[', ']'),
));

// gram.y line 17061
export const array_expr_list = rule(() => list(array_expr, { separator: ',' }));

// gram.y line 17066
export const extract_list = rule(() => sequence(extract_arg, FROM, a_expr));

/* Allow delimited string Sconst in extract_arg as an SQL extension.
 * - thomas 2001-04-12
 */
// gram.y line 17076
export const extract_arg = rule(() => choice(IDENT, YEAR, MONTH, DAY, HOUR, MINUTE, SECOND, Sconst));

// gram.y line 17087
export const unicode_normal_form = rule(() => choice(NFC, NFD, NFKC, NFKD));

/* OVERLAY() arguments */
// gram.y line 17095
export const overlay_list = rule(() => choice(
	sequence(a_expr, PLACING, a_expr, FROM, a_expr, FOR, a_expr),
	sequence(a_expr, PLACING, a_expr, FROM, a_expr),
));

/* position_list uses b_expr not a_expr to avoid conflict with general IN */
// gram.y line 17109
export const position_list = rule(() => sequence(b_expr, IN, b_expr));

/*
 * SUBSTRING() arguments
 *
 * Note that SQL:1999 has both
 *     text FROM int FOR int
 * and
 *     text FROM pattern FOR escape
 *
 * In the parser we map them both to a call to the substring() function and
 * rely on type resolution to pick the right one.
 *
 * In SQL:2003, the second variant was changed to
 *     text SIMILAR pattern ESCAPE escape
 * We could in theory map that to a different function internally, but
 * since we still support the SQL:1999 version, we don't.  However,
 * ruleutils.c will reverse-list the call in the newer style.
 */
// gram.y line 17130
export const substr_list = rule(() => choice(
	sequence(a_expr, FROM, a_expr, FOR, a_expr),
	sequence(a_expr, FOR, a_expr, FROM, a_expr),
	sequence(a_expr, FROM, a_expr),
	sequence(a_expr, FOR, a_expr),
	sequence(a_expr, SIMILAR, a_expr, ESCAPE, a_expr),
));

// gram.y line 17174
export const trim_list = rule(() => choice(sequence(a_expr, FROM, expr_list), sequence(FROM, expr_list), expr_list));

/*
 * Define SQL-style CASE clause.
 * - Full specification
 *	CASE WHEN a = b THEN c ... ELSE d END
 * - Implicit argument
 *	CASE a WHEN b THEN c ... ELSE d END
 */
// gram.y line 17186
export const case_expr = rule(() => sequence(CASE, case_arg, when_clause_list, case_default, END));

/* There must be at least one */
// gram.y line 17199
export const when_clause_list = rule(() => list(when_clause));

// gram.y line 17205
export const when_clause = rule(() => sequence(WHEN, a_expr, THEN, a_expr));

// gram.y line 17217
export const case_default = rule(() => optional(sequence(ELSE, a_expr)));

// gram.y line 17222
export const case_arg = rule(() => optional(a_expr));

// gram.y line 17226
export const columnref = rule(() => choice(ColId, sequence(ColId, indirection)));

// gram.y line 17236
export const indirection_el = rule(() => choice(
	sequence('.', attr_name),
	sequence('.', '*'),
	sequence('[', a_expr, ']'),
	sequence('[', opt_slice_bound, ':', opt_slice_bound, ']'),
));

// gram.y line 17265
export const opt_slice_bound = rule(() => optional(a_expr));

// gram.y line 17270
export const indirection = rule(() => list(indirection_el));

// gram.y line 17275
export const opt_indirection = rule(() => choice(nothing, sequence(opt_indirection, indirection_el)));

// gram.y line 17280
export const opt_asymmetric = rule(() => optional(ASYMMETRIC));

/* SQL/JSON support */
// gram.y line 17285
export const json_passing_clause_opt = rule(() => optional(sequence(PASSING, json_arguments)));

// gram.y line 17290
export const json_arguments = rule(() => list(json_argument, { separator: ',' }));

// gram.y line 17295
export const json_argument = rule(() => sequence(json_value_expr, AS, ColLabel));

/* ARRAY is a noise word */
// gram.y line 17307
export const json_wrapper_behavior = rule(() => optional(choice(
	sequence(WITHOUT, WRAPPER),
	sequence(WITHOUT, ARRAY, WRAPPER),
	sequence(WITH, WRAPPER),
	sequence(WITH, ARRAY, WRAPPER),
	sequence(WITH, CONDITIONAL, ARRAY, WRAPPER),
	sequence(WITH, UNCONDITIONAL, ARRAY, WRAPPER),
	sequence(WITH, CONDITIONAL, WRAPPER),
	sequence(WITH, UNCONDITIONAL, WRAPPER),
)));

// gram.y line 17319
export const json_behavior = rule(() => choice(sequence(DEFAULT, a_expr), json_behavior_type));

// gram.y line 17326
export const json_behavior_type = rule(() => choice(
	ERROR,
	NULL,
	TRUE,
	FALSE,
	UNKNOWN,
	sequence(EMPTY, ARRAY),
	sequence(EMPTY, OBJECT),
	/* non-standard, for Oracle compatibility only */
	EMPTY,
));

// gram.y line 17338
export const json_behavior_clause_opt = rule(() => optional(choice(
	sequence(json_behavior, ON, EMPTY),
	sequence(json_behavior, ON, ERROR),
	sequence(json_behavior, ON, EMPTY, json_behavior, ON, ERROR),
)));

// gram.y line 17349
export const json_on_error_clause_opt = rule(() => optional(sequence(json_behavior, ON, ERROR)));

// gram.y line 17356
export const json_value_expr = rule(() => sequence(a_expr, json_format_clause_opt));

// gram.y line 17365
export const json_format_clause = rule(() => choice(
	sequence(FORMAT_LA, JSON, ENCODING, name),
	sequence(FORMAT_LA, JSON),
));

// gram.y line 17390
export const json_format_clause_opt = rule(() => optional(json_format_clause));

// gram.y line 17401
export const json_quotes_clause_opt = rule(() => optional(choice(
	sequence(KEEP, QUOTES, ON, SCALAR, STRING),
	sequence(KEEP, QUOTES),
	sequence(OMIT, QUOTES, ON, SCALAR, STRING),
	sequence(OMIT, QUOTES),
)));

// gram.y line 17409
export const json_returning_clause_opt = rule(() => optional(sequence(RETURNING, Typename, json_format_clause_opt)));

/*
 * We must assign the only-JSON production a precedence less than IDENT in
 * order to favor shifting over reduction when JSON is followed by VALUE_P,
 * OBJECT_P, or SCALAR.  (ARRAY doesn't need that treatment, because it's a
 * fully reserved word.)  Because json_predicate_type_constraint is always
 * followed by json_key_uniqueness_constraint_opt, we also need the only-JSON
 * production to have precedence less than WITH and WITHOUT.  UNBOUNDED isn't
 * really related to this syntax, but it's a convenient choice because it
 * already has a precedence less than IDENT for other reasons.
 */
// gram.y line 17432
export const json_predicate_type_constraint = rule(() => choice(
	bindsLike(UNBOUNDED, JSON),
	sequence(JSON, VALUE),
	sequence(JSON, ARRAY),
	sequence(JSON, OBJECT),
	sequence(JSON, SCALAR),
));

/*
 * KEYS is a noise word here.  To avoid shift/reduce conflicts, assign the
 * KEYS-less productions a precedence less than IDENT (i.e., less than KEYS).
 * This prevents reducing them when the next token is KEYS.
 */
// gram.y line 17445
export const json_key_uniqueness_constraint_opt = rule(() => choice(
	sequence(WITH, UNIQUE, KEYS),
	bindsLike(UNBOUNDED, sequence(WITH, UNIQUE)),
	sequence(WITHOUT, UNIQUE, KEYS),
	bindsLike(UNBOUNDED, sequence(WITHOUT, UNIQUE)),
	bindsLike(UNBOUNDED, nothing),
));

// gram.y line 17453
export const json_name_and_value_list = rule(() => list(json_name_and_value, { separator: ',' }));

// gram.y line 17460
export const json_name_and_value = rule(() => choice(
	/* Supporting this syntax seems to require major surgery
				KEY c_expr VALUE_P json_value_expr
					{ $$ = makeJsonKeyValue($2, $4); }
				|
	*/
	sequence(c_expr, VALUE, json_value_expr),
	sequence(a_expr, ':', json_value_expr),
));

/* empty means false for objects, true for arrays */
// gram.y line 17474
export const json_object_constructor_null_clause_opt = rule(() => optional(choice(
	sequence(NULL, ON, NULL),
	sequence(ABSENT, ON, NULL),
)));

// gram.y line 17480
export const json_array_constructor_null_clause_opt = rule(() => optional(choice(
	sequence(NULL, ON, NULL),
	sequence(ABSENT, ON, NULL),
)));

// gram.y line 17486
export const json_value_expr_list = rule(() => list(json_value_expr, { separator: ',' }));

// gram.y line 17491
export const json_aggregate_func = rule(() => choice(
	sequence(JSON_OBJECTAGG, '(', json_name_and_value, json_object_constructor_null_clause_opt, json_key_uniqueness_constraint_opt, json_returning_clause_opt, ')'),
	sequence(JSON_ARRAYAGG, '(', json_value_expr, json_array_aggregate_order_by_clause_opt, json_array_constructor_null_clause_opt, json_returning_clause_opt, ')'),
));

// gram.y line 17529
export const json_array_aggregate_order_by_clause_opt = rule(() => optional(sequence(ORDER, BY, sortby_list)));

/*****************************************************************************
 *
 *	target list for SELECT
 *
 *****************************************************************************/

// gram.y line 17540
export const opt_target_list = rule(() => optional(target_list));

// gram.y line 17544
export const target_list = rule(() => list(target_el, { separator: ',' }));

// gram.y line 17549
export const target_el = rule(() => choice(sequence(a_expr, AS, ColLabel), sequence(a_expr, BareColLabel), a_expr, '*'));

/*****************************************************************************
 *
 *	Names and constants
 *
 *****************************************************************************/

// gram.y line 17595
export const qualified_name_list = rule(() => list(qualified_name, { separator: ',' }));

/*
 * The production for a qualified relation name has to exactly match the
 * production for a qualified func_name, because in a FROM clause we cannot
 * tell which we are parsing until we see what comes after it ('(' for a
 * func_name, something else for a relation). Therefore we allow 'indirection'
 * which may contain subscripts, and reject that case in the C code.
 */
// gram.y line 17607
export const qualified_name = rule(() => choice(ColId, sequence(ColId, indirection)));

// gram.y line 17618
export const name_list = rule(() => list(name, { separator: ',' }));

// gram.y line 17625
export const name = rule(() => ColId);

// gram.y line 17627
export const attr_name = rule(() => ColLabel);

// gram.y line 17629
export const file_name = rule(() => Sconst);

/*
 * The production for a qualified func_name has to exactly match the
 * production for a qualified columnref, because we cannot tell which we
 * are parsing until we see what comes after it ('(' or Sconst for a func_name,
 * anything else for a columnref).  Therefore we allow 'indirection' which
 * may contain subscripts, and reject that case in the C code.  (If we
 * ever implement SQL99-like methods, such syntax may actually become legal!)
 */
// gram.y line 17639
export const func_name = rule(() => choice(type_function_name, sequence(ColId, indirection)));

/*
 * Constants
 */
// gram.y line 17652
export const AexprConst = rule(() => choice(
	Iconst,
	FCONST,
	Sconst,
	BCONST,
	XCONST,
	sequence(func_name, Sconst),
	sequence(func_name, '(', func_arg_list, opt_sort_clause, ')', Sconst),
	sequence(ConstTypename, Sconst),
	sequence(ConstInterval, Sconst, opt_interval),
	sequence(ConstInterval, '(', Iconst, ')', Sconst),
	TRUE,
	FALSE,
	NULL,
));

// gram.y line 17750
export const Iconst = rule(() => ICONST);

// gram.y line 17751
export const Sconst = rule(() => SCONST);

// gram.y line 17753
export const SignedIconst = rule(() => choice(Iconst, sequence('+', Iconst), sequence('-', Iconst)));

/* Role specifications */
// gram.y line 17759
export const RoleId = rule(() => RoleSpec);

// gram.y line 17800
export const RoleSpec = rule(() => choice(NonReservedWord, CURRENT_ROLE, CURRENT_USER, SESSION_USER));

// gram.y line 17842
export const role_list = rule(() => list(RoleSpec, { separator: ',' }));

/*****************************************************************************
 *
 * PL/pgSQL extensions
 *
 * You'd think a PL/pgSQL "expression" should be just an a_expr, but
 * historically it can include just about anything that can follow SELECT.
 * Therefore the returned struct is a SelectStmt.
 *****************************************************************************/

// gram.y line 17858
export const PLpgSQL_Expr = rule(() => sequence(opt_distinct_clause, opt_target_list, from_clause, where_clause, group_clause, having_clause, window_clause, opt_sort_clause, opt_select_limit, opt_for_locking_clause));

/*
 * PL/pgSQL Assignment statement: name opt_indirection := PLpgSQL_Expr
 */

// gram.y line 17895
export const PLAssignStmt = rule(() => sequence(plassign_target, opt_indirection, plassign_equals, PLpgSQL_Expr));

// gram.y line 17908
export const plassign_target = rule(() => choice(ColId, PARAM));

// gram.y line 17912
export const plassign_equals = rule(() => choice(':=', '='));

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

/* Column identifier --- names that can be column, table, etc names.
 */
// gram.y line 17930
export const ColId = rule(() => choice(IDENT, unreserved_keyword, col_name_keyword));

/* Type/function identifier --- names that can be type or function names.
 */
// gram.y line 17937
export const type_function_name = rule(() => choice(IDENT, unreserved_keyword, type_func_name_keyword));

/* Any not-fully-reserved word --- these names can be, eg, role names.
 */
// gram.y line 17944
export const NonReservedWord = rule(() => choice(IDENT, unreserved_keyword, col_name_keyword, type_func_name_keyword));

/* Column label --- allowed labels in "AS" clauses.
 * This presently includes *all* Postgres keywords.
 */
// gram.y line 17953
export const ColLabel = rule(() => choice(
	IDENT, unreserved_keyword, col_name_keyword, type_func_name_keyword, reserved_keyword,
));

/* Bare column label --- names that can be column labels without writing "AS".
 * This classification is orthogonal to the other keyword categories.
 */
// gram.y line 17963
export const BareColLabel = rule(() => choice(IDENT, bare_label_keyword));

/*
 * Keyword category lists.  Generally, every keyword present in
 * the Postgres grammar should appear in exactly one of these lists.
 *
 * Put a new keyword into the first list that it can go into without causing
 * shift or reduce conflicts.  The earlier lists define "less reserved"
 * categories of keywords.
 *
 * Make sure that each keyword's category in kwlist.h matches where
 * it is listed here.  (Someday we may be able to generate these lists and
 * kwlist.h's table from one source of truth.)
 */

/* "Unreserved" keywords --- available for use as any kind of name.
 */
// gram.y line 17983
export const unreserved_keyword = rule(() => choice(
	ABORT, ABSENT, ABSOLUTE, ACCESS, ACTION, ADD, ADMIN, AFTER, AGGREGATE, ALSO, ALTER, ALWAYS, ASENSITIVE, ASSERTION,
	ASSIGNMENT, AT, ATOMIC, ATTACH, ATTRIBUTE, BACKWARD, BEFORE, BEGIN, BREADTH, BY, CACHE, CALL, CALLED, CASCADE,
	CASCADED, CATALOG, CHAIN, CHARACTERISTICS, CHECKPOINT, CLASS, CLOSE, CLUSTER, COLUMNS, COMMENT, COMMENTS, COMMIT,
	COMMITTED, COMPRESSION, CONDITIONAL, CONFIGURATION, CONFLICT, CONNECTION, CONSTRAINTS, CONTENT, CONTINUE,
	CONVERSION, COPY, COST, CSV, CUBE, CURRENT, CURSOR, CYCLE, DATA, DATABASE, DAY, DEALLOCATE, DECLARE, DEFAULTS,
	DEFERRED, DEFINER, DELETE, DELIMITER, DELIMITERS, DEPENDS, DEPTH, DETACH, DICTIONARY, DISABLE, DISCARD, DOCUMENT,
	DOMAIN, DOUBLE, DROP, EACH, EMPTY, ENABLE, ENCODING, ENCRYPTED, ENFORCED, ENUM, ERROR, ESCAPE, EVENT, EXCLUDE,
	EXCLUDING, EXCLUSIVE, EXECUTE, EXPLAIN, EXPRESSION, EXTENSION, EXTERNAL, FAMILY, FILTER, FINALIZE, FIRST, FOLLOWING,
	FORCE, FORMAT, FORWARD, FUNCTION, FUNCTIONS, GENERATED, GLOBAL, GRANTED, GROUPS, HANDLER, HEADER, HOLD, HOUR,
	IDENTITY, IF, IGNORE, IMMEDIATE, IMMUTABLE, IMPLICIT, IMPORT, INCLUDE, INCLUDING, INCREMENT, INDENT, INDEX, INDEXES,
	INHERIT, INHERITS, INLINE, INPUT, INSENSITIVE, INSERT, INSTEAD, INVOKER, ISOLATION, KEEP, KEY, KEYS, LABEL,
	LANGUAGE, LARGE, LAST, LEAKPROOF, LEVEL, LISTEN, LOAD, LOCAL, LOCATION, LOCK, LOCKED, LOGGED, LSN, MAPPING, MATCH,
	MATCHED, MATERIALIZED, MAXVALUE, MERGE, METHOD, MINUTE, MINVALUE, MODE, MONTH, MOVE, NAME, NAMES, NESTED, NEW, NEXT,
	NFC, NFD, NFKC, NFKD, NO, NORMALIZED, NOTHING, NOTIFY, NOWAIT, NULLS, OBJECT, OBJECTS, OF, OFF, OIDS, OLD, OMIT,
	OPERATOR, OPTION, OPTIONS, ORDINALITY, OTHERS, OVER, OVERRIDING, OWNED, OWNER, PARALLEL, PARAMETER, PARSER, PARTIAL,
	PARTITION, PASSING, PASSWORD, PATH, PERIOD, PLAN, PLANS, POLICY, PRECEDING, PREPARE, PREPARED, PRESERVE, PRIOR,
	PRIVILEGES, PROCEDURAL, PROCEDURE, PROCEDURES, PROGRAM, PUBLICATION, QUOTE, QUOTES, RANGE, READ, REASSIGN,
	RECURSIVE, REF, REFERENCING, REFRESH, REINDEX, RELATIVE, RELEASE, RENAME, REPACK, REPEATABLE, REPLACE, REPLICA,
	RESET, RESPECT, RESTART, RESTRICT, RETURN, RETURNS, REVOKE, ROLE, ROLLBACK, ROLLUP, ROUTINE, ROUTINES, ROWS, RULE,
	SAVEPOINT, SCALAR, SCHEMA, SCHEMAS, SCROLL, SEARCH, SECOND, SECURITY, SEQUENCE, SEQUENCES, SERIALIZABLE, SERVER,
	SESSION, SET, SETS, SHARE, SHOW, SIMPLE, SKIP, SNAPSHOT, SOURCE, SQL, STABLE, STANDALONE, START, STATEMENT,
	STATISTICS, STDIN, STDOUT, STORAGE, STORED, STRICT, STRING, STRIP, SUBSCRIPTION, SUPPORT, SYSID, SYSTEM, TABLES,
	TABLESPACE, TARGET, TEMP, TEMPLATE, TEMPORARY, TEXT, TIES, TRANSACTION, TRANSFORM, TRIGGER, TRUNCATE, TRUSTED, TYPE,
	TYPES, UESCAPE, UNBOUNDED, UNCOMMITTED, UNCONDITIONAL, UNENCRYPTED, UNKNOWN, UNLISTEN, UNLOGGED, UNTIL, UPDATE,
	VACUUM, VALID, VALIDATE, VALIDATOR, VALUE, VARYING, VERSION, VIEW, VIEWS, VIRTUAL, VOLATILE, WAIT, WHITESPACE,
	WITHIN, WITHOUT, WORK, WRAPPER, WRITE, XML, YEAR, YES, ZONE,
));

/* Column identifier --- keywords that can be column, table, etc names.
 *
 * Many of these keywords will in fact be recognized as type or function
 * names too; but they have special productions for the purpose, and so
 * can't be treated as "generic" type or function names.
 *
 * The type names appearing here are not usable as function names
 * because they can be followed by '(' in typename productions, which
 * looks too much like a function call for an LR(1) parser.
 */
// gram.y line 18331
export const col_name_keyword = rule(() => choice(
	BETWEEN, BIGINT, BIT, BOOLEAN, CHAR, CHARACTER, COALESCE, DEC, DECIMAL, EXISTS, EXTRACT, FLOAT, GREATEST, GROUPING,
	INOUT, INT, INTEGER, INTERVAL, JSON, JSON_ARRAY, JSON_ARRAYAGG, JSON_EXISTS, JSON_OBJECT, JSON_OBJECTAGG,
	JSON_QUERY, JSON_SCALAR, JSON_SERIALIZE, JSON_TABLE, JSON_VALUE, LEAST, MERGE_ACTION, NATIONAL, NCHAR, NONE,
	NORMALIZE, NULLIF, NUMERIC, OUT, OVERLAY, POSITION, PRECISION, REAL, ROW, SETOF, SMALLINT, SUBSTRING, TIME,
	TIMESTAMP, TREAT, TRIM, VALUES, VARCHAR, XMLATTRIBUTES, XMLCONCAT, XMLELEMENT, XMLEXISTS, XMLFOREST, XMLNAMESPACES,
	XMLPARSE, XMLPI, XMLROOT, XMLSERIALIZE, XMLTABLE,
));

/* Type/function identifier --- keywords that can be type or function names.
 *
 * Most of these are keywords that are used as operators in expressions;
 * in general such keywords can't be column names because they would be
 * ambiguous with variables, but they are unambiguous as function identifiers.
 *
 * Do not include POSITION, SUBSTRING, etc here since they have explicit
 * productions in a_expr to support the goofy SQL9x argument syntax.
 * - thomas 2000-11-28
 */
// gram.y line 18407
export const type_func_name_keyword = rule(() => choice(
	AUTHORIZATION, BINARY, COLLATION, CONCURRENTLY, CROSS, CURRENT_SCHEMA, FREEZE, FULL, ILIKE, INNER, IS, ISNULL, JOIN,
	LEFT, LIKE, NATURAL, NOTNULL, OUTER, OVERLAPS, RIGHT, SIMILAR, TABLESAMPLE, VERBOSE,
));

/* Reserved keyword --- these keywords are usable only as a ColLabel.
 *
 * Keywords appear here if they could not be distinguished from variable,
 * type, or function names in some contexts.  Don't put things here unless
 * forced to.
 */
// gram.y line 18439
export const reserved_keyword = rule(() => choice(
	ALL, ANALYSE, ANALYZE, AND, ANY, ARRAY, AS, ASC, ASYMMETRIC, BOTH, CASE, CAST, CHECK, COLLATE, COLUMN, CONSTRAINT,
	CREATE, CURRENT_CATALOG, CURRENT_DATE, CURRENT_ROLE, CURRENT_TIME, CURRENT_TIMESTAMP, CURRENT_USER, DEFAULT,
	DEFERRABLE, DESC, DISTINCT, DO, ELSE, END, EXCEPT, FALSE, FETCH, FOR, FOREIGN, FROM, GRANT, GROUP, HAVING, IN,
	INITIALLY, INTERSECT, INTO, LATERAL, LEADING, LIMIT, LOCALTIME, LOCALTIMESTAMP, NOT, NULL, OFFSET, ON, ONLY, OR,
	ORDER, PLACING, PRIMARY, REFERENCES, RETURNING, SELECT, SESSION_USER, SOME, SYMMETRIC, SYSTEM_USER, TABLE, THEN, TO,
	TRAILING, TRUE, UNION, UNIQUE, USER, USING, VARIADIC, WHEN, WHERE, WINDOW, WITH,
));

/*
 * While all keywords can be used as column labels when preceded by AS,
 * not all of them can be used as a "bare" column label without AS.
 * Those that can be used as a bare label must be listed here,
 * in addition to appearing in one of the category lists above.
 *
 * Always add a new keyword to this list if possible.  Mark it BARE_LABEL
 * in kwlist.h if it is included here, or AS_LABEL if it is not.
 */
// gram.y line 18529
export const bare_label_keyword = rule(() => choice(
	ABORT, ABSENT, ABSOLUTE, ACCESS, ACTION, ADD, ADMIN, AFTER, AGGREGATE, ALL, ALSO, ALTER, ALWAYS, ANALYSE, ANALYZE,
	AND, ANY, ASC, ASENSITIVE, ASSERTION, ASSIGNMENT, ASYMMETRIC, AT, ATOMIC, ATTACH, ATTRIBUTE, AUTHORIZATION,
	BACKWARD, BEFORE, BEGIN, BETWEEN, BIGINT, BINARY, BIT, BOOLEAN, BOTH, BREADTH, BY, CACHE, CALL, CALLED, CASCADE,
	CASCADED, CASE, CAST, CATALOG, CHAIN, CHARACTERISTICS, CHECK, CHECKPOINT, CLASS, CLOSE, CLUSTER, COALESCE, COLLATE,
	COLLATION, COLUMN, COLUMNS, COMMENT, COMMENTS, COMMIT, COMMITTED, COMPRESSION, CONCURRENTLY, CONDITIONAL,
	CONFIGURATION, CONFLICT, CONNECTION, CONSTRAINT, CONSTRAINTS, CONTENT, CONTINUE, CONVERSION, COPY, COST, CROSS, CSV,
	CUBE, CURRENT, CURRENT_CATALOG, CURRENT_DATE, CURRENT_ROLE, CURRENT_SCHEMA, CURRENT_TIME, CURRENT_TIMESTAMP,
	CURRENT_USER, CURSOR, CYCLE, DATA, DATABASE, DEALLOCATE, DEC, DECIMAL, DECLARE, DEFAULT, DEFAULTS, DEFERRABLE,
	DEFERRED, DEFINER, DELETE, DELIMITER, DELIMITERS, DEPENDS, DEPTH, DESC, DETACH, DICTIONARY, DISABLE, DISCARD,
	DISTINCT, DO, DOCUMENT, DOMAIN, DOUBLE, DROP, EACH, ELSE, EMPTY, ENABLE, ENCODING, ENCRYPTED, END, ENFORCED, ENUM,
	ERROR, ESCAPE, EVENT, EXCLUDE, EXCLUDING, EXCLUSIVE, EXECUTE, EXISTS, EXPLAIN, EXPRESSION, EXTENSION, EXTERNAL,
	EXTRACT, FALSE, FAMILY, FINALIZE, FIRST, FLOAT, FOLLOWING, FORCE, FOREIGN, FORMAT, FORWARD, FREEZE, FULL, FUNCTION,
	FUNCTIONS, GENERATED, GLOBAL, GRANTED, GREATEST, GROUPING, GROUPS, HANDLER, HEADER, HOLD, IDENTITY, IF, ILIKE,
	IMMEDIATE, IMMUTABLE, IMPLICIT, IMPORT, IN, INCLUDE, INCLUDING, INCREMENT, INDENT, INDEX, INDEXES, INHERIT,
	INHERITS, INITIALLY, INLINE, INNER, INOUT, INPUT, INSENSITIVE, INSERT, INSTEAD, INT, INTEGER, INTERVAL, INVOKER, IS,
	ISOLATION, JOIN, JSON, JSON_ARRAY, JSON_ARRAYAGG, JSON_EXISTS, JSON_OBJECT, JSON_OBJECTAGG, JSON_QUERY, JSON_SCALAR,
	JSON_SERIALIZE, JSON_TABLE, JSON_VALUE, KEEP, KEY, KEYS, LABEL, LANGUAGE, LARGE, LAST, LATERAL, LEADING, LEAKPROOF,
	LEAST, LEFT, LEVEL, LIKE, LISTEN, LOAD, LOCAL, LOCALTIME, LOCALTIMESTAMP, LOCATION, LOCK, LOCKED, LOGGED, LSN,
	MAPPING, MATCH, MATCHED, MATERIALIZED, MAXVALUE, MERGE, MERGE_ACTION, METHOD, MINVALUE, MODE, MOVE, NAME, NAMES,
	NATIONAL, NATURAL, NCHAR, NESTED, NEW, NEXT, NFC, NFD, NFKC, NFKD, NO, NONE, NORMALIZE, NORMALIZED, NOT, NOTHING,
	NOTIFY, NOWAIT, NULL, NULLIF, NULLS, NUMERIC, OBJECT, OBJECTS, OF, OFF, OIDS, OLD, OMIT, ONLY, OPERATOR, OPTION,
	OPTIONS, OR, ORDINALITY, OTHERS, OUT, OUTER, OVERLAY, OVERRIDING, OWNED, OWNER, PARALLEL, PARAMETER, PARSER,
	PARTIAL, PARTITION, PASSING, PASSWORD, PATH, PERIOD, PLACING, PLAN, PLANS, POLICY, POSITION, PRECEDING, PREPARE,
	PREPARED, PRESERVE, PRIMARY, PRIOR, PRIVILEGES, PROCEDURAL, PROCEDURE, PROCEDURES, PROGRAM, PUBLICATION, QUOTE,
	QUOTES, RANGE, READ, REAL, REASSIGN, RECURSIVE, REF, REFERENCES, REFERENCING, REFRESH, REINDEX, RELATIVE, RELEASE,
	RENAME, REPACK, REPEATABLE, REPLACE, REPLICA, RESET, RESTART, RESTRICT, RETURN, RETURNS, REVOKE, RIGHT, ROLE,
	ROLLBACK, ROLLUP, ROUTINE, ROUTINES, ROW, ROWS, RULE, SAVEPOINT, SCALAR, SCHEMA, SCHEMAS, SCROLL, SEARCH, SECURITY,
	SELECT, SEQUENCE, SEQUENCES, SERIALIZABLE, SERVER, SESSION, SESSION_USER, SET, SETOF, SETS, SHARE, SHOW, SIMILAR,
	SIMPLE, SKIP, SMALLINT, SNAPSHOT, SOME, SOURCE, SQL, STABLE, STANDALONE, START, STATEMENT, STATISTICS, STDIN,
	STDOUT, STORAGE, STORED, STRICT, STRING, STRIP, SUBSCRIPTION, SUBSTRING, SUPPORT, SYMMETRIC, SYSID, SYSTEM,
	SYSTEM_USER, TABLE, TABLES, TABLESAMPLE, TABLESPACE, TARGET, TEMP, TEMPLATE, TEMPORARY, TEXT, THEN, TIES, TIME,
	TIMESTAMP, TRAILING, TRANSACTION, TRANSFORM, TREAT, TRIGGER, TRIM, TRUE, TRUNCATE, TRUSTED, TYPE, TYPES, UESCAPE,
	UNBOUNDED, UNCOMMITTED, UNCONDITIONAL, UNENCRYPTED, UNIQUE, UNKNOWN, UNLISTEN, UNLOGGED, UNTIL, UPDATE, USER, USING,
	VACUUM, VALID, VALIDATE, VALIDATOR, VALUE, VALUES, VARCHAR, VARIADIC, VERBOSE, VERSION, VIEW, VIEWS, VIRTUAL,
	VOLATILE, WAIT, WHEN, WHITESPACE, WORK, WRAPPER, WRITE, XML, XMLATTRIBUTES, XMLCONCAT, XMLELEMENT, XMLEXISTS,
	XMLFOREST, XMLNAMESPACES, XMLPARSE, XMLPI, XMLROOT, XMLSERIALIZE, XMLTABLE, YES, ZONE,
));

/** The Postgres grammar as gram.y defines it. The places of the declarations in this file give the numbers of the tokens and the rules. */
export const postgresGrammar: BaseGrammar = baseGrammar({
	modules: [postgres],
	start: parse_toplevel,
	precedence,
	expectedConflicts: 0,
	keywordCategories: {
		unreserved: { 'bare label': [unreserved_keyword, bare_label_keyword], 'as label': [unreserved_keyword] },
		column_name: { 'bare label': [col_name_keyword, bare_label_keyword], 'as label': [col_name_keyword] },
		type_function_name: { 'bare label': [type_func_name_keyword, bare_label_keyword], 'as label': [type_func_name_keyword] },
		reserved: { 'bare label': [reserved_keyword, bare_label_keyword], 'as label': [reserved_keyword] },
	},
	statementRules: [toplevel_stmt, stmt],
	modes: [MODE_TYPE_NAME, MODE_PLPGSQL_EXPR, MODE_PLPGSQL_ASSIGN1, MODE_PLPGSQL_ASSIGN2, MODE_PLPGSQL_ASSIGN3],
});
