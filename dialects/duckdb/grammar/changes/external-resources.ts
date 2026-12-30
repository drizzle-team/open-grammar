import { addAlternatives, choice, keyword, optional, rule, sequence } from '../../../../generator/rules.ts';
import {
	a_expr,
	ALL,
	AS,
	ATTACH,
	ColId,
	CREATE,
	EXTERNAL,
	FROM,
	generic_opt_list,
	NEW,
	opt_attach_options,
	opt_database_alias,
	Sconst,
	show_or_describe,
	stmt,
	TEMPORARY,
	TO,
	TYPE,
	TYPES,
	VariableShowStmt,
	WITH,
} from '../duckdb.ts';
import { DottedName } from './extensions.ts';

/**
 * The external resources of DuckDB 2.0, and CONNECT and DISCONNECT. SHA-256 hash of each file, after `normalizeSource` in
 * generator/upstream-hash.ts. The path is relative to `dialects/duckdb/upstream/`. describe.gram has the SHOW forms.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/external_resource.gram':
		'93da0aba862760d021821d9b1733d6563961ad7ab200b0201228fbba3304d111',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/external_resource_source.gram':
		'f948c05834694a9b34b929fa3c3e8c3382b882d17bb268e01feb55d1b7f8e01c',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/connect.gram':
		'a719070b40aa79561aa2168d54d4ba17c4bf6ce96acda01cedc531a490281bcf',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/describe.gram':
		'b48d4b300d628d694c0a7e3917f5ecb503eedc22c9ce8923aea595abc61bcbda',
} as const;

export const CONNECT = keyword('connect', 'unreserved', 'as label');
export const DESTROY = keyword('destroy', 'unreserved', 'as label');
export const DISCONNECT = keyword('disconnect', 'unreserved', 'as label');
export const REGISTER = keyword('register', 'unreserved', 'as label');
export const RESOURCE = keyword('resource', 'unreserved', 'as label');
export const RESOURCES = keyword('resources', 'unreserved', 'as label');

/** The type of a resource: a string, a name, or a dotted name such as `aws.s3tables.bucket`. */
export const ExternalResourceType = rule(() => choice(Sconst, ColId, DottedName));

export const CreateExternalResourceStmt = rule(() =>
	sequence(CREATE, EXTERNAL, RESOURCE, ExternalResourceType, opt_database_alias, opt_attach_options)
);
export const RegisterExternalResourceStmt = rule(() =>
	sequence(REGISTER, EXTERNAL, RESOURCE, ExternalResourceType, opt_database_alias, FROM, a_expr)
);
export const DestroyExternalResourceStmt = rule(() => sequence(DESTROY, EXTERNAL, RESOURCE, ColId));

export const NewExternalResource = rule(() => sequence(NEW, TEMPORARY, EXTERNAL, RESOURCE, ExternalResourceType));
export const NamedExternalResource = rule(() => sequence(EXTERNAL, RESOURCE, ColId));

/** The alias of ATTACH TO is required: it separates the options of the creation from the options of the attachment. */
export const AttachToExternalResourceStmt = rule(() =>
	choice(
		sequence(ATTACH, TO, NewExternalResource, opt_attach_options, AS, ColId, opt_attach_options),
		sequence(ATTACH, TO, NamedExternalResource, AS, ColId, opt_attach_options),
	)
);

/**
 * CONNECT TO a new resource takes its options of the creation first. A second list is the options of the connection, which
 * the transformer rejects. `CONNECT LOCAL` is the name LOCAL here, because LOCAL is also a name.
 */
export const ConnectStmt = rule(() =>
	choice(
		sequence(CONNECT, TO, NewExternalResource, opt_attach_options),
		sequence(CONNECT, TO, NewExternalResource, '(', generic_opt_list, ')', '(', generic_opt_list, ')'),
		sequence(CONNECT, TO, NamedExternalResource, opt_attach_options),
		sequence(CONNECT, optional(choice(sequence(Sconst, opt_attach_options), ColId))),
	)
);
export const DisconnectStmt = rule(() => DISCONNECT);

export const externalResourceStatements = addAlternatives(
	stmt,
	CreateExternalResourceStmt,
	RegisterExternalResourceStmt,
	DestroyExternalResourceStmt,
	AttachToExternalResourceStmt,
	ConnectStmt,
	DisconnectStmt,
);

/**
 * SHOW EXTERNAL RESOURCES is a query, so it can also stand in parentheses as a subquery. DESCRIBE takes the place of SHOW
 * here, because SHOW and DESCRIBE are one rule in the legacy grammar, and the grammar checks reject it.
 */
export const showExternalResources = addAlternatives(
	VariableShowStmt,
	sequence(show_or_describe, EXTERNAL, RESOURCES, optional(sequence(WITH, TYPE, ExternalResourceType))),
	sequence(show_or_describe, ALL, EXTERNAL, RESOURCES, optional(sequence(WITH, TYPE, ExternalResourceType))),
	sequence(show_or_describe, EXTERNAL, RESOURCE, TYPES),
);
