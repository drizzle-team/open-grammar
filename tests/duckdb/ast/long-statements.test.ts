import { test } from 'node:test';
import { assertLongStatementsBuild } from '../../kit/long-statements.ts';
import { ast } from './helpers.ts';

test('INSERT with 100,000 rows, and chains of 20,000 joins, parentheses, AND items, operators and set operations build into the shared nodes', () => {
	assertLongStatementsBuild(ast);
});
