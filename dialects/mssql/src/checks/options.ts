// The clauses and the options of the statements whose rules take any word: the phrases of definitions.ts and options.ts
// of the grammar, and the option lists in brackets. Each statement family has a pattern in the notation of patterns.ts.
// The names of the options are the ones of the option helpers of ScriptDOM at 3ea69b6 (SqlScriptDom/Parser/TSql/*Helper.cs,
// MIT), and the forms of the values are the ones of the rules of TSql180.g that call the helpers. A statement family
// without data takes any word.
import type { CheckError, GrammarCheck } from '../../../../shared/parser/dialect.ts';
import type { CstElement, CstNode } from '../../../../shared/parser/types.ts';
import { compilePattern, type Pattern, PatternSet, type Word, wordsOf } from './patterns.ts';

/** The options of an index that every context takes, without ONLINE and without the partitions of a compression. */
const indexOptions = [
	'PAD_INDEX = #onOff',
	'FILLFACTOR = <integer:1:100>',
	'SORT_IN_TEMPDB = #onOff',
	'IGNORE_DUP_KEY = { ON [ ( SUPPRESS_MESSAGES = #onOff ) ] | OFF [ ( SUPPRESS_MESSAGES = OFF ) ] }',
	'STATISTICS_NORECOMPUTE = #onOff',
	'STATISTICS_INCREMENTAL = #onOff',
	'DROP_EXISTING = #onOff',
	'RESUMABLE = #onOff',
	'MAX_DURATION = <integer> [ MINUTES ]',
	'ALLOW_ROW_LOCKS = #onOff',
	'ALLOW_PAGE_LOCKS = #onOff',
	'OPTIMIZE_FOR_SEQUENTIAL_KEY = #onOff',
	'MAXDOP = <integer>',
	'LOB_COMPACTION = #onOff',
	'COMPRESS_ALL_ROW_GROUPS = #onOff',
	'COMPRESSION_DELAY = #compressionDelay',
	'BUCKET_COUNT = <integer>',
	'FILESTREAM_ON = { <name> | <string> }',
	'ORDER ( <name> ,... )',
	'#lowPriority',
	'METRIC = <string>',
	'TYPE = <string>',
	'OPTIMIZE_FOR_ARRAY_SEARCH = #onOff',
];

const compressions = [
	'DATA_COMPRESSION = { NONE | ROW | PAGE | COLUMNSTORE | COLUMNSTORE_ARCHIVE }',
	'XML_COMPRESSION = #onOff',
];
/** The compressions of some partitions, which only REBUILD with PARTITION and CREATE INDEX take. */
const partitionCompressions = compressions.map((option) => `${option} [ #onPartitions ]`);

const patterns = new PatternSet({
	parts: {
		onOff: '{ ON | OFF }',
		ranges: '#range ,...',
		range: '<integer> [ TO <integer> ]',
		call: '<qualified-name> #arguments',
		predicate: '{ FILTER PREDICATE #call ON <schema-name> | BLOCK PREDICATE #call ON <schema-name> [ @blockEvent ] }',
		arguments: '( [ <expression> ,... ] )',
		externalColumn: '<name> <tokens>',
		onPartitions: 'ON PARTITIONS ( #ranges )',
		sortColumn: '<name> [ { ASC | DESC } ]',
		compressionDelay: '<integer:0:10080> [ { MINUTE | MINUTES } ]',
		rebuild:
			'[ PARTITION = { ALL | <expression> } [ WITH ( @indexOption ,... ) ] | WITH ( @indexOptionWithoutPartitions ,... ) ]',
		retention: '{ INFINITE | <integer> { DAY | DAYS | WEEK | WEEKS | MONTH | MONTHS | YEAR | YEARS } }',
		lowPriority:
			'WAIT_AT_LOW_PRIORITY ! ( MAX_DURATION = { 0 , ABORT_AFTER_WAIT = NONE | 0 MINUTES , #abort | <integer:1:71582> [ MINUTES ] , #abort } )',
		abort: 'ABORT_AFTER_WAIT = { NONE | SELF | BLOCKERS }',
		scopedSetting: '{ MAXDOP = ! <integer> | #scopedSwitch = ! #onOff | <name> = #scopedValue }',
		secondarySetting:
			'{ MAXDOP = ! { <integer> | PRIMARY } | #scopedSwitch = ! { ON | OFF | PRIMARY } | <name> = { #scopedValue | PRIMARY } }',
		scopedSwitch: '{ LEGACY_CARDINALITY_ESTIMATION | PARAMETER_SNIFFING | QUERY_OPTIMIZER_HOTFIXES }',
		scopedValue: '{ ON | OFF | <integer> | - <integer> | <name> | <string> }',
		clearCache: 'CLEAR PROCEDURE_CACHE [ <binary> ]',
		mechanism: '{ CERTIFICATE <name> | PASSWORD = <string> | SYMMETRIC KEY <name> | ASYMMETRIC KEY <name> }',
		identitySecret: 'WITH IDENTITY = <string> [ , SECRET = <string> ]',
		addPredicate: 'ADD #predicate',
		alterPredicate:
			'{ { ADD | ALTER } #predicate | DROP { FILTER PREDICATE ON <schema-name> | BLOCK PREDICATE ON <schema-name> [ @blockEvent ] } }',
		replication: '{ ADD | DROP } NOT FOR REPLICATION',
		pools: '{ { <name> | "default" } [ , EXTERNAL <name> ] | EXTERNAL <name> [ , <name> ] }',
	},
	tables: {
		externalDataSource: [
			'TYPE = ! <name>',
			'LOCATION = ! <string>',
			'PUSHDOWN = ! #onOff',
			'RESOURCE_MANAGER_LOCATION = <string>',
			'CREDENTIAL = <name>',
			'DATABASE_NAME = <string>',
			'SHARD_MAP_NAME = <string>',
			'CONNECTION_OPTIONS = <string>',
		],
		alterExternalDataSource: [
			'LOCATION = ! <string>',
			'PUSHDOWN = ! #onOff',
			'RESOURCE_MANAGER_LOCATION = <string>',
			'CREDENTIAL = <name>',
			'DATABASE_NAME = <string>',
			'SHARD_MAP_NAME = <string>',
			'CONNECTION_OPTIONS = <string>',
		],
		externalTable: [
			'DATA_SOURCE = ! <name>',
			'REJECT_TYPE = ! { VALUE | PERCENTAGE }',
			'DISTRIBUTION = ! { REPLICATED | ROUND_ROBIN | SHARDED ( <name> ) }',
			'REJECT_SAMPLE_VALUE = ! <decimal>',
			'REJECT_VALUE = ! <decimal>',
			'FILE_FORMAT = <name>',
			'LOCATION = <string>',
			'REJECTED_ROW_LOCATION = <string>',
			'SCHEMA_NAME = <string>',
			'OBJECT_NAME = <string>',
			'TABLE_OPTIONS = <string>',
		],
		externalFileFormat: [
			'FORMAT_OPTIONS ! ( @fileFormatOption ,... )',
			'SERDE_METHOD = <string>',
			'DATA_COMPRESSION = <string>',
		],
		fileFormatOption: [
			'FIELD_TERMINATOR = <string>',
			'STRING_DELIMITER = <string>',
			'DATE_FORMAT = <string>',
			'ENCODING = <string>',
			'PARSER_VERSION = <string>',
			'FIRST_ROW = <integer>',
			'USE_TYPE_DEFAULT = { TRUE | FALSE }',
		],
		securityPolicy: ['STATE = #onOff', 'SCHEMABINDING = #onOff'],
		alterSecurityPolicy: ['STATE = #onOff'],
		blockEvent: ['AFTER INSERT', 'AFTER UPDATE', 'BEFORE UPDATE', 'BEFORE DELETE'],
		externalResourcePool: [
			'MAX_CPU_PERCENT = <integer:1:100>',
			'MAX_MEMORY_PERCENT = <integer:1:100>',
			'MAX_PROCESSES = <integer>',
			'AFFINITY ! { CPU = { AUTO | ( #ranges ) } | NUMANODE = ( #ranges ) }',
		],
		resourcePool: [
			'MIN_CPU_PERCENT = <integer:0:100>',
			'MIN_MEMORY_PERCENT = <integer:0:100>',
			'MIN_IO_PERCENT = <integer:0:100>',
			'MAX_CPU_PERCENT = <integer:1:100>',
			'MAX_MEMORY_PERCENT = <integer:1:100>',
			'CAP_CPU_PERCENT = <integer:1:100>',
			'TARGET_MEMORY_PERCENT = <integer:1:100>',
			'MAX_IO_PERCENT = <integer:1:100>',
			'CAP_IO_PERCENT = <integer:1:100>',
			'MIN_IOPS_PER_VOLUME = <integer>',
			'MAX_IOPS_PER_VOLUME = <integer>',
			'AFFINITY ! { SCHEDULER = { AUTO | ( #ranges ) } | NUMANODE = ( #ranges ) }',
		],
		indexOption: [...indexOptions, ...partitionCompressions, 'ONLINE = { ON [ ( #lowPriority ) ] | OFF }'],
		indexOptionWithoutPartitions: [...indexOptions, ...compressions, 'ONLINE = { ON [ ( #lowPriority ) ] | OFF }'],
		constraintIndexOption: [...indexOptions, ...partitionCompressions, 'ONLINE = #onOff'],
		reorganizeOption: ['LOB_COMPACTION = #onOff', 'COMPRESS_ALL_ROW_GROUPS = #onOff'],
		indexSetOption: [
			'ALLOW_ROW_LOCKS = #onOff',
			'ALLOW_PAGE_LOCKS = #onOff',
			'OPTIMIZE_FOR_SEQUENTIAL_KEY = #onOff',
			'IGNORE_DUP_KEY = { ON [ ( SUPPRESS_MESSAGES = #onOff ) ] | OFF [ ( SUPPRESS_MESSAGES = OFF ) ] }',
			'STATISTICS_NORECOMPUTE = #onOff',
			'COMPRESSION_DELAY = #compressionDelay',
		],
		resumeOption: ['MAXDOP = <integer>', 'MAX_DURATION = <integer> [ MINUTES ]', '#lowPriority'],
		alterColumnOption: ['ONLINE = #onOff', 'FUNCTION = <string>'],
		dropConstraintOption: [
			'MAXDOP = <integer>',
			'ONLINE = #onOff',
			'#lowPriority',
			'MOVE TO { <name> | <string> } [ ( <name> ) ]',
			'FILESTREAM_ON = { <name> | <string> }',
		],
		bulkInsert: [
			'NO_TRIGGERS',
			'KEEPIDENTITY',
			'KEEPNULLS',
			'TABLOCK',
			'CHECK_CONSTRAINTS',
			'FIRE_TRIGGERS',
			'INCLUDE_HIDDEN',
			...['MAXERRORS', 'FIRSTROW', 'LASTROW', 'BATCHSIZE', 'ROWS_PER_BATCH', 'KILOBYTES_PER_BATCH'].map((name) =>
				`${name} = { <integer> | <variable> }`
			),
			...[
				'FIELDTERMINATOR',
				'ROWTERMINATOR',
				'FORMATFILE',
				'ERRORFILE',
				'DATAFILETYPE',
				'DATA_SOURCE',
				'FORMATFILE_DATA_SOURCE',
				'ERRORFILE_DATA_SOURCE',
			].map((name) => `${name} = <string>`),
			...['FIELDQUOTE', 'ESCAPECHAR', 'DATA_COMPRESSION', 'PARSER_VERSION', 'HEADER_ROW', 'ROWSET_OPTIONS'].map((
				name,
			) => `${name} = <string>`),
			'CODEPAGE = { <string> | <integer> }',
			"FORMAT = { 'CSV' | CSV | 'PARQUET' | PARQUET }",
			'ORDER ( #sortColumn ,... ) [ UNIQUE ]',
		],
		switchOption: ['#lowPriority', 'TRUNCATE_TARGET = #onOff'],
		tableSetOption: [
			'LOCK_ESCALATION = { AUTO | TABLE | DISABLE }',
			'FILETABLE_DIRECTORY = { <string> | NULL }',
			'FILETABLE_COLLATE_FILENAME = <name>',
			'FILESTREAM_ON = { <name> | <string> }',
			'SYSTEM_VERSIONING = { OFF | ON [ ( @systemVersioning ,... ) ] }',
			'REMOTE_DATA_ARCHIVE = { ON [ ( @remoteDataArchive ,... ) ] | OFF ( @remoteDataArchive ,... ) | OFF_WITHOUT_DATA_RECOVERY ( @remoteDataArchive ,... ) }',
			'DATA_DELETION = { OFF | ON [ ( @dataDeletion ,... ) ] }',
		],
		systemVersioning: [
			'HISTORY_TABLE = <qualified-name>',
			'DATA_CONSISTENCY_CHECK = #onOff',
			'HISTORY_RETENTION_PERIOD = #retention',
		],
		remoteDataArchive: [
			'MIGRATION_STATE = { OUTBOUND | INBOUND | PAUSED }',
			'FILTER_PREDICATE = { NULL | <schema-name> #arguments }',
		],
		dataDeletion: ['FILTER_COLUMN = <name>', 'RETENTION_PERIOD = #retention'],
		libraryFile: ['CONTENT = { <binary> | <string> }', 'PLATFORM = <name>'],
		brokerPriority: [
			'CONTRACT_NAME = { <name> | ANY }',
			'LOCAL_SERVICE_NAME = { <name> | ANY }',
			'REMOTE_SERVICE_NAME = { <string> | ANY }',
			'PRIORITY_LEVEL = { <integer> | DEFAULT }',
		],
		symmetricKey: [
			'KEY_SOURCE = <string>',
			'IDENTITY_VALUE = <string>',
			'ALGORITHM = <name>',
			'PROVIDER_KEY_NAME = <string>',
			'CREATION_DISPOSITION = { CREATE_NEW | OPEN_EXISTING }',
		],
		workloadGroup: [
			'IMPORTANCE = { LOW | BELOW_NORMAL | MEDIUM | NORMAL | ABOVE_NORMAL | HIGH }',
			'REQUEST_MAX_MEMORY_GRANT_PERCENT = <decimal>',
			'REQUEST_MAX_CPU_TIME_SEC = <integer>',
			'REQUEST_MEMORY_GRANT_TIMEOUT_SEC = <integer>',
			'MAX_DOP = <integer>',
			'GROUP_MAX_REQUESTS = <integer>',
			'GROUP_MIN_MEMORY_PERCENT = <integer>',
			'CAP_PERCENTAGE_RESOURCE = <integer>',
			'MIN_PERCENTAGE_RESOURCE = <integer>',
			'QUERY_EXECUTION_TIMEOUT_SEC = <integer>',
			'REQUEST_MAX_RESOURCE_GRANT_PERCENT = <decimal>',
			'REQUEST_MIN_RESOURCE_GRANT_PERCENT = <decimal>',
		],
	},
	duplicateErrors: {
		bulkInsert: { code: '4130', message: () => 'A duplicate hint was specified for the BULK rowset.' },
	},
	rangeErrors: {
		FILLFACTOR: {
			code: '129',
			message: (_name, value) => `Fillfactor ${value} is not a valid percentage; fillfactor must be between 1 and 100.`,
		},
		COMPRESSION_DELAY: {
			code: '35382',
			message: (_name, value) =>
				`The specified COMPRESSION_DELAY option value ${value} is invalid. The valid range for disk-based table is between (0, 10080) minutes and for memory-optimized table is 0 or between (60, 10080) minutes.`,
		},
	},
	repeatableTables: [
		'resourcePool',
		'fileFormatOption',
		'blockEvent',
		'tableSetOption',
		'indexOption',
		'indexOptionWithoutPartitions',
		'constraintIndexOption',
	],
});

type Forms = readonly (readonly [string, string])[];

/** The statement families: the first words of the statement, and the pattern of the words after them. */
const statementForms: Forms = [
	['CREATE EXTERNAL DATA SOURCE', '<name> WITH ( @externalDataSource ,... [ , ] )'],
	['ALTER EXTERNAL DATA SOURCE', '<name> SET @alterExternalDataSource ,...'],
	[
		'CREATE EXTERNAL TABLE',
		'<qualified-name> { ( #externalColumn ,... ) WITH ( @externalTable ,... ) | WITH ( @externalTable ,... ) AS <rest> }',
	],
	[
		'CREATE EXTERNAL FILE FORMAT',
		'<name> WITH ( FORMAT_TYPE = ! { DELIMITEDTEXT | RCFILE | ORC | PARQUET | JSON | DELTA } [ , @externalFileFormat ,... ] )',
	],
	[
		'CREATE SECURITY POLICY',
		'<schema-name> [ #addPredicate ,... ] [ WITH ( @securityPolicy ,... ) ] [ NOT FOR REPLICATION ]',
	],
	[
		'ALTER SECURITY POLICY',
		'<schema-name> { #alterPredicate ,... [ #replication ] | WITH ( @alterSecurityPolicy ,... ) [ #replication ] | #replication }',
	],
	['CREATE DATABASE SCOPED CREDENTIAL', '<name> #identitySecret [ FOR CRYPTOGRAPHIC PROVIDER <name> ]'],
	['ALTER DATABASE SCOPED CREDENTIAL', '<name> #identitySecret'],
	['CREATE CREDENTIAL', '<name> #identitySecret [ FOR CRYPTOGRAPHIC PROVIDER <name> ]'],
	['ALTER CREDENTIAL', '<name> #identitySecret'],
	['CREATE EXTERNAL RESOURCE POOL', '<name> [ WITH ( @externalResourcePool ,... ) ]'],
	['ALTER EXTERNAL RESOURCE POOL', '<name> WITH ( @externalResourcePool ,... )'],
	['CREATE RESOURCE POOL', '<name> [ WITH ( @resourcePool ,... ) ]'],
	['ALTER RESOURCE POOL', '<name> [ WITH ( @resourcePool ,... ) ]'],
	['CREATE WORKLOAD GROUP', '<name> [ WITH ( @workloadGroup ,... ) ] [ USING #pools ]'],
	[
		'ALTER INDEX',
		'{ <name> | ALL } ON <qualified-name> { REBUILD #rebuild | DISABLE | REORGANIZE [ PARTITION = <expression> ] [ WITH ( @reorganizeOption ,... ) ] | SET ( @indexSetOption ,... ) | RESUME [ WITH ( @resumeOption ,... ) ] | PAUSE | ABORT | [ WITH XMLNAMESPACES ( <tokens> ,... ) ] FOR ( <tokens> ,... ) }',
	],
	[
		'ALTER DATABASE SCOPED CONFIGURATION',
		'{ SET #scopedSetting | #clearCache | FOR SECONDARY { SET #secondarySetting | #clearCache } }',
	],
	[
		'CREATE EXTERNAL LIBRARY',
		'<name> [ AUTHORIZATION <name> ] FROM ( @libraryFile ,... ) ,... WITH ( LANGUAGE = <string> )',
	],
	['ALTER EXTERNAL LIBRARY', '<name> [ AUTHORIZATION <name> ] SET ( @libraryFile ,... ) WITH ( LANGUAGE = <string> )'],
	['CREATE MASTER KEY', '[ ENCRYPTION BY PASSWORD = <string> ]'],
	['CREATE BROKER PRIORITY', '<name> FOR CONVERSATION [ SET ( @brokerPriority ,... ) ]'],
	['ALTER BROKER PRIORITY', '<name> FOR CONVERSATION SET ( @brokerPriority ,... )'],
	[
		'CREATE SYMMETRIC KEY',
		'<name> [ AUTHORIZATION <name> ] [ FROM PROVIDER <name> ] [ WITH @symmetricKey ,... ] [ ENCRYPTION BY #mechanism ,... ]',
	],
	['ALTER WORKLOAD GROUP', '<name> [ WITH ( @workloadGroup ,... ) ] [ USING #pools ]'],
];

/** The forms of the commands of ALTER TABLE, by their first words. */
const alterTableForms: Forms = [
	['REBUILD', '#rebuild'],
	[
		'SWITCH',
		'[ PARTITION <expression> ] TO <qualified-name> [ PARTITION <expression> ] [ WITH ( @switchOption ,... ) ]',
	],
	['SET', '( @tableSetOption ,... )'],
	['ENABLE CHANGE_TRACKING', '[ WITH ( TRACK_COLUMNS_UPDATED = #onOff ) ]'],
	['DISABLE CHANGE_TRACKING', ''],
];

/** The forms of each rule whose words the data describes. */
const forms: ReadonlyMap<string, readonly { readonly words: readonly string[]; readonly pattern: Pattern }[]> = new Map(
	Object.entries({
		create_object: statementForms,
		alter_object: statementForms,
		create_external_table: statementForms,
		alter_table_command: alterTableForms,
	}).map((
		[rule, list],
	) => [rule, list.map(([words, pattern]) => ({ words: words.split(' '), pattern: compilePattern(pattern) }))]),
);

/** The option tables of the rules whose options are a list in brackets after WITH. */
const optionLists: Readonly<Record<string, string>> = {
	alter_column_action: '@alterColumnOption ,...',
	drop_table_element: '@dropConstraintOption ,...',
	bulk_insert_statement: '@bulkInsert ,...',
};
const optionListPatterns = new Map(
	Object.entries(optionLists).map(([rule, pattern]) => [rule, compilePattern(pattern)]),
);

/** The options of an option list match an option table, such as `indexOption`. */
export function checkOptions(table: string, list: CstNode, source: string): CheckError | undefined {
	const words = wordsOf(source, list);
	const failure = patterns.match(compilePattern(`@${table} ,...`), words, 0);
	return failure === null ? undefined : patterns.errorOf(source, words, failure, list.end);
}

/** The children of a node, with the children of the nodes that the generator makes for the optional parts of its rule. */
function innerChildren(node: CstNode, rule: string): CstElement[] {
	return node.children.flatMap((
		child,
	) => (child.type === 'node' && child.kind.startsWith(`${rule}_`) ? innerChildren(child, rule) : [child]));
}

/** The options in brackets after WITH match the option table of the rule. */
const checkOptionList: GrammarCheck = (node, source) => {
	const pattern = optionListPatterns.get(node.kind)!;
	const children = innerChildren(node, node.kind);
	for (let index = 2; index < children.length; index++) {
		const list = children[index];
		const open = children[index - 1];
		const keyword = children[index - 2];
		if (
			list.type !== 'node' || list.kind !== 'option_list' || open.type !== 'token' || open.kind !== '('
			|| keyword.type !== 'token' || keyword.kind !== 'WITH'
		) continue;
		const words = wordsOf(source, list);
		const failure = patterns.match(pattern, words, 0);
		if (failure !== null) return patterns.errorOf(source, words, failure, list.end);
	}
	return undefined;
};

/** The words of a statement or a clause match the pattern of its form, which its first words choose. */
const checkForm: GrammarCheck = (node, source) => {
	const words = wordsOf(source, node);
	const family = familyOf(node, words);
	if (family === undefined) return undefined;
	const failure = patterns.match(family.pattern, words, family.words.length);
	return failure === null ? undefined : patterns.errorOf(source, words, failure, node.end);
};

/** The family of the form of a node, which its first words choose, or undefined. */
function familyOf(
	node: CstNode,
	words: readonly Word[],
): { readonly words: readonly string[]; readonly pattern: Pattern } | undefined {
	let family: { readonly words: readonly string[]; readonly pattern: Pattern } | undefined;
	for (const candidate of forms.get(node.kind) ?? []) {
		if (
			candidate.words.every((word, index) => words[index]?.text === word)
			&& (family === undefined || candidate.words.length > family.words.length)
		) family = candidate;
	}
	return family;
}

/** The index options in brackets after WITH of an index or a key constraint. */
const indexOptionPatterns = [compilePattern('@indexOption ,...'), compilePattern('@constraintIndexOption ,...')];

/**
 * The words of a node that its form or its option table names as words, such as REBUILD and FILLFACTOR, but no string and
 * no name in quotes: a reader reads them as keywords. A node of a form that does not match gives no words.
 */
export function formWordsOf(node: CstNode, source: string): Word[] {
	const found: Word[] = [];
	const add = (words: readonly Word[], pattern: Pattern, start: number): boolean => {
		const matched: number[] = [];
		if (patterns.match(pattern, words, start, matched) !== null) return false;
		for (const index of [...Array.from({ length: start }, (_, place) => place), ...matched]) {
			if (/^[A-Z_]/.test(words[index].text) && words[index].kind !== 'STRING' && words[index].kind !== 'QUOTED_IDENT') {
				found.push(words[index]);
			}
		}
		return true;
	};
	if (forms.has(node.kind)) {
		const words = wordsOf(source, node);
		const family = familyOf(node, words);
		if (family !== undefined) add(words, family.pattern, family.words.length);
	}
	const pattern = optionListPatterns.get(node.kind);
	const isIndexClause = node.kind === 'index_clause';
	if (pattern === undefined && !isIndexClause) return found;
	const children = innerChildren(node, node.kind);
	for (let index = 2; index < children.length; index++) {
		const [keyword, open, list] = children.slice(index - 2, index + 1);
		if (list.type !== 'node' || list.kind !== 'option_list' || !isToken(open, '(') || !isToken(keyword, 'WITH')) {
			continue;
		}
		const words = wordsOf(source, list);
		if (pattern !== undefined) add(words, pattern, 0);
		else indexOptionPatterns.some((candidate) => add(words, candidate, 0));
	}
	return found;
}

function isToken(element: CstElement, kind: string): boolean {
	return element.type === 'token' && element.kind === kind;
}

export const optionChecks: Record<string, GrammarCheck> = {
	...Object.fromEntries([...forms.keys()].map((rule) => [rule, checkForm])),
	...Object.fromEntries([...optionListPatterns.keys()].map((rule) => [rule, checkOptionList])),
};
