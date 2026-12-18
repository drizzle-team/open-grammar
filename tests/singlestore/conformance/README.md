# SingleStore conformance data

No answer of a SingleStore server is stored here yet. The SingleStore Dev Image needs no account, but its download accepts a license for the organization of the person who downloads it, and nobody has accepted it for this work. `dialects/singlestore/README.md` names what a person must decide before the judge runs.

## The files

- `statements.json`: statements of our own, grouped by the page of the SingleStore documentation that their rules come from. Each page is a page of `dialects/singlestore/sources.md`. `../parse.test.ts` checks that each statement parses without errors, and `data.test.ts` checks the pages.
- `differences.json`: the statements of the MySQL corpus (`tests/mysql/conformance/`) that SingleStore and MySQL read differently, each with its reason. `run.test.ts` compares the parse of SingleStore with the parse of MySQL on that corpus, and a new or a gone difference fails.
- `oracle.ts`: the judge. It asks a SingleStore server about each statement of `statements.json` and writes the answers, page by page, to a file of your choice.

## The judge

```
SINGLESTORE_PASSWORD=... node tests/singlestore/conformance/oracle.ts answers.json
```

`SINGLESTORE_HOST` (default 127.0.0.1), `SINGLESTORE_PORT` (default 3306), `SINGLESTORE_USER` (default root) and `SINGLESTORE_PASSWORD` give the connection. The tool writes none of them to a file. Set `warn_level` to errors on the server before the run (`SET GLOBAL warn_level = 'errors'`, page "Unsupported MySQL Features"), because with the default warnings the server accepts some statements whose unsupported parts it ignores. The output holds the version of the server (`@@memsql_version`), `@@warn_level`, the method and, for each page, the answer for each statement: accepted, rejected with the code and the message of the server, or undecided with the code and the message, when the error is no syntax error.

The method is not checked yet. The tool runs a self-test first and takes the first method that gives the right answers: the prepare of the protocol, which parses and runs nothing, or a temporary procedure that holds the statement and that the tool never calls. If no method passes, the tool stops. With the procedure, a routine and an anonymous block stay undecided, because a body cannot hold them. Before the answers become test data, a person must compare them with the parser page by page and record each difference with its reason.
