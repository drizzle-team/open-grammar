// The keywords of INFORMATION_SCHEMA.KEYWORDS of the supported MariaDB versions (tests/mariadb/conformance/keywords.json)
// that the MySQL rules lack, and the keywords that MariaDB reserves in another way than MySQL. A word is reserved when
// every supported version knows it and none takes it as a column name. tests/mariadb/parse.test.ts checks this file
// against the list.
import { addAlternatives, keyword, removeAlternatives } from '../../../../generator/rules.ts';
import {
	ACCESSIBLE,
	alias_keyword,
	CUBE,
	DATABASE,
	EMPTY,
	FUNCTION,
	GENERATED,
	GET,
	JSON_TABLE,
	LAST_VALUE,
	OF,
	OFFSET,
	OPTION,
	RETURNING,
	ROW_NUMBER,
	SCHEMA,
	STATS_AUTO_RECALC,
	STATS_PERSISTENT,
	STATS_SAMPLE_PAGES,
	STORED,
	VIRTUAL,
} from '../../../mysql/grammar/keywords.ts';
import { SYSDATE } from '../../../mysql/grammar/tokens.ts';

export const ATOMIC = keyword('atomic', 'unreserved', 'bare label');
export const AUTHORIZATION = keyword('authorization', 'unreserved', 'bare label');
export const AUTHORS = keyword('authors', 'unreserved', 'bare label');
export const BODY = keyword('body', 'unreserved', 'bare label');
export const CHECKPOINT = keyword('checkpoint', 'unreserved', 'bare label');
export const CLOB = keyword('clob', 'unreserved', 'bare label');
export const COLUMN_ADD = keyword('column_add', 'unreserved', 'bare label');
export const COLUMN_CHECK = keyword('column_check', 'unreserved', 'bare label');
export const COLUMN_CREATE = keyword('column_create', 'unreserved', 'bare label');
export const COLUMN_DELETE = keyword('column_delete', 'unreserved', 'bare label');
export const COLUMN_GET = keyword('column_get', 'unreserved', 'bare label');
export const CONTRIBUTORS = keyword('contributors', 'unreserved', 'bare label');
export const CONVERSION = keyword('conversion', 'unreserved', 'bare label');
export const CURRENT_PATH = keyword('current_path', 'unreserved', 'bare label');
export const CURRENT_POS = keyword('current_pos', 'unreserved', 'bare label');
export const CURRENT_ROLE = keyword('current_role', 'reserved', 'as label');
export const CYCLE = keyword('cycle', 'unreserved', 'bare label');
export const DELETE_DOMAIN_ID = keyword('delete_domain_id', 'reserved', 'as label');
export const DENY = keyword('deny', 'unreserved', 'bare label');
export const DES_KEY_FILE = keyword('des_key_file', 'unreserved', 'bare label');
export const DO_DOMAIN_IDS = keyword('do_domain_ids', 'reserved', 'as label');
export const ELSIF = keyword('elsif', 'unreserved', 'bare label');
export const EXAMINED = keyword('examined', 'unreserved', 'bare label');
export const EXCEPTION = keyword('exception', 'unreserved', 'bare label');
export const FEDERATED = keyword('federated', 'unreserved', 'bare label');
export const GOTO = keyword('goto', 'unreserved', 'bare label');
export const HARD = keyword('hard', 'unreserved', 'bare label');
export const ID = keyword('id', 'unreserved', 'bare label');
export const IGNORED = keyword('ignored', 'unreserved', 'bare label');
export const IGNORE_DOMAIN_IDS = keyword('ignore_domain_ids', 'reserved', 'as label');
export const IMMEDIATE = keyword('immediate', 'unreserved', 'bare label');
export const INCREMENT = keyword('increment', 'unreserved', 'bare label');
export const ISOPEN = keyword('isopen', 'unreserved', 'bare label');
export const LASTVAL = keyword('lastval', 'unreserved', 'bare label');
export const MASTER_DEMOTE_TO_REPLICA = keyword('master_demote_to_replica', 'reserved', 'as label');
export const MASTER_DEMOTE_TO_SLAVE = keyword('master_demote_to_slave', 'reserved', 'as label');
export const MASTER_GTID_POS = keyword('master_gtid_pos', 'unreserved', 'bare label');
export const MASTER_SERVER_ID = keyword('master_server_id', 'unreserved', 'bare label');
export const MASTER_USE_GTID = keyword('master_use_gtid', 'unreserved', 'bare label');
export const MAX_STATEMENT_TIME = keyword('max_statement_time', 'unreserved', 'bare label');
export const MINUS = keyword('minus', 'unreserved', 'bare label');
export const MINVALUE = keyword('minvalue', 'unreserved', 'bare label');
export const MONITOR = keyword('monitor', 'unreserved', 'bare label');
export const MYSQL = keyword('mysql', 'unreserved', 'bare label');
export const NEXTVAL = keyword('nextval', 'unreserved', 'bare label');
export const NOCACHE = keyword('nocache', 'unreserved', 'bare label');
export const NOCOPY = keyword('nocopy', 'unreserved', 'bare label');
export const NOCYCLE = keyword('nocycle', 'unreserved', 'bare label');
export const NOMAXVALUE = keyword('nomaxvalue', 'unreserved', 'bare label');
export const NOMINVALUE = keyword('nominvalue', 'unreserved', 'bare label');
export const NOTFOUND = keyword('notfound', 'unreserved', 'bare label');
export const OBJECT = keyword('object', 'unreserved', 'bare label');
export const OLD_PASSWORD = keyword('old_password', 'unreserved', 'bare label');
export const OLD_VALUE = keyword('old_value', 'unreserved', 'bare label');
export const ONLINE = keyword('online', 'unreserved', 'bare label');
export const OVERLAPS = keyword('overlaps', 'unreserved', 'bare label');
export const PACKAGE = keyword('package', 'unreserved', 'bare label');
export const PAGE_CHECKSUM = keyword('page_checksum', 'reserved', 'as label');
export const PARSE_VCOL_EXPR = keyword('parse_vcol_expr', 'reserved', 'as label');
export const PERIOD = keyword('period', 'unreserved', 'bare label');
export const PERSISTENT = keyword('persistent', 'unreserved', 'bare label');
export const PORTION = keyword('portion', 'reserved', 'as label');
export const PREVIOUS = keyword('previous', 'unreserved', 'bare label');
export const RAISE = keyword('raise', 'unreserved', 'bare label');
export const RAW = keyword('raw', 'unreserved', 'bare label');
export const RECORD = keyword('record', 'unreserved', 'bare label');
export const REDOFILE = keyword('redofile', 'unreserved', 'bare label');
export const REF = keyword('ref', 'unreserved', 'bare label');
export const REF_SYSTEM_ID = keyword('ref_system_id', 'reserved', 'as label');
export const REPLAY = keyword('replay', 'unreserved', 'bare label');
export const REPLICA_POS = keyword('replica_pos', 'unreserved', 'bare label');
export const ROWCOUNT = keyword('rowcount', 'unreserved', 'bare label');
export const ROWNUM = keyword('rownum', 'unreserved', 'bare label');
export const ROWTYPE = keyword('rowtype', 'unreserved', 'bare label');
export const SCALAR = keyword('scalar', 'unreserved', 'bare label');
export const SEQUENCE = keyword('sequence', 'unreserved', 'bare label');
export const SETVAL = keyword('setval', 'unreserved', 'bare label');
export const SLAVES = keyword('slaves', 'unreserved', 'bare label');
export const SLAVE_POS = keyword('slave_pos', 'unreserved', 'bare label');
export const SOFT = keyword('soft', 'unreserved', 'bare label');
export const SQL_CACHE = keyword('sql_cache', 'unreserved', 'bare label');
export const STAGE = keyword('stage', 'unreserved', 'bare label');
export const STATEMENT = keyword('statement', 'unreserved', 'bare label');
export const SYSTEM_TIME = keyword('system_time', 'unreserved', 'bare label');
export const THREADS = keyword('threads', 'unreserved', 'bare label');
export const TRANSACTIONAL = keyword('transactional', 'unreserved', 'bare label');
export const VARCHAR2 = keyword('varchar2', 'unreserved', 'bare label');
export const VERSIONING = keyword('versioning', 'unreserved', 'bare label');
export const VIA = keyword('via', 'unreserved', 'bare label');
export const WITHIN = keyword('within', 'unreserved', 'bare label');

/** MariaDB reserves these words, and MySQL does not. */
export const reservedWords = removeAlternatives(
	alias_keyword,
	OFFSET,
	RETURNING,
	STATS_AUTO_RECALC,
	STATS_PERSISTENT,
	STATS_SAMPLE_PAGES,
);

/**
 * MySQL reserves these words, and some supported MariaDB version takes them as a name and as an alias without AS. ROW,
 * SYSTEM and WINDOW are left out, because they start a part of a statement after a name. SQL_BUFFER_RESULT and
 * SQL_NO_CACHE are left out, as in MySQL, because after SELECT they would be ambiguous with the options of SELECT.
 */
export const nameWords = addAlternatives(
	alias_keyword,
	ACCESSIBLE,
	CUBE,
	DATABASE,
	EMPTY,
	FUNCTION,
	GENERATED,
	GET,
	JSON_TABLE,
	LAST_VALUE,
	OF,
	OPTION,
	ROW_NUMBER,
	SCHEMA,
	STORED,
	VIRTUAL,
	SYSDATE,
);
