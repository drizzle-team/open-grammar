import type { SchemaDescription, SchemaRelation } from '../library.ts';

const integer = (name: string, extra: Partial<SchemaRelation['columns'][number]> = {}) => ({
	name,
	type: 'INTEGER',
	...extra,
});
const text = (name: string, isNotNull = true) => ({ name, type: 'TEXT', isNotNull });

/** The schema of the SQLite and libSQL samples, as PRAGMA table_list and PRAGMA table_xinfo describe it. */
export const sqliteSchema: SchemaDescription = {
	schemas: [
		{
			name: 'main',
			relations: [
				{
					name: 'categories',
					kind: 'table',
					columns: [integer('id', { isPrimaryKey: true }), text('name'), integer('parent_id')],
					foreignKeys: [{ columns: ['parent_id'], references: { name: 'categories', columns: ['id'] } }],
				},
				{
					name: 'products',
					kind: 'table',
					columns: [integer('id', { isPrimaryKey: true }), integer('category_id', { isNotNull: true }), text('name'), {
						name: 'price',
						type: 'REAL',
						isNotNull: true,
					}, text('created_at')],
					foreignKeys: [{ columns: ['category_id'], references: { name: 'categories', columns: ['id'] } }],
				},
				{
					name: 'users',
					kind: 'table',
					columns: [integer('id', { isPrimaryKey: true }), text('email'), text('name'), text('created_at')],
				},
				{
					name: 'orders',
					kind: 'table',
					columns: [
						integer('id', { isPrimaryKey: true }),
						integer('user_id', { isNotNull: true }),
						text('status'),
						text('created_at'),
					],
					foreignKeys: [{ columns: ['user_id'], references: { name: 'users', columns: ['id'] } }],
				},
				{
					name: 'order_items',
					kind: 'table',
					hasSystemColumns: false,
					columns: [
						integer('order_id', { isPrimaryKey: true }),
						integer('product_id', { isPrimaryKey: true }),
						integer('quantity', { isNotNull: true }),
						{ name: 'value', type: 'REAL', isNotNull: true },
					],
					foreignKeys: [
						{ columns: ['order_id'], references: { name: 'orders', columns: ['id'] } },
						{ columns: ['product_id'], references: { name: 'products', columns: ['id'] } },
					],
				},
				{ name: 'order_totals', kind: 'view', columns: [{ name: 'order_id' }, { name: 'user_id' }, { name: 'total' }] },
			],
		},
		// The description holds temp, also when it is empty, so that an unknown table is reported.
		{ name: 'temp', relations: [] },
	],
};

export const sqliteSample = `-- Paid orders with the customer and the total.
select u.name, o.status, t.total
from users u
join orders o on o.user_id = u.id
join order_totals t on t.order_id = o.id
where o.status = 'paid' and t.total > 20;

-- Brackets and backticks quote a name, as double quotes do.
select i.[value], i.quantity, p.name as \`Product name\`
from order_items i join products p on p.id = i.product_id
where i.order_id = ?1;

/* A CTE, rowid and a few functions of SQLite. */
with recent as (
	select * from orders where created_at > datetime('now', '-7 days')
)
select upper(u.email) as email, count(*) as order_count, max(u.rowid) as last_user_row
from recent r join users u on u.id = r.user_id
group by u.email;

-- The table audit_log exists only in this text.
create table audit_log (id integer primary key autoincrement, actor text not null, action text, happened_at text) strict;
insert or ignore into audit_log (actor, action) values ('ada', 'login');
select a.actor, a.action from audit_log a where a.happened_at > date('now', '-1 day');

-- A misspelled column. The editor marks "statu" and offers "status".
with recent as (select id, status from orders) select statu from recent;

-- This statement is broken.
select name from products where price > ;

pragma table_info(products);
`;
