# Grammar checks in the actions of gram.y

This file is written by `npm run grammar:import` from dialects/postgres/upstream/REL_19_0/gram.y. Do not edit it.

It lists the 91 productions whose action calls `ereport`, `parser_yyerror`, `strcmp` or `pg_strcasecmp`, or a helper function of the epilogue that reports an error. A helper counts when it calls `ereport` or `parser_yyerror`, or when it calls another helper that counts.

The alternative index counts from 0 over all alternatives of the rule, in the order of the file.

## Helper functions that report errors

| Helper | Line | Calls |
| --- | --- | --- |
| `base_yyerror` | 18997 | `parser_yyerror` |
| `makeColumnRef` | 19030 | `check_indirection`, `parser_yyerror` |
| `check_qualified_name` | 19203 | `parser_yyerror` |
| `check_func_name` | 19220 | `parser_yyerror` |
| `check_indirection` | 19238 | `parser_yyerror` |
| `makeOrderedSetArgs` | 19291 | `ereport` |
| `insertSelectOptions` | 19331 | `ereport` |
| `mergeTableFuncParameters` | 19586 | `ereport` |
| `makeRangeVarFromAnyName` | 19636 | `ereport` |
| `makeRangeVarFromQualifiedName` | 19677 | `check_qualified_name`, `ereport` |
| `SplitColQualList` | 19711 | `ereport` |
| `processCASbits` | 19752 | `ereport` |
| `parsePartitionStrategy` | 19859 | `ereport` |
| `preprocess_pub_all_objtype_list` | 19881 | `ereport` |
| `preprocess_pubobj_list` | 19924 | `ereport` |
| `makeRecursiveViewSelect` | 20022 | `makeColumnRef` |

## Productions

### 1. `AlterOptRoleElem`, alternative 3, line 1268

Checks: `ereport`

```
AlterOptRoleElem: UNENCRYPTED PASSWORD Sconst
```

```c
{
	ereport(ERROR,
			(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
			 errmsg("UNENCRYPTED PASSWORD is no longer supported"),
			 errhint("Remove UNENCRYPTED to store the password in encrypted form instead."),
			 parser_errposition(@1)));
}
```

### 2. `AlterOptRoleElem`, alternative 8, line 1293

Checks: `ereport`, `strcmp`

```
AlterOptRoleElem: IDENT
```

```c
{
	/*
	 * We handle identifiers that aren't parser keywords with
	 * the following special-case codes, to avoid bloating the
	 * size of the main parser.
	 */
	if (strcmp($1, "superuser") == 0)
		$$ = makeDefElem("superuser", (Node *) makeBoolean(true), @1);
	else if (strcmp($1, "nosuperuser") == 0)
		$$ = makeDefElem("superuser", (Node *) makeBoolean(false), @1);
	else if (strcmp($1, "createrole") == 0)
		$$ = makeDefElem("createrole", (Node *) makeBoolean(true), @1);
	else if (strcmp($1, "nocreaterole") == 0)
		$$ = makeDefElem("createrole", (Node *) makeBoolean(false), @1);
	else if (strcmp($1, "replication") == 0)
		$$ = makeDefElem("isreplication", (Node *) makeBoolean(true), @1);
	else if (strcmp($1, "noreplication") == 0)
		$$ = makeDefElem("isreplication", (Node *) makeBoolean(false), @1);
	else if (strcmp($1, "createdb") == 0)
		$$ = makeDefElem("createdb", (Node *) makeBoolean(true), @1);
	else if (strcmp($1, "nocreatedb") == 0)
		$$ = makeDefElem("createdb", (Node *) makeBoolean(false), @1);
	else if (strcmp($1, "login") == 0)
		$$ = makeDefElem("canlogin", (Node *) makeBoolean(true), @1);
	else if (strcmp($1, "nologin") == 0)
		$$ = makeDefElem("canlogin", (Node *) makeBoolean(false), @1);
	else if (strcmp($1, "bypassrls") == 0)
		$$ = makeDefElem("bypassrls", (Node *) makeBoolean(true), @1);
	else if (strcmp($1, "nobypassrls") == 0)
		$$ = makeDefElem("bypassrls", (Node *) makeBoolean(false), @1);
	else if (strcmp($1, "noinherit") == 0)
	{
		/*
		 * Note that INHERIT is a keyword, so it's handled by main parser, but
		 * NOINHERIT is handled here.
		 */
		$$ = makeDefElem("inherit", (Node *) makeBoolean(false), @1);
	}
	else
		ereport(ERROR,
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("unrecognized role option \"%s\"", $1),
					 parser_errposition(@1)));
}
```

### 3. `CreateSchemaStmt`, alternative 2, line 1590

Checks: `ereport`

```
CreateSchemaStmt: CREATE SCHEMA IF_P NOT EXISTS opt_single_name AUTHORIZATION RoleSpec OptSchemaEltList
```

```c
{
	CreateSchemaStmt *n = makeNode(CreateSchemaStmt);

	/* schema name can be omitted here, too */
	n->schemaname = $6;
	n->authrole = $8;
	if ($9 != NIL)
		ereport(ERROR,
				(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
				 errmsg("CREATE SCHEMA IF NOT EXISTS cannot include schema elements"),
				 parser_errposition(@9)));
	n->schemaElts = $9;
	n->if_not_exists = true;
	$$ = (Node *) n;
}
```

### 4. `CreateSchemaStmt`, alternative 3, line 1606

Checks: `ereport`

```
CreateSchemaStmt: CREATE SCHEMA IF_P NOT EXISTS ColId OptSchemaEltList
```

```c
{
	CreateSchemaStmt *n = makeNode(CreateSchemaStmt);

	/* ...but not here */
	n->schemaname = $6;
	n->authrole = NULL;
	if ($7 != NIL)
		ereport(ERROR,
				(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
				 errmsg("CREATE SCHEMA IF NOT EXISTS cannot include schema elements"),
				 parser_errposition(@7)));
	n->schemaElts = $7;
	n->if_not_exists = true;
	$$ = (Node *) n;
}
```

### 5. `set_rest_more`, alternative 3, line 1793

Checks: `ereport`

```
set_rest_more: CATALOG_P Sconst
```

```c
{
	ereport(ERROR,
			(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
			 errmsg("current database cannot be changed"),
			 parser_errposition(@2)));
	$$ = NULL; /*not reached*/
}
```

### 6. `zone_value`, alternative 2, line 1927

Checks: `ereport`

```
zone_value: ConstInterval Sconst opt_interval
```

```c
{
	TypeName   *t = $1;

	if ($3 != NIL)
	{
		A_Const	   *n = (A_Const *) linitial($3);

		if ((n->val.ival.ival & ~(INTERVAL_MASK(HOUR) | INTERVAL_MASK(MINUTE))) != 0)
			ereport(ERROR,
					(errcode(ERRCODE_SYNTAX_ERROR),
					 errmsg("time zone interval must be HOUR or HOUR TO MINUTE"),
					 parser_errposition(@3)));
	}
	t->typmods = $3;
	$$ = makeStringConstCast($2, @2, t);
}
```

### 7. `alter_table_cmd`, alternative 11, line 2564

Checks: `ereport`

```
alter_table_cmd: ALTER opt_column Iconst SET STATISTICS set_statistics_value
```

```c
{
	AlterTableCmd *n = makeNode(AlterTableCmd);

	if ($3 <= 0 || $3 > PG_INT16_MAX)
		ereport(ERROR,
				(errcode(ERRCODE_INVALID_PARAMETER_VALUE),
				 errmsg("column number must be in range from 1 to %d", PG_INT16_MAX),
				 parser_errposition(@3)));

	n->subtype = AT_SetStatistics;
	n->num = (int16) $3;
	n->def = $6;
	$$ = (Node *) n;
}
```

### 8. `alter_table_cmd`, alternative 25, line 2727

Checks: `ereport`, `processCASbits`

```
alter_table_cmd: ALTER CONSTRAINT name ConstraintAttributeSpec
```

```c
{
	AlterTableCmd *n = makeNode(AlterTableCmd);
	ATAlterConstraint *c = makeNode(ATAlterConstraint);

	n->subtype = AT_AlterConstraint;
	n->def = (Node *) c;
	c->conname = $3;
	if ($4 & (CAS_NOT_ENFORCED | CAS_ENFORCED))
		c->alterEnforceability = true;
	if ($4 & (CAS_DEFERRABLE | CAS_NOT_DEFERRABLE |
			  CAS_INITIALLY_DEFERRED | CAS_INITIALLY_IMMEDIATE))
		c->alterDeferrability = true;
	if ($4 & CAS_NO_INHERIT)
		c->alterInheritability = true;
	/* handle unsupported case with specific error message */
	if ($4 & CAS_NOT_VALID)
		ereport(ERROR,
				errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
				errmsg("constraints cannot be altered to be NOT VALID"),
				parser_errposition(@4));
	processCASbits($4, @4, "FOREIGN KEY",
					&c->deferrable,
					&c->initdeferred,
					&c->is_enforced,
					NULL,
					&c->noinherit,
					yyscanner);
	$$ = (Node *) n;
}
```

### 9. `alter_identity_column_option`, alternative 2, line 3189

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
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("sequence option \"%s\" not supported here", $2->defname),
				 parser_errposition(@2)));
	$$ = $2;
}
```

### 10. `PartitionBoundSpec`, alternative 0, line 3218

Checks: `ereport`, `strcmp`

```
PartitionBoundSpec: FOR VALUES WITH '(' hash_partbound ')'
```

```c
{
	ListCell   *lc;
	PartitionBoundSpec *n = makeNode(PartitionBoundSpec);

	n->strategy = PARTITION_STRATEGY_HASH;
	n->modulus = n->remainder = -1;

	foreach (lc, $5)
	{
		DefElem    *opt = lfirst_node(DefElem, lc);

		if (strcmp(opt->defname, "modulus") == 0)
		{
			if (n->modulus != -1)
				ereport(ERROR,
						(errcode(ERRCODE_DUPLICATE_OBJECT),
						 errmsg("modulus for hash partition provided more than once"),
						 parser_errposition(opt->location)));
			n->modulus = defGetInt32(opt);
		}
		else if (strcmp(opt->defname, "remainder") == 0)
		{
			if (n->remainder != -1)
				ereport(ERROR,
						(errcode(ERRCODE_DUPLICATE_OBJECT),
						 errmsg("remainder for hash partition provided more than once"),
						 parser_errposition(opt->location)));
			n->remainder = defGetInt32(opt);
		}
		else
			ereport(ERROR,
					(errcode(ERRCODE_SYNTAX_ERROR),
					 errmsg("unrecognized hash partition bound specification \"%s\"",
							opt->defname),
					 parser_errposition(opt->location)));
	}

	if (n->modulus == -1)
		ereport(ERROR,
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("modulus for hash partition must be specified"),
				 parser_errposition(@3)));
	if (n->remainder == -1)
		ereport(ERROR,
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("remainder for hash partition must be specified"),
				 parser_errposition(@3)));

	n->location = @3;

	$$ = n;
}
```

### 11. `AlterCompositeTypeStmt`, alternative 0, line 3337

Checks: `makeRangeVarFromAnyName`

```
AlterCompositeTypeStmt: ALTER TYPE_P any_name alter_type_cmds
```

```c
{
	AlterTableStmt *n = makeNode(AlterTableStmt);

	/* can't use qualified_name, sigh */
	n->relation = makeRangeVarFromAnyName($3, @3, yyscanner);
	n->cmds = $4;
	n->objtype = OBJECT_TYPE;
	$$ = (Node *) n;
}
```

### 12. `CopyStmt`, alternative 0, line 3456

Checks: `ereport`

```
CopyStmt: COPY opt_binary qualified_name opt_column_list copy_from opt_program copy_file_name copy_delimiter opt_with copy_options where_clause
```

```c
{
	CopyStmt *n = makeNode(CopyStmt);

	n->relation = $3;
	n->query = NULL;
	n->attlist = $4;
	n->is_from = $5;
	n->is_program = $6;
	n->filename = $7;
	n->whereClause = $11;

	if (n->is_program && n->filename == NULL)
		ereport(ERROR,
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("STDIN/STDOUT not allowed with PROGRAM"),
				 parser_errposition(@8)));

	if (!n->is_from && n->whereClause != NULL)
		ereport(ERROR,
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("WHERE clause not allowed with COPY TO"),
				 errhint("Try the COPY (SELECT ... WHERE ...) TO variant."),
				 parser_errposition(@11)));

	n->options = NIL;
	/* Concatenate user-supplied flags */
	if ($2)
		n->options = lappend(n->options, $2);
	if ($8)
		n->options = lappend(n->options, $8);
	if ($10)
		n->options = list_concat(n->options, $10);
	$$ = (Node *) n;
}
```

### 13. `CopyStmt`, alternative 1, line 3493

Checks: `ereport`

```
CopyStmt: COPY '(' PreparableStmt ')' TO opt_program copy_file_name opt_with copy_options
```

```c
{
	CopyStmt *n = makeNode(CopyStmt);

	n->relation = NULL;
	n->query = $3;
	n->attlist = NIL;
	n->is_from = false;
	n->is_program = $6;
	n->filename = $7;
	n->options = $9;

	if (n->is_program && n->filename == NULL)
		ereport(ERROR,
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("STDIN/STDOUT not allowed with PROGRAM"),
				 parser_errposition(@5)));

	$$ = (Node *) n;
}
```

### 14. `OptTemp`, alternative 4, line 3833

Checks: `ereport`

```
OptTemp: GLOBAL TEMPORARY
```

```c
{
	ereport(WARNING,
			(errmsg("GLOBAL is deprecated in temporary table creation"),
			 parser_errposition(@1)));
	$$ = RELPERSISTENCE_TEMP;
}
```

### 15. `OptTemp`, alternative 5, line 3840

Checks: `ereport`

```
OptTemp: GLOBAL TEMP
```

```c
{
	ereport(WARNING,
			(errmsg("GLOBAL is deprecated in temporary table creation"),
			 parser_errposition(@1)));
	$$ = RELPERSISTENCE_TEMP;
}
```

### 16. `columnDef`, alternative 0, line 3894

Checks: `SplitColQualList`

```
columnDef: ColId Typename opt_column_storage opt_column_compression create_generic_options ColQualList
```

```c
{
	ColumnDef *n = makeNode(ColumnDef);

	n->colname = $1;
	n->typeName = $2;
	n->storage_name = $3;
	n->compression = $4;
	n->inhcount = 0;
	n->is_local = true;
	n->is_not_null = false;
	n->is_from_type = false;
	n->storage = 0;
	n->raw_default = NULL;
	n->cooked_default = NULL;
	n->collOid = InvalidOid;
	n->fdwoptions = $5;
	SplitColQualList($6, &n->constraints, &n->collClause,
					 yyscanner);
	n->location = @1;
	$$ = (Node *) n;
}
```

### 17. `columnOptions`, alternative 0, line 3918

Checks: `SplitColQualList`

```
columnOptions: ColId ColQualList
```

```c
{
	ColumnDef *n = makeNode(ColumnDef);

	n->colname = $1;
	n->typeName = NULL;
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
	n->location = @1;
	$$ = (Node *) n;
}
```

### 18. `columnOptions`, alternative 1, line 3937

Checks: `SplitColQualList`

```
columnOptions: ColId WITH OPTIONS ColQualList
```

```c
{
	ColumnDef *n = makeNode(ColumnDef);

	n->colname = $1;
	n->typeName = NULL;
	n->inhcount = 0;
	n->is_local = true;
	n->is_not_null = false;
	n->is_from_type = false;
	n->storage = 0;
	n->raw_default = NULL;
	n->cooked_default = NULL;
	n->collOid = InvalidOid;
	SplitColQualList($4, &n->constraints, &n->collClause,
					 yyscanner);
	n->location = @1;
	$$ = (Node *) n;
}
```

### 19. `ColConstraintElem`, alternative 7, line 4105

Checks: `ereport`

```
ColConstraintElem: GENERATED generated_when AS '(' a_expr ')' opt_virtual_or_stored
```

```c
{
	Constraint *n = makeNode(Constraint);

	n->contype = CONSTR_GENERATED;
	n->generated_when = $2;
	n->raw_expr = $5;
	n->cooked_expr = NULL;
	n->generated_kind = $7;
	n->location = @1;

	/*
	 * Can't do this in the grammar because of shift/reduce
	 * conflicts.  (IDENTITY allows both ALWAYS and BY
	 * DEFAULT, but generated columns only allow ALWAYS.)  We
	 * can also give a more useful error message and location.
	 */
	if ($2 != ATTRIBUTE_IDENTITY_ALWAYS)
		ereport(ERROR,
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("for a generated column, GENERATED ALWAYS must be specified"),
				 parser_errposition(@2)));

	$$ = (Node *) n;
}
```

### 20. `ConstraintElem`, alternative 0, line 4283

Checks: `processCASbits`

```
ConstraintElem: CHECK '(' a_expr ')' ConstraintAttributeSpec
```

```c
{
	Constraint *n = makeNode(Constraint);

	n->contype = CONSTR_CHECK;
	n->location = @1;
	n->raw_expr = $3;
	n->cooked_expr = NULL;
	processCASbits($5, @5, "CHECK",
				   NULL, NULL, &n->is_enforced, &n->skip_validation,
				   &n->is_no_inherit, yyscanner);
	n->initially_valid = !n->skip_validation;
	$$ = (Node *) n;
}
```

### 21. `ConstraintElem`, alternative 1, line 4297

Checks: `processCASbits`

```
ConstraintElem: NOT NULL_P ColId ConstraintAttributeSpec
```

```c
{
	Constraint *n = makeNode(Constraint);

	n->contype = CONSTR_NOTNULL;
	n->location = @1;
	n->keys = list_make1(makeString($3));
	processCASbits($4, @4, "NOT NULL",
				   NULL, NULL, NULL, &n->skip_validation,
				   &n->is_no_inherit, yyscanner);
	n->initially_valid = !n->skip_validation;
	$$ = (Node *) n;
}
```

### 22. `ConstraintElem`, alternative 2, line 4310

Checks: `processCASbits`

```
ConstraintElem: UNIQUE opt_unique_null_treatment '(' columnList opt_without_overlaps ')' opt_c_include opt_definition OptConsTableSpace ConstraintAttributeSpec
```

```c
{
	Constraint *n = makeNode(Constraint);

	n->contype = CONSTR_UNIQUE;
	n->location = @1;
	n->nulls_not_distinct = !$2;
	n->keys = $4;
	n->without_overlaps = $5;
	n->including = $7;
	n->options = $8;
	n->indexname = NULL;
	n->indexspace = $9;
	processCASbits($10, @10, "UNIQUE",
				   &n->deferrable, &n->initdeferred, NULL,
				   NULL, NULL, yyscanner);
	$$ = (Node *) n;
}
```

### 23. `ConstraintElem`, alternative 3, line 4329

Checks: `processCASbits`

```
ConstraintElem: UNIQUE ExistingIndex ConstraintAttributeSpec
```

```c
{
	Constraint *n = makeNode(Constraint);

	n->contype = CONSTR_UNIQUE;
	n->location = @1;
	n->keys = NIL;
	n->including = NIL;
	n->options = NIL;
	n->indexname = $2;
	n->indexspace = NULL;
	processCASbits($3, @3, "UNIQUE",
				   &n->deferrable, &n->initdeferred, NULL,
				   NULL, NULL, yyscanner);
	$$ = (Node *) n;
}
```

### 24. `ConstraintElem`, alternative 4, line 4345

Checks: `processCASbits`

```
ConstraintElem: PRIMARY KEY '(' columnList opt_without_overlaps ')' opt_c_include opt_definition OptConsTableSpace ConstraintAttributeSpec
```

```c
{
	Constraint *n = makeNode(Constraint);

	n->contype = CONSTR_PRIMARY;
	n->location = @1;
	n->keys = $4;
	n->without_overlaps = $5;
	n->including = $7;
	n->options = $8;
	n->indexname = NULL;
	n->indexspace = $9;
	processCASbits($10, @10, "PRIMARY KEY",
				   &n->deferrable, &n->initdeferred, NULL,
				   NULL, NULL, yyscanner);
	$$ = (Node *) n;
}
```

### 25. `ConstraintElem`, alternative 5, line 4363

Checks: `processCASbits`

```
ConstraintElem: PRIMARY KEY ExistingIndex ConstraintAttributeSpec
```

```c
{
	Constraint *n = makeNode(Constraint);

	n->contype = CONSTR_PRIMARY;
	n->location = @1;
	n->keys = NIL;
	n->including = NIL;
	n->options = NIL;
	n->indexname = $3;
	n->indexspace = NULL;
	processCASbits($4, @4, "PRIMARY KEY",
				   &n->deferrable, &n->initdeferred, NULL,
				   NULL, NULL, yyscanner);
	$$ = (Node *) n;
}
```

### 26. `ConstraintElem`, alternative 6, line 4379

Checks: `processCASbits`

```
ConstraintElem: EXCLUDE access_method_clause '(' ExclusionConstraintList ')' opt_c_include opt_definition OptConsTableSpace OptWhereClause ConstraintAttributeSpec
```

```c
{
	Constraint *n = makeNode(Constraint);

	n->contype = CONSTR_EXCLUSION;
	n->location = @1;
	n->access_method = $2;
	n->exclusions = $4;
	n->including = $6;
	n->options = $7;
	n->indexname = NULL;
	n->indexspace = $8;
	n->where_clause = $9;
	processCASbits($10, @10, "EXCLUDE",
				   &n->deferrable, &n->initdeferred, NULL,
				   NULL, NULL, yyscanner);
	$$ = (Node *) n;
}
```

### 27. `ConstraintElem`, alternative 7, line 4399

Checks: `processCASbits`

```
ConstraintElem: FOREIGN KEY '(' columnList optionalPeriodName ')' REFERENCES qualified_name opt_column_and_period_list key_match key_actions ConstraintAttributeSpec
```

```c
{
	Constraint *n = makeNode(Constraint);

	n->contype = CONSTR_FOREIGN;
	n->location = @1;
	n->pktable = $8;
	n->fk_attrs = $4;
	if ($5)
	{
		n->fk_attrs = lappend(n->fk_attrs, $5);
		n->fk_with_period = true;
	}
	n->pk_attrs = linitial($9);
	if (lsecond($9))
	{
		n->pk_attrs = lappend(n->pk_attrs, lsecond($9));
		n->pk_with_period = true;
	}
	n->fk_matchtype = $10;
	n->fk_upd_action = ($11)->updateAction->action;
	n->fk_del_action = ($11)->deleteAction->action;
	n->fk_del_set_cols = ($11)->deleteAction->cols;
	processCASbits($12, @12, "FOREIGN KEY",
				   &n->deferrable, &n->initdeferred,
				   &n->is_enforced, &n->skip_validation, NULL,
				   yyscanner);
	n->initially_valid = !n->skip_validation;
	$$ = (Node *) n;
}
```

### 28. `DomainConstraintElem`, alternative 0, line 4456

Checks: `processCASbits`

```
DomainConstraintElem: CHECK '(' a_expr ')' ConstraintAttributeSpec
```

```c
{
	Constraint *n = makeNode(Constraint);

	n->contype = CONSTR_CHECK;
	n->location = @1;
	n->raw_expr = $3;
	n->cooked_expr = NULL;
	processCASbits($5, @5, "CHECK",
				   NULL, NULL, NULL, &n->skip_validation,
				   &n->is_no_inherit, yyscanner);
	n->is_enforced = true;
	n->initially_valid = !n->skip_validation;
	$$ = (Node *) n;
}
```

### 29. `DomainConstraintElem`, alternative 1, line 4471

Checks: `processCASbits`

```
DomainConstraintElem: NOT NULL_P ConstraintAttributeSpec
```

```c
{
	Constraint *n = makeNode(Constraint);

	n->contype = CONSTR_NOTNULL;
	n->location = @1;
	n->keys = list_make1(makeString("value"));
	/* no NOT VALID, NO INHERIT support */
	processCASbits($3, @3, "NOT NULL",
				   NULL, NULL, NULL,
				   NULL, NULL, yyscanner);
	n->initially_valid = true;
	$$ = (Node *) n;
}
```

### 30. `key_match`, alternative 1, line 4530

Checks: `ereport`

```
key_match: MATCH PARTIAL
```

```c
{
	ereport(ERROR,
			(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
			 errmsg("MATCH PARTIAL not yet implemented"),
			 parser_errposition(@1)));
	$$ = FKCONSTR_MATCH_PARTIAL;
}
```

### 31. `key_update`, alternative 0, line 4621

Checks: `ereport`

```
key_update: ON UPDATE key_action
```

```c
{
	if (($3)->cols)
		ereport(ERROR,
				(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
				 errmsg("a column list with %s is only supported for ON DELETE actions",
						($3)->action == FKCONSTR_ACTION_SETNULL ? "SET NULL" : "SET DEFAULT"),
				 parser_errposition(@1)));
	$$ = $3;
}
```

### 32. `PartitionSpec`, alternative 0, line 4691

Checks: `parsePartitionStrategy`

```
PartitionSpec: PARTITION BY ColId '(' part_params ')'
```

```c
{
	PartitionSpec *n = makeNode(PartitionSpec);

	n->strategy = parsePartitionStrategy($3, @3, yyscanner);
	n->partParams = $5;
	n->location = @1;

	$$ = n;
}
```

### 33. `create_extension_opt_item`, alternative 2, line 5341

Checks: `ereport`

```
create_extension_opt_item: FROM NonReservedWord_or_Sconst
```

```c
{
	ereport(ERROR,
			(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
			 errmsg("CREATE EXTENSION ... FROM is no longer supported"),
			 parser_errposition(@1)));
}
```

### 34. `RowSecurityDefaultPermissive`, alternative 0, line 6036

Checks: `ereport`, `strcmp`

```
RowSecurityDefaultPermissive: AS IDENT
```

```c
{
	if (strcmp($2, "permissive") == 0)
		$$ = true;
	else if (strcmp($2, "restrictive") == 0)
		$$ = false;
	else
		ereport(ERROR,
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("unrecognized row security option \"%s\"", $2),
				 errhint("Only PERMISSIVE or RESTRICTIVE policies are supported currently."),
				 parser_errposition(@2)));

}
```

### 35. `CreateTrigStmt`, alternative 1, line 6120

Checks: `ereport`, `processCASbits`

```
CreateTrigStmt: CREATE opt_or_replace CONSTRAINT TRIGGER name AFTER TriggerEvents ON qualified_name OptConstrFromTable ConstraintAttributeSpec FOR EACH ROW TriggerWhen EXECUTE FUNCTION_or_PROCEDURE func_name '(' TriggerFuncArgs ')'
```

```c
{
	CreateTrigStmt *n = makeNode(CreateTrigStmt);
	bool		dummy;

	if (($11 & CAS_NOT_VALID) != 0)
		ereport(ERROR,
				errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
				errmsg("constraint triggers cannot be marked %s",
					   "NOT VALID"),
				parser_errposition(@11));
	if (($11 & CAS_NO_INHERIT) != 0)
		ereport(ERROR,
				errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
				errmsg("constraint triggers cannot be marked %s",
					   "NO INHERIT"),
				parser_errposition(@11));
	if (($11 & CAS_NOT_ENFORCED) != 0)
		ereport(ERROR,
				errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
				errmsg("constraint triggers cannot be marked %s",
					   "NOT ENFORCED"),
				parser_errposition(@11));

	n->replace = $2;
	if (n->replace) /* not supported, see CreateTrigger */
		ereport(ERROR,
				(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
				 errmsg("CREATE OR REPLACE CONSTRAINT TRIGGER is not supported"),
				 parser_errposition(@1)));
	n->isconstraint = true;
	n->trigname = $5;
	n->relation = $9;
	n->funcname = $18;
	n->args = $20;
	n->row = true;
	n->timing = TRIGGER_TYPE_AFTER;
	n->events = intVal(linitial($7));
	n->columns = (List *) lsecond($7);
	n->whenClause = $15;
	n->transitionRels = NIL;
	processCASbits($11, @11, "TRIGGER",
				   &n->deferrable, &n->initdeferred, &dummy,
				   NULL, NULL, yyscanner);
	n->constrrel = $10;
	$$ = (Node *) n;
}
```

### 36. `TriggerEvents`, alternative 1, line 6181

Checks: `parser_yyerror`

```
TriggerEvents: TriggerEvents OR TriggerOneEvent
```

```c
{
	int			events1 = intVal(linitial($1));
	int			events2 = intVal(linitial($3));
	List	   *columns1 = (List *) lsecond($1);
	List	   *columns2 = (List *) lsecond($3);

	if (events1 & events2)
		parser_yyerror("duplicate trigger events specified");
	/*
	 * concat'ing the columns lists loses information about
	 * which columns went with which event, but so long as
	 * only UPDATE carries columns and we disallow multiple
	 * UPDATE items, it doesn't matter.  Command execution
	 * should just ignore the columns for non-UPDATE events.
	 */
	$$ = list_make2(makeInteger(events1 | events2),
					list_concat(columns1, columns2));
}
```

### 37. `ConstraintAttributeSpec`, alternative 1, line 6318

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
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("constraint declared INITIALLY DEFERRED must be DEFERRABLE"),
				 parser_errposition(@2)));
	/* generic message for other conflicts */
	if ((newspec & (CAS_NOT_DEFERRABLE | CAS_DEFERRABLE)) == (CAS_NOT_DEFERRABLE | CAS_DEFERRABLE) ||
		(newspec & (CAS_INITIALLY_IMMEDIATE | CAS_INITIALLY_DEFERRED)) == (CAS_INITIALLY_IMMEDIATE | CAS_INITIALLY_DEFERRED) ||
		(newspec & (CAS_NOT_ENFORCED | CAS_ENFORCED)) == (CAS_NOT_ENFORCED | CAS_ENFORCED))
		ereport(ERROR,
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("conflicting constraint properties"),
				 parser_errposition(@2)));
	$$ = newspec;
}
```

### 38. `CreateAssertionStmt`, alternative 0, line 6436

Checks: `ereport`

```
CreateAssertionStmt: CREATE ASSERTION any_name CHECK '(' a_expr ')' ConstraintAttributeSpec
```

```c
{
	ereport(ERROR,
			(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
			 errmsg("CREATE ASSERTION is not yet implemented"),
			 parser_errposition(@1)));

	$$ = NULL;
}
```

### 39. `DefineStmt`, alternative 5, line 6515

Checks: `makeRangeVarFromAnyName`

```
DefineStmt: CREATE TYPE_P any_name AS '(' OptTableFuncElementList ')'
```

```c
{
	CompositeTypeStmt *n = makeNode(CompositeTypeStmt);

	/* can't use qualified_name, sigh */
	n->typevar = makeRangeVarFromAnyName($3, @3, yyscanner);
	n->coldeflist = $6;
	$$ = (Node *) n;
}
```

### 40. `AlterEnumStmt`, alternative 4, line 6734

Checks: `ereport`

```
AlterEnumStmt: ALTER TYPE_P any_name DROP VALUE_P Sconst
```

```c
{
	/*
	 * The following problems must be solved before this can be
	 * implemented:
	 *
	 * - There must be no instance of the target value in
	 *   any table.
	 *
	 * - The value must not appear in any catalog metadata,
	 *   such as stored view expressions or column defaults.
	 *
	 * - The value must not appear in any non-leaf page of a
	 *   btree (and similar issues with other index types).
	 *   This is problematic because a value could persist
	 *   there long after it's gone from user-visible data.
	 *
	 * - Concurrent sessions must not be able to insert the
	 *   value while the preceding conditions are being checked.
	 *
	 * - Possibly more...
	 */
	ereport(ERROR,
			(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
			 errmsg("dropping an enum value is not implemented"),
			 parser_errposition(@4)));
}
```

### 41. `CreateFunctionStmt`, alternative 1, line 8514

Checks: `mergeTableFuncParameters`

```
CreateFunctionStmt: CREATE opt_or_replace FUNCTION func_name func_args_with_defaults RETURNS TABLE '(' table_func_column_list ')' opt_createfunc_opt_list opt_routine_body
```

```c
{
	CreateFunctionStmt *n = makeNode(CreateFunctionStmt);

	n->is_procedure = false;
	n->replace = $2;
	n->funcname = $4;
	n->parameters = mergeTableFuncParameters($5, $9, yyscanner);
	n->returnType = TableFuncTypeName($9);
	n->returnType->location = @7;
	n->options = $11;
	n->sql_body = $12;
	$$ = (Node *) n;
}
```

### 42. `function_with_argtypes`, alternative 3, line 8610

Checks: `check_func_name`

```
function_with_argtypes: ColId indirection
```

```c
{
	ObjectWithArgs *n = makeNode(ObjectWithArgs);

	n->objname = check_func_name(lcons(makeString($1), $2),
								  yyscanner);
	n->args_unspecified = true;
	$$ = n;
}
```

### 43. `aggr_arg`, alternative 0, line 8768

Checks: `ereport`

```
aggr_arg: func_arg
```

```c
{
	if (!($1->mode == FUNC_PARAM_DEFAULT ||
		  $1->mode == FUNC_PARAM_IN ||
		  $1->mode == FUNC_PARAM_VARIADIC))
		ereport(ERROR,
				(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
				 errmsg("aggregates cannot have output arguments"),
				 parser_errposition(@1)));
	$$ = $1;
}
```

### 44. `aggr_args`, alternative 3, line 8822

Checks: `makeOrderedSetArgs`

```
aggr_args: '(' aggr_args_list ORDER BY aggr_args_list ')'
```

```c
{
	/* this is the only case requiring consistency checking */
	$$ = makeOrderedSetArgs($2, $5, yyscanner);
}
```

### 45. `oper_argtypes`, alternative 0, line 9235

Checks: `ereport`

```
oper_argtypes: '(' Typename ')'
```

```c
{
   ereport(ERROR,
		   (errcode(ERRCODE_SYNTAX_ERROR),
			errmsg("missing argument"),
			errhint("Use NONE to denote the missing argument of a unary operator."),
			parser_errposition(@3)));
}
```

### 46. `RenameStmt`, alternative 54, line 10094

Checks: `makeRangeVarFromAnyName`

```
RenameStmt: ALTER TYPE_P any_name RENAME ATTRIBUTE name TO name opt_drop_behavior
```

```c
{
	RenameStmt *n = makeNode(RenameStmt);

	n->renameType = OBJECT_ATTRIBUTE;
	n->relationType = OBJECT_TYPE;
	n->relation = makeRangeVarFromAnyName($3, @3, yyscanner);
	n->subname = $6;
	n->newname = $8;
	n->behavior = $9;
	n->missing_ok = false;
	$$ = (Node *) n;
}
```

### 47. `CreatePublicationStmt`, alternative 1, line 10781

Checks: `preprocess_pub_all_objtype_list`

```
CreatePublicationStmt: CREATE PUBLICATION name FOR pub_all_obj_type_list opt_definition
```

```c
{
	CreatePublicationStmt *n = makeNode(CreatePublicationStmt);

	n->pubname = $3;
	preprocess_pub_all_objtype_list($5, &n->pubobjects,
									&n->for_all_tables,
									&n->for_all_sequences,
									yyscanner);
	n->options = $6;
	$$ = (Node *) n;
}
```

### 48. `CreatePublicationStmt`, alternative 2, line 10793

Checks: `preprocess_pubobj_list`

```
CreatePublicationStmt: CREATE PUBLICATION name FOR pub_obj_list opt_definition
```

```c
{
	CreatePublicationStmt *n = makeNode(CreatePublicationStmt);

	n->pubname = $3;
	n->options = $6;
	n->pubobjects = (List *) $5;
	preprocess_pubobj_list(n->pubobjects, yyscanner);
	$$ = (Node *) n;
}
```

### 49. `PublicationObjSpec`, alternative 4, line 10868

Checks: `makeRangeVarFromQualifiedName`

```
PublicationObjSpec: ColId indirection opt_column_list OptWhereClause
```

```c
{
	$$ = makeNode(PublicationObjSpec);
	$$->pubobjtype = PUBLICATIONOBJ_CONTINUATION;
	$$->pubtable = makeNode(PublicationTable);
	$$->pubtable->relation = makeRangeVarFromQualifiedName($1, $2, @1, yyscanner);
	$$->pubtable->columns = $3;
	$$->pubtable->whereClause = $4;
	$$->location = @1;
}
```

### 50. `AlterPublicationStmt`, alternative 1, line 10981

Checks: `preprocess_pubobj_list`

```
AlterPublicationStmt: ALTER PUBLICATION name ADD_P pub_obj_list
```

```c
{
	AlterPublicationStmt *n = makeNode(AlterPublicationStmt);

	n->pubname = $3;
	n->pubobjects = $5;
	preprocess_pubobj_list(n->pubobjects, yyscanner);
	n->action = AP_AddObjects;
	n->for_all_tables = false;
	$$ = (Node *) n;
}
```

### 51. `AlterPublicationStmt`, alternative 2, line 10992

Checks: `preprocess_pubobj_list`

```
AlterPublicationStmt: ALTER PUBLICATION name SET pub_obj_list
```

```c
{
	AlterPublicationStmt *n = makeNode(AlterPublicationStmt);

	n->pubname = $3;
	n->pubobjects = $5;
	preprocess_pubobj_list(n->pubobjects, yyscanner);
	n->action = AP_SetObjects;
	n->for_all_tables = false;
	$$ = (Node *) n;
}
```

### 52. `AlterPublicationStmt`, alternative 3, line 11003

Checks: `preprocess_pub_all_objtype_list`

```
AlterPublicationStmt: ALTER PUBLICATION name SET pub_all_obj_type_list
```

```c
{
	AlterPublicationStmt *n = makeNode(AlterPublicationStmt);

	n->pubname = $3;
	n->action = AP_SetObjects;
	preprocess_pub_all_objtype_list($5, &n->pubobjects,
									&n->for_all_tables,
									&n->for_all_sequences,
									yyscanner);
	$$ = (Node *) n;
}
```

### 53. `AlterPublicationStmt`, alternative 4, line 11015

Checks: `preprocess_pubobj_list`

```
AlterPublicationStmt: ALTER PUBLICATION name DROP pub_obj_list
```

```c
{
	AlterPublicationStmt *n = makeNode(AlterPublicationStmt);

	n->pubname = $3;
	n->pubobjects = $5;
	preprocess_pubobj_list(n->pubobjects, yyscanner);
	n->action = AP_DropObjects;
	n->for_all_tables = false;
	$$ = (Node *) n;
}
```

### 54. `ViewStmt`, alternative 2, line 11554

Checks: `ereport`, `makeRecursiveViewSelect`

```
ViewStmt: CREATE OptTemp RECURSIVE VIEW qualified_name '(' columnList ')' opt_reloptions AS SelectStmt opt_check_option
```

```c
{
	ViewStmt   *n = makeNode(ViewStmt);

	n->view = $5;
	n->view->relpersistence = $2;
	n->aliases = $7;
	n->query = makeRecursiveViewSelect(n->view->relname, n->aliases, $11);
	n->replace = false;
	n->options = $9;
	n->withCheckOption = $12;
	if (n->withCheckOption != NO_CHECK_OPTION)
		ereport(ERROR,
				(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
				 errmsg("WITH CHECK OPTION not supported on recursive views"),
				 parser_errposition(@12)));
	$$ = (Node *) n;
}
```

### 55. `ViewStmt`, alternative 3, line 11573

Checks: `ereport`, `makeRecursiveViewSelect`

```
ViewStmt: CREATE OR REPLACE OptTemp RECURSIVE VIEW qualified_name '(' columnList ')' opt_reloptions AS SelectStmt opt_check_option
```

```c
{
	ViewStmt   *n = makeNode(ViewStmt);

	n->view = $7;
	n->view->relpersistence = $4;
	n->aliases = $9;
	n->query = makeRecursiveViewSelect(n->view->relname, n->aliases, $13);
	n->replace = true;
	n->options = $11;
	n->withCheckOption = $14;
	if (n->withCheckOption != NO_CHECK_OPTION)
		ereport(ERROR,
				(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
				 errmsg("WITH CHECK OPTION not supported on recursive views"),
				 parser_errposition(@14)));
	$$ = (Node *) n;
}
```

### 56. `CreateDomainStmt`, alternative 0, line 11858

Checks: `SplitColQualList`

```
CreateDomainStmt: CREATE DOMAIN_P any_name opt_as Typename ColQualList
```

```c
{
	CreateDomainStmt *n = makeNode(CreateDomainStmt);

	n->domainname = $3;
	n->typeName = $5;
	SplitColQualList($6, &n->constraints, &n->collClause,
					 yyscanner);
	$$ = (Node *) n;
}
```

### 57. `insert_column_item`, alternative 0, line 12569

Checks: `check_indirection`

```
insert_column_item: ColId opt_indirection
```

```c
{
	$$ = makeNode(ResTarget);
	$$->name = $1;
	$$->indirection = check_indirection($2, yyscanner);
	$$->val = NULL;
	$$->location = @1;
}
```

### 58. `set_target`, alternative 0, line 12815

Checks: `check_indirection`

```
set_target: ColId opt_indirection
```

```c
{
	$$ = makeNode(ResTarget);
	$$->name = $1;
	$$->indirection = check_indirection($2, yyscanner);
	$$->val = NULL;	/* upper production sets this */
	$$->location = @1;
}
```

### 59. `select_no_parens`, alternative 1, line 13110

Checks: `insertSelectOptions`

```
select_no_parens: select_clause sort_clause
```

```c
{
	insertSelectOptions((SelectStmt *) $1, $2, NIL,
						NULL, NULL,
						yyscanner);
	$$ = $1;
}
```

### 60. `select_no_parens`, alternative 2, line 13117

Checks: `insertSelectOptions`

```
select_no_parens: select_clause opt_sort_clause for_locking_clause opt_select_limit
```

```c
{
	insertSelectOptions((SelectStmt *) $1, $2, $3,
						$4,
						NULL,
						yyscanner);
	$$ = $1;
}
```

### 61. `select_no_parens`, alternative 3, line 13125

Checks: `insertSelectOptions`

```
select_no_parens: select_clause opt_sort_clause select_limit opt_for_locking_clause
```

```c
{
	insertSelectOptions((SelectStmt *) $1, $2, $4,
						$3,
						NULL,
						yyscanner);
	$$ = $1;
}
```

### 62. `select_no_parens`, alternative 4, line 13133

Checks: `insertSelectOptions`

```
select_no_parens: with_clause select_clause
```

```c
{
	insertSelectOptions((SelectStmt *) $2, NULL, NIL,
						NULL,
						$1,
						yyscanner);
	$$ = $2;
}
```

### 63. `select_no_parens`, alternative 5, line 13141

Checks: `insertSelectOptions`

```
select_no_parens: with_clause select_clause sort_clause
```

```c
{
	insertSelectOptions((SelectStmt *) $2, $3, NIL,
						NULL,
						$1,
						yyscanner);
	$$ = $2;
}
```

### 64. `select_no_parens`, alternative 6, line 13149

Checks: `insertSelectOptions`

```
select_no_parens: with_clause select_clause opt_sort_clause for_locking_clause opt_select_limit
```

```c
{
	insertSelectOptions((SelectStmt *) $2, $3, $4,
						$5,
						$1,
						yyscanner);
	$$ = $2;
}
```

### 65. `select_no_parens`, alternative 7, line 13157

Checks: `insertSelectOptions`

```
select_no_parens: with_clause select_clause opt_sort_clause select_limit opt_for_locking_clause
```

```c
{
	insertSelectOptions((SelectStmt *) $2, $3, $5,
						$4,
						$1,
						yyscanner);
	$$ = $2;
}
```

### 66. `OptTempTableName`, alternative 4, line 13430

Checks: `ereport`

```
OptTempTableName: GLOBAL TEMPORARY opt_table qualified_name
```

```c
{
	ereport(WARNING,
			(errmsg("GLOBAL is deprecated in temporary table creation"),
			 parser_errposition(@1)));
	$$ = $4;
	$$->relpersistence = RELPERSISTENCE_TEMP;
}
```

### 67. `OptTempTableName`, alternative 5, line 13438

Checks: `ereport`

```
OptTempTableName: GLOBAL TEMP opt_table qualified_name
```

```c
{
	ereport(WARNING,
			(errmsg("GLOBAL is deprecated in temporary table creation"),
			 parser_errposition(@1)));
	$$ = $4;
	$$->relpersistence = RELPERSISTENCE_TEMP;
}
```

### 68. `limit_clause`, alternative 1, line 13575

Checks: `ereport`

```
limit_clause: LIMIT select_limit_value ',' select_offset_value
```

```c
{
	/* Disabled because it was too confusing, bjm 2002-02-18 */
	ereport(ERROR,
			(errcode(ERRCODE_SYNTAX_ERROR),
			 errmsg("LIMIT #,# syntax is not supported"),
			 errhint("Use separate LIMIT and OFFSET clauses."),
			 parser_errposition(@1)));
}
```

### 69. `xmltable_column_el`, alternative 1, line 14450

Checks: `ereport`, `strcmp`

```
xmltable_column_el: ColId Typename xmltable_column_option_list
```

```c
{
	RangeTableFuncCol *fc = makeNode(RangeTableFuncCol);
	ListCell   *option;
	bool		nullability_seen = false;

	fc->colname = $1;
	fc->typeName = $2;
	fc->for_ordinality = false;
	fc->is_not_null = false;
	fc->colexpr = NULL;
	fc->coldefexpr = NULL;
	fc->location = @1;

	foreach(option, $3)
	{
		DefElem   *defel = (DefElem *) lfirst(option);

		if (strcmp(defel->defname, "default") == 0)
		{
			if (fc->coldefexpr != NULL)
				ereport(ERROR,
						(errcode(ERRCODE_SYNTAX_ERROR),
						 errmsg("only one DEFAULT value is allowed"),
						 parser_errposition(defel->location)));
			fc->coldefexpr = defel->arg;
		}
		else if (strcmp(defel->defname, "path") == 0)
		{
			if (fc->colexpr != NULL)
				ereport(ERROR,
						(errcode(ERRCODE_SYNTAX_ERROR),
						 errmsg("only one PATH value per column is allowed"),
						 parser_errposition(defel->location)));
			fc->colexpr = defel->arg;
		}
		else if (strcmp(defel->defname, "__pg__is_not_null") == 0)
		{
			if (nullability_seen)
				ereport(ERROR,
						(errcode(ERRCODE_SYNTAX_ERROR),
						 errmsg("conflicting or redundant NULL / NOT NULL declarations for column \"%s\"", fc->colname),
						 parser_errposition(defel->location)));
			fc->is_not_null = boolVal(defel->arg);
			nullability_seen = true;
		}
		else
		{
			ereport(ERROR,
					(errcode(ERRCODE_SYNTAX_ERROR),
					 errmsg("unrecognized column option \"%s\"",
							defel->defname),
					 parser_errposition(defel->location)));
		}
	}
	$$ = (Node *) fc;
}
```

### 70. `xmltable_column_option_el`, alternative 0, line 14528

Checks: `ereport`, `strcmp`

```
xmltable_column_option_el: IDENT b_expr
```

```c
{
	if (strcmp($1, "__pg__is_not_null") == 0)
		ereport(ERROR,
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("option name \"%s\" cannot be used in XMLTABLE", $1),
				 parser_errposition(@1)));
	$$ = makeDefElem($1, $2, @1);
}
```

### 71. `json_table`, alternative 0, line 14574

Checks: `ereport`

```
json_table: JSON_TABLE '(' json_value_expr ',' a_expr json_table_path_name_opt json_passing_clause_opt COLUMNS '(' json_table_column_definition_list ')' json_on_error_clause_opt ')'
```

```c
{
	JsonTable *n = makeNode(JsonTable);
	char	  *pathstring;

	n->context_item = (JsonValueExpr *) $3;
	if (!IsA($5, A_Const) ||
		castNode(A_Const, $5)->val.node.type != T_String)
		ereport(ERROR,
				errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
				errmsg("only string constants are supported in JSON_TABLE path specification"),
				parser_errposition(@5));
	pathstring = castNode(A_Const, $5)->val.sval.sval;
	n->pathspec = makeJsonTablePathSpec(pathstring, $6, @5, @6);
	n->passing = $7;
	n->columns = $10;
	n->on_error = (JsonBehavior *) $12;
	n->location = @1;
	$$ = (Node *) n;
}
```

### 72. `opt_float`, alternative 0, line 14902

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
				(errcode(ERRCODE_INVALID_PARAMETER_VALUE),
				 errmsg("precision for type float must be at least 1 bit"),
				 parser_errposition(@2)));
	else if ($2 <= 24)
		$$ = SystemTypeName("float4");
	else if ($2 <= 53)
		$$ = SystemTypeName("float8");
	else
		ereport(ERROR,
				(errcode(ERRCODE_INVALID_PARAMETER_VALUE),
				 errmsg("precision for type float must be less than 54 bits"),
				 parser_errposition(@2)));
}
```

### 73. `CharacterWithoutLength`, alternative 0, line 15025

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

### 74. `a_expr`, alternative 41, line 15432

Checks: `ereport`

```
a_expr: row OVERLAPS row
```

```c
{
	if (list_length($1) != 2)
		ereport(ERROR,
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("wrong number of parameters on left side of OVERLAPS expression"),
				 parser_errposition(@1)));
	if (list_length($3) != 2)
		ereport(ERROR,
				(errcode(ERRCODE_SYNTAX_ERROR),
				 errmsg("wrong number of parameters on right side of OVERLAPS expression"),
				 parser_errposition(@3)));
	$$ = (Node *) makeFuncCall(SystemFuncName("overlaps"),
							   list_concat($1, $3),
							   COERCE_SQL_SYNTAX,
							   @2);
}
```

### 75. `a_expr`, alternative 60, line 15607

Checks: `ereport`

```
a_expr: UNIQUE opt_unique_null_treatment select_with_parens
```

```c
{
	/* Not sure how to get rid of the parentheses
	 * but there are lots of shift/reduce errors without them.
	 *
	 * Should be able to implement this by plopping the entire
	 * select into a node, then transforming the target expressions
	 * from whatever they are into count(*), and testing the
	 * entire result equal to one.
	 * But, will probably implement a separate node in the executor.
	 */
	ereport(ERROR,
			(errcode(ERRCODE_FEATURE_NOT_SUPPORTED),
			 errmsg("UNIQUE predicate is not yet implemented"),
			 parser_errposition(@1)));
}
```

### 76. `c_expr`, alternative 2, line 15793

Checks: `check_indirection`

```
c_expr: PARAM opt_indirection
```

```c
{
	ParamRef   *p = makeNode(ParamRef);

	p->number = $1;
	p->location = @1;
	if ($2)
	{
		A_Indirection *n = makeNode(A_Indirection);

		n->arg = (Node *) p;
		n->indirection = check_indirection($2, yyscanner);
		$$ = (Node *) n;
	}
	else
		$$ = (Node *) p;
}
```

### 77. `c_expr`, alternative 3, line 15810

Checks: `check_indirection`

```
c_expr: '(' a_expr ')' opt_indirection
```

```c
{
	if ($4)
	{
		A_Indirection *n = makeNode(A_Indirection);

		n->arg = $2;
		n->indirection = check_indirection($4, yyscanner);
		$$ = (Node *) n;
	}
	else
		$$ = $2;
}
```

### 78. `c_expr`, alternative 7, line 15839

Checks: `check_indirection`

```
c_expr: select_with_parens indirection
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
	SubLink	   *n = makeNode(SubLink);
	A_Indirection *a = makeNode(A_Indirection);

	n->subLinkType = EXPR_SUBLINK;
	n->subLinkId = 0;
	n->testexpr = NULL;
	n->operName = NIL;
	n->subselect = $1;
	n->location = @1;
	a->arg = (Node *) n;
	a->indirection = check_indirection($2, yyscanner);
	$$ = (Node *) a;
}
```

### 79. `func_expr`, alternative 0, line 16017

Checks: `ereport`

```
func_expr: func_application within_group_clause filter_clause null_treatment over_clause
```

```c
{
	FuncCall   *n = (FuncCall *) $1;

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
					(errcode(ERRCODE_SYNTAX_ERROR),
					 errmsg("cannot use multiple ORDER BY clauses with WITHIN GROUP"),
					 parser_errposition(@2)));
		if (n->agg_distinct)
			ereport(ERROR,
					(errcode(ERRCODE_SYNTAX_ERROR),
					 errmsg("cannot use DISTINCT with WITHIN GROUP"),
					 parser_errposition(@2)));
		if (n->func_variadic)
			ereport(ERROR,
					(errcode(ERRCODE_SYNTAX_ERROR),
					 errmsg("cannot use VARIADIC with WITHIN GROUP"),
					 parser_errposition(@2)));
		n->agg_order = $2;
		n->agg_within_group = true;
	}
	n->agg_filter = $3;
	n->ignore_nulls = $4;
	n->over = $5;
	$$ = (Node *) n;
}
```

### 80. `frame_extent`, alternative 0, line 16791

Checks: `ereport`

```
frame_extent: frame_bound
```

```c
{
	WindowDef  *n = $1;

	/* reject invalid cases */
	if (n->frameOptions & FRAMEOPTION_START_UNBOUNDED_FOLLOWING)
		ereport(ERROR,
				(errcode(ERRCODE_WINDOWING_ERROR),
				 errmsg("frame start cannot be UNBOUNDED FOLLOWING"),
				 parser_errposition(@1)));
	if (n->frameOptions & FRAMEOPTION_START_OFFSET_FOLLOWING)
		ereport(ERROR,
				(errcode(ERRCODE_WINDOWING_ERROR),
				 errmsg("frame starting from following row cannot end with current row"),
				 parser_errposition(@1)));
	n->frameOptions |= FRAMEOPTION_END_CURRENT_ROW;
	$$ = n;
}
```

### 81. `frame_extent`, alternative 1, line 16809

Checks: `ereport`

```
frame_extent: BETWEEN frame_bound AND frame_bound
```

```c
{
	WindowDef  *n1 = $2;
	WindowDef  *n2 = $4;

	/* form merged options */
	int		frameOptions = n1->frameOptions;
	/* shift converts START_ options to END_ options */
	frameOptions |= n2->frameOptions << 1;
	frameOptions |= FRAMEOPTION_BETWEEN;
	/* reject invalid cases */
	if (frameOptions & FRAMEOPTION_START_UNBOUNDED_FOLLOWING)
		ereport(ERROR,
				(errcode(ERRCODE_WINDOWING_ERROR),
				 errmsg("frame start cannot be UNBOUNDED FOLLOWING"),
				 parser_errposition(@2)));
	if (frameOptions & FRAMEOPTION_END_UNBOUNDED_PRECEDING)
		ereport(ERROR,
				(errcode(ERRCODE_WINDOWING_ERROR),
				 errmsg("frame end cannot be UNBOUNDED PRECEDING"),
				 parser_errposition(@4)));
	if ((frameOptions & FRAMEOPTION_START_CURRENT_ROW) &&
		(frameOptions & FRAMEOPTION_END_OFFSET_PRECEDING))
		ereport(ERROR,
				(errcode(ERRCODE_WINDOWING_ERROR),
				 errmsg("frame starting from current row cannot have preceding rows"),
				 parser_errposition(@4)));
	if ((frameOptions & FRAMEOPTION_START_OFFSET_FOLLOWING) &&
		(frameOptions & (FRAMEOPTION_END_OFFSET_PRECEDING |
						 FRAMEOPTION_END_CURRENT_ROW)))
		ereport(ERROR,
				(errcode(ERRCODE_WINDOWING_ERROR),
				 errmsg("frame starting from following row cannot have preceding rows"),
				 parser_errposition(@4)));
	n1->frameOptions = frameOptions;
	n1->endOffset = n2->startOffset;
	$$ = n1;
}
```

### 82. `columnref`, alternative 0, line 17226

Checks: `makeColumnRef`

```
columnref: ColId
```

```c
{
	$$ = makeColumnRef($1, NIL, @1, yyscanner);
}
```

### 83. `columnref`, alternative 1, line 17230

Checks: `makeColumnRef`

```
columnref: ColId indirection
```

```c
{
	$$ = makeColumnRef($1, $2, @1, yyscanner);
}
```

### 84. `json_format_clause`, alternative 0, line 17366

Checks: `ereport`, `pg_strcasecmp`

```
json_format_clause: FORMAT_LA JSON ENCODING name
```

```c
{
	int		encoding;

	if (!pg_strcasecmp($4, "utf8"))
		encoding = JS_ENC_UTF8;
	else if (!pg_strcasecmp($4, "utf16"))
		encoding = JS_ENC_UTF16;
	else if (!pg_strcasecmp($4, "utf32"))
		encoding = JS_ENC_UTF32;
	else
		ereport(ERROR,
				(errcode(ERRCODE_INVALID_PARAMETER_VALUE),
				 errmsg("unrecognized JSON encoding: %s", $4),
				 parser_errposition(@4)));

	$$ = (Node *) makeJsonFormat(JS_FORMAT_JSON, encoding, @1);
}
```

### 85. `qualified_name`, alternative 1, line 17612

Checks: `makeRangeVarFromQualifiedName`

```
qualified_name: ColId indirection
```

```c
{
	$$ = makeRangeVarFromQualifiedName($1, $2, @1, yyscanner);
}
```

### 86. `func_name`, alternative 1, line 17641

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

### 87. `AexprConst`, alternative 6, line 17685

Checks: `ereport`

```
AexprConst: func_name '(' func_arg_list opt_sort_clause ')' Sconst
```

```c
{
	/* generic syntax with a type modifier */
	TypeName   *t = makeTypeNameFromNameList($1);
	ListCell   *lc;

	/*
	 * We must use func_arg_list and opt_sort_clause in the
	 * production to avoid reduce/reduce conflicts, but we
	 * don't actually wish to allow NamedArgExpr in this
	 * context, nor ORDER BY.
	 */
	foreach(lc, $3)
	{
		NamedArgExpr *arg = (NamedArgExpr *) lfirst(lc);

		if (IsA(arg, NamedArgExpr))
			ereport(ERROR,
					(errcode(ERRCODE_SYNTAX_ERROR),
					 errmsg("type modifier cannot have parameter name"),
					 parser_errposition(arg->location)));
	}
	if ($4 != NIL)
			ereport(ERROR,
					(errcode(ERRCODE_SYNTAX_ERROR),
					 errmsg("type modifier cannot have ORDER BY"),
					 parser_errposition(@4)));

	t->typmods = $3;
	t->location = @1;
	$$ = makeStringConstCast($6, @6, t);
}
```

### 88. `RoleId`, alternative 0, line 17759

Checks: `ereport`

```
RoleId: RoleSpec
```

```c
{
	RoleSpec   *spc = (RoleSpec *) $1;

	switch (spc->roletype)
	{
		case ROLESPEC_CSTRING:
			$$ = spc->rolename;
			break;
		case ROLESPEC_PUBLIC:
			ereport(ERROR,
					(errcode(ERRCODE_RESERVED_NAME),
					 errmsg("role name \"%s\" is reserved",
							"public"),
					 parser_errposition(@1)));
			break;
		case ROLESPEC_SESSION_USER:
			ereport(ERROR,
					(errcode(ERRCODE_RESERVED_NAME),
					 errmsg("%s cannot be used as a role name here",
							"SESSION_USER"),
					 parser_errposition(@1)));
			break;
		case ROLESPEC_CURRENT_USER:
			ereport(ERROR,
					(errcode(ERRCODE_RESERVED_NAME),
					 errmsg("%s cannot be used as a role name here",
							"CURRENT_USER"),
					 parser_errposition(@1)));
			break;
		case ROLESPEC_CURRENT_ROLE:
			ereport(ERROR,
					(errcode(ERRCODE_RESERVED_NAME),
					 errmsg("%s cannot be used as a role name here",
							"CURRENT_ROLE"),
					 parser_errposition(@1)));
			break;
	}
}
```

### 89. `RoleSpec`, alternative 0, line 17800

Checks: `ereport`, `strcmp`

```
RoleSpec: NonReservedWord
```

```c
{
	/*
	 * "public" and "none" are not keywords, but they must
	 * be treated specially here.
	 */
	RoleSpec   *n;

	if (strcmp($1, "public") == 0)
	{
		n = (RoleSpec *) makeRoleSpec(ROLESPEC_PUBLIC, @1);
		n->roletype = ROLESPEC_PUBLIC;
	}
	else if (strcmp($1, "none") == 0)
	{
		ereport(ERROR,
				(errcode(ERRCODE_RESERVED_NAME),
				 errmsg("role name \"%s\" is reserved",
						"none"),
				 parser_errposition(@1)));
	}
	else
	{
		n = makeRoleSpec(ROLESPEC_CSTRING, @1);
		n->rolename = pstrdup($1);
	}
	$$ = n;
}
```

### 90. `PLpgSQL_Expr`, alternative 0, line 17858

Checks: `ereport`

```
PLpgSQL_Expr: opt_distinct_clause opt_target_list from_clause where_clause group_clause having_clause window_clause opt_sort_clause opt_select_limit opt_for_locking_clause
```

```c
{
	SelectStmt *n = makeNode(SelectStmt);

	n->distinctClause = $1;
	n->targetList = $2;
	n->fromClause = $3;
	n->whereClause = $4;
	n->groupClause = ($5)->list;
	n->groupDistinct = ($5)->distinct;
	n->havingClause = $6;
	n->windowClause = $7;
	n->sortClause = $8;
	if ($9)
	{
		n->limitOffset = $9->limitOffset;
		n->limitCount = $9->limitCount;
		if (!n->sortClause &&
			$9->limitOption == LIMIT_OPTION_WITH_TIES)
			ereport(ERROR,
					(errcode(ERRCODE_SYNTAX_ERROR),
					 errmsg("WITH TIES cannot be specified without ORDER BY clause"),
					 parser_errposition($9->optionLoc)));
		n->limitOption = $9->limitOption;
	}
	n->lockingClause = $10;
	$$ = (Node *) n;
}
```

### 91. `PLAssignStmt`, alternative 0, line 17895

Checks: `check_indirection`

```
PLAssignStmt: plassign_target opt_indirection plassign_equals PLpgSQL_Expr
```

```c
{
	PLAssignStmt *n = makeNode(PLAssignStmt);

	n->name = $1;
	n->indirection = check_indirection($2, yyscanner);
	/* nnames will be filled by calling production */
	n->val = (SelectStmt *) $4;
	n->location = @1;
	$$ = (Node *) n;
}
```
