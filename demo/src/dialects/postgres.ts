import { format, postgresDialect, postgresEditorDialect } from '../../../dialects/postgres/src/index.ts';
import { readSchema, startDatabase } from '../database.ts';
import { hideSystemObjects } from '../system-objects.ts';
import type { DemoDialect } from './index.ts';

const sample = `-- Paid orders with the customer and the total.
select u.name, o.status, t.total
from users u
join orders o on o.user_id = u.id
join order_totals t on t.order_id = o.id
where o.status = 'paid' and t.total > 20;

-- "value" and "name" are keywords, used here as column names.
deallocate all;
prepare items_of_order (integer) as
select i.value, i.quantity, p.name as "Product name"
from order_items i join products p on p.id = i.product_id
where i.order_id = $1;

/* A CTE and a few function calls. */
with recent as (
	select * from orders where created_at > now() - interval '7 days'
)
select upper(u.email)::text as email, count(*) as order_count
from recent r join users u on u.id = r.user_id
group by u.email;

-- The table audit_log exists only in this text.
create table audit_log (id bigint, actor text, action text, happened_at timestamptz);
select a.actor, a.action from audit_log a where a.happened_at > now() - interval '1 day';

-- A misspelled column. The editor marks "statu" and offers "status".
with recent as (select id, status from orders) select statu from recent;

-- This statement is broken.
select name from products where price > ;

insert into audit.events (table_name, action) values ('products', 'update');
`;

export const dialect: DemoDialect = {
	name: 'postgres',
	title: 'Postgres',
	editor: postgresEditorDialect,
	sample,
	format,
	parseDialect: postgresDialect,
	terminalTexts: new Map(postgresDialect.keywords.map((keyword) => [keyword.token, keyword.name.toUpperCase()])),
	arrangeSuggestions: hideSystemObjects,
	async startDatabase() {
		const { db, version } = await startDatabase();
		return { db, version, readSchema };
	},
};
