// Adds the comments of the AST fields to the type files of the schemas in dist/. TypeScript writes a spread object without the
// comments when the object is in another file, so the editor of a user of the package would not show them.
//
// node tools/add-field-comments.ts

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { dialects } from '../dialects/index.ts';

const repositoryDir = resolve(fileURLToPath(import.meta.url), '..', '..');
const schemas = dialects.map((dialect) => `dialects/${dialect.name}/src/ast/schema`).filter((path) =>
	existsSync(resolve(repositoryDir, `${path}.ts`))
);
const { config } = ts.readConfigFile(resolve(repositoryDir, 'tsconfig.json'), ts.sys.readFile);
const { options: compilerOptions } = ts.parseJsonConfigFileContent(config, ts.sys, repositoryDir);
const program = ts.createProgram(schemas.map((path) => resolve(repositoryDir, `${path}.ts`)), compilerOptions);
const checker = program.getTypeChecker();

function variablesOf(file: ts.SourceFile): ts.VariableDeclaration[] {
	return file.statements.filter(ts.isVariableStatement).flatMap((
		statement,
	) => [...statement.declarationList.declarations]);
}

for (const path of schemas) {
	const sourceVariables = variablesOf(program.getSourceFile(resolve(repositoryDir, `${path}.ts`))!);
	const outputPath = resolve(repositoryDir, 'dist', `${path}.d.ts`);
	const output = ts.createSourceFile(outputPath, readFileSync(outputPath, 'utf8'), ts.ScriptTarget.Latest, true);
	const comments: { position: number; text: string }[] = [];

	const visit = (node: ts.TypeNode | undefined, type: ts.Type, variable: ts.VariableDeclaration): void => {
		if (!node || !ts.isTypeLiteralNode(node)) return;
		for (const member of node.members.filter(ts.isPropertySignature)) {
			const name = (member.name as ts.Identifier | ts.StringLiteral).text;
			const property = type.getProperty(name);
			if (!property) {
				throw new Error(`${path}.ts has no "${name}", but its type file in dist/ has it. Run the build again.`);
			}
			const declaration = property.declarations?.[0];
			const comment = declaration && ts.getJSDocCommentsAndTags(declaration).find(ts.isJSDoc);
			if (comment && ts.getJSDocCommentsAndTags(member).length === 0) {
				comments.push({ position: member.getStart(), text: comment.getText() });
			}
			visit(member.type, checker.getTypeOfSymbolAtLocation(property, variable), variable);
		}
	};
	for (const { name, type } of variablesOf(output)) {
		const variable = sourceVariables.find((item) => item.name.getText() === name.getText());
		if (!variable) {
			throw new Error(
				`${path}.ts has no variable "${name.getText()}", but its type file in dist/ has it. Run the build again.`,
			);
		}
		visit(type, checker.getTypeAtLocation(variable), variable);
	}

	let text = output.text;
	for (const comment of comments.reverse()) {
		text = `${text.slice(0, comment.position)}${comment.text} ${text.slice(comment.position)}`;
	}
	writeFileSync(outputPath, text);
}
