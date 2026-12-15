---
status: accepted
---

# The parse runs the grammar checks and reports their errors

Many actions in `gram.y` raise an error in C (the import lists 91 productions with such a call in Postgres 19.0, and 85 of them are ported, because the other 6 raise no error) for SQL that fits the grammar, for example an option that is given twice or a form that is not supported. We decided that the parse runs these grammar checks on the CST, at the moment when the node of the rule is built, and puts their errors into the same list as the lexical errors and the syntax errors. A statement with a check error has a complete CST without an error node, and it gets no AST. The rule for the AST is therefore "the statement has no parse error", which is wider than "the CST has no error node".

## Considered Options

- **The AST build reports these errors.** The checks would be written against typed nodes. We rejected it because a consumer that reads only the CST, such as an editor that shows diagnostics, would not see errors that Postgres reports.
- **The library does not port the checks.** We rejected it because the parse would accept SQL that Postgres rejects.

## Consequences

- The checks are hand work against CST nodes. They must be reviewed for each new Postgres major version, together with the other hand-written parts of the grammar port.
- A check runs when its rule is reduced, as in Postgres. The first error of a statement is then the same error that Postgres reports, also when a syntax error follows later in the statement.
- The code that builds the AST can rely on the checks. It does not repeat them.
