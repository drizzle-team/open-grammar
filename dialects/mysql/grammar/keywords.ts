// The keywords of INFORMATION_SCHEMA.KEYWORDS of the supported versions (tests/mysql/conformance/keywords.json).
// A word is reserved when every supported version reserves it. tests/mysql/parse.test.ts checks this file against the list.
import { choice, rule, token } from '../../../generator/rules.ts';

export const ABSENT = token('ABSENT');
export const ACCESSIBLE = token('ACCESSIBLE');
export const ACCOUNT = token('ACCOUNT');
export const ACTION = token('ACTION');
export const ACTIVE = token('ACTIVE');
export const ADD = token('ADD');
export const ADMIN = token('ADMIN');
export const AFTER = token('AFTER');
export const AGAINST = token('AGAINST');
export const AGGREGATE = token('AGGREGATE');
export const ALGORITHM = token('ALGORITHM');
export const ALL = token('ALL');
export const ALLOW_MISSING_FILES = token('ALLOW_MISSING_FILES');
export const ALTER = token('ALTER');
export const ALWAYS = token('ALWAYS');
export const ANALYZE = token('ANALYZE');
export const AND = token('AND');
export const ANY = token('ANY');
export const ARRAY = token('ARRAY');
export const AS = token('AS');
export const ASC = token('ASC');
export const ASCII = token('ASCII');
export const ASENSITIVE = token('ASENSITIVE');
export const ASSIGN_GTIDS_TO_ANONYMOUS_TRANSACTIONS = token('ASSIGN_GTIDS_TO_ANONYMOUS_TRANSACTIONS');
export const AT = token('AT');
export const ATTRIBUTE = token('ATTRIBUTE');
export const AUTHENTICATION = token('AUTHENTICATION');
export const AUTO = token('AUTO');
export const AUTOEXTEND_SIZE = token('AUTOEXTEND_SIZE');
export const AUTO_INCREMENT = token('AUTO_INCREMENT');
export const AUTO_REFRESH = token('AUTO_REFRESH');
export const AUTO_REFRESH_SOURCE = token('AUTO_REFRESH_SOURCE');
export const AVG = token('AVG');
export const AVG_ROW_LENGTH = token('AVG_ROW_LENGTH');
export const BACKUP = token('BACKUP');
export const BEFORE = token('BEFORE');
export const BEGIN = token('BEGIN');
export const BERNOULLI = token('BERNOULLI');
export const BETWEEN = token('BETWEEN');
export const BIGINT = token('BIGINT');
export const BINARY = token('BINARY');
export const BINLOG = token('BINLOG');
export const BIT = token('BIT');
export const BLOB = token('BLOB');
export const BLOCK = token('BLOCK');
export const BOOL = token('BOOL');
export const BOOLEAN = token('BOOLEAN');
export const BOTH = token('BOTH');
export const BTREE = token('BTREE');
export const BUCKETS = token('BUCKETS');
export const BULK = token('BULK');
export const BY = token('BY');
export const BYTE = token('BYTE');
export const CACHE = token('CACHE');
export const CALL = token('CALL');
export const CASCADE = token('CASCADE');
export const CASCADED = token('CASCADED');
export const CASE = token('CASE');
export const CATALOG_NAME = token('CATALOG_NAME');
export const CHAIN = token('CHAIN');
export const CHALLENGE_RESPONSE = token('CHALLENGE_RESPONSE');
export const CHANGE = token('CHANGE');
export const CHANGED = token('CHANGED');
export const CHANNEL = token('CHANNEL');
export const CHAR = token('CHAR');
export const CHARACTER = token('CHARACTER');
export const CHARSET = token('CHARSET');
export const CHECK = token('CHECK');
export const CHECKSUM = token('CHECKSUM');
export const CIPHER = token('CIPHER');
export const CLASS_ORIGIN = token('CLASS_ORIGIN');
export const CLIENT = token('CLIENT');
export const CLONE = token('CLONE');
export const CLOSE = token('CLOSE');
export const COALESCE = token('COALESCE');
export const CODE = token('CODE');
export const COLLATE = token('COLLATE');
export const COLLATION = token('COLLATION');
export const COLUMN = token('COLUMN');
export const COLUMNS = token('COLUMNS');
export const COLUMN_FORMAT = token('COLUMN_FORMAT');
export const COLUMN_NAME = token('COLUMN_NAME');
export const COMMENT = token('COMMENT');
export const COMMIT = token('COMMIT');
export const COMMITTED = token('COMMITTED');
export const COMPACT = token('COMPACT');
export const COMPLETION = token('COMPLETION');
export const COMPONENT = token('COMPONENT');
export const COMPRESSED = token('COMPRESSED');
export const COMPRESSION = token('COMPRESSION');
export const CONCURRENT = token('CONCURRENT');
export const CONDITION = token('CONDITION');
export const CONNECTION = token('CONNECTION');
export const CONSISTENT = token('CONSISTENT');
export const CONSTRAINT = token('CONSTRAINT');
export const CONSTRAINT_CATALOG = token('CONSTRAINT_CATALOG');
export const CONSTRAINT_NAME = token('CONSTRAINT_NAME');
export const CONSTRAINT_SCHEMA = token('CONSTRAINT_SCHEMA');
export const CONTAINS = token('CONTAINS');
export const CONTEXT = token('CONTEXT');
export const CONTINUE = token('CONTINUE');
export const CONVERT = token('CONVERT');
export const CPU = token('CPU');
export const CREATE = token('CREATE');
export const CROSS = token('CROSS');
export const CUBE = token('CUBE');
export const CUME_DIST = token('CUME_DIST');
export const CURRENT = token('CURRENT');
export const CURRENT_DATE = token('CURRENT_DATE');
export const CURRENT_TIME = token('CURRENT_TIME');
export const CURRENT_TIMESTAMP = token('CURRENT_TIMESTAMP');
export const CURRENT_USER = token('CURRENT_USER');
export const CURSOR = token('CURSOR');
export const CURSOR_NAME = token('CURSOR_NAME');
export const DATA = token('DATA');
export const DATABASE = token('DATABASE');
export const DATABASES = token('DATABASES');
export const DATAFILE = token('DATAFILE');
export const DATE = token('DATE');
export const DATETIME = token('DATETIME');
export const DAY = token('DAY');
export const DAY_HOUR = token('DAY_HOUR');
export const DAY_MICROSECOND = token('DAY_MICROSECOND');
export const DAY_MINUTE = token('DAY_MINUTE');
export const DAY_SECOND = token('DAY_SECOND');
export const DEALLOCATE = token('DEALLOCATE');
export const DEC = token('DEC');
export const DECIMAL = token('DECIMAL');
export const DECLARE = token('DECLARE');
export const DEFAULT = token('DEFAULT');
export const DEFAULT_AUTH = token('DEFAULT_AUTH');
export const DEFINER = token('DEFINER');
export const DEFINITION = token('DEFINITION');
export const DELAYED = token('DELAYED');
export const DELAY_KEY_WRITE = token('DELAY_KEY_WRITE');
export const DELETE = token('DELETE');
export const DENSE_RANK = token('DENSE_RANK');
export const DESC = token('DESC');
export const DESCRIBE = token('DESCRIBE');
export const DESCRIPTION = token('DESCRIPTION');
export const DETERMINISTIC = token('DETERMINISTIC');
export const DIAGNOSTICS = token('DIAGNOSTICS');
export const DIRECTORY = token('DIRECTORY');
export const DISABLE = token('DISABLE');
export const DISCARD = token('DISCARD');
export const DISK = token('DISK');
export const DISTINCT = token('DISTINCT');
export const DISTINCTROW = token('DISTINCTROW');
export const DIV = token('DIV');
export const DO = token('DO');
export const DOUBLE = token('DOUBLE');
export const DROP = token('DROP');
export const DUAL = token('DUAL');
export const DUALITY = token('DUALITY');
export const DUMPFILE = token('DUMPFILE');
export const DUPLICATE = token('DUPLICATE');
export const DYNAMIC = token('DYNAMIC');
export const EACH = token('EACH');
export const ELSE = token('ELSE');
export const ELSEIF = token('ELSEIF');
export const EMPTY = token('EMPTY');
export const ENABLE = token('ENABLE');
export const ENCLOSED = token('ENCLOSED');
export const ENCRYPTION = token('ENCRYPTION');
export const END = token('END');
export const ENDS = token('ENDS');
export const ENFORCED = token('ENFORCED');
export const ENGINE = token('ENGINE');
export const ENGINES = token('ENGINES');
export const ENGINE_ATTRIBUTE = token('ENGINE_ATTRIBUTE');
export const ENUM = token('ENUM');
export const ERROR = token('ERROR');
export const ERRORS = token('ERRORS');
export const ESCAPE = token('ESCAPE');
export const ESCAPED = token('ESCAPED');
export const EVENT = token('EVENT');
export const EVENTS = token('EVENTS');
export const EVERY = token('EVERY');
export const EXCEPT = token('EXCEPT');
export const EXCHANGE = token('EXCHANGE');
export const EXCLUDE = token('EXCLUDE');
export const EXECUTE = token('EXECUTE');
export const EXISTS = token('EXISTS');
export const EXIT = token('EXIT');
export const EXPANSION = token('EXPANSION');
export const EXPIRE = token('EXPIRE');
export const EXPLAIN = token('EXPLAIN');
export const EXPORT = token('EXPORT');
export const EXTENDED = token('EXTENDED');
export const EXTENT_SIZE = token('EXTENT_SIZE');
export const EXTERNAL = token('EXTERNAL');
export const EXTERNAL_FORMAT = token('EXTERNAL_FORMAT');
export const FACTOR = token('FACTOR');
export const FAILED_LOGIN_ATTEMPTS = token('FAILED_LOGIN_ATTEMPTS');
export const FALSE = token('FALSE');
export const FAST = token('FAST');
export const FAULTS = token('FAULTS');
export const FETCH = token('FETCH');
export const FIELDS = token('FIELDS');
export const FILE = token('FILE');
export const FILES = token('FILES');
export const FILE_BLOCK_SIZE = token('FILE_BLOCK_SIZE');
export const FILE_FORMAT = token('FILE_FORMAT');
export const FILE_NAME = token('FILE_NAME');
export const FILE_PATTERN = token('FILE_PATTERN');
export const FILE_PREFIX = token('FILE_PREFIX');
export const FILTER = token('FILTER');
export const FINISH = token('FINISH');
export const FIRST = token('FIRST');
export const FIRST_VALUE = token('FIRST_VALUE');
export const FIXED = token('FIXED');
export const FLOAT = token('FLOAT');
export const FLOAT4 = token('FLOAT4');
export const FLOAT8 = token('FLOAT8');
export const FLUSH = token('FLUSH');
export const FOLLOWING = token('FOLLOWING');
export const FOLLOWS = token('FOLLOWS');
export const FOR = token('FOR');
export const FORCE = token('FORCE');
export const FOREIGN = token('FOREIGN');
export const FORMAT = token('FORMAT');
export const FOUND = token('FOUND');
export const FROM = token('FROM');
export const FULL = token('FULL');
export const FULLTEXT = token('FULLTEXT');
export const FUNCTION = token('FUNCTION');
export const GENERAL = token('GENERAL');
export const GENERATE = token('GENERATE');
export const GENERATED = token('GENERATED');
export const GEOMCOLLECTION = token('GEOMCOLLECTION');
export const GEOMETRY = token('GEOMETRY');
export const GEOMETRYCOLLECTION = token('GEOMETRYCOLLECTION');
export const GET = token('GET');
export const GET_FORMAT = token('GET_FORMAT');
export const GET_MASTER_PUBLIC_KEY = token('GET_MASTER_PUBLIC_KEY');
export const GET_SOURCE_PUBLIC_KEY = token('GET_SOURCE_PUBLIC_KEY');
export const GLOBAL = token('GLOBAL');
export const GRANT = token('GRANT');
export const GRANTS = token('GRANTS');
export const GROUP = token('GROUP');
export const GROUPING = token('GROUPING');
export const GROUPS = token('GROUPS');
export const GROUP_REPLICATION = token('GROUP_REPLICATION');
export const GTIDS = token('GTIDS');
export const GTID_ONLY = token('GTID_ONLY');
export const GUIDED = token('GUIDED');
export const HANDLER = token('HANDLER');
export const HASH = token('HASH');
export const HAVING = token('HAVING');
export const HEADER = token('HEADER');
export const HELP = token('HELP');
export const HIGH_PRIORITY = token('HIGH_PRIORITY');
export const HISTOGRAM = token('HISTOGRAM');
export const HISTORY = token('HISTORY');
export const HOST = token('HOST');
export const HOSTS = token('HOSTS');
export const HOUR = token('HOUR');
export const HOUR_MICROSECOND = token('HOUR_MICROSECOND');
export const HOUR_MINUTE = token('HOUR_MINUTE');
export const HOUR_SECOND = token('HOUR_SECOND');
export const IDENTIFIED = token('IDENTIFIED');
export const IF = token('IF');
export const IGNORE = token('IGNORE');
export const IGNORE_SERVER_IDS = token('IGNORE_SERVER_IDS');
export const IMPORT = token('IMPORT');
export const IN = token('IN');
export const INACTIVE = token('INACTIVE');
export const INDEX = token('INDEX');
export const INDEXES = token('INDEXES');
export const INFILE = token('INFILE');
export const INITIAL = token('INITIAL');
export const INITIAL_SIZE = token('INITIAL_SIZE');
export const INITIATE = token('INITIATE');
export const INNER = token('INNER');
export const INOUT = token('INOUT');
export const INSENSITIVE = token('INSENSITIVE');
export const INSERT = token('INSERT');
export const INSERT_METHOD = token('INSERT_METHOD');
export const INSTALL = token('INSTALL');
export const INSTANCE = token('INSTANCE');
export const INT = token('INT');
export const INT1 = token('INT1');
export const INT2 = token('INT2');
export const INT3 = token('INT3');
export const INT4 = token('INT4');
export const INT8 = token('INT8');
export const INTEGER = token('INTEGER');
export const INTERSECT = token('INTERSECT');
export const INTERVAL = token('INTERVAL');
export const INTO = token('INTO');
export const INVISIBLE = token('INVISIBLE');
export const INVOKER = token('INVOKER');
export const IO = token('IO');
export const IO_AFTER_GTIDS = token('IO_AFTER_GTIDS');
export const IO_BEFORE_GTIDS = token('IO_BEFORE_GTIDS');
export const IO_THREAD = token('IO_THREAD');
export const IPC = token('IPC');
export const IS = token('IS');
export const ISOLATION = token('ISOLATION');
export const ISSUER = token('ISSUER');
export const ITERATE = token('ITERATE');
export const JOIN = token('JOIN');
export const JSON = token('JSON');
export const JSON_TABLE = token('JSON_TABLE');
export const JSON_VALUE = token('JSON_VALUE');
export const KEY = token('KEY');
export const KEYRING = token('KEYRING');
export const KEYS = token('KEYS');
export const KEY_BLOCK_SIZE = token('KEY_BLOCK_SIZE');
export const KILL = token('KILL');
export const LAG = token('LAG');
export const LANGUAGE = token('LANGUAGE');
export const LAST = token('LAST');
export const LAST_VALUE = token('LAST_VALUE');
export const LATERAL = token('LATERAL');
export const LEAD = token('LEAD');
export const LEADING = token('LEADING');
export const LEAVE = token('LEAVE');
export const LEAVES = token('LEAVES');
export const LEFT = token('LEFT');
export const LESS = token('LESS');
export const LEVEL = token('LEVEL');
export const LIBRARY = token('LIBRARY');
export const LIKE = token('LIKE');
export const LIMIT = token('LIMIT');
export const LINEAR = token('LINEAR');
export const LINES = token('LINES');
export const LINESTRING = token('LINESTRING');
export const LIST = token('LIST');
export const LOAD = token('LOAD');
export const LOCAL = token('LOCAL');
export const LOCALTIME = token('LOCALTIME');
export const LOCALTIMESTAMP = token('LOCALTIMESTAMP');
export const LOCK = token('LOCK');
export const LOCKED = token('LOCKED');
export const LOCKS = token('LOCKS');
export const LOG = token('LOG');
export const LOGFILE = token('LOGFILE');
export const LOGS = token('LOGS');
export const LONG = token('LONG');
export const LONGBLOB = token('LONGBLOB');
export const LONGTEXT = token('LONGTEXT');
export const LOOP = token('LOOP');
export const LOW_PRIORITY = token('LOW_PRIORITY');
export const MANUAL = token('MANUAL');
export const MASKING = token('MASKING');
export const MASTER = token('MASTER');
export const MASTER_AUTO_POSITION = token('MASTER_AUTO_POSITION');
export const MASTER_BIND = token('MASTER_BIND');
export const MASTER_COMPRESSION_ALGORITHMS = token('MASTER_COMPRESSION_ALGORITHMS');
export const MASTER_CONNECT_RETRY = token('MASTER_CONNECT_RETRY');
export const MASTER_DELAY = token('MASTER_DELAY');
export const MASTER_HEARTBEAT_PERIOD = token('MASTER_HEARTBEAT_PERIOD');
export const MASTER_HOST = token('MASTER_HOST');
export const MASTER_LOG_FILE = token('MASTER_LOG_FILE');
export const MASTER_LOG_POS = token('MASTER_LOG_POS');
export const MASTER_PASSWORD = token('MASTER_PASSWORD');
export const MASTER_PORT = token('MASTER_PORT');
export const MASTER_PUBLIC_KEY_PATH = token('MASTER_PUBLIC_KEY_PATH');
export const MASTER_RETRY_COUNT = token('MASTER_RETRY_COUNT');
export const MASTER_SSL = token('MASTER_SSL');
export const MASTER_SSL_CA = token('MASTER_SSL_CA');
export const MASTER_SSL_CAPATH = token('MASTER_SSL_CAPATH');
export const MASTER_SSL_CERT = token('MASTER_SSL_CERT');
export const MASTER_SSL_CIPHER = token('MASTER_SSL_CIPHER');
export const MASTER_SSL_CRL = token('MASTER_SSL_CRL');
export const MASTER_SSL_CRLPATH = token('MASTER_SSL_CRLPATH');
export const MASTER_SSL_KEY = token('MASTER_SSL_KEY');
export const MASTER_SSL_VERIFY_SERVER_CERT = token('MASTER_SSL_VERIFY_SERVER_CERT');
export const MASTER_TLS_CIPHERSUITES = token('MASTER_TLS_CIPHERSUITES');
export const MASTER_TLS_VERSION = token('MASTER_TLS_VERSION');
export const MASTER_USER = token('MASTER_USER');
export const MASTER_ZSTD_COMPRESSION_LEVEL = token('MASTER_ZSTD_COMPRESSION_LEVEL');
export const MATCH = token('MATCH');
export const MATERIALIZED = token('MATERIALIZED');
export const MAXVALUE = token('MAXVALUE');
export const MAX_CONNECTIONS_PER_HOUR = token('MAX_CONNECTIONS_PER_HOUR');
export const MAX_QUERIES_PER_HOUR = token('MAX_QUERIES_PER_HOUR');
export const MAX_ROWS = token('MAX_ROWS');
export const MAX_SIZE = token('MAX_SIZE');
export const MAX_UPDATES_PER_HOUR = token('MAX_UPDATES_PER_HOUR');
export const MAX_USER_CONNECTIONS = token('MAX_USER_CONNECTIONS');
export const MEDIUM = token('MEDIUM');
export const MEDIUMBLOB = token('MEDIUMBLOB');
export const MEDIUMINT = token('MEDIUMINT');
export const MEDIUMTEXT = token('MEDIUMTEXT');
export const MEMBER = token('MEMBER');
export const MEMORY = token('MEMORY');
export const MERGE = token('MERGE');
export const MESSAGE_TEXT = token('MESSAGE_TEXT');
export const MICROSECOND = token('MICROSECOND');
export const MIDDLEINT = token('MIDDLEINT');
export const MIGRATE = token('MIGRATE');
export const MINUTE = token('MINUTE');
export const MINUTE_MICROSECOND = token('MINUTE_MICROSECOND');
export const MINUTE_SECOND = token('MINUTE_SECOND');
export const MIN_ROWS = token('MIN_ROWS');
export const MOD = token('MOD');
export const MODE = token('MODE');
export const MODIFIES = token('MODIFIES');
export const MODIFY = token('MODIFY');
export const MONTH = token('MONTH');
export const MULTILINESTRING = token('MULTILINESTRING');
export const MULTIPOINT = token('MULTIPOINT');
export const MULTIPOLYGON = token('MULTIPOLYGON');
export const MUTEX = token('MUTEX');
export const MYSQL_ERRNO = token('MYSQL_ERRNO');
export const NAME = token('NAME');
export const NAMES = token('NAMES');
export const NATIONAL = token('NATIONAL');
export const NATURAL = token('NATURAL');
export const NCHAR = token('NCHAR');
export const NDB = token('NDB');
export const NDBCLUSTER = token('NDBCLUSTER');
export const NESTED = token('NESTED');
export const NETWORK_NAMESPACE = token('NETWORK_NAMESPACE');
export const NEVER = token('NEVER');
export const NEW = token('NEW');
export const NEXT = token('NEXT');
export const NO = token('NO');
export const NODEGROUP = token('NODEGROUP');
export const NONE = token('NONE');
export const NOT = token('NOT');
export const NOWAIT = token('NOWAIT');
export const NO_WAIT = token('NO_WAIT');
export const NO_WRITE_TO_BINLOG = token('NO_WRITE_TO_BINLOG');
export const NTH_VALUE = token('NTH_VALUE');
export const NTILE = token('NTILE');
export const NULL = token('NULL');
export const NULLS = token('NULLS');
export const NUMBER = token('NUMBER');
export const NUMERIC = token('NUMERIC');
export const NVARCHAR = token('NVARCHAR');
export const OF = token('OF');
export const OFF = token('OFF');
export const OFFSET = token('OFFSET');
export const OJ = token('OJ');
export const OLD = token('OLD');
export const ON = token('ON');
export const ONE = token('ONE');
export const ONLY = token('ONLY');
export const OPEN = token('OPEN');
export const OPTIMIZE = token('OPTIMIZE');
export const OPTIMIZER_COSTS = token('OPTIMIZER_COSTS');
export const OPTION = token('OPTION');
export const OPTIONAL = token('OPTIONAL');
export const OPTIONALLY = token('OPTIONALLY');
export const OPTIONS = token('OPTIONS');
export const OR = token('OR');
export const ORDER = token('ORDER');
export const ORDINALITY = token('ORDINALITY');
export const ORGANIZATION = token('ORGANIZATION');
export const OTHERS = token('OTHERS');
export const OUT = token('OUT');
export const OUTER = token('OUTER');
export const OUTFILE = token('OUTFILE');
export const OVER = token('OVER');
export const OWNER = token('OWNER');
export const PACK_KEYS = token('PACK_KEYS');
export const PAGE = token('PAGE');
export const PARALLEL = token('PARALLEL');
export const PARAMETERS = token('PARAMETERS');
export const PARSER = token('PARSER');
export const PARSE_TREE = token('PARSE_TREE');
export const PARTIAL = token('PARTIAL');
export const PARTITION = token('PARTITION');
export const PARTITIONING = token('PARTITIONING');
export const PARTITIONS = token('PARTITIONS');
export const PASSWORD = token('PASSWORD');
export const PASSWORD_LOCK_TIME = token('PASSWORD_LOCK_TIME');
export const PATH = token('PATH');
export const PERCENT_RANK = token('PERCENT_RANK');
export const PERSIST = token('PERSIST');
export const PERSIST_ONLY = token('PERSIST_ONLY');
export const PHASE = token('PHASE');
export const PLUGIN = token('PLUGIN');
export const PLUGINS = token('PLUGINS');
export const PLUGIN_DIR = token('PLUGIN_DIR');
export const POINT = token('POINT');
export const POLICY = token('POLICY');
export const POLYGON = token('POLYGON');
export const PORT = token('PORT');
export const PRECEDES = token('PRECEDES');
export const PRECEDING = token('PRECEDING');
export const PRECISION = token('PRECISION');
export const PREPARE = token('PREPARE');
export const PRESERVE = token('PRESERVE');
export const PREV = token('PREV');
export const PRIMARY = token('PRIMARY');
export const PRIVILEGES = token('PRIVILEGES');
export const PRIVILEGE_CHECKS_USER = token('PRIVILEGE_CHECKS_USER');
export const PROCEDURE = token('PROCEDURE');
export const PROCESS = token('PROCESS');
export const PROCESSLIST = token('PROCESSLIST');
export const PROFILE = token('PROFILE');
export const PROFILES = token('PROFILES');
export const PROXY = token('PROXY');
export const PURGE = token('PURGE');
export const QUALIFY = token('QUALIFY');
export const QUARTER = token('QUARTER');
export const QUERY = token('QUERY');
export const QUICK = token('QUICK');
export const RANDOM = token('RANDOM');
export const RANGE = token('RANGE');
export const RANK = token('RANK');
export const READ = token('READ');
export const READS = token('READS');
export const READ_ONLY = token('READ_ONLY');
export const READ_WRITE = token('READ_WRITE');
export const REAL = token('REAL');
export const REBUILD = token('REBUILD');
export const RECOVER = token('RECOVER');
export const RECURSIVE = token('RECURSIVE');
export const REDO_BUFFER_SIZE = token('REDO_BUFFER_SIZE');
export const REDUNDANT = token('REDUNDANT');
export const REFERENCE = token('REFERENCE');
export const REFERENCES = token('REFERENCES');
export const REGEXP = token('REGEXP');
export const REGISTRATION = token('REGISTRATION');
export const RELATIONAL = token('RELATIONAL');
export const RELAY = token('RELAY');
export const RELAYLOG = token('RELAYLOG');
export const RELAY_LOG_FILE = token('RELAY_LOG_FILE');
export const RELAY_LOG_POS = token('RELAY_LOG_POS');
export const RELAY_THREAD = token('RELAY_THREAD');
export const RELEASE = token('RELEASE');
export const RELOAD = token('RELOAD');
export const REMOVE = token('REMOVE');
export const RENAME = token('RENAME');
export const REORGANIZE = token('REORGANIZE');
export const REPAIR = token('REPAIR');
export const REPEAT = token('REPEAT');
export const REPEATABLE = token('REPEATABLE');
export const REPLACE = token('REPLACE');
export const REPLICA = token('REPLICA');
export const REPLICAS = token('REPLICAS');
export const REPLICATE_DO_DB = token('REPLICATE_DO_DB');
export const REPLICATE_DO_TABLE = token('REPLICATE_DO_TABLE');
export const REPLICATE_IGNORE_DB = token('REPLICATE_IGNORE_DB');
export const REPLICATE_IGNORE_TABLE = token('REPLICATE_IGNORE_TABLE');
export const REPLICATE_REWRITE_DB = token('REPLICATE_REWRITE_DB');
export const REPLICATE_WILD_DO_TABLE = token('REPLICATE_WILD_DO_TABLE');
export const REPLICATE_WILD_IGNORE_TABLE = token('REPLICATE_WILD_IGNORE_TABLE');
export const REPLICATION = token('REPLICATION');
export const REQUIRE = token('REQUIRE');
export const REQUIRE_ROW_FORMAT = token('REQUIRE_ROW_FORMAT');
export const REQUIRE_TABLE_PRIMARY_KEY_CHECK = token('REQUIRE_TABLE_PRIMARY_KEY_CHECK');
export const RESET = token('RESET');
export const RESIGNAL = token('RESIGNAL');
export const RESOURCE = token('RESOURCE');
export const RESPECT = token('RESPECT');
export const RESTART = token('RESTART');
export const RESTORE = token('RESTORE');
export const RESTRICT = token('RESTRICT');
export const RESUME = token('RESUME');
export const RETAIN = token('RETAIN');
export const RETURN = token('RETURN');
export const RETURNED_SQLSTATE = token('RETURNED_SQLSTATE');
export const RETURNING = token('RETURNING');
export const RETURNS = token('RETURNS');
export const REUSE = token('REUSE');
export const REVERSE = token('REVERSE');
export const REVOKE = token('REVOKE');
export const RIGHT = token('RIGHT');
export const RLIKE = token('RLIKE');
export const ROLE = token('ROLE');
export const ROLLBACK = token('ROLLBACK');
export const ROLLUP = token('ROLLUP');
export const ROTATE = token('ROTATE');
export const ROUTINE = token('ROUTINE');
export const ROW = token('ROW');
export const ROWS = token('ROWS');
export const ROW_COUNT = token('ROW_COUNT');
export const ROW_FORMAT = token('ROW_FORMAT');
export const ROW_NUMBER = token('ROW_NUMBER');
export const RTREE = token('RTREE');
export const S3 = token('S3');
export const SAVEPOINT = token('SAVEPOINT');
export const SCHEDULE = token('SCHEDULE');
export const SCHEMA = token('SCHEMA');
export const SCHEMAS = token('SCHEMAS');
export const SCHEMA_NAME = token('SCHEMA_NAME');
export const SECOND = token('SECOND');
export const SECONDARY = token('SECONDARY');
export const SECONDARY_ENGINE = token('SECONDARY_ENGINE');
export const SECONDARY_ENGINE_ATTRIBUTE = token('SECONDARY_ENGINE_ATTRIBUTE');
export const SECONDARY_LOAD = token('SECONDARY_LOAD');
export const SECONDARY_UNLOAD = token('SECONDARY_UNLOAD');
export const SECOND_MICROSECOND = token('SECOND_MICROSECOND');
export const SECURITY = token('SECURITY');
export const SELECT = token('SELECT');
export const SENSITIVE = token('SENSITIVE');
export const SEPARATOR = token('SEPARATOR');
export const SERIAL = token('SERIAL');
export const SERIALIZABLE = token('SERIALIZABLE');
export const SERVER = token('SERVER');
export const SESSION = token('SESSION');
export const SET = token('SET');
export const SETS = token('SETS');
export const SHARE = token('SHARE');
export const SHOW = token('SHOW');
export const SHUTDOWN = token('SHUTDOWN');
export const SIGNAL = token('SIGNAL');
export const SIGNED = token('SIGNED');
export const SIMPLE = token('SIMPLE');
export const SKIP = token('SKIP');
export const SLAVE = token('SLAVE');
export const SLOW = token('SLOW');
export const SMALLINT = token('SMALLINT');
export const SNAPSHOT = token('SNAPSHOT');
export const SOCKET = token('SOCKET');
export const SOME = token('SOME');
export const SONAME = token('SONAME');
export const SOUNDS = token('SOUNDS');
export const SOURCE = token('SOURCE');
export const SOURCE_AUTO_POSITION = token('SOURCE_AUTO_POSITION');
export const SOURCE_BIND = token('SOURCE_BIND');
export const SOURCE_COMPRESSION_ALGORITHMS = token('SOURCE_COMPRESSION_ALGORITHMS');
export const SOURCE_CONNECTION_AUTO_FAILOVER = token('SOURCE_CONNECTION_AUTO_FAILOVER');
export const SOURCE_CONNECT_RETRY = token('SOURCE_CONNECT_RETRY');
export const SOURCE_DELAY = token('SOURCE_DELAY');
export const SOURCE_HEARTBEAT_PERIOD = token('SOURCE_HEARTBEAT_PERIOD');
export const SOURCE_HOST = token('SOURCE_HOST');
export const SOURCE_LOG_FILE = token('SOURCE_LOG_FILE');
export const SOURCE_LOG_POS = token('SOURCE_LOG_POS');
export const SOURCE_PASSWORD = token('SOURCE_PASSWORD');
export const SOURCE_PORT = token('SOURCE_PORT');
export const SOURCE_PUBLIC_KEY_PATH = token('SOURCE_PUBLIC_KEY_PATH');
export const SOURCE_RETRY_COUNT = token('SOURCE_RETRY_COUNT');
export const SOURCE_SSL = token('SOURCE_SSL');
export const SOURCE_SSL_CA = token('SOURCE_SSL_CA');
export const SOURCE_SSL_CAPATH = token('SOURCE_SSL_CAPATH');
export const SOURCE_SSL_CERT = token('SOURCE_SSL_CERT');
export const SOURCE_SSL_CIPHER = token('SOURCE_SSL_CIPHER');
export const SOURCE_SSL_CRL = token('SOURCE_SSL_CRL');
export const SOURCE_SSL_CRLPATH = token('SOURCE_SSL_CRLPATH');
export const SOURCE_SSL_KEY = token('SOURCE_SSL_KEY');
export const SOURCE_SSL_VERIFY_SERVER_CERT = token('SOURCE_SSL_VERIFY_SERVER_CERT');
export const SOURCE_TLS_CIPHERSUITES = token('SOURCE_TLS_CIPHERSUITES');
export const SOURCE_TLS_VERSION = token('SOURCE_TLS_VERSION');
export const SOURCE_USER = token('SOURCE_USER');
export const SOURCE_ZSTD_COMPRESSION_LEVEL = token('SOURCE_ZSTD_COMPRESSION_LEVEL');
export const SPATIAL = token('SPATIAL');
export const SPECIFIC = token('SPECIFIC');
export const SQL = token('SQL');
export const SQLEXCEPTION = token('SQLEXCEPTION');
export const SQLSTATE = token('SQLSTATE');
export const SQLWARNING = token('SQLWARNING');
export const SQL_AFTER_GTIDS = token('SQL_AFTER_GTIDS');
export const SQL_AFTER_MTS_GAPS = token('SQL_AFTER_MTS_GAPS');
export const SQL_BEFORE_GTIDS = token('SQL_BEFORE_GTIDS');
export const SQL_BIG_RESULT = token('SQL_BIG_RESULT');
export const SQL_BUFFER_RESULT = token('SQL_BUFFER_RESULT');
export const SQL_CALC_FOUND_ROWS = token('SQL_CALC_FOUND_ROWS');
export const SQL_NO_CACHE = token('SQL_NO_CACHE');
export const SQL_SMALL_RESULT = token('SQL_SMALL_RESULT');
export const SQL_THREAD = token('SQL_THREAD');
export const SQL_TSI_DAY = token('SQL_TSI_DAY');
export const SQL_TSI_HOUR = token('SQL_TSI_HOUR');
export const SQL_TSI_MINUTE = token('SQL_TSI_MINUTE');
export const SQL_TSI_MONTH = token('SQL_TSI_MONTH');
export const SQL_TSI_QUARTER = token('SQL_TSI_QUARTER');
export const SQL_TSI_SECOND = token('SQL_TSI_SECOND');
export const SQL_TSI_WEEK = token('SQL_TSI_WEEK');
export const SQL_TSI_YEAR = token('SQL_TSI_YEAR');
export const SRID = token('SRID');
export const SSL = token('SSL');
export const STACKED = token('STACKED');
export const START = token('START');
export const STARTING = token('STARTING');
export const STARTS = token('STARTS');
export const STATS_AUTO_RECALC = token('STATS_AUTO_RECALC');
export const STATS_PERSISTENT = token('STATS_PERSISTENT');
export const STATS_SAMPLE_PAGES = token('STATS_SAMPLE_PAGES');
export const STATUS = token('STATUS');
export const STOP = token('STOP');
export const STORAGE = token('STORAGE');
export const STORED = token('STORED');
export const STRAIGHT_JOIN = token('STRAIGHT_JOIN');
export const STREAM = token('STREAM');
export const STRICT_LOAD = token('STRICT_LOAD');
export const STRING = token('STRING');
export const SUBCLASS_ORIGIN = token('SUBCLASS_ORIGIN');
export const SUBJECT = token('SUBJECT');
export const SUBPARTITION = token('SUBPARTITION');
export const SUBPARTITIONS = token('SUBPARTITIONS');
export const SUPER = token('SUPER');
export const SUSPEND = token('SUSPEND');
export const SWAPS = token('SWAPS');
export const SWITCHES = token('SWITCHES');
export const SYSTEM = token('SYSTEM');
export const TABLE = token('TABLE');
export const TABLES = token('TABLES');
export const TABLESAMPLE = token('TABLESAMPLE');
export const TABLESPACE = token('TABLESPACE');
export const TABLE_CHECKSUM = token('TABLE_CHECKSUM');
export const TABLE_NAME = token('TABLE_NAME');
export const TEMPORARY = token('TEMPORARY');
export const TEMPTABLE = token('TEMPTABLE');
export const TERMINATED = token('TERMINATED');
export const TEXT = token('TEXT');
export const THAN = token('THAN');
export const THEN = token('THEN');
export const THREAD_PRIORITY = token('THREAD_PRIORITY');
export const TIES = token('TIES');
export const TIME = token('TIME');
export const TIMESTAMP = token('TIMESTAMP');
export const TIMESTAMPADD = token('TIMESTAMPADD');
export const TIMESTAMPDIFF = token('TIMESTAMPDIFF');
export const TINYBLOB = token('TINYBLOB');
export const TINYINT = token('TINYINT');
export const TINYTEXT = token('TINYTEXT');
export const TLS = token('TLS');
export const TO = token('TO');
export const TRAILING = token('TRAILING');
export const TRANSACTION = token('TRANSACTION');
export const TRIGGER = token('TRIGGER');
export const TRIGGERS = token('TRIGGERS');
export const TRUE = token('TRUE');
export const TRUNCATE = token('TRUNCATE');
export const TYPE = token('TYPE');
export const TYPES = token('TYPES');
export const UNBOUNDED = token('UNBOUNDED');
export const UNCOMMITTED = token('UNCOMMITTED');
export const UNDEFINED = token('UNDEFINED');
export const UNDO = token('UNDO');
export const UNDOFILE = token('UNDOFILE');
export const UNDO_BUFFER_SIZE = token('UNDO_BUFFER_SIZE');
export const UNICODE = token('UNICODE');
export const UNINSTALL = token('UNINSTALL');
export const UNION = token('UNION');
export const UNIQUE = token('UNIQUE');
export const UNKNOWN = token('UNKNOWN');
export const UNLOCK = token('UNLOCK');
export const UNREGISTER = token('UNREGISTER');
export const UNSIGNED = token('UNSIGNED');
export const UNTIL = token('UNTIL');
export const UPDATE = token('UPDATE');
export const UPGRADE = token('UPGRADE');
export const URI = token('URI');
export const URL = token('URL');
export const USAGE = token('USAGE');
export const USE = token('USE');
export const USER = token('USER');
export const USER_RESOURCES = token('USER_RESOURCES');
export const USE_FRM = token('USE_FRM');
export const USING = token('USING');
export const UTC_DATE = token('UTC_DATE');
export const UTC_TIME = token('UTC_TIME');
export const UTC_TIMESTAMP = token('UTC_TIMESTAMP');
export const VALIDATE = token('VALIDATE');
export const VALIDATION = token('VALIDATION');
export const VALUE = token('VALUE');
export const VALUES = token('VALUES');
export const VARBINARY = token('VARBINARY');
export const VARCHAR = token('VARCHAR');
export const VARCHARACTER = token('VARCHARACTER');
export const VARIABLES = token('VARIABLES');
export const VARYING = token('VARYING');
export const VCPU = token('VCPU');
export const VECTOR = token('VECTOR');
export const VERIFY_KEY_CONSTRAINTS = token('VERIFY_KEY_CONSTRAINTS');
export const VIEW = token('VIEW');
export const VIRTUAL = token('VIRTUAL');
export const VISIBLE = token('VISIBLE');
export const WAIT = token('WAIT');
export const WARNINGS = token('WARNINGS');
export const WEEK = token('WEEK');
export const WEIGHT_STRING = token('WEIGHT_STRING');
export const WHEN = token('WHEN');
export const WHERE = token('WHERE');
export const WHILE = token('WHILE');
export const WINDOW = token('WINDOW');
export const WITH = token('WITH');
export const WITHOUT = token('WITHOUT');
export const WORK = token('WORK');
export const WRAPPER = token('WRAPPER');
export const WRITE = token('WRITE');
export const X509 = token('X509');
export const XA = token('XA');
export const XID = token('XID');
export const XML = token('XML');
export const XOR = token('XOR');
export const YEAR = token('YEAR');
export const YEAR_MONTH = token('YEAR_MONTH');
export const ZEROFILL = token('ZEROFILL');
export const ZONE = token('ZONE');

/**
 * The keywords that some supported version does not reserve. Each can be a name. SQL_BUFFER_RESULT and SQL_NO_CACHE are
 * left out: they are options of SELECT, and as a name directly after SELECT they would be ambiguous.
 */
export const non_reserved_keyword = rule(() => choice(alias_keyword, MEMBER, SOUNDS, QUALIFY, TABLESAMPLE));

/**
 * The keywords that can be an alias without AS. MEMBER and SOUNDS continue an expression. QUALIFY and TABLESAMPLE
 * start a clause after a table in 8.4 and later, which reserve them.
 */
export const alias_keyword = rule(() =>
	choice(
		ABSENT,
		ACCOUNT,
		ACTION,
		ACTIVE,
		ADMIN,
		AFTER,
		AGAINST,
		AGGREGATE,
		ALGORITHM,
		ALLOW_MISSING_FILES,
		ALWAYS,
		ANY,
		ARRAY,
		ASCII,
		ASSIGN_GTIDS_TO_ANONYMOUS_TRANSACTIONS,
		AT,
		ATTRIBUTE,
		AUTHENTICATION,
		AUTO,
		AUTOEXTEND_SIZE,
		AUTO_INCREMENT,
		AUTO_REFRESH,
		AUTO_REFRESH_SOURCE,
		AVG,
		AVG_ROW_LENGTH,
		BACKUP,
		BEGIN,
		BERNOULLI,
		BINLOG,
		BIT,
		BLOCK,
		BOOL,
		BOOLEAN,
		BTREE,
		BUCKETS,
		BULK,
		BYTE,
		CACHE,
		CASCADED,
		CATALOG_NAME,
		CHAIN,
		CHALLENGE_RESPONSE,
		CHANGED,
		CHANNEL,
		CHARSET,
		CHECKSUM,
		CIPHER,
		CLASS_ORIGIN,
		CLIENT,
		CLONE,
		CLOSE,
		COALESCE,
		CODE,
		COLLATION,
		COLUMNS,
		COLUMN_FORMAT,
		COLUMN_NAME,
		COMMENT,
		COMMIT,
		COMMITTED,
		COMPACT,
		COMPLETION,
		COMPONENT,
		COMPRESSED,
		COMPRESSION,
		CONCURRENT,
		CONNECTION,
		CONSISTENT,
		CONSTRAINT_CATALOG,
		CONSTRAINT_NAME,
		CONSTRAINT_SCHEMA,
		CONTAINS,
		CONTEXT,
		CPU,
		CURRENT,
		CURSOR_NAME,
		DATA,
		DATAFILE,
		DATE,
		DATETIME,
		DAY,
		DEALLOCATE,
		DEFAULT_AUTH,
		DEFINER,
		DEFINITION,
		DELAY_KEY_WRITE,
		DESCRIPTION,
		DIAGNOSTICS,
		DIRECTORY,
		DISABLE,
		DISCARD,
		DISK,
		DO,
		DUALITY,
		DUMPFILE,
		DUPLICATE,
		DYNAMIC,
		ENABLE,
		ENCRYPTION,
		END,
		ENDS,
		ENFORCED,
		ENGINE,
		ENGINES,
		ENGINE_ATTRIBUTE,
		ENUM,
		ERROR,
		ERRORS,
		ESCAPE,
		EVENT,
		EVENTS,
		EVERY,
		EXCHANGE,
		EXCLUDE,
		EXECUTE,
		EXPANSION,
		EXPIRE,
		EXPORT,
		EXTENDED,
		EXTENT_SIZE,
		EXTERNAL,
		EXTERNAL_FORMAT,
		FACTOR,
		FAILED_LOGIN_ATTEMPTS,
		FAST,
		FAULTS,
		FIELDS,
		FILE,
		FILES,
		FILE_BLOCK_SIZE,
		FILE_FORMAT,
		FILE_NAME,
		FILE_PATTERN,
		FILE_PREFIX,
		FILTER,
		FINISH,
		FIRST,
		FIXED,
		FLUSH,
		FOLLOWING,
		FOLLOWS,
		FORMAT,
		FOUND,
		FULL,
		GENERAL,
		GENERATE,
		GEOMCOLLECTION,
		GEOMETRY,
		GEOMETRYCOLLECTION,
		GET_FORMAT,
		GET_MASTER_PUBLIC_KEY,
		GET_SOURCE_PUBLIC_KEY,
		GLOBAL,
		GRANTS,
		GROUP_REPLICATION,
		GTIDS,
		GTID_ONLY,
		GUIDED,
		HANDLER,
		HASH,
		HEADER,
		HELP,
		HISTOGRAM,
		HISTORY,
		HOST,
		HOSTS,
		HOUR,
		IDENTIFIED,
		IGNORE_SERVER_IDS,
		IMPORT,
		INACTIVE,
		INDEXES,
		INITIAL,
		INITIAL_SIZE,
		INITIATE,
		INSERT_METHOD,
		INSTALL,
		INSTANCE,
		INVISIBLE,
		INVOKER,
		IO,
		IO_THREAD,
		IPC,
		ISOLATION,
		ISSUER,
		JSON,
		JSON_VALUE,
		KEYRING,
		KEY_BLOCK_SIZE,
		LANGUAGE,
		LAST,
		LEAVES,
		LESS,
		LEVEL,
		LIBRARY,
		LINESTRING,
		LIST,
		LOCAL,
		LOCKED,
		LOCKS,
		LOG,
		LOGFILE,
		LOGS,
		MANUAL,
		MASKING,
		MASTER,
		MASTER_AUTO_POSITION,
		MASTER_BIND,
		MASTER_COMPRESSION_ALGORITHMS,
		MASTER_CONNECT_RETRY,
		MASTER_DELAY,
		MASTER_HEARTBEAT_PERIOD,
		MASTER_HOST,
		MASTER_LOG_FILE,
		MASTER_LOG_POS,
		MASTER_PASSWORD,
		MASTER_PORT,
		MASTER_PUBLIC_KEY_PATH,
		MASTER_RETRY_COUNT,
		MASTER_SSL,
		MASTER_SSL_CA,
		MASTER_SSL_CAPATH,
		MASTER_SSL_CERT,
		MASTER_SSL_CIPHER,
		MASTER_SSL_CRL,
		MASTER_SSL_CRLPATH,
		MASTER_SSL_KEY,
		MASTER_SSL_VERIFY_SERVER_CERT,
		MASTER_TLS_CIPHERSUITES,
		MASTER_TLS_VERSION,
		MASTER_USER,
		MASTER_ZSTD_COMPRESSION_LEVEL,
		MATERIALIZED,
		MAX_CONNECTIONS_PER_HOUR,
		MAX_QUERIES_PER_HOUR,
		MAX_ROWS,
		MAX_SIZE,
		MAX_UPDATES_PER_HOUR,
		MAX_USER_CONNECTIONS,
		MEDIUM,
		MEMORY,
		MERGE,
		MESSAGE_TEXT,
		MICROSECOND,
		MIGRATE,
		MINUTE,
		MIN_ROWS,
		MODE,
		MODIFY,
		MONTH,
		MULTILINESTRING,
		MULTIPOINT,
		MULTIPOLYGON,
		MUTEX,
		MYSQL_ERRNO,
		NAME,
		NAMES,
		NATIONAL,
		NCHAR,
		NDB,
		NDBCLUSTER,
		NESTED,
		NETWORK_NAMESPACE,
		NEVER,
		NEW,
		NEXT,
		NO,
		NODEGROUP,
		NONE,
		NOWAIT,
		NO_WAIT,
		NULLS,
		NUMBER,
		NVARCHAR,
		OFF,
		OFFSET,
		OJ,
		OLD,
		ONE,
		ONLY,
		OPEN,
		OPTIONAL,
		OPTIONS,
		ORDINALITY,
		ORGANIZATION,
		OTHERS,
		OWNER,
		PACK_KEYS,
		PAGE,
		PARALLEL,
		PARAMETERS,
		PARSER,
		PARSE_TREE,
		PARTIAL,
		PARTITIONING,
		PARTITIONS,
		PASSWORD,
		PASSWORD_LOCK_TIME,
		PATH,
		PERSIST,
		PERSIST_ONLY,
		PHASE,
		PLUGIN,
		PLUGINS,
		PLUGIN_DIR,
		POINT,
		POLICY,
		POLYGON,
		PORT,
		PRECEDES,
		PRECEDING,
		PREPARE,
		PRESERVE,
		PREV,
		PRIVILEGES,
		PRIVILEGE_CHECKS_USER,
		PROCESS,
		PROCESSLIST,
		PROFILE,
		PROFILES,
		PROXY,
		QUARTER,
		QUERY,
		QUICK,
		RANDOM,
		READ_ONLY,
		REBUILD,
		RECOVER,
		REDO_BUFFER_SIZE,
		REDUNDANT,
		REFERENCE,
		REGISTRATION,
		RELATIONAL,
		RELAY,
		RELAYLOG,
		RELAY_LOG_FILE,
		RELAY_LOG_POS,
		RELAY_THREAD,
		RELOAD,
		REMOVE,
		REORGANIZE,
		REPAIR,
		REPEATABLE,
		REPLICA,
		REPLICAS,
		REPLICATE_DO_DB,
		REPLICATE_DO_TABLE,
		REPLICATE_IGNORE_DB,
		REPLICATE_IGNORE_TABLE,
		REPLICATE_REWRITE_DB,
		REPLICATE_WILD_DO_TABLE,
		REPLICATE_WILD_IGNORE_TABLE,
		REPLICATION,
		REQUIRE_ROW_FORMAT,
		REQUIRE_TABLE_PRIMARY_KEY_CHECK,
		RESET,
		RESOURCE,
		RESPECT,
		RESTART,
		RESTORE,
		RESUME,
		RETAIN,
		RETURNED_SQLSTATE,
		RETURNING,
		RETURNS,
		REUSE,
		REVERSE,
		ROLE,
		ROLLBACK,
		ROLLUP,
		ROTATE,
		ROUTINE,
		ROW_COUNT,
		ROW_FORMAT,
		RTREE,
		S3,
		SAVEPOINT,
		SCHEDULE,
		SCHEMA_NAME,
		SECOND,
		SECONDARY,
		SECONDARY_ENGINE,
		SECONDARY_ENGINE_ATTRIBUTE,
		SECONDARY_LOAD,
		SECONDARY_UNLOAD,
		SECURITY,
		SERIAL,
		SERIALIZABLE,
		SERVER,
		SESSION,
		SETS,
		SHARE,
		SHUTDOWN,
		SIGNED,
		SIMPLE,
		SKIP,
		SLAVE,
		SLOW,
		SNAPSHOT,
		SOCKET,
		SOME,
		SONAME,
		SOURCE,
		SOURCE_AUTO_POSITION,
		SOURCE_BIND,
		SOURCE_COMPRESSION_ALGORITHMS,
		SOURCE_CONNECTION_AUTO_FAILOVER,
		SOURCE_CONNECT_RETRY,
		SOURCE_DELAY,
		SOURCE_HEARTBEAT_PERIOD,
		SOURCE_HOST,
		SOURCE_LOG_FILE,
		SOURCE_LOG_POS,
		SOURCE_PASSWORD,
		SOURCE_PORT,
		SOURCE_PUBLIC_KEY_PATH,
		SOURCE_RETRY_COUNT,
		SOURCE_SSL,
		SOURCE_SSL_CA,
		SOURCE_SSL_CAPATH,
		SOURCE_SSL_CERT,
		SOURCE_SSL_CIPHER,
		SOURCE_SSL_CRL,
		SOURCE_SSL_CRLPATH,
		SOURCE_SSL_KEY,
		SOURCE_SSL_VERIFY_SERVER_CERT,
		SOURCE_TLS_CIPHERSUITES,
		SOURCE_TLS_VERSION,
		SOURCE_USER,
		SOURCE_ZSTD_COMPRESSION_LEVEL,
		SQL_AFTER_GTIDS,
		SQL_AFTER_MTS_GAPS,
		SQL_BEFORE_GTIDS,
		SQL_THREAD,
		SQL_TSI_DAY,
		SQL_TSI_HOUR,
		SQL_TSI_MINUTE,
		SQL_TSI_MONTH,
		SQL_TSI_QUARTER,
		SQL_TSI_SECOND,
		SQL_TSI_WEEK,
		SQL_TSI_YEAR,
		SRID,
		STACKED,
		START,
		STARTS,
		STATS_AUTO_RECALC,
		STATS_PERSISTENT,
		STATS_SAMPLE_PAGES,
		STATUS,
		STOP,
		STORAGE,
		STREAM,
		STRICT_LOAD,
		STRING,
		SUBCLASS_ORIGIN,
		SUBJECT,
		SUBPARTITION,
		SUBPARTITIONS,
		SUPER,
		SUSPEND,
		SWAPS,
		SWITCHES,
		TABLES,
		TABLESPACE,
		TABLE_CHECKSUM,
		TABLE_NAME,
		TEMPORARY,
		TEMPTABLE,
		TEXT,
		THAN,
		THREAD_PRIORITY,
		TIES,
		TIME,
		TIMESTAMP,
		TIMESTAMPADD,
		TIMESTAMPDIFF,
		TLS,
		TRANSACTION,
		TRIGGERS,
		TRUNCATE,
		TYPE,
		TYPES,
		UNBOUNDED,
		UNCOMMITTED,
		UNDEFINED,
		UNDOFILE,
		UNDO_BUFFER_SIZE,
		UNICODE,
		UNINSTALL,
		UNKNOWN,
		UNREGISTER,
		UNTIL,
		UPGRADE,
		URI,
		URL,
		USER,
		USER_RESOURCES,
		USE_FRM,
		VALIDATE,
		VALIDATION,
		VALUE,
		VARIABLES,
		VCPU,
		VECTOR,
		VERIFY_KEY_CONSTRAINTS,
		VIEW,
		VISIBLE,
		WAIT,
		WARNINGS,
		WEEK,
		WEIGHT_STRING,
		WITHOUT,
		WORK,
		WRAPPER,
		X509,
		XA,
		XID,
		XML,
		YEAR,
		ZONE,
	)
);

/**
 * The keywords that some supported version does not know. In that version the word is an identifier, so it can name a
 * function. LOG is left out, because it is in callable_keyword of functions.ts.
 */
export const new_keyword = rule(() =>
	choice(
		ABSENT,
		ALLOW_MISSING_FILES,
		AUTO,
		AUTO_REFRESH,
		AUTO_REFRESH_SOURCE,
		BERNOULLI,
		DUALITY,
		EXTERNAL,
		EXTERNAL_FORMAT,
		FILES,
		FILE_FORMAT,
		FILE_NAME,
		FILE_PATTERN,
		FILE_PREFIX,
		GET_MASTER_PUBLIC_KEY,
		GTIDS,
		GUIDED,
		HEADER,
		LIBRARY,
		MANUAL,
		MASKING,
		MASTER_AUTO_POSITION,
		MASTER_BIND,
		MASTER_COMPRESSION_ALGORITHMS,
		MASTER_CONNECT_RETRY,
		MASTER_DELAY,
		MASTER_HEARTBEAT_PERIOD,
		MASTER_HOST,
		MASTER_LOG_FILE,
		MASTER_LOG_POS,
		MASTER_PASSWORD,
		MASTER_PORT,
		MASTER_PUBLIC_KEY_PATH,
		MASTER_RETRY_COUNT,
		MASTER_SSL,
		MASTER_SSL_CA,
		MASTER_SSL_CAPATH,
		MASTER_SSL_CERT,
		MASTER_SSL_CIPHER,
		MASTER_SSL_CRL,
		MASTER_SSL_CRLPATH,
		MASTER_SSL_KEY,
		MASTER_SSL_VERIFY_SERVER_CERT,
		MASTER_TLS_CIPHERSUITES,
		MASTER_TLS_VERSION,
		MASTER_USER,
		MASTER_ZSTD_COMPRESSION_LEVEL,
		MATERIALIZED,
		PARALLEL,
		PARAMETERS,
		PARSE_TREE,
		POLICY,
		QUALIFY,
		RELATIONAL,
		S3,
		SETS,
		STRICT_LOAD,
		TABLESAMPLE,
		URI,
		VALIDATE,
		VECTOR,
		VERIFY_KEY_CONSTRAINTS,
	)
);
