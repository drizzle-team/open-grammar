# The sources of the MySQL rules

The MySQL server is GPL-2.0, and this library is Apache-2.0. The MySQL rules in `dialects/mysql/grammar/mysql/` and the hand-written parts in `dialects/mysql/src/` are written in the rule format of this repository. Their structure follows the Postgres rules of `dialects/postgres/grammar/postgres.ts`: one expression rule with precedence levels, and the query layer of `select_no_parens`, `select_clause` and `simple_select`.

## Pages of the manual

The rules were checked against these pages of the MySQL reference manual:

- Comments: https://dev.mysql.com/doc/refman/8.4/en/comments.html
- Function Name Parsing and Resolution: https://dev.mysql.com/doc/refman/8.4/en/function-resolution.html
- Expressions: https://dev.mysql.com/doc/refman/9.7/en/expressions.html
- Operator Precedence: https://dev.mysql.com/doc/refman/9.7/en/operator-precedence.html
- Server SQL Modes: https://dev.mysql.com/doc/refman/9.7/en/sql-mode.html
- Date and Time Literals: https://dev.mysql.com/doc/refman/9.7/en/date-and-time-literals.html
- Cast Functions and Operators: https://dev.mysql.com/doc/refman/9.7/en/cast-functions.html
- JSON Table Functions: https://dev.mysql.com/doc/refman/9.7/en/json-table-functions.html
- Window Function Frame Specification: https://dev.mysql.com/doc/refman/9.7/en/window-functions-frames.html
- Optimizer Hints: https://dev.mysql.com/doc/refman/9.7/en/optimizer-hints.html
- SELECT Statement: https://dev.mysql.com/doc/refman/9.7/en/select.html
- JOIN Clause: https://dev.mysql.com/doc/refman/9.7/en/join.html
- Parenthesized Query Expressions: https://dev.mysql.com/doc/refman/9.7/en/parenthesized-query-expressions.html
- WITH (Common Table Expressions): https://dev.mysql.com/doc/refman/9.7/en/with.html
- VALUES Statement: https://dev.mysql.com/doc/refman/9.7/en/values.html
- INSERT Statement: https://dev.mysql.com/doc/refman/9.7/en/insert.html
- REPLACE Statement: https://dev.mysql.com/doc/refman/9.7/en/replace.html
- UPDATE Statement: https://dev.mysql.com/doc/refman/9.7/en/update.html
- DELETE Statement: https://dev.mysql.com/doc/refman/9.7/en/delete.html
- mysql Client Commands, for DELIMITER: https://dev.mysql.com/doc/refman/9.7/en/mysql-commands.html

The rules of data definition were written from these pages:

- Data Definition Statements, for the list of statements: https://dev.mysql.com/doc/refman/9.7/en/sql-data-definition-statements.html
- CREATE TABLE Statement: https://dev.mysql.com/doc/refman/9.7/en/create-table.html
- CREATE TABLE ... LIKE Statement: https://dev.mysql.com/doc/refman/9.7/en/create-table-like.html
- CREATE TABLE ... SELECT Statement: https://dev.mysql.com/doc/refman/9.7/en/create-table-select.html
- FOREIGN KEY Constraints: https://dev.mysql.com/doc/refman/9.7/en/create-table-foreign-keys.html
- CHECK Constraints: https://dev.mysql.com/doc/refman/9.7/en/create-table-check-constraints.html
- CREATE TABLE and Generated Columns: https://dev.mysql.com/doc/refman/9.7/en/create-table-generated-columns.html
- ALTER TABLE Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-table.html
- ALTER TABLE Partition Operations: https://dev.mysql.com/doc/refman/9.7/en/alter-table-partition-operations.html
- Numeric Data Type Syntax: https://dev.mysql.com/doc/refman/9.7/en/numeric-type-syntax.html
- String Data Type Syntax: https://dev.mysql.com/doc/refman/9.7/en/string-type-syntax.html
- Date and Time Data Type Syntax: https://dev.mysql.com/doc/refman/9.7/en/date-and-time-type-syntax.html
- Spatial Data Types: https://dev.mysql.com/doc/refman/9.7/en/spatial-type-overview.html
- The VECTOR Type: https://dev.mysql.com/doc/refman/9.7/en/vector.html
- Using Data Types from Other Database Engines: https://dev.mysql.com/doc/refman/9.7/en/other-vendor-data-types.html
- Data Type Default Values: https://dev.mysql.com/doc/refman/9.7/en/data-type-defaults.html
- Automatic Initialization and Updating for TIMESTAMP and DATETIME: https://dev.mysql.com/doc/refman/9.7/en/timestamp-initialization.html
- CREATE INDEX Statement: https://dev.mysql.com/doc/refman/9.7/en/create-index.html
- DROP INDEX Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-index.html
- CREATE VIEW Statement: https://dev.mysql.com/doc/refman/9.7/en/create-view.html
- ALTER VIEW Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-view.html
- DROP VIEW Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-view.html
- CREATE JSON DUALITY VIEW Statement: https://dev.mysql.com/doc/refman/9.7/en/create-json-duality-view.html
- ALTER JSON DUALITY VIEW Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-json-duality-view.html
- Query Materialized Views of the HeatWave User Guide: https://dev.mysql.com/doc/heatwave/en/mys-hw-materialized-views.html
- Lakehouse External Table SQL Syntax of the HeatWave User Guide: https://dev.mysql.com/doc/heatwave/en/mys-hw-lakehouse-table-syntax-sql.html
- CREATE MASKING POLICY Statement, for the policy of a column: https://dev.mysql.com/doc/refman/9.7/en/create-masking-policy.html
- CREATE DATABASE Statement: https://dev.mysql.com/doc/refman/9.7/en/create-database.html
- ALTER DATABASE Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-database.html
- DROP DATABASE Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-database.html
- DROP TABLE Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-table.html
- RENAME TABLE Statement: https://dev.mysql.com/doc/refman/9.7/en/rename-table.html
- TRUNCATE TABLE Statement: https://dev.mysql.com/doc/refman/9.7/en/truncate-table.html
- CREATE TABLESPACE Statement: https://dev.mysql.com/doc/refman/9.7/en/create-tablespace.html
- ALTER TABLESPACE Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-tablespace.html
- DROP TABLESPACE Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-tablespace.html
- CREATE LOGFILE GROUP Statement: https://dev.mysql.com/doc/refman/9.7/en/create-logfile-group.html
- ALTER LOGFILE GROUP Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-logfile-group.html
- DROP LOGFILE GROUP Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-logfile-group.html
- CREATE SERVER Statement: https://dev.mysql.com/doc/refman/9.7/en/create-server.html
- ALTER SERVER Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-server.html
- DROP SERVER Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-server.html
- CREATE SPATIAL REFERENCE SYSTEM Statement: https://dev.mysql.com/doc/refman/9.7/en/create-spatial-reference-system.html
- DROP SPATIAL REFERENCE SYSTEM Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-spatial-reference-system.html
- CREATE RESOURCE GROUP Statement: https://dev.mysql.com/doc/refman/9.7/en/create-resource-group.html
- ALTER RESOURCE GROUP Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-resource-group.html
- DROP RESOURCE GROUP Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-resource-group.html
- Specifying Account Names, for DEFINER: https://dev.mysql.com/doc/refman/9.7/en/account-names.html
- Stored Object Access Control, for DEFINER and SQL SECURITY: https://dev.mysql.com/doc/refman/9.7/en/stored-objects-security.html

The rules of stored programs, accounts, sessions and administration in `programs.ts`, `accounts.ts`, `security.ts`, `sessions.ts` and `administration.ts` were written from these pages. The pages of 8.0 give the forms with MASTER and SLAVE that 8.4 removed.

- ALTER EVENT Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/alter-event.html
- ALTER FUNCTION Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/alter-function.html
- ALTER INSTANCE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/alter-instance.html
- ALTER LIBRARY Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/alter-library.html
- ALTER PROCEDURE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/alter-procedure.html
- ALTER RESOURCE GROUP Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/alter-resource-group.html
- ALTER USER Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/alter-user.html
- ANALYZE TABLE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/analyze-table.html
- BEGIN ... END Compound Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/begin-end.html
- BINLOG Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/binlog.html
- CACHE INDEX Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/cache-index.html
- CALL Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/call.html
- CASE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/case.html
- CHANGE REPLICATION FILTER Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/change-replication-filter.html
- CHANGE REPLICATION SOURCE TO Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/change-replication-source-to.html
- CHECK TABLE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/check-table.html
- CHECKSUM TABLE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/checksum-table.html
- CLONE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/clone.html
- CREATE EVENT Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/create-event.html
- CREATE FUNCTION Statement for Loadable Functions (9.7): https://dev.mysql.com/doc/refman/9.7/en/create-function-loadable.html
- CREATE LIBRARY Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/create-library.html
- CREATE MASKING POLICY Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/create-masking-policy.html
- CREATE PROCEDURE and CREATE FUNCTION Statements (9.7): https://dev.mysql.com/doc/refman/9.7/en/create-procedure.html
- CREATE RESOURCE GROUP Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/create-resource-group.html
- CREATE ROLE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/create-role.html
- CREATE TRIGGER Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/create-trigger.html
- CREATE USER Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/create-user.html
- Cursor CLOSE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/close.html
- Cursor DECLARE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/declare-cursor.html
- Cursor FETCH Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/fetch.html
- Cursor OPEN Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/open.html
- Date and Time Data Type Syntax (9.7): https://dev.mysql.com/doc/refman/9.7/en/date-and-time-type-syntax.html
- DEALLOCATE PREPARE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/deallocate-prepare.html
- DECLARE ... CONDITION Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/declare-condition.html
- DECLARE ... HANDLER Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/declare-handler.html
- DESCRIBE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/describe.html
- DO Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/do.html
- DROP EVENT Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/drop-event.html
- DROP FUNCTION Statement for Loadable Functions (9.7): https://dev.mysql.com/doc/refman/9.7/en/drop-function-loadable.html
- DROP LIBRARY Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/drop-library.html
- DROP MASKING POLICY Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/drop-masking-policy.html
- DROP PROCEDURE and DROP FUNCTION Statements (9.7): https://dev.mysql.com/doc/refman/9.7/en/drop-procedure.html
- DROP RESOURCE GROUP Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/drop-resource-group.html
- DROP ROLE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/drop-role.html
- DROP TRIGGER Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/drop-trigger.html
- DROP USER Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/drop-user.html
- EXECUTE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/execute.html
- EXPLAIN Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/explain.html
- FLUSH Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/flush.html
- GET DIAGNOSTICS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/get-diagnostics.html
- GRANT Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/grant.html
- HANDLER Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/handler.html
- HELP Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/help.html
- IF Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/if.html
- IMPORT TABLE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/import-table.html
- INSTALL COMPONENT Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/install-component.html
- INSTALL PLUGIN Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/install-plugin.html
- ITERATE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/iterate.html
- JavaScript Stored Program Creation and Management (9.7): https://dev.mysql.com/doc/refman/9.7/en/srjs-management.html
- KILL Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/kill.html
- LEAVE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/leave.html
- LOAD DATA Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/load-data.html
- LOAD INDEX INTO CACHE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/load-index.html
- LOAD XML Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/load-xml.html
- Local Variable DECLARE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/declare-local-variable.html
- LOCK INSTANCE FOR BACKUP and UNLOCK INSTANCE Statements (9.7): https://dev.mysql.com/doc/refman/9.7/en/lock-instance-for-backup.html
- LOCK TABLES and UNLOCK TABLES Statements (9.7): https://dev.mysql.com/doc/refman/9.7/en/lock-tables.html
- LOOP Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/loop.html
- Numeric Data Type Syntax (9.7): https://dev.mysql.com/doc/refman/9.7/en/numeric-type-syntax.html
- OPTIMIZE TABLE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/optimize-table.html
- PREPARE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/prepare.html
- PURGE BINARY LOGS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/purge-binary-logs.html
- RENAME USER Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/rename-user.html
- REPAIR TABLE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/repair-table.html
- REPEAT Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/repeat.html
- RESET BINARY LOGS AND GTIDS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/reset-binary-logs-and-gtids.html
- RESET PERSIST Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/reset-persist.html
- RESET REPLICA Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/reset-replica.html
- RESET Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/reset.html
- RESIGNAL Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/resignal.html
- RESTART Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/restart.html
- RETURN Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/return.html
- REVOKE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/revoke.html
- SAVEPOINT, ROLLBACK TO SAVEPOINT, and RELEASE SAVEPOINT Statements (9.7): https://dev.mysql.com/doc/refman/9.7/en/savepoint.html
- SET CHARACTER SET Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/set-character-set.html
- SET DEFAULT ROLE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/set-default-role.html
- SET NAMES Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/set-names.html
- SET PASSWORD Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/set-password.html
- SET RESOURCE GROUP Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/set-resource-group.html
- SET ROLE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/set-role.html
- SET sql_log_bin Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/set-sql-log-bin.html
- SET Syntax for Variable Assignment (9.7): https://dev.mysql.com/doc/refman/9.7/en/set-variable.html
- SET TRANSACTION Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/set-transaction.html
- SHOW BINARY LOG STATUS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-binary-log-status.html
- SHOW BINARY LOGS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-binary-logs.html
- SHOW BINLOG EVENTS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-binlog-events.html
- SHOW CHARACTER SET Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-character-set.html
- SHOW COLLATION Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-collation.html
- SHOW COLUMNS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-columns.html
- SHOW CREATE DATABASE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-create-database.html
- SHOW CREATE EVENT Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-create-event.html
- SHOW CREATE FUNCTION Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-create-function.html
- SHOW CREATE LIBRARY Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-create-library.html
- SHOW CREATE MASKING POLICY Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-create-masking-policy.html
- SHOW CREATE PROCEDURE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-create-procedure.html
- SHOW CREATE TABLE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-create-table.html
- SHOW CREATE TRIGGER Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-create-trigger.html
- SHOW CREATE USER Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-create-user.html
- SHOW CREATE VIEW Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-create-view.html
- SHOW DATABASES Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-databases.html
- SHOW ENGINE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-engine.html
- SHOW ENGINES Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-engines.html
- SHOW ERRORS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-errors.html
- SHOW EVENTS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-events.html
- SHOW FUNCTION CODE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-function-code.html
- SHOW FUNCTION STATUS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-function-status.html
- SHOW GRANTS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-grants.html
- SHOW INDEX Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-index.html
- SHOW LIBRARY STATUS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-library-status.html
- SHOW OPEN TABLES Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-open-tables.html
- SHOW PARSE_TREE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-parse-tree.html
- SHOW PLUGINS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-plugins.html
- SHOW PRIVILEGES Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-privileges.html
- SHOW PROCEDURE CODE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-procedure-code.html
- SHOW PROCEDURE STATUS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-procedure-status.html
- SHOW PROCESSLIST Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-processlist.html
- SHOW PROFILE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-profile.html
- SHOW PROFILES Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-profiles.html
- SHOW RELAYLOG EVENTS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-relaylog-events.html
- SHOW REPLICA STATUS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-replica-status.html
- SHOW REPLICAS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-replicas.html
- SHOW Statements (9.7): https://dev.mysql.com/doc/refman/9.7/en/show.html
- SHOW STATUS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-status.html
- SHOW TABLE STATUS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-table-status.html
- SHOW TABLES Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-tables.html
- SHOW TRIGGERS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-triggers.html
- SHOW VARIABLES Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-variables.html
- SHOW WARNINGS Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/show-warnings.html
- SHUTDOWN Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/shutdown.html
- SIGNAL Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/signal.html
- Spatial Data Types (9.7): https://dev.mysql.com/doc/refman/9.7/en/spatial-type-overview.html
- Specifying Account Names (9.7): https://dev.mysql.com/doc/refman/9.7/en/account-names.html
- START GROUP_REPLICATION Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/start-group-replication.html
- START REPLICA Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/start-replica.html
- START TRANSACTION, COMMIT, and ROLLBACK Statements (9.7): https://dev.mysql.com/doc/refman/9.7/en/commit.html
- Statement Labels (9.7): https://dev.mysql.com/doc/refman/9.7/en/statement-labels.html
- STOP GROUP_REPLICATION Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/stop-group-replication.html
- STOP REPLICA Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/stop-replica.html
- String Data Type Syntax (9.7): https://dev.mysql.com/doc/refman/9.7/en/string-type-syntax.html
- The VECTOR Type (9.7): https://dev.mysql.com/doc/refman/9.7/en/vector.html
- UNINSTALL COMPONENT Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/uninstall-component.html
- UNINSTALL PLUGIN Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/uninstall-plugin.html
- USE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/use.html
- Using Data Types from Other Database Engines (9.7): https://dev.mysql.com/doc/refman/9.7/en/other-vendor-data-types.html
- WHILE Statement (9.7): https://dev.mysql.com/doc/refman/9.7/en/while.html
- XA Transaction SQL Statements (9.7): https://dev.mysql.com/doc/refman/9.7/en/xa-statements.html
- ALTER USER Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/alter-user.html
- CHANGE MASTER TO Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/change-master-to.html
- CHANGE REPLICATION FILTER Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/change-replication-filter.html
- CHANGE REPLICATION SOURCE TO Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/change-replication-source-to.html
- CREATE EVENT Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/create-event.html
- CREATE PROCEDURE and CREATE FUNCTION Statements (8.0): https://dev.mysql.com/doc/refman/8.0/en/create-procedure.html
- CREATE USER Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/create-user.html
- EXPLAIN Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/explain.html
- FLUSH Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/flush.html
- GRANT Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/grant.html
- PURGE BINARY LOGS Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/purge-binary-logs.html
- RESET MASTER Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/reset-master.html
- RESET REPLICA Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/reset-replica.html
- RESET SLAVE Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/reset-slave.html
- RESET Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/reset.html
- SET PASSWORD Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/set-password.html
- SHOW BINARY LOGS Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/show-binary-logs.html
- SHOW MASTER STATUS Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/show-master-status.html
- SHOW REPLICA STATUS Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/show-replica-status.html
- SHOW REPLICAS Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/show-replicas.html
- SHOW SLAVE HOSTS | SHOW REPLICAS Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/show-slave-hosts.html
- SHOW SLAVE | REPLICA STATUS Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/show-slave-status.html
- SHOW Statements (8.0): https://dev.mysql.com/doc/refman/8.0/en/show.html
- START GROUP_REPLICATION Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/start-group-replication.html
- START REPLICA Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/start-replica.html
- START SLAVE Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/start-slave.html
- STOP REPLICA Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/stop-replica.html
- STOP SLAVE Statement (8.0): https://dev.mysql.com/doc/refman/8.0/en/stop-slave.html
- Bulk Ingest Data, in the HeatWave User Guide, for LOAD DATA FROM S3, URL and URI: https://dev.mysql.com/doc/heatwave/en/mys-hw-bulk-load-mysql-server.html

The lexer, the keywords, the names and the functions without a syntax of their own come from the answers of the servers, as the next part describes.

## Pages of the manual for the AST

The canonical forms of the MySQL AST (`docs/ast-design.md`) come from these pages, besides the pages above:

- String Literals, for the escapes, the introducers, N'...' and adjacent strings: https://dev.mysql.com/doc/refman/9.7/en/string-literals.html
- Hexadecimal Literals: https://dev.mysql.com/doc/refman/9.7/en/hexadecimal-literals.html
- Bit-Value Literals: https://dev.mysql.com/doc/refman/9.7/en/bit-value-literals.html
- Logical Operators: https://dev.mysql.com/doc/refman/9.7/en/logical-operators.html
- Comparison Functions and Operators, for `<=>` and IS boolean: https://dev.mysql.com/doc/refman/9.7/en/comparison-operators.html
- Arithmetic Operators, for DIV, MOD and `%`: https://dev.mysql.com/doc/refman/9.7/en/arithmetic-functions.html
- JSON Search Functions, for `->`, `->>` and MEMBER OF: https://dev.mysql.com/doc/refman/9.7/en/json-search-functions.html
- String Functions and Operators, for TRIM, SUBSTRING, MID, POSITION, CHAR and WEIGHT_STRING: https://dev.mysql.com/doc/refman/9.7/en/string-functions.html
- Full-Text Search Functions, for the modes of MATCH: https://dev.mysql.com/doc/refman/9.7/en/fulltext-search.html
- TABLE Statement: https://dev.mysql.com/doc/refman/9.7/en/table.html
- Locking Reads, for LOCK IN SHARE MODE and FOR SHARE: https://dev.mysql.com/doc/refman/9.7/en/innodb-locking-reads.html

The pages Cast Functions and Operators, JOIN Clause, CREATE TABLE Statement, CHECK Constraints, CREATE TABLE and Generated Columns, Numeric Data Type Syntax, String Data Type Syntax and Using Data Types from Other Database Engines of the list above give the forms of casts, joins, tables and types.

## Pages of the manual for the name rules

The name rules of `dialects/mysql/src/name-rules.ts` and the MySQL parts of `shared/utils/names.ts` come from these pages, besides SELECT Statement, INSERT Statement, UPDATE Statement, DELETE Statement and WITH (Common Table Expressions) of the list above:

- Identifier Case Sensitivity, for lower_case_table_names and the names that never compare with their case: https://dev.mysql.com/doc/refman/9.7/en/identifier-case-sensitivity.html
- Identifier Qualifiers, for `db.t.c`: https://dev.mysql.com/doc/refman/9.7/en/identifier-qualifiers.html
- Problems with Column Aliases, for the clauses that see an alias: https://dev.mysql.com/doc/refman/9.7/en/problems-with-alias.html
- INSERT ... ON DUPLICATE KEY UPDATE Statement, for VALUES(), the row alias and INSERT ... SELECT: https://dev.mysql.com/doc/refman/9.7/en/insert-on-duplicate.html
- Derived Tables: https://dev.mysql.com/doc/refman/9.7/en/derived-tables.html
- Lateral Derived Tables, also for JSON_TABLE: https://dev.mysql.com/doc/refman/9.7/en/lateral-derived-tables.html

## Pages of the manual for the formatter

The rules of `dialects/mysql/src/format.ts`, which keep the meaning of a statement, come from these pages, besides the pages above:

- Comments, for `#`, `-- ` and the version comments with five and six digits: https://dev.mysql.com/doc/refman/9.7/en/comments.html
- Function Name Parsing and Resolution, for the space before `(` of a built-in function and IGNORE_SPACE: https://dev.mysql.com/doc/refman/8.4/en/function-resolution.html
- CREATE VIEW Statement, for the column names of a view: https://dev.mysql.com/doc/refman/9.7/en/create-view.html

The 9.7.4 server shows that a view and a table from a query name a result column without an alias by the text of its expression: a view of `SELECT a+1` has the column `a+1`, and a view of `SELECT a + 1` has the column `a + 1`.

## Pages of the manual for the completion

The completion and the highlighting of `dialects/mysql/src/completion/`, `dialects/mysql/src/document.ts` and `dialects/mysql/src/highlight.ts` were checked against these pages, besides the pages of the statements above. The answers of the servers below decide the cases that the pages leave open:

- Schema Object Names, for the names that start with a digit, for `"..."` as a name with ANSI_QUOTES and for the doubled quote in a name: https://dev.mysql.com/doc/refman/9.7/en/identifiers.html
- Keywords and Reserved Words: https://dev.mysql.com/doc/refman/9.7/en/keywords.html
- User-Defined Variables, also for the quoted forms `@'a'`, `@"a"` and ``@`a` ``: https://dev.mysql.com/doc/refman/9.7/en/user-variables.html
- Using System Variables, for GLOBAL, SESSION and `@@`: https://dev.mysql.com/doc/refman/9.7/en/using-system-variables.html
- Trigger Syntax and Examples, for NEW and OLD: https://dev.mysql.com/doc/refman/9.7/en/trigger-syntax.html
- Local Variable Scope and Resolution: https://dev.mysql.com/doc/refman/9.7/en/local-variable-scope.html
- Index Hints: https://dev.mysql.com/doc/refman/9.7/en/index-hints.html
- Privileges Provided by MySQL, for the static and the dynamic privileges: https://dev.mysql.com/doc/refman/9.7/en/privileges-provided.html

The AST of the other statements and the summary of MySQL come from these pages, besides the pages of the grammar above:

- EXPLAIN Statement, for DESCRIBE, EXPLAIN ANALYZE, INTO and FOR SCHEMA: https://dev.mysql.com/doc/refman/9.7/en/explain.html
- Optimizer Hints, for SET_VAR, which changes a variable for one statement: https://dev.mysql.com/doc/refman/9.7/en/optimizer-hints.html
- Local Variable Scope and Resolution, for a name of a local variable that a column also has: https://dev.mysql.com/doc/refman/9.7/en/local-variable-scope.html
- SET Syntax for Variable Assignment, for the scopes and `:=`: https://dev.mysql.com/doc/refman/9.7/en/set-variable.html
- DROP TABLE Statement, for RESTRICT and CASCADE: https://dev.mysql.com/doc/refman/9.7/en/drop-table.html
- SHOW COLUMNS Statement, for `FROM t FROM db`: https://dev.mysql.com/doc/refman/9.7/en/show-columns.html
- SHOW Statements, for the forms of SHOW: https://dev.mysql.com/doc/refman/8.4/en/show.html
- SHOW BINARY LOG STATUS Statement: https://dev.mysql.com/doc/refman/8.4/en/show-binary-log-status.html
- SHOW BINARY LOGS Statement, for SHOW MASTER LOGS: https://dev.mysql.com/doc/refman/8.0/en/show-binary-logs.html
- SHOW INDEX Statement, for INDEX, INDEXES and KEYS: https://dev.mysql.com/doc/refman/8.0/en/show-index.html
- SHOW DATABASES Statement, for SHOW SCHEMAS: https://dev.mysql.com/doc/refman/8.0/en/show-databases.html
- SHOW REPLICA STATUS Statement, for SHOW SLAVE STATUS: https://dev.mysql.com/doc/refman/8.0/en/show-replica-status.html
- SHOW REPLICAS Statement, for SHOW SLAVE HOSTS: https://dev.mysql.com/doc/refman/8.0/en/show-replicas.html
- CHANGE REPLICATION SOURCE TO Statement, for CHANGE MASTER TO: https://dev.mysql.com/doc/refman/8.0/en/change-replication-source-to.html
- PURGE BINARY LOGS Statement, for MASTER: https://dev.mysql.com/doc/refman/8.0/en/purge-binary-logs.html
- START REPLICA Statement, for START SLAVE: https://dev.mysql.com/doc/refman/8.0/en/start-replica.html
- KILL Statement: https://dev.mysql.com/doc/refman/9.7/en/kill.html
- XA Transaction SQL Statements, for XA BEGIN and the parts of an xid: https://dev.mysql.com/doc/refman/9.7/en/xa-statements.html
- DEALLOCATE PREPARE Statement, for DROP PREPARE: https://dev.mysql.com/doc/refman/9.7/en/deallocate-prepare.html
- START TRANSACTION, COMMIT, and ROLLBACK Statements, for BEGIN WORK, CHAIN, RELEASE and completion_type: https://dev.mysql.com/doc/refman/9.7/en/commit.html
- Specifying Account Names, for a name without a host: https://dev.mysql.com/doc/refman/9.7/en/account-names.html
- CREATE EVENT Statement, for the defaults and DISABLE ON SLAVE: https://dev.mysql.com/doc/refman/9.7/en/create-event.html
- GET DIAGNOSTICS Statement: https://dev.mysql.com/doc/refman/9.7/en/get-diagnostics.html
- Cursor FETCH Statement: https://dev.mysql.com/doc/refman/9.7/en/fetch.html
- SIGNAL Statement, for SQLSTATE VALUE and the condition items: https://dev.mysql.com/doc/refman/9.7/en/signal.html
- CREATE DATABASE Statement and DROP DATABASE Statement, for SCHEMA: https://dev.mysql.com/doc/refman/9.7/en/create-database.html, https://dev.mysql.com/doc/refman/9.7/en/drop-database.html
- Privileges Provided by MySQL, for ALL PRIVILEGES: https://dev.mysql.com/doc/refman/9.7/en/privileges-provided.html
- LOCK TABLES and UNLOCK TABLES Statements: https://dev.mysql.com/doc/refman/9.7/en/lock-tables.html
- RENAME TABLE Statement: https://dev.mysql.com/doc/refman/9.7/en/rename-table.html
- TRUNCATE TABLE Statement: https://dev.mysql.com/doc/refman/9.7/en/truncate-table.html
- CREATE JSON DUALITY VIEW Statement, for RELATIONAL and the annotations: https://dev.mysql.com/doc/refman/9.7/en/create-json-duality-view.html
- ALTER TABLE Statement, for the optional COLUMN, TO and AS and the order of ALTER TABLE ... ORDER BY: https://dev.mysql.com/doc/refman/9.7/en/alter-table.html
- Built-In Function and Operator Reference, for the functions that change the server, such as the functions of group replication and of the asynchronous connection failover: https://dev.mysql.com/doc/refman/9.7/en/built-in-function-reference.html
- Function Name Parsing and Resolution, for a name without a database that calls the built-in function and never a stored function: https://dev.mysql.com/doc/refman/9.7/en/function-resolution.html
- Locking Functions, for GET_LOCK, RELEASE_LOCK and RELEASE_ALL_LOCKS: https://dev.mysql.com/doc/refman/9.7/en/locking-functions.html
- Information Functions, for LAST_INSERT_ID with an argument and BENCHMARK: https://dev.mysql.com/doc/refman/9.7/en/information-functions.html
- Miscellaneous Functions, for UUID_SHORT and SLEEP: https://dev.mysql.com/doc/refman/9.7/en/miscellaneous-functions.html

## Answers of the servers

The servers of `tests/mysql/conformance/servers.ts` (8.0.46, 8.4.13 and 9.7.4) were asked through the oracle of `tests/mysql/conformance/oracle.ts`, which never runs a statement. Their answers verify each rule, and they decide where the manual and a server disagree. Two examples: the manual says that a version comment with fewer than five digits is a comment, and the servers read the digits as SQL. The manual gives `NESTED [PATH]` in JSON_TABLE, and the servers reject NESTED without PATH.

The data that comes from the servers:

- The keywords and their reserved state: `INFORMATION_SCHEMA.KEYWORDS` of each version, in `tests/mysql/conformance/keywords.json`.
- The character sets of the introducers: `INFORMATION_SCHEMA.CHARACTER_SETS`.
- The SQLSTATE of each error of the check files of `dialects/mysql/src/`, in the table of `dialects/mysql/src/checks.ts`: the error that the 9.7.4 server returned, to PREPARE for the checks of data definition.
- The number of arguments of each native function (`nativeFunctionArguments` in `dialects/mysql/src/functions.ts`): the answers to a call with 0 to 10 and 30 arguments. The names come from the help topics of the servers (`mysql.help_topic`) and from the messages of error 1582.
- The number of arguments of each function whose name is a keyword (`keywordFunctionArguments`): the answers to a call with 0 to 3 arguments.
- Which keywords can be a name, and where: the answers to each non-reserved keyword as a column, an alias, a table, a qualifier, a function and a name of a common table expression.
- The forms of data definition that the syntax of the manual does not decide, in `tests/mysql/conformance/definition.sql.json`: which options each statement takes, which kinds of value each option takes and their ranges, the order of the modifiers of a view and of the attributes of a resource group, what each DROP takes, which commands of ALTER TABLE stand alone, the values of partitions, the attributes of columns and the synonyms of types. The checks of data definition (`dialects/mysql/src/option-checks.ts`, `table-checks.ts`, `view-checks.ts` and `object-checks.ts`) hold these answers as data, and each error position is the position that the servers report.
- Which function names that are tokens only before `(` the servers take as the name of a table, an index and a view before `(`: ADDDATE, SESSION_USER, SUBDATE, SYSTEM_USER and ST_COLLECT.
- Which keywords can name a role: the answers to each non-reserved keyword after CREATE ROLE, DROP ROLE, SET ROLE, GRANT ... TO, GRANT ... ON, CREATE USER, DEFINER =, SHOW GRANTS FOR and RENAME USER.
- Which statements each kind of program can hold (errors 1303, 1314, 1336, 1357, 1415, 1422, 1445 and 1576): the answers to each statement inside a procedure, a function, a trigger and an event.
- The names that SET CHARACTER SET takes besides the character sets, cp1250_latin2 and cp1251_koi8: the answers to the statements of mysql-test, which a local run compares (see `tests/mysql/conformance/README.md`).
- How the versions read `$$`, `$tag$`, a lone `@` after a user name, and the values of each option of the replication statements: the answers to statements with each form. These statements are in `tests/mysql/conformance/programs.sql.json`.
- The lexical forms: the answers to statements with each kind of literal, comment, variable and operator, also with the flags of sql_mode.
- The rules of names and the messages of the name problems: the answers of PREPARE on 9.7.4 to statements over fixed tables, in `tests/mysql/conformance/names.sql.json` and `names-oracle.json`. They decide what the pages leave open: HAVING takes an alias before the columns and does not see the other columns, a GROUP BY name that two tables have means the alias, a CTE of WITH RECURSIVE does not see the CTEs after it, a query with its own WITH inside a set operation does not see the WITH around it, `t.*` of two tables named `t` is no error, the columns of VALUES are `column_0` and on, a subquery of the select list sees its aliases, and the clause of each message.
- How the servers group a chain of joins: the views of SHOW CREATE VIEW for the joins of `tests/mysql/conformance/joins.json`, which `tests/mysql/conformance/structure.ts` writes, and the answers of PREPARE to an ON clause that names a table that only one grouping can see.

- The names that the completion offers, in `dialects/mysql/src/completion/server-data.ts`, which `dialects/mysql/tools/mysql-server-data.ts` writes: the functions of the help topics that each version takes as a call, the engines of SHOW ENGINES, the character sets of SHOW CHARACTER SET, the collations of SHOW COLLATION, the privileges of SHOW PRIVILEGES, and the system variables with their scopes, from the answers to `SELECT @@global.name` and `SELECT @@session.name`.
- Which tables a name in ON and in a derived table sees, and which column names need backticks: the answers of `tests/mysql/conformance/completion.ts` in `tests/mysql/conformance/completion-oracle.json`. They decide what the pages leave open: a join without ON or USING joins the tables before it with the left side of the join after it, a LATERAL derived table on the left of a RIGHT JOIN sees the table on the right, and a name such as `1a` or `1e` needs no backticks, while `1e5`, `0x1f` and `123` need them.
- Which statements a server refuses as a write: `dialects/mysql/tools/summary-check.ts` runs each statement of `tests/mysql/conformance/` that the summary calls a read on a server with super_read_only, for each of the three versions. These servers refuse EXPLAIN of INSERT, REPLACE, UPDATE and DELETE, so the summary counts it as a write.
- How a backslash reads in a quoted part, which the pages leave open: the answers to `"a\"` with and without a second quote after it, as a user variable, an account name and its host, a DEFINER, an alias and a string, with `'`, `"` and backticks, in each sql_mode of the comparison. A backslash escapes only in a string, so with ANSI_QUOTES a name in `"..."` ends at the next `"`.
- Where a program body ends: bodies from combinations of BEGIN, END, IF, CASE, LOOP, REPEAT and WHILE as statements, as functions and as names, followed by `; SELECT 2`, run with multi statements. The number of statements that the servers run is the number of the splitter.
- Which built-in functions change the session: a call of each function that all three versions know, with several lists of arguments, with and without a held named lock, compared with the session variables, the user variables and the locks of `performance_schema` before and after. Only GET_LOCK, RELEASE_LOCK, RELEASE_ALL_LOCKS and LAST_INSERT_ID with an argument changed them. EXPLAIN without ANALYZE assigned a user variable of `:=` and called a stored function.
- The forms of the trigger rows `NEW.a` and `OLD.a`: Trigger Syntax and Examples, https://dev.mysql.com/doc/refman/9.7/en/trigger-syntax.html

`tests/mysql/conformance/parser.test.ts` compares the parser with the answers of the servers on the statements of `tests/mysql/conformance/`, and a local run compares it on the statements of mysql-test (see the README there).
