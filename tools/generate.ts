// Builds the tables of each grammar of the list of dialects and the child fields of the AST nodes of each dialect with an AST, or
// those of the dialects that the arguments name.
//
// node tools/generate.ts [dialect...]

import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dialects } from '../dialects/index.ts';
import { renderChildFieldsModule } from '../generator/child-fields.ts';
import type { NodeSchema } from '../shared/ast/node-schema.ts';

const repositoryDir = resolve(fileURLToPath(import.meta.url), '..', '..');
const names = process.argv.slice(2);
const unknown = names.filter((name) => !dialects.some((dialect) => dialect.name === name));
if (unknown.length > 0) throw new Error(`The list of dialects in dialects/index.ts has no dialect ${unknown.join(', ')}. Give one of ${dialects.map((dialect) => dialect.name).join(', ')}.`);
for (const dialect of dialects.filter((item) => names.length === 0 || names.includes(item.name))) {
	for (const grammar of dialect.grammars) {
		execFileSync(process.execPath, [resolve(repositoryDir, 'generator', 'main.ts'), '--grammar', grammar.definition, '--output', grammar.output, ...(grammar.hasCstTypes ? ['--cst-types'] : [])], { cwd: repositoryDir, stdio: 'inherit' });
	}
	const sourceDir = resolve(repositoryDir, 'dialects', dialect.name, 'src');
	const schemaFile = resolve(sourceDir, 'ast', 'schema.ts');
	if (!existsSync(schemaFile)) continue;
	const { schema } = (await import(pathToFileURL(schemaFile).href)) as { schema: NodeSchema };
	writeFileSync(resolve(sourceDir, 'generated', 'child-fields.ts'), renderChildFieldsModule(dialect.name, schema));
	console.log(`Wrote dialects/${dialect.name}/src/generated/child-fields.ts.`);
}
