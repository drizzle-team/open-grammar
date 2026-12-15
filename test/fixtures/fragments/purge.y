/* Adds the statement PURGE TABLE name, with the new unreserved keyword PURGE. */
%keyword purge PURGE unreserved bare-label
%%
stmt: PurgeStmt ;
PurgeStmt: PURGE TABLE qualified_name { $$ = NULL; } ;
