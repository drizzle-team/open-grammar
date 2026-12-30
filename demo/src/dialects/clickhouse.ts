import {
	clickhouseDialect,
	clickhouseEditorDialect,
	format,
	type SchemaDescription,
} from '../../../dialects/clickhouse/src/index.ts';
import type { DemoDialectFile } from './index.ts';

const column = (name: string, type: string, extra: { readonly isPrimaryKey?: boolean } = {}) => ({
	name,
	type,
	...extra,
});

/** The schema of the ClickHouse sample, as system.columns describes it. The database `shop` is the current database. */
const schema: SchemaDescription = {
	schemas: [
		{
			name: 'shop',
			relations: [
				{
					name: 'events',
					kind: 'table',
					columns: [
						column('event_date', 'Date', { isPrimaryKey: true }),
						column('user_id', 'UInt64', { isPrimaryKey: true }),
						column('event_type', 'LowCardinality(String)'),
						column('url', 'String'),
						column('tags', 'Array(String)'),
						column('properties.key', 'Array(String)'),
						column('properties.value', 'Array(String)'),
						column('duration_ms', 'UInt32'),
					],
				},
				{
					name: 'users',
					kind: 'table',
					columns: [
						column('id', 'UInt64', { isPrimaryKey: true }),
						column('name', 'String'),
						column('country', 'LowCardinality(String)'),
						column('created_at', 'DateTime'),
					],
				},
				{
					name: 'daily_visits',
					kind: 'materialized view',
					columns: [column('event_date', 'Date'), column('visits', 'AggregateFunction(count)')],
				},
			],
		},
	],
	searchPath: ['shop'],
};

const sample = `-- The events of the last week by type, with the share of the users.
select event_type, count() as hits, uniqExact(user_id) as visitors, round(hits / visitors, 2) as per_visitor
from events
prewhere event_date >= today() - 7
where url like '%/checkout%'
group by event_type
order by hits desc
limit 10;

# A hash sign with a space starts a comment too, and an alias counts in every clause.
select u.name, arrayStringConcat(arrayMap(t -> upper(t), e.tags), ', ') as labels, tag
from users as u
inner join events as e on e.user_id = u.id
array join e.tags as tag
where length(labels) > 0
settings max_threads = 4
format PrettyCompact;

/* An aggregate function with a combinator, and a query parameter of the client. */
select country, sumIf(duration_ms, event_type = 'view') as viewed, quantile(0.9)(duration_ms) as slow
from events e join users u on u.id = e.user_id
where u.created_at > {since:DateTime}
group by country with totals;

-- The rows of INSERT are inline data that the server reads with its input format.
insert into users (id, name, country, created_at) format CSV
1,"Ann","DE","2026-12-01 10:00:00"
2,"Bob","FR","2026-12-02 11:30:00"

create table sessions (user_id UInt64, started DateTime, pages Array(String) codec(ZSTD(3)))
engine = MergeTree
order by (user_id, started)
ttl started + interval 30 day;

system flush logs;
show tables from shop like '%visit%';

-- A misspelled column. The editor marks "event_typ" and offers "event_type".
select event_typ from events;

-- This statement is broken.
select url from events where duration_ms > ;
`;

export const dialect: DemoDialectFile = {
	editor: clickhouseEditorDialect,
	sample,
	format,
	parseDialect: clickhouseDialect,
	// The keyword tokens of ClickHouse have the names of their keywords.
	terminalTexts: new Map(),
	schema,
};
