import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AuditExample } from '../../tools/ast-audit.ts';
import { createRandom } from '../../tools/corpus/mutate.ts';
import { acceptedStatements, corpusSources, runMysqlAudit, unreachedProductions } from '../../tools/mysql-ast.ts';

function describe(groups: Map<string, AuditExample[]>): string {
	return [...groups].map(([key, examples]) => `${examples.length} x ${key}: ${examples[0].sql}`).join('\n');
}

/** Statements for the productions that no corpus statement reaches. The tests of the constructs check their ASTs. */
const extraStatements = [
	"create table t (a int) engine = innodb, default char set latin1",
	"create external table t (a int) engine = lakehouse secondary_engine = rapid file_format = (format csv compression 'gzip' charset utf8mb4 header on fields terminated by ',' enclosed by '\"' date format 'Y' time format 'H' datetime format 'D' lines terminated by '\\n' ignore 1 lines) files = (uri = 'a' strict_load = 1, url 'b' file_name 'c' file_pattern 'd' file_prefix 'e' allow_missing_files default strict_load default)",
	"create external table t (a int) engine = lakehouse file_format = (format 'json' compression none character set latin1 header off ignore 2 rows) files = (file_name = 'f' allow_missing_files = 0)",
	"create external table t (a int) engine = lakehouse file_format = () files = (url = 'x')",
	"create external table t (a int) engine = lakehouse file_format = (char set latin1 columns escaped by '\\\\' fields optionally enclosed by '\"')",
	"select a not in (select 1), a between b | c and d, a between b & c and d, a between b << c and d, a between b >> c and d, a between b * c and d, a between b / c and d, a between b div c and d, a between b % c and d, a between b ^ c and d",
	"select a between b + interval 1 day and c, a between b - interval 1 day and c, a between interval 1 day + b and c",
	"select @'x', @ 'y', @`z`, @\"w\"",
	"select json_value(a, '$'), match (a) against ('x' with query expansion), json_arrayagg(a null on null), st_collect(a) from t",
	"select row_number() over (rows 1.5 preceding), row_number() over (rows 1e0 preceding), row_number() over (range ? preceding) from t",
	"select row_number() over (rows unbounded preceding exclude current row), row_number() over (rows unbounded preceding exclude group), row_number() over (rows unbounded preceding exclude ties), row_number() over (rows unbounded preceding exclude no others) from t",
	"select a member (b), a member of (b)",
	"select distinctrow high_priority straight_join sql_big_result sql_small_result 1, (select all high_priority 2)",
	"insert delayed into t values (1)",
	"select 1 into outfile 'f' charset latin1 fields terminated by 0b1 enclosed by 0x22 escaped by 0x5c lines starting by b'1' terminated by x'0a'",
	"select 1 into outfile 'f' fields optionally enclosed by 0x22 escaped by b'1' enclosed by b'1' lines starting by 0x20",
	"select 1 into outfile 'f' fields optionally enclosed by b'1'",
	"select * from { oj a left join b on true }, c cross join d on true, e left outer join f on true",
	"delete db.t.* from db.t",
	"create table t (a int default -1.5e0, b int default +1.5, c int default +1e0, d int references u on delete set default on update set null)",
	"create table t (a int, foreign key (a) references u (b) on update cascade)",
	"create table t (a int) partition by list fields (a) (partition p values in (1))",
	"create table t (a mediumint(5) unsigned, b real(5, 2) zerofill)",
	"create table t (a enum(0x61, 0b1, x'62'))",
	"select cast(a at time zone interval '+00:00' as datetime(3)), group_concat(a) over (), f(a as b), db.f(1), cast(a as signed), a in (1) from t",
	"select *, a, b",
	"select 1 from t use index (a, primary)",
	"select 1 from t group by (a, b), grouping sets ((a), ())",
	"select dayofmonth(1), mid(a from 1 for 2), char(65 using utf8mb4), weight_string('a' as char(4)), trim(leading 'x' from a), extract(day_hour from a), timestampadd(month, 1, a), timestampdiff(day, a, b), get_format(date, 'eur'), position('a' in b), convert(a, char), convert(a using latin1), {d '2020-01-01'}, date '2020-01-01', _utf8mb4 0x41, n'x'",
	"select member, sounds, qualify, tablesample from t",
	"select high_priority distinctrow straight_join sql_big_result 1, (select high_priority all 2)",
	"select 1 from t group by rollup (a), cube (a), grouping sets (a)",
	"select * from a natural left outer join b",
	"create external table t (a int) engine = lakehouse file_format = (fields date format 'x' time format 'y' datetime format 'z')",
	"create external table t (a int) engine = lakehouse file_format = (fields time format 'y')",
	"create external table t (a int) engine = lakehouse file_format = (fields datetime format 'z')",
	"create table t (a enum(0x61), b set(0b1), c enum('a', 0b1))",
	"select external(1), auto(2)",
	"select high_priority distinctrow 1",
	"select high_priority straight_join 1",
	"select * from json_table('[1]', _utf8mb4'$[*]' columns (a int path _latin1'$', nested path _utf8mb4'$' columns (b int path '$'))) as j",
].map((sql) => ({ sql }));

test('the MySQL AST of a corpus sample and of the extra statements keeps every value and keyword and has a valid shape', () => {
	const sources = corpusSources();
	const random = createRandom(1);
	const sample = Array.from({ length: 4000 }, () => sources[Math.floor(random() * sources.length)]);
	const report = runMysqlAudit(acceptedStatements([...sample, ...extraStatements]), true);
	assert.ok(report.built >= 1000, `${report.built} statements built`);
	assert.equal(report.failures.size, 0, describe(report.failures));
	assert.equal(report.mismatchCount, 0, describe(report.mismatches));
	assert.equal(report.shapeErrorCount, 0, describe(report.shapeErrors));
	assert.equal(report.keywordCount, 0, describe(report.ignoredKeywords));
});

test('the corpus and the extra statements reach every production of the statement kinds with a builder', () => {
	assert.equal(acceptedStatements(extraStatements).length, extraStatements.length);
	// Grammar checks reject the rest in these statements: a JSON duality object outside CREATE JSON DUALITY VIEW, the options
	// of databases, tablespaces and ALTER TABLE, a signed number or ON as an option value, ABSENT ON NULL outside a duality
	// view, a derived table without an alias, a local variable outside a stored program, ON DELETE CURRENT_TIMESTAMP, and
	// LOW_PRIORITY and DELAYED after another modifier.
	const unreached = unreachedProductions(acceptedStatements([...corpusSources(), ...extraStatements])).filter((production) => !production.includes('duality'));
	assert.deepEqual(unreached, [
		'definition_option ::= WAIT',
		'reserved_option_name ::= DEFAULT ENCRYPTION',
		'reserved_option_name ::= READ ONLY',
		'option_name ::= ALGORITHM',
		'option_name ::= LOCK',
		'option_name ::= FILE_BLOCK_SIZE',
		'option_name ::= EXTENT_SIZE',
		'option_name ::= INITIAL_SIZE',
		'option_name ::= MAX_SIZE',
		'option_name ::= UNDO_BUFFER_SIZE',
		'option_name ::= REDO_BUFFER_SIZE',
		'option_value ::= - NUM',
		'option_value ::= - DECIMAL_NUM',
		'option_value ::= - FLOAT_NUM',
		'option_value ::= + NUM',
		'option_value ::= + DECIMAL_NUM',
		'option_value ::= + FLOAT_NUM',
		'option_value ::= ON',
		'null_clause ::= ABSENT ON NULL',
		'modifier_list ::= modifier_list LOW_PRIORITY',
		'modifier_list ::= modifier_list DELAYED',
		'table_ref ::= select_with_parens',
		'table_ref ::= LATERAL select_with_parens',
		'limit_value ::= identifier',
		'on_action_clause ::= ON DELETE current_time_value',
		'select_into_choice_list ::= identifier',
		'select_into_choice_list ::= select_into_choice_list , identifier',
	]);
});
