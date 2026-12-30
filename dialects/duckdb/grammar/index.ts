import { defineGrammar, type GrammarModule } from '../../../generator/rules.ts';
import * as aliases from './changes/aliases.ts';
import * as copy from './changes/copy.ts';
import * as explain from './changes/explain.ts';
import * as expressions from './changes/expressions.ts';
import * as extensions from './changes/extensions.ts';
import * as externalResources from './changes/external-resources.ts';
import * as indexes from './changes/indexes.ts';
import * as joins from './changes/joins.ts';
import * as queries from './changes/queries.ts';
import * as schemas from './changes/schemas.ts';
import * as secrets from './changes/secrets.ts';
import * as statements from './changes/statements.ts';
import * as triggers from './changes/triggers.ts';
import * as types from './changes/types.ts';
import * as views from './changes/views.ts';
import { duckdbGrammar } from './duckdb.ts';

/**
 * The PEG grammar of DuckDB 2.0.1, which the change sets follow: SHA-256 hash of each file, after `normalizeSource` in
 * generator/upstream-hash.ts. The path is relative to `dialects/duckdb/upstream/`. A change of a file, also of one that no
 * change set ports, may change the syntax of DuckDB.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/keywords/bare_label_keyword.list':
		'6b1b5bf38190634153df5956dd033fcee41d1d63882aa798101fe76141590952',
	'duckdb-v2.0.1/src/parser/peg/grammar/keywords/column_name_keyword.list':
		'9b782fa3b8ccbfd8d3909064eaad845c5697f0565f7c2edec1bc101ad96690b4',
	'duckdb-v2.0.1/src/parser/peg/grammar/keywords/func_name_keyword.list':
		'43f0f04004c1a5057cb67021b7e91c5ef1b20c8efd710951c71fac766cea7427',
	'duckdb-v2.0.1/src/parser/peg/grammar/keywords/reserved_keyword.list':
		'83eccb047d0edb7ab7d5078d5e7c872236ebdcab22aa1e24c24b9ffe079e575e',
	'duckdb-v2.0.1/src/parser/peg/grammar/keywords/type_name_keyword.list':
		'32aef0a633e7bdc510430b78385a911eb7bf8445c245fc9e0526094de053528d',
	'duckdb-v2.0.1/src/parser/peg/grammar/keywords/unreserved_keyword.list':
		'2ede0a8052f343dbaff7712b0d416af384a53616cb8fa8a73757f4a46c0d5d15',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/alter.gram':
		'f8ab395a068979badb3b1e37b9c6a662a063958094ae8bfacb283debb27715a4',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/analyze.gram':
		'e36244cdb6d964f2904776076a14267786c2c45eab02a17da116dd3d63ea940b',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/attach.gram':
		'89abe555860ef5b95a6340b5826ea0c2d44e6d5e52cf1e7402791d23968af7a6',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/call.gram':
		'600c155830e906e36ef7e7fd356ace2efa9de8ada5173c5d1e6d4251097786a3',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/checkpoint.gram':
		'ecb30020777a90ff5fbbea6978ad728e5c402f013ba93c8bef5ee07091da618d',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/comment.gram':
		'16fcdeb17582cb82cb788a2da9733528e9e9d33c3b63eee37b5b64292512e2b8',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/common.gram':
		'b44be15b460c916f03abad3215d10cf26747608d4ccdb167715d405cee1bfe87',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/connect.gram':
		'a719070b40aa79561aa2168d54d4ba17c4bf6ce96acda01cedc531a490281bcf',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/copy.gram':
		'9ae2f3ad6a761e635b1b1fcb26d61a12b850a2829cfdf2e9f55c1592428d3b67',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_index.gram':
		'92a826c0e47d1ce589aad1d1cc0908da7a4877940b167ff5f7d3e8f07ab7bec5',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_macro.gram':
		'118f361d9186bda81b235d72637275d5bcc26b7d07d11da1278fcee5b1713401',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_schema.gram':
		'8613daa9d551b55f5eb8b9c925f3485529fcc523bc62f049cd27219cbde0f88b',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_secret.gram':
		'282e5883fd372d604d0f6751d96ccf5ea9cc5fb06931d1dd6be324160f7da67f',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_sequence.gram':
		'47365ce4040278661d85ccaa4ee45168c1a3513352c1b30a0022e8a7f2daaeb8',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_table.gram':
		'49ff5a99e15c3c7296f0c2b9d497e723a566ef44a4892572f19e77225e67e573',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_trigger.gram':
		'e9ad3e22719d7e5e6a2f237af59d7e1b1cd8ad3f6472f6d1f6d6c3a5b03f68b1',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_type.gram':
		'445adb4812089bc187b3b2956135f097bf3cad2625dbf8a4279a7c034d961a2a',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_view.gram':
		'1296e10c9e45c479c7dcc50f950d53a2dc8f43f453229f76d41185561da20a96',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/deallocate.gram':
		'c92753ec3c5fb97021cf23831960cc1477bb0e8231a3a2f0ce0df8f7106b9ffd',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/delete.gram':
		'5ac70d5aeedeb1ece4fa370ac427532071b08517a8b011d2426ed703aca3a61d',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/describe.gram':
		'b48d4b300d628d694c0a7e3917f5ecb503eedc22c9ce8923aea595abc61bcbda',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/detach.gram':
		'28b3983a0bd3cacf15474d13bb9a1ad60bc9afe5b873c490505962fe0dc3b28d',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/drop.gram':
		'195da35eb44f1f50cfca154d535e7d691c3d4685ee70d65016b7191d45cca74a',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/execute.gram':
		'fca780164da5215385a46fe96b8926757f66e9cffa47d7587168f9c160f3e3a0',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/explain.gram':
		'e71b35b0bac8ea33edaaf71cbb6c62cad808d8f9be48b40a0122ce32270695d7',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/export.gram':
		'c2e04811c27907d051a38abd16a78b87cc1af556a0747a1c85d55a9ed4d040f9',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/expression.gram':
		'3609a7c90914c5463482b6fae49ba32cbf166f01a8693bdd882729b4660ead18',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/external_resource.gram':
		'93da0aba862760d021821d9b1733d6563961ad7ab200b0201228fbba3304d111',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/external_resource_source.gram':
		'f948c05834694a9b34b929fa3c3e8c3382b882d17bb268e01feb55d1b7f8e01c',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/insert.gram':
		'7d601aa7faf6c54de71670d61626c58d06d6b0299a4a70a64ced2f4c49e78b7a',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/load.gram':
		'ba77e213af06e4b4f1861e5acc85456500104048c369d327575aa1696a9d2b28',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/merge_into.gram':
		'0c6163d6c714947c1aa59dea4d78176c29f52a86f43130540227fb706c55dc83',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/pivot.gram':
		'8c9c02e7caaa9febe678b7079a41421413430904bbaaa124131a18b5e3e09dd1',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/pragma.gram':
		'9c4b81a560d8d3010b6135d864c9554a55d7a77abe2ac20a66dced3ba7ee8d04',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/prepare.gram':
		'6161699ce9bd9fd1cf963c9f9cf5185e873f45db1d1e479edec40652d5021752',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/select.gram':
		'8dcdf332489cea8c400a782fb642a7fbf4cd5c4adc327fb6de6eb542e9aab366',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/set.gram':
		'2882b6d5228a5e4487fd16ba809fbfd4d4034355837ec9636052a02e58306654',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/transaction.gram':
		'55158c8a2a56080580310a0fabbde154d1c81f5f6f5ef8440154ffd3b2ab622a',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/update.gram':
		'f14d18f4e602e748525dac17771ff58c8c0d2b8c9f079337ccf8613d0b71c588',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/use.gram':
		'b80862046f11f88127e4bc59179494c086b9f15fd2dd49882e5d7bf5f04efd7b',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/vacuum.gram':
		'8343d2235abd82f855e82034cddf0530b1f547c964dd7eaef5d5dd6638418d75',
} as const;

/**
 * Our change sets to the imported grammar of DuckDB. Each change set is a module in `changes/`, added here with `import * as`.
 * `docs/dialects.md` describes how to write one.
 */
const changes: readonly GrammarModule[] = [
	aliases,
	copy,
	explain,
	expressions,
	extensions,
	externalResources,
	indexes,
	joins,
	queries,
	schemas,
	secrets,
	statements,
	triggers,
	types,
	views,
];

/** The grammar of the DuckDB dialect: the imported rules with our changes. */
export const grammar = defineGrammar({ base: duckdbGrammar, changes });
