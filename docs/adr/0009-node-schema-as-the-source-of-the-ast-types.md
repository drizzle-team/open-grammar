---
status: accepted
---

# A schema in TypeScript is the only source of the AST node shapes

The tests check at run time that each built node has the fields of its type, and the walk needs the fields that can hold nodes. TypeScript interfaces do not exist at run time, so a generator read them with the compiler and wrote a table of the node kinds. We decided that each dialect has one schema object, `ast/schema.ts`, which people write and which has the fields of each node kind. The compiler derives the node types from the schema. The tests and the walk read the same object.

```ts
relation: {
	...sharedRelation,
	isOnly: 'boolean',
	tableSample: 'tableSample?',
},
```

The rules:

- `ast/types/` holds one named interface for each kind and one named type for each group. An interface has no fields of its own. It gives the compiler a short name for messages and hover, and it has the comment of the node.
- A shared node is an object with fields in `shared/ast/`. The schema of a dialect spreads it. A name in the shared object means the kind or the group of the dialect that spreads it, so a shared node needs no type parameter. libSQL spreads the whole schema of SQLite in the same way.
- `defineNodes` checks each name in the schema. The compiler reports a wrong name at its field.
- `childFieldsOf` computes the fields that can hold nodes from the schema when the module loads. The other code in `src/` imports only the types of a schema.

## Considered Options

- **Interfaces as the source, with a generated table of the node kinds.** We rejected it because the table is a second description of the nodes, and it is wrong until somebody runs the generator.
- **A schema as the source, with generated interfaces.** We rejected it because the generated types would be another output to keep up to date. The compiler can derive them.
- **A generated list of the fields that can hold nodes.** It is 7.7 KB gzip smaller than the schema in the Postgres entry and 2 KB smaller in the SQLite entry. We rejected it because it is a second description of the nodes, and it is wrong until somebody runs the generator.
- **Derived types without named interfaces.** We rejected it because the compiler then prints the whole derived type in its messages.

## Consequences

- The types and the check of the tests cannot differ, and a change of a node changes no generated file.
- A bundle that walks an AST holds the whole schema. A bundle that only parses does not hold it.
- The type check is slower, because the compiler computes the node types. The check of the whole repository makes 15 percent more type instantiations. The check of one builder file makes 30 to 90 percent more, which costs 30 to 120 ms.
- A new node needs three entries: the schema, the interface and the line in the map of `types/nodes.ts`. The compiler reports a missing line in the map.
- TypeScript leaves the comments of a spread object from another file out of the published types, so `bun run build` adds them with `tools/add-field-comments.ts`.
- Where a message prints the base of a node type, it prints `NodeOf<"sequenceOptions">` and not `SequenceOptions`.
