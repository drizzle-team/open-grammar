import { addAlternatives, choice, list, optional, rule, sequence, token } from '../../../../generator/rules.ts';
import {
	AND,
	AS,
	ColId,
	ColIdOrString,
	ColLabel,
	CREATE,
	DROP,
	EXISTS,
	EXTENSION,
	file_name,
	FROM,
	IDENT,
	IF,
	INSTALL,
	KEY,
	LOAD,
	LoadStmt,
	NOT,
	opt_ext_version,
	opt_force,
	OR,
	REPLACE,
	Sconst,
	stmt,
	USING,
	WITH,
} from '../duckdb.ts';

/**
 * The extension repositories of DuckDB 2.0, and LOAD and INSTALL with their new parts. SHA-256 hash of the file, after
 * `normalizeSource` in generator/upstream-hash.ts. The path is relative to `dialects/duckdb/upstream/`.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/load.gram':
		'ba77e213af06e4b4f1861e5acc85456500104048c369d327575aa1696a9d2b28',
} as const;

/** A label of a dotted name: words joined by dashes, such as `my-website`. */
export const DottedLabel = rule(() => choice(ColLabel, sequence(DottedLabel, '-', ColLabel)));

/**
 * A dotted name without quotes, such as `carlopi.github.io`. The PEG tokenizer reads it as one name when nothing separates
 * its parts, and the grammar checks reject whitespace or a comment between them.
 */
export const DottedName = rule(() =>
	choice(sequence(DottedLabel, '.', DottedLabel), sequence(DottedName, '.', DottedLabel))
);

/**
 * REPOSITORY, PREFIX, PUBLIC and KEYS are no keywords of DuckDB, and the PEG grammar matches them by their text. The token
 * filter makes REPOSITORY from the word after EXTENSION when a name follows it, because `DROP EXTENSION repository` drops
 * an extension of that name. The other words are an IDENT here, and the grammar checks compare its text, so the words stay
 * names everywhere else.
 */
export const REPOSITORY = token('REPOSITORY');
export const PrefixWord = rule(() => IDENT);
export const PublicWord = rule(() => IDENT);
export const KeysWord = rule(() => choice(KEY, IDENT));

export const ExtensionRepositoryName = rule(() => choice(DottedName, ColIdOrString));

export const RepositoryKeys = rule(() =>
	sequence(optional(USING), PublicWord, KeysWord, list(Sconst, { separator: ',' }))
);
export const RepositoryPrefix = rule(() => sequence(optional(WITH), PrefixWord, Sconst, optional(RepositoryKeys)));

/** Without a prefix, the name is the host of the publisher, which names the prefix itself. */
export const ExtensionRepositoryDefinition = rule(() => sequence(ExtensionRepositoryName, optional(RepositoryPrefix)));

/** IF NOT EXISTS has its own alternatives, because a repository can be named IF. */
export const CreateExtensionRepositoryStmt = rule(() =>
	choice(
		sequence(CREATE, EXTENSION, REPOSITORY, ExtensionRepositoryDefinition),
		sequence(CREATE, EXTENSION, REPOSITORY, IF, NOT, EXISTS, ExtensionRepositoryDefinition),
		sequence(CREATE, OR, REPLACE, EXTENSION, REPOSITORY, ExtensionRepositoryDefinition),
		sequence(CREATE, OR, REPLACE, EXTENSION, REPOSITORY, IF, NOT, EXISTS, ExtensionRepositoryDefinition),
	)
);

export const DropExtensionRepositoryStmt = rule(() =>
	choice(
		sequence(DROP, EXTENSION, REPOSITORY, ExtensionRepositoryName),
		sequence(DROP, EXTENSION, REPOSITORY, IF, EXISTS, ExtensionRepositoryName),
	)
);

export const extensionRepositoryStatements = addAlternatives(
	stmt,
	CreateExtensionRepositoryStmt,
	DropExtensionRepositoryStmt,
);

/** The repository of LOAD and INSTALL: a name, a string or the dotted name of a host. */
export const ExtensionSource = rule(() => sequence(FROM, choice(ColId, Sconst, DottedName)));

/** LOAD takes a repository and an alias, INSTALL a host name, and INSTALL AND LOAD installs and loads. */
export const loadForms = addAlternatives(
	LoadStmt,
	sequence(LOAD, file_name, ExtensionSource),
	sequence(LOAD, file_name, AS, ColId),
	sequence(LOAD, file_name, ExtensionSource, AS, ColId),
	sequence(opt_force, INSTALL, file_name, FROM, DottedName, opt_ext_version),
	sequence(opt_force, INSTALL, AND, LOAD, file_name, opt_ext_version),
	sequence(opt_force, INSTALL, AND, LOAD, file_name, ExtensionSource, opt_ext_version),
);
