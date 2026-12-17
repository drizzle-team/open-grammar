import { format, libsqlDialect, libsqlEditorDialect } from '../../../dialects/libsql/src/index.ts';
import { libsqlKeywordTokens } from '../../../dialects/libsql/src/keywords.ts';
import type { DemoDialect } from './index.ts';
import { sqliteSample, sqliteSchema } from './sqlite-samples.ts';

const sample = `-- The syntax that libSQL adds to SQLite.
begin readonly;
select count(*) from orders;
commit;

create table embeddings (id integer primary key, product_id integer references products (id), vector blob) random rowid;
create index embeddings_vector using vector_index on embeddings (vector);
alter table products alter column price to price real not null default 0;

create function add_tax language wasm as x'0061736d';
select add_tax(price) from products;
drop function add_tax;

${sqliteSample}`;

export const dialect: DemoDialect = {
	name: 'libsql',
	title: 'libSQL',
	editor: libsqlEditorDialect,
	sample,
	format,
	parseDialect: libsqlDialect,
	terminalTexts: new Map([...libsqlKeywordTokens].map(([name, token]) => [token, name.toUpperCase()])),
	schema: sqliteSchema,
};
