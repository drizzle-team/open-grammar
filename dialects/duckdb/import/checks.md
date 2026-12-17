# Grammar checks in the actions of the grammar of DuckDB

This file is written by `npm run grammar:import:duckdb` from dialects/duckdb/upstream/legacy-parser-bcdf276132fe/third_party/libpg_query/grammar, assembled as scripts/generate_grammar.py of DuckDB 1.5.6 does. Do not edit it.

It lists the 59 productions whose action calls `ereport`, `parser_yyerror`, `strcmp` or `pg_strcasecmp`, or a helper function of the epilogue that reports an error. A helper counts when it calls `ereport` or `parser_yyerror`, or when it calls another helper that counts.

The alternative index counts from 0 over all alternatives of the rule, in the order of the file.

## Helper functions that report errors

| Helper | Line | Calls |
| --- | --- | --- |
| `base_yyerror` | grammar.cpp line 6 | `parser_yyerror` |
| `makeColumnRef` | grammar.cpp line 39 | `check_indirection`, `parser_yyerror` |
| `check_qualified_name` | grammar.cpp line 287 | `parser_yyerror` |
| `check_func_name` | grammar.cpp line 304 | `parser_yyerror` |
| `check_indirection` | grammar.cpp line 322 | `parser_yyerror` |
| `insertSelectOptions` | grammar.cpp line 366 | `ereport` |
| `SplitColQualList` | grammar.cpp line 566 | `ereport` |
| `processCASbits` | grammar.cpp line 612 | `ereport` |
| `makeRecursiveViewSelect` | grammar.cpp line 695 | `makeColumnRef` |

## Productions

### 1. `AlterDatabaseStmt`, alternative 0, statements/alter_database.y line 7

Checks: `ereport`

```
AlterDatabaseStmt: ALTER DATABASE ColId SET IDENT TO ColId
```

```c
{
	if (strcasecmp($5, "alias") != 0) {
		ereport(ERROR,
				(errcode(PG_ERRCODE_SYNTAX_ERROR),
				 errmsg("expected SET ALIAS TO, got SET %s TO", $5),
				 parser_errposition(@5)));
	}
	PGAlterDatabaseStmt *n = makeNode(PGAlterDatabaseStmt);
	n->dbname = $3;
	n->new_name = $7;
	n->alter_type = PG_ALTER_DATABASE_RENAME;
	n->missing_ok = false;
	$$ = (PGNode *)n;
}
```

### 2. `AlterDatabaseStmt`, alternative 1, statements/alter_database.y line 22

Checks: `ereport`

```
AlterDatabaseStmt: ALTER DATABASE IF_P EXISTS ColId SET IDENT TO ColId
```

```c
{
	if (strcasecmp($7, "alias") != 0) {
		ereport(ERROR,
				(errcode(PG_ERRCODE_SYNTAX_ERROR),
				 errmsg("expected SET ALIAS TO, got SET %s TO", $7),
				 parser_errposition(@7)));
	}
	PGAlterDatabaseStmt *n = makeNode(PGAlterDatabaseStmt);
	n->dbname = $5;
	n->new_name = $9;
	n->alter_type = PG_ALTER_DATABASE_RENAME;
	n->missing_ok = true;
	$$ = (PGNode *)n;
}
```

### 3. `alter_identity_column_option`, alternative 2, statements/alter_table.y line 107

Checks: `ereport`, `strcmp`

```
alter_identity_column_option: SET SeqOptElem
```

```c
{
	if (strcmp($2->defname, "as") == 0 ||
		strcmp($2->defname, "restart") == 0 ||
		strcmp($2->defname, "owned_by") == 0)
		ereport(ERROR,
				(errcode(PG_ERRCODE_SYNTAX_ERROR),
				 errmsg("sequence option \"%s\" not supported here", $2->defname),
				 parser_errposition(@2)));
	$$ = $2;
}
```

### 4. `alter_table_cmd`, alternative 24, statements/alter_table.y line 401

Checks: `processCASbits`

```
alter_table_cmd: ALTER CONSTRAINT name ConstraintAttributeSpec
```

```c
{
	PGAlterTableCmd *n = makeNode(PGAlterTableCmd);
	PGConstraint *c = makeNode(PGConstraint);
	n->subtype = PG_AT_AlterConstraint;
	n->def = (PGNode *) c;
	c->contype = PG_CONSTR_FOREIGN; /* others not supported, yet */
	c->conname = $3;
	processCASbits($4, @4, "ALTER CONSTRAINT statement",
					&c->deferrable,
					&c->initdeferred,
					NULL, NULL, yyscanner);
	$$ = (PGNode *)n;
}
```

### 5. `qualified_name`, alternative 1, statements/common.y line 13

Checks: `check_qualified_name`, `ereport`

```
qualified_name: ColId indirection
```

```c
{
	check_qualified_name($2, yyscanner);
	$$ = makeRangeVar(NULL, NULL, @1);
	switch (list_length($2))
	{
		case 1:
			$$->catalogname = NULL;
			$$->schemaname = $1;
			$$->relname = strVal(linitial($2));
			break;
		case 2:
			$$->catalogname = $1;
			$$->schemaname = strVal(linitial($2));
			$$->relname = strVal(lsecond($2));
			break;
		case 3:
		default:
			ereport(ERROR,
					(errcode(PG_ERRCODE_SYNTAX_ERROR),
					 errmsg("improper qualified name (too many dotted names): %s",
							NameListToString(lcons(makeString($1), $2))),
					 parser_errposition(@1)));
			break;
	}
}
```

### 6. `CopyStmt`, alternative 0, statements/copy.y line 1

Checks: `ereport`

```
CopyStmt: COPY opt_binary qualified_name opt_column_list opt_oids copy_from opt_program copy_file_name copy_delimiter opt_with copy_options
```

```c
{
	PGCopyStmt *n = makeNode(PGCopyStmt);
	n->relation = $3;
	n->query = NULL;
	n->attlist = $4;
	n->is_from = $6;
	n->is_program = $7;
	n->filename = $8;

	if (n->is_program && n->filename == NULL)
		ereport(ERROR,
				(errcode(PG_ERRCODE_SYNTAX_ERROR),
				 errmsg("STDIN/STDOUT not allowed with PROGRAM"),
				 parser_errposition(@8)));

	n->options = NIL;
	/* Concatenate user-supplied flags */
	if ($2)
		n->options = lappend(n->options, $2);
	if ($5)
		n->options = lappend(n->options, $5);
	if ($9)
		n->options = lappend(n->options, $9);
	if ($11)
		n->options = list_concat(n->options, $11);
	$$ = (PGNode *)n;
}
```

### 7. `CopyStmt`, alternative 1, statements/copy.y line 30

Checks: `ereport`

```
CopyStmt: COPY '(' SelectStmt ')' TO opt_program copy_file_name opt_with copy_options
```

```c
{
	PGCopyStmt *n = makeNode(PGCopyStmt);
	n->relation = NULL;
	n->query = $3;
	n->attlist = NIL;
	n->is_from = false;
	n->is_program = $6;
	n->filename = $7;
	n->options = $9;

	if (n->is_program && n->filename == NULL)
		ereport(ERROR,
				(errcode(PG_ERRCODE_SYNTAX_ERROR),
				 errmsg("STDIN/STDOUT not allowed with PROGRAM"),
				 parser_errposition(@5)));

	$$ = (PGNode *)n;
}
```

### 8. `CreateStmt`, alternative 0, statements/create.y line 7

Checks: `strcmp`

```
CreateStmt: CREATE_P OptTemp TABLE qualified_name '(' OptTableElementList ')' OptPartitionSortedOptions OptWith OnCommitOption
```

```c
{
	PGCreateStmt *n = makeNode(PGCreateStmt);
	$4->relpersistence = $2;
	n->relation = $4;
	n->tableElts = $6;
	n->ofTypename = NULL;
	n->constraints = NIL;

	PGListCell *lc;
	foreach(lc, $8) {
		PGDefElem *de = (PGDefElem *) lfirst(lc);
		if (strcmp(de->defname, "partitioned_by") == 0) {
			n->partition_list = (PGList *)de->arg;
		} else if (strcmp(de->defname, "sorted_by") == 0) {
			n->sort_list = (PGList *)de->arg;
		}
	}
	n->options = $9;
	n->oncommit = $10;
	n->onconflict = PG_ERROR_ON_CONFLICT;
	$$ = (PGNode *)n;
}
```

### 9. `CreateStmt`, alternative 1, statements/create.y line 31

Checks: `strcmp`

```
CreateStmt: CREATE_P OptTemp TABLE IF_P NOT EXISTS qualified_name '(' OptTableElementList ')' OptPartitionSortedOptions OptWith OnCommitOption
```

```c
{
	PGCreateStmt *n = makeNode(PGCreateStmt);
	$7->relpersistence = $2;
	n->relation = $7;
	n->tableElts = $9;
	n->ofTypename = NULL;
	n->constraints = NIL;

	PGListCell *lc;
	foreach(lc, $11) {
		PGDefElem *de = (PGDefElem *) lfirst(lc);
		if (strcmp(de->defname, "partitioned_by") == 0) {
			n->partition_list = (PGList *)de->arg;
		} else if (strcmp(de->defname, "sorted_by") == 0) {
			n->sort_list = (PGList *)de->arg;
		}
	}
	n->options = $12;
	n->oncommit = $13;
	n->onconflict = PG_IGNORE_ON_CONFLICT;
	$$ = (PGNode *)n;
}
```

### 10. `CreateStmt`, alternative 2, statements/create.y line 56

Checks: `strcmp`

```
CreateStmt: CREATE_P OR REPLACE OptTemp TABLE qualified_name '(' OptTableElementList ')' OptPartitionSortedOptions OptWith OnCommitOption
```

```c
{
	PGCreateStmt *n = makeNode(PGCreateStmt);
	$6->relpersistence = $4;
	n->relation = $6;
	n->tableElts = $8;
	n->ofTypename = NULL;
	n->constraints = NIL;

	PGListCell *lc;
	foreach(lc, $10) {
		PGDefElem *de = (PGDefElem *) lfirst(lc);
		if (strcmp(de->defname, "partitioned_by") == 0) {
			n->partition_list = (PGList *)de->arg;
		} else if (strcmp(de->defname, "sorted_by") == 0) {
			n->sort_list = (PGList *)de->arg;
		}
	}
	n->options = $11;
	n->oncommit = $12;
	n->onconflict = PG_REPLACE_ON_CONFLICT;
	$$ = (PGNode *)n;
}
```

### 11. `ConstraintAttributeSpec`, alternative 1, statements/create.y line 87

Checks: `ereport`

```
ConstraintAttributeSpec: ConstraintAttributeSpec ConstraintAttributeElem
```

```c
{
	/*
	 * We must complain about conflicting options.
	 * We could, but choose not to, complain about redundant
	 * options (ie, where $2's bit is already set in $1).
	 */
	int		newspec = $1 | $2;

	/* special message for this case */
	if ((newspec & (CAS_NOT_DEFERRABLE | CAS_INITIALLY_DEFERRED)) == (CAS_NOT_DEFERRABLE | CAS_INITIALLY_DEFERRED))
		ereport(ERROR,
				(errcode(PG_ERRCODE_SYNTAX_ERROR),
				 errmsg("constraint declared INITIALLY DEFERRED must be DEFERRABLE"),
				 parser_errposition(@2)));
	/* generic message for other conflicts */
	if ((newspec & (CAS_NOT_DEFERRABLE | CAS_DEFERRABLE)) == (CAS_NOT_DEFERRABLE | CAS_DEFERRABLE) ||
		(newspec & (CAS_INITIALLY_IMMEDIATE | CAS_INITIALLY_DEFERRED)) == (CAS_INITIALLY_IMMEDIATE | CAS_INITIALLY_DEFERRED))
		ereport(ERROR,
				(errcode(PG_ERRCODE_SYNTAX_ERROR),
				 errmsg("conflicting constraint properties"),
				 parser_errposition(@2)));
	$$ = newspec;
}
```

### 12. `GeneratedConstraintElem`, alternative 1, statements/create.y line 268

Checks: `ereport`

```
GeneratedConstraintElem: GENERATED generated_when AS '(' a_expr ')' opt_GeneratedColumnType
```

```c
{
	PGConstraint *n = makeNode(PGConstraint);
	n->contype = $7;
	n->generated_when = $2;
	n->raw_expr = $5;
	n->cooked_expr = NULL;
	n->location = @1;

	/*
	 * Can't do this in the grammar because of shift/reduce
	 * conflicts.  (IDENTITY allows both ALWAYS and BY
	 * DEFAULT, but generated columns only allow ALWAYS.)  We
	 * can also give a more useful error message and location.
	 */
	if ($2 != PG_ATTRIBUTE_IDENTITY_ALWAYS)
		ereport(ERROR,
				(errcode(PG_ERRCODE_SYNTAX_ERROR),
				 errmsg("for a generated column, GENERATED ALWAYS must be specified"),
				 parser_errposition(@2)));

	$$ = (PGNode *)n;
}
```

### 13. `regularColumnDef`, alternative 0, statements/create.y line 461

Checks: `SplitColQualList`

```
regularColumnDef: Typename ColQualList
```

```c
{
	PGColumnDef *n = makeNode(PGColumnDef);
	n->category = COL_STANDARD;
	n->typeName = $1;
	n->inhcount = 0;
	n->is_local = true;
	n->is_not_null = false;
	n->is_from_type = false;
	n->storage = 0;
	n->raw_default = NULL;
	n->cooked_default = NULL;
	n->collOid = InvalidOid;
	SplitColQualList($2, &n->constraints, &n->collClause,
					 yyscanner);
	$$ = (PGNode *) n;
}
```

### 14. `generatedColumnDef`, alternative 0, statements/create.y line 481

Checks: `SplitColQualList`

```
generatedColumnDef: opt_Typename GeneratedConstraintElem ColQualList
```

```c
{
	PGColumnDef *n = makeNode(PGColumnDef);
	n->category = COL_GENERATED;
	n->typeName = $1;
	n->inhcount = 0;
	n->is_local = true;
	n->is_not_null = false;
	n->is_from_type = false;
	n->storage = 0;
	n->raw_default = NULL;
	n->cooked_default = NULL;
	n->collOid = InvalidOid;
	// merge the constraints with the generated column constraint
	auto constraints = $3;
	if (constraints) {
		constraints = lappend(constraints, $2);
	} else {
		constraints = list_make1($2);
	}
	SplitColQualList(constraints, &n->constraints, &n->collClause,
					 yyscanner);
	$$ = (PGNode *)n;
}
```

### 15. `ConstraintElem`, alternative 0, statements/create.y line 644

Checks: `processCASbits`

```
ConstraintElem: CHECK_P '(' a_expr ')' ConstraintAttributeSpec
```

```c
{
	PGConstraint *n = makeNode(PGConstraint);
	n->contype = PG_CONSTR_CHECK;
	n->location = @1;
	n->raw_expr = $3;
	n->cooked_expr = NULL;
	processCASbits($5, @5, "CHECK",
				   NULL, NULL, &n->skip_validation,
				   &n->is_no_inherit, yyscanner);
	n->initially_valid = !n->skip_validation;
	$$ = (PGNode *)n;
}
```

### 16. `ConstraintElem`, alternative 1, statements/create.y line 657

Checks: `processCASbits`

```
ConstraintElem: UNIQUE '(' columnList_opt_comma ')' opt_definition ConstraintAttributeSpec
```

```c
{
	PGConstraint *n = makeNode(PGConstraint);
	n->contype = PG_CONSTR_UNIQUE;
	n->location = @1;
	n->keys = $3;
	n->options = $5;
	n->indexname = NULL;
	processCASbits($6, @6, "UNIQUE",
				   &n->deferrable, &n->initdeferred, NULL,
				   NULL, yyscanner);
	$$ = (PGNode *)n;
}
```

### 17. `ConstraintElem`, alternative 2, statements/create.y line 671

Checks: `processCASbits`

```
ConstraintElem: UNIQUE ExistingIndex ConstraintAttributeSpec
```

```c
{
	PGConstraint *n = makeNode(PGConstraint);
	n->contype = PG_CONSTR_UNIQUE;
	n->location = @1;
	n->keys = NIL;
	n->options = NIL;
	n->indexname = $2;
	n->indexspace = NULL;
	processCASbits($3, @3, "UNIQUE",
				   &n->deferrable, &n->initdeferred, NULL,
				   NULL, yyscanner);
	$$ = (PGNode *)n;
}
```

### 18. `ConstraintElem`, alternative 3, statements/create.y line 685

Checks: `processCASbits`

```
ConstraintElem: PRIMARY KEY '(' columnList_opt_comma ')' opt_definition ConstraintAttributeSpec
```

```c
{
	PGConstraint *n = makeNode(PGConstraint);
	n->contype = PG_CONSTR_PRIMARY;
	n->location = @1;
	n->keys = $4;
	n->options = $6;
	n->indexname = NULL;
	processCASbits($7, @7, "PRIMARY KEY",
				   &n->deferrable, &n->initdeferred, NULL,
				   NULL, yyscanner);
	$$ = (PGNode *)n;
}
```

### 19. `ConstraintElem`, alternative 4, statements/create.y line 699

Checks: `processCASbits`

```
ConstraintElem: PRIMARY KEY ExistingIndex ConstraintAttributeSpec
```

```c
{
	PGConstraint *n = makeNode(PGConstraint);
	n->contype = PG_CONSTR_PRIMARY;
	n->location = @1;
	n->keys = NIL;
	n->options = NIL;
	n->indexname = $3;
	n->indexspace = NULL;
	processCASbits($4, @4, "PRIMARY KEY",
				   &n->deferrable, &n->initdeferred, NULL,
				   NULL, yyscanner);
	$$ = (PGNode *)n;
}
```

### 20. `ConstraintElem`, alternative 5, statements/create.y line 713

Checks: `processCASbits`

```
ConstraintElem: FOREIGN KEY '(' columnList_opt_comma ')' REFERENCES qualified_name opt_column_list key_match key_actions ConstraintAttributeSpec
```

```c
{
	PGConstraint *n = makeNode(PGConstraint);
	n->contype = PG_CONSTR_FOREIGN;
	n->location = @1;
	n->pktable			= $7;
	n->fk_attrs			= $4;
	n->pk_attrs			= $8;
	n->fk_matchtype		= $9;
	n->fk_upd_action	= (char) ($10 >> 8);
	n->fk_del_action	= (char) ($10 & 0xFF);
	processCASbits($11, @11, "FOREIGN KEY",
				   &n->deferrable, &n->initdeferred,
				   &n->skip_validation, NULL,
				   yyscanner);
	n->initially_valid = !n->skip_validation;
	$$ = (PGNode *)n;
}
```

### 21. `key_match`, alternative 1, statements/create.y line 751

Checks: `ereport`

```
key_match: MATCH PARTIAL
```

```c
{
	ereport(ERROR,
			(errcode(PG_ERRCODE_FEATURE_NOT_SUPPORTED),
			 errmsg("MATCH PARTIAL not yet implemented"),
			 parser_errposition(@1)));
	$$ = PG_FKCONSTR_MATCH_PARTIAL;
}
```

### 22. `OptTemp`, alternative 4, statements/create.y line 785

Checks: `ereport`

```
OptTemp: GLOBAL TEMPORARY
```

```c
{
	ereport(PGWARNING,
			(errmsg("GLOBAL is deprecated in temporary table creation"),
			 parser_errposition(@1)));
	$$ = PG_RELPERSISTENCE_TEMP;
}
```

### 23. `OptTemp`, alternative 5, statements/create.y line 792

Checks: `ereport`

```
OptTemp: GLOBAL TEMP
```

```c
{
	ereport(PGWARNING,
			(errmsg("GLOBAL is deprecated in temporary table creation"),
			 parser_errposition(@1)));
	$$ = PG_RELPERSISTENCE_TEMP;
}
```

### 24. `create_as_target`, alternative 0, statements/create_as.y line 61

Checks: `strcmp`

```
create_as_target: qualified_name opt_column_list OptPartitionSortedOptions OptWith OnCommitOption
```

```c
{
	$$ = makeNode(PGIntoClause);
	$$->rel = $1;
	$$->colNames = $2;
	PGListCell *lc;
	foreach(lc, $3) {
		PGDefElem *de = (PGDefElem *) lfirst(lc);
		if (strcmp(de->defname, "partitioned_by") == 0) {
			$$->partition_list = (PGList *)de->arg;
		} else if (strcmp(de->defname, "sorted_by") == 0) {
			$$->sort_list = (PGList *)de->arg;
		}
	}
	$$->options = $4;
	$$->onCommit = $5;
	$$->viewQuery = NULL;
	$$->skipData = false;		/* might get changed later */
}
```

### 25. `CreateSchemaStmt`, alternative 0, statements/create_schema.y line 7

Checks: `ereport`

```
CreateSchemaStmt: CREATE_P SCHEMA qualified_name OptSchemaEltList
```

```c
{
	PGCreateSchemaStmt *n = makeNode(PGCreateSchemaStmt);
	if ($3->catalogname) {
		ereport(ERROR,
				(errcode(PG_ERRCODE_FEATURE_NOT_SUPPORTED),
				 errmsg("CREATE SCHEMA too many dots: expected \"catalog.schema\" or \"schema\""),
				 parser_errposition(@3)));
	}
	if ($3->schemaname) {
		n->catalogname = $3->schemaname;
		n->schemaname = $3->relname;
	} else {
		n->schemaname = $3->relname;
	}
	n->schemaElts = $4;
	n->onconflict = PG_ERROR_ON_CONFLICT;
	$$ = (PGNode *)n;
}
```

### 26. `CreateSchemaStmt`, alternative 1, statements/create_schema.y line 26

Checks: `ereport`

```
CreateSchemaStmt: CREATE_P SCHEMA IF_P NOT EXISTS qualified_name OptSchemaEltList
```

```c
{
	PGCreateSchemaStmt *n = makeNode(PGCreateSchemaStmt);
	if ($6->catalogname) {
		ereport(ERROR,
				(errcode(PG_ERRCODE_FEATURE_NOT_SUPPORTED),
				 errmsg("CREATE SCHEMA too many dots: expected \"catalog.schema\" or \"schema\""),
				 parser_errposition(@6)));
	}
	if ($6->schemaname) {
		n->catalogname = $6->schemaname;
		n->schemaname = $6->relname;
	} else {
		n->schemaname = $6->relname;
	}
	if ($7 != NIL)
		ereport(ERROR,
				(errcode(PG_ERRCODE_FEATURE_NOT_SUPPORTED),
				 errmsg("CREATE SCHEMA IF NOT EXISTS cannot include schema elements"),
				 parser_errposition(@7)));
	n->schemaElts = $7;
	n->onconflict = PG_IGNORE_ON_CONFLICT;
	$$ = (PGNode *)n;
}
```

### 27. `CreateSchemaStmt`, alternative 2, statements/create_schema.y line 50

Checks: `ereport`

```
CreateSchemaStmt: CREATE_P OR REPLACE SCHEMA qualified_name OptSchemaEltList
```

```c
{
	PGCreateSchemaStmt *n = makeNode(PGCreateSchemaStmt);
	if ($5->catalogname) {
		ereport(ERROR,
				(errcode(PG_ERRCODE_FEATURE_NOT_SUPPORTED),
				 errmsg("CREATE SCHEMA too many dots: expected \"catalog.schema\" or \"schema\""),
				 parser_errposition(@5)));
	}
	if ($5->schemaname) {
		n->catalogname = $5->schemaname;
		n->schemaname = $5->relname;
	} else {
		n->schemaname = $5->relname;
	}
	n->schemaElts = $6;
	n->onconflict = PG_REPLACE_ON_CONFLICT;
	$$ = (PGNode *)n;
}
```

### 28. `insert_column_item`, alternative 0, statements/insert.y line 108

Checks: `check_indirection`

```
insert_column_item: ColId opt_indirection
```

```c
{
	$$ = makeNode(PGResTarget);
	$$->name = $1;
	$$->indirection = check_indirection($2, yyscanner);
	$$->val = NULL;
	$$->location = @1;
}
```

### 29. `set_target`, alternative 0, statements/insert.y line 283

Checks: `check_indirection`

```
set_target: ColId opt_indirection
```

```c
{
	$$ = makeNode(PGResTarget);
	$$->name = $1;
	$$->indirection = check_indirection($2, yyscanner);
	$$->val = NULL;	/* upper production sets this */
	$$->location = @1;
}
```

### 30. `select_no_parens`, alternative 1, statements/select.y line 73

Checks: `insertSelectOptions`

```
select_no_parens: select_clause sort_clause
```

```c
{
	insertSelectOptions((PGSelectStmt *) $1, $2, NIL,
						NULL, NULL, NULL, NULL,
						yyscanner);
	$$ = $1;
}
```

### 31. `select_no_parens`, alternative 2, statements/select.y line 80

Checks: `insertSelectOptions`

```
select_no_parens: select_clause opt_sort_clause for_locking_clause opt_select_limit
```

```c
{
	insertSelectOptions((PGSelectStmt *) $1, $2, $3,
						(PGNode*) list_nth($4, 0), (PGNode*) list_nth($4, 1), (PGNode*) list_nth($4, 2),
						NULL,
						yyscanner);
	$$ = $1;
}
```

### 32. `select_no_parens`, alternative 3, statements/select.y line 88

Checks: `insertSelectOptions`

```
select_no_parens: select_clause opt_sort_clause select_limit opt_for_locking_clause
```

```c
{
	insertSelectOptions((PGSelectStmt *) $1, $2, $4,
						(PGNode*) list_nth($3, 0), (PGNode*) list_nth($3, 1), (PGNode*) list_nth($3, 2),
						NULL,
						yyscanner);
	$$ = $1;
}
```

### 33. `select_no_parens`, alternative 4, statements/select.y line 96

Checks: `insertSelectOptions`

```
select_no_parens: with_clause select_clause
```

```c
{
	insertSelectOptions((PGSelectStmt *) $2, NULL, NIL,
						NULL, NULL, NULL,
						$1,
						yyscanner);
	$$ = $2;
}
```

### 34. `select_no_parens`, alternative 5, statements/select.y line 104

Checks: `insertSelectOptions`

```
select_no_parens: with_clause select_clause sort_clause
```

```c
{
	insertSelectOptions((PGSelectStmt *) $2, $3, NIL,
						NULL, NULL, NULL,
						$1,
						yyscanner);
	$$ = $2;
}
```

### 35. `select_no_parens`, alternative 6, statements/select.y line 112

Checks: `insertSelectOptions`

```
select_no_parens: with_clause select_clause opt_sort_clause for_locking_clause opt_select_limit
```

```c
{
	insertSelectOptions((PGSelectStmt *) $2, $3, $4,
						(PGNode*) list_nth($5, 0), (PGNode*) list_nth($5, 1), (PGNode*) list_nth($5, 2),
						$1,
						yyscanner);
	$$ = $2;
}
```

### 36. `select_no_parens`, alternative 7, statements/select.y line 120

Checks: `insertSelectOptions`

```
select_no_parens: with_clause select_clause opt_sort_clause select_limit opt_for_locking_clause
```

```c
{
	insertSelectOptions((PGSelectStmt *) $2, $3, $5,
						(PGNode*) list_nth($4, 0), (PGNode*) list_nth($4, 1), (PGNode*) list_nth($4, 2),
						$1,
						yyscanner);
	$$ = $2;
}
```

### 37. `OptTempTableName`, alternative 4, statements/select.y line 535

Checks: `ereport`

```
OptTempTableName: GLOBAL TEMPORARY opt_table qualified_name
```

```c
{
	ereport(PGWARNING,
			(errmsg("GLOBAL is deprecated in temporary table creation"),
			 parser_errposition(@1)));
	$$ = $4;
	$$->relpersistence = PG_RELPERSISTENCE_TEMP;
}
```

### 38. `OptTempTableName`, alternative 5, statements/select.y line 543

Checks: `ereport`

```
OptTempTableName: GLOBAL TEMP opt_table qualified_name
```

```c
{
	ereport(PGWARNING,
			(errmsg("GLOBAL is deprecated in temporary table creation"),
			 parser_errposition(@1)));
	$$ = $4;
	$$->relpersistence = PG_RELPERSISTENCE_TEMP;
}
```

### 39. `limit_clause`, alternative 1, statements/select.y line 673

Checks: `ereport`

```
limit_clause: LIMIT select_limit_value ',' select_offset_value
```

```c
{
	/* Disabled because it was too confusing, bjm 2002-02-18 */
	ereport(ERROR,
			(errcode(PG_ERRCODE_SYNTAX_ERROR),
			 errmsg("LIMIT #,# syntax is not supported"),
			 errhint("Use separate LIMIT and OFFSET clauses."),
			 parser_errposition(@1)));
}
```

### 40. `opt_float`, alternative 0, statements/select.y line 1918

Checks: `ereport`

```
opt_float: '(' Iconst ')'
```

```c
{
	/*
	 * Check FLOAT() precision limits assuming IEEE floating
	 * types - thomas 1997-09-18
	 */
	if ($2 < 1)
		ereport(ERROR,
				(errcode(PG_ERRCODE_INVALID_PARAMETER_VALUE),
				 errmsg("precision for type float must be at least 1 bit"),
				 parser_errposition(@2)));
	else if ($2 <= 24)
		$$ = SystemTypeName("float4");
	else if ($2 <= 53)
		$$ = SystemTypeName("float8");
	else
		ereport(ERROR,
				(errcode(PG_ERRCODE_INVALID_PARAMETER_VALUE),
				 errmsg("precision for type float must be less than 54 bits"),
				 parser_errposition(@2)));
}
```

### 41. `CharacterWithoutLength`, alternative 0, statements/select.y line 2041

Checks: `strcmp`

```
CharacterWithoutLength: character
```

```c
{
	$$ = SystemTypeName($1);
	/* char defaults to char(1), varchar to no limit */
	if (strcmp($1, "bpchar") == 0)
		$$->typmods = list_make1(makeIntConst(1, -1));
	$$->location = @1;
}
```

### 42. `a_expr`, alternative 48, statements/select.y line 2492

Checks: `ereport`

```
a_expr: row OVERLAPS row
```

```c
{
	if (list_length($1) != 2)
		ereport(ERROR,
				(errcode(PG_ERRCODE_SYNTAX_ERROR),
				 errmsg("wrong number of parameters on left side of OVERLAPS expression"),
				 parser_errposition(@1)));
	if (list_length($3) != 2)
		ereport(ERROR,
				(errcode(PG_ERRCODE_SYNTAX_ERROR),
				 errmsg("wrong number of parameters on right side of OVERLAPS expression"),
				 parser_errposition(@3)));
	$$ = (PGNode *) makeFuncCall(SystemFuncName("overlaps"),
							   list_concat($1, $3),
							   @2);
}
```

### 43. `c_expr`, alternative 1, statements/select.y line 2800

Checks: `check_indirection`

```
c_expr: indirection_expr_or_a_expr opt_extended_indirection
```

```c
{
	if ($2)
	{
		PGAIndirection *n = makeNode(PGAIndirection);
		n->arg = (PGNode *) $1;
		n->indirection = check_indirection($2, yyscanner);
		$$ = (PGNode *) n;
	}
	else
		$$ = (PGNode *) $1;
}
```

### 44. `d_expr`, alternative 3, statements/select.y line 2827

Checks: `check_indirection`

```
d_expr: select_with_parens indirection
```

```c
{
	/*
	 * Because the select_with_parens nonterminal is designed
	 * to "eat" as many levels of parens as possible, the
	 * '(' a_expr ')' opt_indirection production above will
	 * fail to match a sub-SELECT with indirection decoration;
	 * the sub-SELECT won't be regarded as an a_expr as long
	 * as there are parens around it.  To support applying
	 * subscripting or field selection to a sub-SELECT result,
	 * we need this redundant-looking production.
	 */
	PGSubLink *n = makeNode(PGSubLink);
	PGAIndirection *a = makeNode(PGAIndirection);
	n->subLinkType = PG_EXPR_SUBLINK;
	n->subLinkId = 0;
	n->testexpr = NULL;
	n->operName = NIL;
	n->subselect = $1;
	n->location = @1;
	a->arg = (PGNode *)n;
	a->indirection = check_indirection($2, yyscanner);
	$$ = (PGNode *)a;
}
```

### 45. `func_expr`, alternative 0, statements/select.y line 3035

Checks: `ereport`

```
func_expr: func_application within_group_clause filter_clause export_clause over_clause
```

```c
{
	PGFuncCall *n = (PGFuncCall *) $1;
	/*
	 * The order clause for WITHIN GROUP and the one for
	 * plain-aggregate ORDER BY share a field, so we have to
	 * check here that at most one is present.  We also check
	 * for DISTINCT and VARIADIC here to give a better error
	 * location.  Other consistency checks are deferred to
	 * parse analysis.
	 */
	if ($2 != NIL)
	{
		if (n->agg_order != NIL)
			ereport(ERROR,
					(errcode(PG_ERRCODE_SYNTAX_ERROR),
					 errmsg("cannot use multiple ORDER BY clauses with WITHIN GROUP"),
					 parser_errposition(@2)));
		if (n->agg_distinct)
			ereport(ERROR,
					(errcode(PG_ERRCODE_SYNTAX_ERROR),
					 errmsg("cannot use DISTINCT with WITHIN GROUP"),
					 parser_errposition(@2)));
		if (n->func_variadic)
			ereport(ERROR,
					(errcode(PG_ERRCODE_SYNTAX_ERROR),
					 errmsg("cannot use VARIADIC with WITHIN GROUP"),
					 parser_errposition(@2)));
		n->agg_order = $2;
		n->agg_within_group = true;
	}
	n->agg_filter = $3;
	n->export_state = $4;
	n->over = $5;
	$$ = (PGNode *) n;
}
```

### 46. `list_comprehension`, alternative 1, statements/select.y line 3182

Checks: `makeColumnRef`

```
list_comprehension: '[' a_expr FOR name_list IN_P c_expr IF_P a_expr ']'
```

```c
{
	/* Construct first apply */
	PGNamedArgExpr *filter_expr = makeNode(PGNamedArgExpr);
	filter_expr->name = pstrdup("filter");
	filter_expr->arg = (PGExpr *) $8;
	filter_expr->argnumber = -1;
	filter_expr->location = @8;

	PGNamedArgExpr *result_expr = makeNode(PGNamedArgExpr);
	result_expr->name = pstrdup("result");
	result_expr->arg = (PGExpr *) $2;
	result_expr->argnumber = -1;
	result_expr->location = @2;

	PGFuncCall *struct_pack = makeFuncCall(SystemFuncName("struct_pack"), list_make2(filter_expr, result_expr), @1);

	PGLambdaFunction *lambda_apply_1 = makeNode(PGLambdaFunction);
	lambda_apply_1->lhs = $4;
	lambda_apply_1->rhs = (PGNode *)struct_pack;
	lambda_apply_1->location = @1;

	PGFuncCall *apply_func_1 = makeFuncCall(SystemFuncName("list_apply"), list_make2($6, lambda_apply_1), @1);

	/* Construct filter */
	PGNode *elem_column_ref_filter = makeColumnRef(pstrdup("elem"), NIL, @1, yyscanner);
	PGNode *filter_column_name = makeStringConst("filter", @1);
	PGFuncCall *filter_extract = makeFuncCall(SystemFuncName("struct_extract"), list_make2(elem_column_ref_filter, filter_column_name), @1);					PGLambdaFunction *lambda = makeNode(PGLambdaFunction);
	lambda->lhs = $4;
	lambda->rhs = $2;
	lambda->location = @1;

	PGLambdaFunction *lambda_filter = makeNode(PGLambdaFunction);
	lambda_filter->lhs = list_make1(makeString("elem"));
	lambda_filter->rhs = (PGNode *) filter_extract;
	lambda_filter->location = @1;

	PGFuncCall *filter_func = makeFuncCall(SystemFuncName("list_filter"), list_make2(apply_func_1, lambda_filter), @1);

	/* Construct second apply */
	PGNode *elem_column_ref_result = makeColumnRef(pstrdup("elem"), NIL, @1, yyscanner);
	PGNode *result_column_name = makeStringConst("result", @1);
	PGFuncCall *result_extract = makeFuncCall(SystemFuncName("struct_extract"), list_make2(elem_column_ref_filter, result_column_name), @1);

	PGLambdaFunction *lambda_apply_2 = makeNode(PGLambdaFunction);
	lambda_apply_2->lhs = list_make1(makeString("elem"));
	lambda_apply_2->rhs = (PGNode *) result_extract;
	lambda_apply_2->location = @1;

	PGFuncCall *apply_func_2 = makeFuncCall(SystemFuncName("list_apply"), list_make2(filter_func, lambda_apply_2), @1);

	$$ = (PGNode *) apply_func_2;
}
```

### 47. `frame_extent`, alternative 0, statements/select.y line 3374

Checks: `ereport`

```
frame_extent: frame_bound
```

```c
{
	PGWindowDef *n = $1;

	/* reject invalid cases */
	if (n->frameOptions & FRAMEOPTION_START_UNBOUNDED_FOLLOWING)
		ereport(ERROR,
				(errcode(PG_ERRCODE_WINDOWING_ERROR),
				 errmsg("frame start cannot be UNBOUNDED FOLLOWING"),
				 parser_errposition(@1)));
	if (n->frameOptions & FRAMEOPTION_START_OFFSET_FOLLOWING)
		ereport(ERROR,
				(errcode(PG_ERRCODE_WINDOWING_ERROR),
				 errmsg("frame starting from following row cannot end with current row"),
				 parser_errposition(@1)));
	n->frameOptions |= FRAMEOPTION_END_CURRENT_ROW;
	$$ = n;
}
```

### 48. `frame_extent`, alternative 1, statements/select.y line 3392

Checks: `ereport`

```
frame_extent: BETWEEN frame_bound AND frame_bound
```

```c
{
	PGWindowDef *n1 = $2;
	PGWindowDef *n2 = $4;

	/* form merged options */
	int		frameOptions = n1->frameOptions;
	/* shift converts START_ options to END_ options */
	frameOptions |= n2->frameOptions << 1;
	frameOptions |= FRAMEOPTION_BETWEEN;
	/* reject invalid cases */
	if (frameOptions & FRAMEOPTION_START_UNBOUNDED_FOLLOWING)
		ereport(ERROR,
				(errcode(PG_ERRCODE_WINDOWING_ERROR),
				 errmsg("frame start cannot be UNBOUNDED FOLLOWING"),
				 parser_errposition(@2)));
	if (frameOptions & FRAMEOPTION_END_UNBOUNDED_PRECEDING)
		ereport(ERROR,
				(errcode(PG_ERRCODE_WINDOWING_ERROR),
				 errmsg("frame end cannot be UNBOUNDED PRECEDING"),
				 parser_errposition(@4)));
	if ((frameOptions & FRAMEOPTION_START_CURRENT_ROW) &&
		(frameOptions & FRAMEOPTION_END_OFFSET_PRECEDING))
		ereport(ERROR,
				(errcode(PG_ERRCODE_WINDOWING_ERROR),
				 errmsg("frame starting from current row cannot have preceding rows"),
				 parser_errposition(@4)));
	if ((frameOptions & FRAMEOPTION_START_OFFSET_FOLLOWING) &&
		(frameOptions & (FRAMEOPTION_END_OFFSET_PRECEDING |
						 FRAMEOPTION_END_CURRENT_ROW)))
		ereport(ERROR,
				(errcode(PG_ERRCODE_WINDOWING_ERROR),
				 errmsg("frame starting from following row cannot have preceding rows"),
				 parser_errposition(@4)));
	n1->frameOptions = frameOptions;
	n1->endOffset = n2->startOffset;
	$$ = n1;
}
```

### 49. `columnref`, alternative 0, statements/select.y line 3907

Checks: `makeColumnRef`

```
columnref: ColId
```

```c
{
	$$ = makeColumnRef($1, NIL, @1, yyscanner);
}
```

### 50. `columnref_opt_indirection`, alternative 0, statements/select.y line 3913

Checks: `makeColumnRef`

```
columnref_opt_indirection: ColId
```

```c
{
	$$ = makeColumnRef($1, NIL, @1, yyscanner);
}
```

### 51. `columnref_opt_indirection`, alternative 1, statements/select.y line 3917

Checks: `makeColumnRef`

```
columnref_opt_indirection: ColId indirection
```

```c
{
	$$ = makeColumnRef($1, $2, @1, yyscanner);
}
```

### 52. `func_name`, alternative 1, statements/select.y line 4206

Checks: `check_func_name`

```
func_name: ColId indirection
```

```c
{
	$$ = check_func_name(lcons(makeString($1), $2),
						 yyscanner);
}
```

### 53. `AexprConst`, alternative 2, statements/select.y line 4225

Checks: `check_indirection`

```
AexprConst: Sconst opt_indirection
```

```c
{
	if ($2)
	{
		PGAIndirection *n = makeNode(PGAIndirection);
		n->arg = makeStringConst($1, @1);
		n->indirection = check_indirection($2, yyscanner);
		$$ = (PGNode *) n;
	}
	else
		$$ = makeStringConst($1, @1);
}
```

### 54. `AexprConst`, alternative 6, statements/select.y line 4257

Checks: `ereport`

```
AexprConst: func_name '(' func_arg_list opt_sort_clause opt_ignore_nulls ')' Sconst
```

```c
{
	/* generic syntax with a type modifier */
	PGTypeName *t = makeTypeNameFromNameList($1);
	PGListCell *lc;

	/*
	 * We must use func_arg_list and opt_sort_clause in the
	 * production to avoid reduce/reduce conflicts, but we
	 * don't actually wish to allow PGNamedArgExpr in this
	 * context, ORDER BY, nor IGNORE NULLS.
	 */
	foreach(lc, $3)
	{
		PGNamedArgExpr *arg = (PGNamedArgExpr *) lfirst(lc);

		if (IsA(arg, PGNamedArgExpr))
			ereport(ERROR,
					(errcode(PG_ERRCODE_SYNTAX_ERROR),
					 errmsg("type modifier cannot have parameter name"),
					 parser_errposition(arg->location)));
	}
	if ($4 != NIL)
			ereport(ERROR,
					(errcode(PG_ERRCODE_SYNTAX_ERROR),
					 errmsg("type modifier cannot have ORDER BY"),
					 parser_errposition(@4)));
	if ($5 != false)
			ereport(ERROR,
					(errcode(PG_ERRCODE_SYNTAX_ERROR),
					 errmsg("type modifier cannot have IGNORE NULLS"),
					 parser_errposition(@5)));


	t->typmods = $3;
	t->location = @1;
	$$ = makeStringConstCast($7, @7, t);
}
```

### 55. `UpdateExtensionsStmt`, alternative 0, statements/update_extensions.y line 7

Checks: `ereport`

```
UpdateExtensionsStmt: opt_with_clause UPDATE EXTENSIONS opt_column_list
```

```c
{
	PGUpdateExtensionsStmt *n = makeNode(PGUpdateExtensionsStmt);
	n->extensions = $4;

	if ($1) {
                          ereport(ERROR,
                                  (errcode(PG_ERRCODE_SYNTAX_ERROR),
                                   errmsg("Providing a with clause with an UPDATE EXTENSIONS statement is not allowed"),
                                   parser_errposition(@1)));
                          break;
                    }

	$$ = (PGNode *)n;
}
```

### 56. `vacuum_option_elem`, alternative 4, statements/vacuum.y line 74

Checks: `ereport`, `strcmp`

```
vacuum_option_elem: IDENT
```

```c
{
	if (strcmp($1, "disable_page_skipping") == 0)
		$$ = PG_VACOPT_DISABLE_PAGE_SKIPPING;
	else
		ereport(ERROR,
				(errcode(PG_ERRCODE_SYNTAX_ERROR),
			 errmsg("unrecognized VACUUM option \"%s\"", $1),
					 parser_errposition(@1)));
}
```

### 57. `zone_value`, alternative 2, statements/variable_set.y line 109

Checks: `ereport`

```
zone_value: ConstInterval Sconst opt_interval
```

```c
{
	PGTypeName *t = $1;
	if ($3 != NIL)
	{
		PGAConst *n = (PGAConst *) linitial($3);
		if ((n->val.val.ival & ~(INTERVAL_MASK(HOUR) | INTERVAL_MASK(MINUTE))) != 0)
			ereport(ERROR,
					(errcode(PG_ERRCODE_SYNTAX_ERROR),
					 errmsg("time zone interval must be HOUR or HOUR TO MINUTE"),
					 parser_errposition(@3)));
	}
	t->typmods = $3;
	$$ = makeStringConstCast($2, @2, t);
}
```

### 58. `ViewStmt`, alternative 3, statements/view.y line 47

Checks: `ereport`, `makeRecursiveViewSelect`

```
ViewStmt: CREATE_P OptTemp RECURSIVE VIEW qualified_name '(' columnList ')' opt_reloptions AS SelectStmt opt_check_option
```

```c
{
	PGViewStmt *n = makeNode(PGViewStmt);
	n->view = $5;
	n->view->relpersistence = $2;
	n->aliases = $7;
	n->query = makeRecursiveViewSelect(n->view->relname, n->aliases, $11);
	n->onconflict = PG_ERROR_ON_CONFLICT;
	n->options = $9;
	n->withCheckOption = $12;
	if (n->withCheckOption != PG_NO_CHECK_OPTION)
		ereport(ERROR,
				(errcode(PG_ERRCODE_FEATURE_NOT_SUPPORTED),
				 errmsg("WITH CHECK OPTION not supported on recursive views"),
				 parser_errposition(@12)));
	$$ = (PGNode *) n;
}
```

### 59. `ViewStmt`, alternative 4, statements/view.y line 65

Checks: `ereport`, `makeRecursiveViewSelect`

```
ViewStmt: CREATE_P OR REPLACE OptTemp RECURSIVE VIEW qualified_name '(' columnList ')' opt_reloptions AS SelectStmt opt_check_option
```

```c
{
	PGViewStmt *n = makeNode(PGViewStmt);
	n->view = $7;
	n->view->relpersistence = $4;
	n->aliases = $9;
	n->query = makeRecursiveViewSelect(n->view->relname, n->aliases, $13);
	n->onconflict = PG_REPLACE_ON_CONFLICT;
	n->options = $11;
	n->withCheckOption = $14;
	if (n->withCheckOption != PG_NO_CHECK_OPTION)
		ereport(ERROR,
				(errcode(PG_ERRCODE_FEATURE_NOT_SUPPORTED),
				 errmsg("WITH CHECK OPTION not supported on recursive views"),
				 parser_errposition(@14)));
	$$ = (PGNode *) n;
}
```
