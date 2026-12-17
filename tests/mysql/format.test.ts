import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CstElement, CstToken } from '../../shared/parser/types.ts';
import { buildAst } from '../../dialects/mysql/src/ast/index.ts';
import { formatText } from '../../dialects/mysql/src/format.ts';
import { format, parse, tokenize, type FormatOptions } from '../../dialects/mysql/src/index.ts';
import { functionKeywords, spacedFunctionKeywords } from '../../dialects/mysql/src/keywords.ts';
import { format as formatPostgres } from '../../dialects/postgres/src/index.ts';
import { readEntries } from './conformance/conformance.ts';

/** Checks the result, and that a second run changes nothing. */
function formatsTo(source: string, expected: string, options?: FormatOptions): void {
	const lines = expected.replace(/^\n/, '').replace(/\n\t*$/, '').replace(/^\t\t/gm, '');
	assert.equal(format(source, options), lines);
	assert.equal(format(lines, options), lines);
}

/** The texts of the corpus that a server accepts and our parser accepts too, with their sql_mode. */
function acceptedTexts(): { sql: string; sqlMode: string | undefined }[] {
	return readEntries()
		.filter((entry) => Object.values(entry.answers).some((answer) => answer.accepted) && parse(entry.sql, { sqlMode: entry.sqlMode }).errors.length === 0)
		.map((entry) => ({ sql: entry.sql, sqlMode: entry.sqlMode }));
}

/** For each `(` of a call or after a built-in function name, in the order of the text: true when it follows the name directly. */
function callParentheses(sql: string, sqlMode: string | undefined): boolean[] {
	const callRules = new Set(['function_call', 'aggregate_call', 'window_function_call', 'special_function', 'current_time_value', 'duality_object']);
	const result: boolean[] = [];
	for (const statement of parse(sql, { sqlMode }).statements) {
		let previous: CstToken | undefined;
		const pending: { element: CstElement; parent: string }[] = [{ element: statement.cst, parent: '' }];
		while (pending.length > 0) {
			const { element, parent } = pending.pop() as { element: CstElement; parent: string };
			if (element.type === 'node') {
				for (let index = element.children.length - 1; index >= 0; index--) pending.push({ element: element.children[index], parent: element.kind });
				continue;
			}
			if (element.isMissing) continue;
			if (element.kind === '(' && previous !== undefined && (previous.tokenClass === 'identifier' || previous.tokenClass === 'keyword')) {
				const word = sql.slice(previous.start, previous.end).toUpperCase();
				if (callRules.has(parent) || functionKeywords.has(word) || spacedFunctionKeywords.has(word)) result.push(previous.end === element.start);
			}
			previous = element;
		}
	}
	return result;
}

/** The tokens and the starts and ends of version comments in their order, without case. */
function versionOrderOf(sql: string, sqlMode: string | undefined): string {
	return JSON.stringify(
		tokenize(sql, { sqlMode })
			.tokens.filter((token) => !token.isTrivia || (token.kind === 'block_comment' && /^(\*\/|\/\*!\d*)$/.test(sql.slice(token.start, token.end))))
			.map((token) => sql.slice(token.start, token.end).toLowerCase()),
	);
}

/** The AST of each statement as JSON, or null for a kind without an AST. */
function astsOf(sql: string, sqlMode: string | undefined): (unknown | null)[] {
	const result = parse(sql, { sqlMode });
	return result.statements
		.filter((statement) => statement.end > statement.start)
		.map((statement) => {
			try {
				return JSON.parse(JSON.stringify(buildAst(result.source, statement, { sqlMode })));
			} catch {
				return null;
			}
		});
}

/** The options whose word the keyword case changes, as the AST names them. */
const wordOptionNames = new Set(['rowFormat', 'insertMethod', 'algorithm', 'lock', 'storage']);

/**
 * True when two ASTs are equal, apart from the offsets. With `isCaseFree`, the words that the keyword case changes can
 * differ in case: the words of the options of `wordOptionNames`, the names of functions such as POSITION, and PRIMARY as
 * the name of an index.
 */
function isSameAst(left: unknown, right: unknown, isCaseFree: boolean, key = '', kind = '', isWordOption = false): boolean {
	if (typeof left === 'string' && typeof right === 'string') {
		const isCaseFreeWord = (key === 'word' && isWordOption) || key === 'indexes' || (key === 'name' && kind === 'functionCall');
		return left === right || (isCaseFree && isCaseFreeWord && left.toLowerCase() === right.toLowerCase());
	}
	if (Array.isArray(left) && Array.isArray(right)) return left.length === right.length && left.every((item, index) => isSameAst(item, right[index], isCaseFree, key, kind, isWordOption));
	if (left !== null && right !== null && typeof left === 'object' && typeof right === 'object') {
		const isPosition = (name: string): boolean => name === 'start' || name === 'end';
		const leftEntries = Object.entries(left).filter(([name]) => !isPosition(name));
		const node = left as { kind?: unknown; name?: unknown };
		const nodeKind = String(node.kind ?? kind);
		const isOption = isWordOption || (node.kind === 'definitionOption' && wordOptionNames.has(String(node.name)));
		return (
			leftEntries.length === Object.keys(right).filter((name) => !isPosition(name)).length &&
			leftEntries.every(([name, value]) => isSameAst(value, (right as Record<string, unknown>)[name], isCaseFree, name, nodeKind, isOption))
		);
	}
	return left === right;
}

test('mysql format: each clause and each join starts a line', () => {
	formatsTo(
		"select u.name,count(*) from users u join orders o on o.user_id=u.id left join items i using(order_id) where o.status='paid' and total>20 group by u.name with rollup having count(*)>1 order by u.name desc limit 5, 10",
		`
		select u.name, count(*)
		from users u
		join orders o on o.user_id = u.id
		left join items i using (order_id)
		where o.status = 'paid' and total > 20
		group by u.name with rollup
		having count(*) > 1
		order by u.name desc
		limit 5, 10
		`,
	);
	formatsTo('select * from a join b join c on b.x = c.x straight_join d', 'select *\nfrom a\njoin b\njoin c on b.x = c.x\nstraight_join d');
});

test('mysql format: the layout of a construct is the layout of Postgres', () => {
	for (const sql of [
		'select first_column, second_column, case when a = 1 then 2 else 3 end from t where first_column = 1 and second_column = 2',
		'with a as (select 1), b as (select column_one, column_two from some_table where column_one is not null) select * from a, b where exists (select 1 from b)',
		'insert into t(a,b) values(1,2),(3,4)',
		'insert into t (a) select b from u where c > 1',
		'update t set a=1, b=2 where id=3',
		'delete from t where x in (select y from z)',
		'create table t(id int primary key,price numeric(10,2) default 0, unique (id), foreign key (id) references p (id) on delete cascade)',
		'select -1, - -1, a - -1, +b, count(*), f(a, b), t.*, x in (1, 2), x not in (select 1)',
		'select sum(x) over (partition by z order by w), count(*) over w from t window w as (order by a)',
		'select row_number() over (partition by some_long_column order by other_long_column rows between unbounded preceding and current row) from t',
		'select a from t union all select b from u except select c from v order by 1',
		'select * from a join b on a.id = b.id left join c using (id) cross join d where a.x = 1 group by a.y having count(*) > 1 order by 1 desc limit 5 offset 10',
		"select case x when 1 then 'one' when 2 then 'two' else 'many' end as name from t",
		'select (select max(b) from u where u.a = t.a) as m from t for update',
		'create view v as select a, b from t',
		'create index i on t (a, b)',
		'alter table t add column c int, drop column d',
		'explain select a from t where x = 1',
		'grant select, insert on t to u',
		'create table t2 as select a, b from t where c > 1',
		'call p(1, 2)',
		"prepare s from 'select 1'",
		'select a, -- first\n/* b */ b\n-- own\n, c from t -- tail\nwhere x; -- end\n-- last',
	]) {
		for (const lineWidth of [80, 30]) assert.equal(format(sql, { lineWidth }), formatPostgres(sql, { lineWidth }), sql);
	}
});

test('mysql format: CREATE TABLE has one column, index or constraint per line, then the options and the partitions', () => {
	formatsTo(
		"create table if not exists orders (id bigint unsigned not null auto_increment, status enum('new','paid') not null default 'new', created datetime(6) default current_timestamp(6), primary key (id), key idx_status (status) using btree, constraint fk foreign key (id) references p (id) on delete cascade) engine=InnoDB default charset=utf8mb4 partition by range (id) (partition p0 values less than (1000), partition p1 values less than maxvalue)",
		`
		create table if not exists orders (
		  id bigint unsigned not null auto_increment,
		  status enum('new', 'paid') not null default 'new',
		  created datetime(6) default current_timestamp(6),
		  primary key (id),
		  key idx_status (status) using btree,
		  constraint fk foreign key (id) references p (id) on delete cascade
		) engine = InnoDB default charset = utf8mb4
		partition by range (id) (
		  partition p0 values less than (1000),
		  partition p1 values less than maxvalue
		)
		`,
	);
	formatsTo(
		"create table t (a int) engine=InnoDB default charset=utf8mb4 row_format=dynamic comment='a table of orders' auto_increment=100",
		`
		create table t (
		  a int
		) engine = InnoDB
		  default charset = utf8mb4
		  row_format = dynamic
		  comment = 'a table of orders'
		  auto_increment = 100
		`,
	);
	formatsTo('alter table t add c int after b, drop index i, algorithm=inplace', 'alter table t\n  add c int after b,\n  drop index i,\n  algorithm = inplace');
});

test('mysql format: the statements of program bodies are indented', () => {
	formatsTo(
		'create procedure p(in x int) comment \'loop\' begin declare done int default 0; declare continue handler for not found set done = 1; lbl: while x > 0 do if x = 1 then select 1; elseif x = 2 then select 2; else set x = x - 1; end if; end while lbl; case x when 1 then select 1; else begin end; end case; repeat set x = x + 1; until x > 9 end repeat; l2: loop leave l2; end loop l2; end',
		`
		create procedure p(in x int)
		comment 'loop'
		begin
		  declare done int default 0;
		  declare continue handler for not found set done = 1;
		  lbl: while x > 0 do
		    if x = 1 then
		      select 1;
		    elseif x = 2 then
		      select 2;
		    else
		      set x = x - 1;
		    end if;
		  end while lbl;
		  case x
		  when 1 then
		    select 1;
		  else
		    begin end;
		  end case;
		  repeat
		    set x = x + 1;
		  until x > 9 end repeat;
		  l2: loop
		    leave l2;
		  end loop l2;
		end
		`,
	);
	formatsTo(
		"create trigger tr before update on t for each row begin if new.a < 0 then set new.a = 0; end if; end; create event if not exists e on schedule at current_timestamp + interval 1 hour on completion preserve disable comment 'x' do begin delete from a; end",
		`
		create trigger tr before update on t for each row
		begin
		  if new.a < 0 then
		    set new.a = 0;
		  end if;
		end;

		create event if not exists e
		  on schedule at current_timestamp + interval 1 hour
		  on completion preserve
		  disable
		  comment 'x'
		do
		  begin
		    delete from a;
		  end
		`,
	);
	formatsTo('create function f(a int) returns int deterministic return a + 1', 'create function f(a int) returns int\ndeterministic\nreturn a + 1');
});

test('mysql format: the writes, long rows and the clauses of MySQL', () => {
	formatsTo(
		"insert low_priority ignore into t (a, b, c) values (1, 'some longer text here', now()), (2, 'another longer text value', now()), (3, 'third', now()) as new on duplicate key update b = new.b, c = values(c)",
		`
		insert low_priority ignore into t (a, b, c)
		values
		  (1, 'some longer text here', now()),
		  (2, 'another longer text value', now()),
		  (3, 'third', now()) as new
		on duplicate key update b = new.b, c = values(c)
		`,
	);
	formatsTo(
		'update low_priority t1, t2 set t1.a = t2.a where t1.id = t2.id; update t1 join t2 on t1.id = t2.id set t1.a = 1 order by t1.a limit 3; delete t1, t2 from t1 join t2 on t1.id = t2.id where t1.x = 1; delete from t1, t2 using t1 join t2 where t1.x = 1; delete quick from t where a = 1 order by b limit 2; replace into t set a = 1',
		`
		update low_priority t1, t2
		set t1.a = t2.a
		where t1.id = t2.id;

		update t1
		join t2 on t1.id = t2.id
		set t1.a = 1
		order by t1.a
		limit 3;

		delete t1, t2
		from t1
		join t2 on t1.id = t2.id
		where t1.x = 1;

		delete from t1, t2
		using t1
		join t2
		where t1.x = 1;

		delete quick from t
		where a = 1
		order by b
		limit 2;

		replace into t
		set a = 1
		`,
	);
	formatsTo(
		"select * from json_table('[{\"a\":1}]', '$[*]' columns (id for ordinality, a int path '$.a' default '0' on empty, nested path '$.b[*]' columns (b int path '$'))) as jt",
		`
		select *
		from json_table(
		  '[{"a":1}]',
		  '$[*]' columns (
		    id for ordinality,
		    a int path '$.a' default '0' on empty,
		    nested path '$.b[*]' columns (b int path '$')
		  )
		) as jt
		`,
	);
	formatsTo(
		"load data local infile '/tmp/x.csv' replace into table t character set utf8mb4 fields terminated by ',' optionally enclosed by '\"' lines terminated by '\\n' ignore 1 lines (a, @b) set c = @b * 2",
		`
		load data local infile '/tmp/x.csv' replace
		  into table t
		  character set utf8mb4
		  fields terminated by ',' optionally enclosed by '"'
		  lines terminated by '\\n'
		  ignore 1 lines
		  (a, @b)
		  set c = @b * 2
		`,
	);
	formatsTo('values row(1, 2), row(3, 4); table t; select a into @x from t for share skip locked', 'values row(1, 2), row(3, 4);\ntable t;\n\nselect a\ninto @x\nfrom t\nfor share skip locked');
	formatsTo('drop table a, b; grant select, insert on db.* to u@localhost', 'drop table a, b;\ngrant select, insert on db.* to u@localhost');
});

test('mysql format: a space before the parenthesis of a call stays as it is', () => {
	formatsTo('select count(*), count (x), sum(a), now (), f(1), f (1), db.f (2), json_arrayagg (a), cast(a as char(3))', 'select count(*), count (x), sum(a), now (), f(1), f (1), db.f (2), json_arrayagg (a), cast(a as char(3))', { lineWidth: 120 });
	formatsTo('create table subdate(a int); create table count (b int); insert into sum (a) values (1)', 'create table subdate(\n  a int\n);\n\ncreate table count (\n  b int\n);\n\ninsert into sum (a)\nvalues (1)');
	formatsTo('select count (*) from t', 'select count (*)\nfrom t', { sqlMode: 'IGNORE_SPACE' });
	formatsTo('create json duality view v as select json_duality_object("_id" : a) from t', 'create json duality view v as\nselect json_duality_object("_id" : a)\nfrom t');
});

test('mysql format: comments, hints, version comments, variables and literals keep their meaning', () => {
	formatsTo(
		"select 1 # hash\n, 2 -- dash\nfrom t; select /*+ BKA(t) */ a from t; insert /*+ SET_VAR(x=1) */ into t values (1)",
		'select\n  1, # hash\n  2 -- dash\nfrom t;\n\nselect /*+ BKA(t) */ a\nfrom t;\n\ninsert /*+ SET_VAR(x=1) */ into t\nvalues (1)',
	);
	formatsTo(
		'/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;\nselect a /*!80000 + 1 */, b from t;\nselect a /*!80000\n, b */ from t; select (/*!80000 1 */)',
		'/*!40101 SET @OLD_CHARACTER_SET_CLIENT = @@CHARACTER_SET_CLIENT */;\n\nselect a /*!80000 + 1 */, b\nfrom t;\n\nselect a /*!80000 , b */\nfrom t;\n\nselect ( /*!80000 1 */)',
	);
	formatsTo(
		"select @@global.max_connections, @@ session.x, @a := 1, @ a, @'q', _utf8mb4'x', _latin1 'y', N'z', x'4D', b'1', 0x4D, 'a' 'b', t.1a, t. b from t",
		"select @@global.max_connections, @@ session.x, @a := 1, @ a, @'q', _utf8mb4'x', _latin1 'y', N'z', x'4D', b'1', 0x4D, 'a' 'b', t.1a, t. b\nfrom t",
		{ lineWidth: 200 },
	);
	formatsTo("clone instance from 'u'@'h':3306 identified by 'p'", "clone instance from 'u'@'h':3306 identified by 'p'");
	formatsTo("create user 'u'@'h' identified by 'p', v@'%', w @h; create library l language javascript as $$ export function f(a ,b) {return a+b} $$", "create user 'u'@'h' identified by 'p', v@'%', w @h;\ncreate library l language javascript as $$ export function f(a ,b) {return a+b} $$");
	formatsTo('select 2 /*!12345 /* inner */ */, 3 /*! /* */ */', 'select 2 /*!12345 /* inner */ */, 3 /*! /* */ */');
	formatsTo('select "a" from t where `b`="c"', 'select "a"\nfrom t\nwhere `b` = "c"');
	formatsTo('select "a" from t where `b`="c"', 'select "a"\nfrom t\nwhere `b` = "c"', { sqlMode: 'ANSI_QUOTES' });
});

test('mysql format: the lines of DELIMITER stay, and each statement keeps its delimiter', () => {
	const source = 'DELIMITER //\ncreate procedure p() begin select 1; select 2; end//\nselect 3//\nDELIMITER ;\nselect 4;';
	formatsTo(source, 'DELIMITER //\n\ncreate procedure p()\nbegin\n  select 1;\n  select 2;\nend//\n\nselect 3//\nDELIMITER ;\nselect 4;');
	assert.equal(parse(format(source)).statements.filter((statement) => statement.end > statement.start).length, 3);
});

test('mysql format: the keyword case leaves names alone, also keywords that are names', () => {
	assert.equal(
		format('select date, status, left(a, 1), count(*), Now(), current_date, if(a, b, c) from T where x is not null and y = true', { keywordCase: 'upper' }),
		'SELECT date, status, left(a, 1), count(*), Now(), current_date, if(a, b, c)\nFROM T\nWHERE x IS NOT NULL AND y = TRUE',
	);
	assert.equal(
		format("create table t (date date, a varchar(10) charset binary, b int unsigned) engine=InnoDB row_format=dynamic default charset=utf8mb4", { keywordCase: 'upper' }),
		'CREATE TABLE t (\n  date DATE,\n  a VARCHAR(10) CHARSET binary,\n  b INT UNSIGNED\n) ENGINE = InnoDB ROW_FORMAT = DYNAMIC DEFAULT CHARSET = utf8mb4',
	);
	assert.equal(format("SELECT CAST(A AS CHAR), _UTF8MB4'x', Position('a' IN b) FROM T", { keywordCase: 'lower' }), "select cast(A as char), _UTF8MB4'x', position('a' in b)\nfrom T");
	assert.equal(format('grant select on t to SQL_NO_CACHE', { keywordCase: 'lower' }), 'grant select on t to SQL_NO_CACHE');
	assert.equal(format('set local sql_buffer_result = on, names utf8mb4', { keywordCase: 'upper' }), 'SET LOCAL sql_buffer_result = ON, NAMES utf8mb4');
	assert.equal(format('create table t (a int) default charset=binary', { keywordCase: 'upper' }), 'CREATE TABLE t (\n  a INT\n) DEFAULT CHARSET = binary');
});

test('mysql format: a result expression without an alias keeps its text where it names a column of a view or a table', () => {
	formatsTo('create view v as select *, a+1, cast(a as char), b, t.c, x+1 as y, (select 1+1) from t', 'CREATE VIEW v AS\nSELECT *, a+1, cast(a as char), b, t.c, x + 1 AS y, (select 1+1)\nFROM t', { keywordCase: 'upper' });
	formatsTo('create table c select a+1 from (select a*2 a from t) d', 'create table c\nselect a+1\nfrom (select a * 2 a from t) d');
	formatsTo('create view v (x) as select a+1 from t', 'create view v (x) as\nselect a + 1\nfrom t');
	formatsTo('select a+1 from t', 'SELECT a + 1\nFROM t', { keywordCase: 'upper' });
});

test('mysql format: a result expression without an alias keeps its text where a quoted name of the statement names its column', () => {
	formatsTo('SELECT d.`a+1` FROM (SELECT a+1 FROM t) d', 'SELECT d.`a+1`\nFROM (SELECT a+1 FROM t) d');
	formatsTo('WITH c AS (SELECT a+1 FROM t) SELECT `a+1` FROM c', 'WITH c AS (SELECT a+1 FROM t)\nSELECT `a+1`\nFROM c');
	formatsTo('SELECT a+1 FROM t ORDER BY `a+1`', 'SELECT a+1\nFROM t\nORDER BY `a+1`');
	formatsTo('SELECT a+1, b+1 FROM t HAVING `a+1` > 0', 'SELECT a+1, b + 1\nFROM t\nHAVING `a+1` > 0');
	formatsTo('SELECT a+1 FROM t ORDER BY "a+1"', 'SELECT a+1\nFROM t\nORDER BY "a+1"', { sqlMode: 'ANSI_QUOTES' });
	formatsTo('SELECT a+1 FROM t ORDER BY "a+1"', 'SELECT a + 1\nFROM t\nORDER BY "a+1"');
});

test('mysql format: a statement with an error keeps its text, and a text that is an expression is formatted as one', () => {
	assert.equal(format('select  1;\nselect  from where  x;\nselect  2 from t'), 'select 1;\nselect  from where  x;\n\nselect 2\nfrom t');
	assert.equal(format(''), '');
	assert.equal(format("((a=1)  AND(b = 'x  y'))"), "((a = 1) AND (b = 'x  y'))");
	assert.equal(format('a  = from'), 'a  = from');
});

test('mysql format: very deep statements and very long lists keep their text or are formatted, without an error', () => {
	const deep = `select ${'('.repeat(20000)}1${')'.repeat(20000)}`;
	assert.equal(format(deep), deep);
	const lineCount = (sql: string): number => format(sql).split('\n').length;
	assert.equal(lineCount(`select ${Array.from({ length: 10000 }, () => 'a').join(' + ')}`), 10001);
	assert.equal(lineCount(`select ${Array.from({ length: 10000 }, (_, index) => `c${index}`).join(', ')} from t`), 10002);
	assert.equal(lineCount(`select 1 from t where ${Array.from({ length: 10000 }, () => 'a = 1').join(' and ')}`), 10003);
	assert.equal(lineCount(`update t set ${Array.from({ length: 10000 }, (_, index) => `c${index} = 1`).join(', ')}`), 10002);
	assert.equal(lineCount(`insert into t values ${Array.from({ length: 10000 }, () => '(1)').join(', ')}`), 10002);
	assert.equal(lineCount(Array.from({ length: 3000 }, () => 'select 1').join(' union ')), 5999);
	assert.equal(lineCount(`select * from ${Array.from({ length: 3000 }, (_, index) => `t${index}`).join(' join ')}`), 3001);
	assert.equal(lineCount(`select * from t0 ${Array.from({ length: 3000 }, (_, index) => `join t${index + 1} on a = b`).join(' ')}`), 3002);
	assert.equal(lineCount(`create procedure p() begin ${'delete from y; '.repeat(5000)}end`), 5003);
	assert.equal(lineCount(`create procedure p() begin if a then select 1; ${'elseif a then select 1; '.repeat(5000)}end if; end`), 10006);
	assert.equal(lineCount(`create procedure p() begin case a ${'when 1 then select 1; '.repeat(5000)}end case; end`), 10005);
	assert.equal(lineCount(`select case ${'when 1 then 2 '.repeat(5000)}end`), 5003);
	assert.equal(lineCount(`create table t(${Array.from({ length: 10000 }, (_, index) => `c${index} int not null`).join(', ')})`), 10002);
	assert.equal(lineCount(`alter table t ${Array.from({ length: 5000 }, (_, index) => `add c${index} int`).join(', ')}`), 5001);
});

test('mysql format: every accepted corpus statement keeps its tokens and its calls, a second run changes nothing, and the result has the same AST', () => {
	const kept: string[] = [];
	const unstable: string[] = [];
	const invalid: string[] = [];
	const changedAst: string[] = [];
	const changedCalls: string[] = [];
	const movedVersionComments: string[] = [];
	for (const { sql, sqlMode } of acceptedTexts()) {
		const asts = astsOf(sql, sqlMode);
		const calls = callParentheses(sql, sqlMode);
		const versionOrder = versionOrderOf(sql, sqlMode);
		for (const options of [{ sqlMode }, { lineWidth: 40, keywordCase: 'upper', indent: '\t', sqlMode }] as const) {
			const once = formatText(sql, options, () => kept.push(sql));
			if (format(once, options) !== once) unstable.push(sql);
			if (parse(once, { sqlMode }).errors.length > 0) {
				invalid.push(sql);
				continue;
			}
			if (!isSameAst(asts, astsOf(once, sqlMode), 'keywordCase' in options)) changedAst.push(sql);
			if (JSON.stringify(callParentheses(once, sqlMode)) !== JSON.stringify(calls)) changedCalls.push(sql);
			if (versionOrderOf(once, sqlMode) !== versionOrder) movedVersionComments.push(sql);
		}
	}
	assert.deepEqual(kept, []);
	assert.deepEqual(unstable, []);
	assert.deepEqual(invalid, []);
	assert.deepEqual(changedAst, []);
	assert.deepEqual(changedCalls, []);
	assert.deepEqual(movedVersionComments, []);
});

test('mysql format: with IGNORE_SPACE, every accepted corpus statement keeps its tokens and its calls', () => {
	const kept: string[] = [];
	const changedCalls: string[] = [];
	for (const { sql, sqlMode } of acceptedTexts()) {
		const mode = sqlMode === undefined ? 'IGNORE_SPACE' : `${sqlMode},IGNORE_SPACE`;
		if (parse(sql, { sqlMode: mode }).errors.length > 0) continue;
		const once = formatText(sql, { sqlMode: mode }, () => kept.push(sql));
		if (JSON.stringify(callParentheses(once, mode)) !== JSON.stringify(callParentheses(sql, mode))) changedCalls.push(sql);
	}
	assert.deepEqual(kept, []);
	assert.deepEqual(changedCalls, []);
});

test('mysql format: comments and version comments between the tokens of corpus statements are never lost or moved', () => {
	let seed = 7;
	const random = (limit: number): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % limit;
	const comments = ['-- a\n', '/* b */ ', '\n-- c\n', '/* d\n e */', '\n/* f */\n', '# g\n'];
	const kept: string[] = [];
	const moved: string[] = [];
	let checked = 0;
	acceptedTexts().forEach(({ sql, sqlMode }, index) => {
		if (index % 10 !== 0) return;
		const tokens = tokenize(sql, { sqlMode }).tokens;
		const text = tokens
			.map((token) => {
				const tokenText = sql.slice(token.start, token.end);
				if (token.kind === 'whitespace') return tokenText + (random(97) < 30 ? comments[random(101) % comments.length] : '');
				// A version comment around one token holds the same SQL.
				if (!token.isTrivia && token.kind !== ';' && random(97) < 10) return `/*!80000${random(2) === 0 ? ' ' : '\n'}${tokenText}${random(2) === 0 ? ' ' : '\n'}*/`;
				return tokenText;
			})
			.join('');
		if (parse(text, { sqlMode }).errors.length > 0) return;
		checked++;
		const once = formatText(text, { lineWidth: 40, keywordCase: 'upper', sqlMode }, () => kept.push(text));
		if (versionOrderOf(once, sqlMode) !== versionOrderOf(text, sqlMode)) moved.push(text);
	});
	assert.ok(checked > 500, `only ${checked} texts were checked`);
	assert.deepEqual(kept, []);
	assert.deepEqual(moved, []);
});
