import {
	format,
	mysqlDialect,
	mysqlEditorDialect,
	type SchemaDescription,
	type SchemaRelation,
} from '../../../dialects/mysql/src/index.ts';
import type { DemoDialectFile } from './index.ts';

const integer = (name: string, extra: Partial<SchemaRelation['columns'][number]> = {}) => ({
	name,
	type: 'int',
	isNotNull: true,
	...extra,
});
const text = (name: string, isNotNull = true) => ({ name, type: 'varchar(255)', isNotNull });

/** The schema of the MySQL sample, as information_schema.columns describes it. The database `shop` is the current database. */
const schema: SchemaDescription = {
	schemas: [
		{
			name: 'shop',
			relations: [
				{
					name: 'categories',
					kind: 'table',
					columns: [integer('id', { isPrimaryKey: true }), text('name'), integer('parent_id', { isNotNull: false })],
					foreignKeys: [{ columns: ['parent_id'], references: { name: 'categories', columns: ['id'] } }],
				},
				{
					name: 'products',
					kind: 'table',
					columns: [integer('id', { isPrimaryKey: true }), integer('category_id'), text('name'), {
						name: 'price',
						type: 'decimal(10,2)',
						isNotNull: true,
					}, { name: 'created_at', type: 'datetime', isNotNull: true }],
					foreignKeys: [{ columns: ['category_id'], references: { name: 'categories', columns: ['id'] } }],
				},
				{
					name: 'users',
					kind: 'table',
					columns: [integer('id', { isPrimaryKey: true }), text('email'), text('name'), {
						name: 'created_at',
						type: 'datetime',
						isNotNull: true,
					}],
				},
				{
					name: 'orders',
					kind: 'table',
					columns: [integer('id', { isPrimaryKey: true }), integer('user_id'), text('status'), {
						name: 'created_at',
						type: 'datetime',
						isNotNull: true,
					}],
					foreignKeys: [{ columns: ['user_id'], references: { name: 'users', columns: ['id'] } }],
				},
				{
					name: 'order_items',
					kind: 'table',
					columns: [
						integer('order_id', { isPrimaryKey: true }),
						integer('product_id', { isPrimaryKey: true }),
						integer('quantity'),
						{ name: 'value', type: 'decimal(10,2)', isNotNull: true },
					],
					foreignKeys: [
						{ columns: ['order_id'], references: { name: 'orders', columns: ['id'] } },
						{ columns: ['product_id'], references: { name: 'products', columns: ['id'] } },
					],
				},
				{ name: 'order_totals', kind: 'view', columns: [{ name: 'order_id' }, { name: 'user_id' }, { name: 'total' }] },
			],
		},
	],
	searchPath: ['shop'],
};

const sample = `-- Paid orders with the customer and the total.
select u.name, o.status, t.total
from users u
join orders o on o.user_id = u.id
join order_totals t on t.order_id = o.id
where o.status = 'paid' and t.total > 20;

# Backticks quote a name, and a line comment can start with #.
select i.\`value\`, i.quantity, p.name as \`Product name\`
from order_items i join products p on p.id = i.product_id
where i.order_id = 1;

/* A CTE and a few functions of MySQL. */
with recent as (
	select * from orders where created_at > now() - interval 7 day
)
select upper(u.email) as email, count(*) as order_count, group_concat(r.status) as statuses
from recent r join users u on u.id = r.user_id
group by u.email;

-- An upsert with a row alias, and a statement in a version comment that MySQL 4.1.1 and later run.
insert into products (id, category_id, name, price, created_at) values (1, 1, 'Tea', 4.50, now()) as new
on duplicate key update price = new.price;
/*!40101 set names utf8mb4 */;

-- A procedure between DELIMITER lines. Inside the body, ; ends a statement of the body.
DELIMITER //
create procedure open_order (in customer int, out new_order int)
begin
	declare open_orders int default 0;
	select count(*) into open_orders from orders where user_id = customer and status = 'open';
	if open_orders = 0 then
		insert into orders (user_id, status, created_at) values (customer, 'open', now());
		set new_order = last_insert_id();
	end if;
end//
DELIMITER ;
call open_order(1, @new_order);

-- The table audit_log exists only in this text.
create table audit_log (id bigint auto_increment primary key, actor varchar(100) not null, action text, happened_at datetime);
select a.actor, a.action from audit_log a where a.happened_at > now() - interval 1 day;

-- A misspelled column. The editor marks "statu" and offers "status".
with recent as (select id, status from orders) select statu from recent;

-- This statement is broken.
select name from products where price > ;
`;

export const dialect: DemoDialectFile = {
	editor: mysqlEditorDialect,
	sample,
	format,
	parseDialect: mysqlDialect,
	// The keyword tokens of MySQL have the names of their keywords.
	terminalTexts: new Map(),
	schema,
};
