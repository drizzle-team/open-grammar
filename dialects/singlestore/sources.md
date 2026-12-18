# The sources of the SingleStore rules

No rule of the SingleStore dialect is checked against a SingleStore server. The SingleStore Dev Image runs without an account, but its download is the acceptance of the SingleStore Free License Agreement for the organization of the person who downloads it, and nobody has accepted it for this work (see `dialects/singlestore/README.md`).

The rules in `dialects/singlestore/grammar/changes/` state the syntax that these pages of the SingleStore documentation describe, in the rule format of this repository. No text of the pages is copied, and no source of a MySQL or MariaDB server was used. The pages are of the documentation of SingleStore Self-Managed 10 (`/db/v10/`), and two pages are of SingleStore Helios (`/cloud/`). They were read on 2026-12-18, and the docs have no version tag to pin.

`tests/singlestore/conformance/statements.json` holds statements of our own for each page that a rule comes from, so that a run of the judge can check the rules page by page.

## Data definition

- CREATE TABLE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/create-table/
- ALTER TABLE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/alter-table/
- CREATE PROJECTION: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/create-projection/
- DROP PROJECTION: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/drop-projection/
- OPTIMIZE TABLE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/optimize-table/
- CREATE DATABASE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/create-database/
- ALTER DATABASE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/alter-database/
- DROP DATABASE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/drop-database/
- DROP TABLE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/drop-table/
- CREATE VIEW: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/create-view/
- CREATE MILESTONE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/create-milestone/
- DROP MILESTONE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/drop-milestone/
- UNLOCK TABLES: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/unlock-tables/
- DROP … FROM PLANCACHE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/drop-from-plancache/
- DROP ... FROM CROSS\_QUERY\_STATS\_CACHE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/drop-from-cross-query-stats-cache/
- DROP RESULT TABLE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-definition-language-ddl/drop-result-table/

## Data types

- BSON Type: https://docs.singlestore.com/db/v10/reference/sql-reference/data-types/bson-type/
- Vector Type: https://docs.singlestore.com/db/v10/reference/sql-reference/data-types/vector-type/
- Geospatial Types: https://docs.singlestore.com/db/v10/reference/sql-reference/data-types/geospatial-types/
- SingleStore Procedural SQL (PSQL) Types: https://docs.singlestore.com/db/v10/reference/sql-reference/data-types/singlestore-procedural-sql-psql-types/

## Queries, JSON and other topics

- Using JSON: https://docs.singlestore.com/db/v10/create-a-database/using-json/
- WITH (Common Table Expressions): https://docs.singlestore.com/db/v10/query-data/advanced-query-topics/with-common-table-expressions/
- Unsupported MySQL Features: https://docs.singlestore.com/cloud/developer-resources/unsupported-mysql-features/
- SQL Command Syntax: https://docs.singlestore.com/db/v10/reference/sql-reference/sql-command-syntax/
- List of Restricted Keywords: https://docs.singlestore.com/db/v10/reference/sql-reference/restricted-keywords/list-of-restricted-keywords/
- List of Engine Variables: https://docs.singlestore.com/db/v10/reference/configuration-reference/engine-variables/list-of-engine-variables/
- SQL Commands List: https://docs.singlestore.com/db/v10/reference/sql-reference/sql-commands-list/

## Functions and operators

- CAST or CONVERT: https://docs.singlestore.com/db/v10/reference/sql-reference/conditional-functions/cast-or-convert/
- RANK: https://docs.singlestore.com/db/v10/reference/sql-reference/window-functions/rank/

## Full-text search

- MATCH ... AGAINST: https://docs.singlestore.com/db/v10/reference/sql-reference/full-text-search-functions/match-against/
- HIGHLIGHT: https://docs.singlestore.com/db/v10/reference/sql-reference/full-text-search-functions/highlight/
- BM25: https://docs.singlestore.com/db/v10/reference/sql-reference/full-text-search-functions/bm-25/
- ANALYZE FULLTEXT: https://docs.singlestore.com/db/v10/reference/sql-reference/full-text-search-functions/analyze-fulltext/

## Data manipulation

- INSERT: https://docs.singlestore.com/db/v10/reference/sql-reference/data-manipulation-language-dml/insert/
- DELETE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-manipulation-language-dml/delete/
- EXCEPT and MINUS: https://docs.singlestore.com/db/v10/reference/sql-reference/data-manipulation-language-dml/except-and-minus/
- PIVOT: https://docs.singlestore.com/db/v10/reference/sql-reference/data-manipulation-language-dml/pivot/
- SELECT: https://docs.singlestore.com/db/v10/reference/sql-reference/data-manipulation-language-dml/select/
- LOAD DATA: https://docs.singlestore.com/db/v10/reference/sql-reference/data-manipulation-language-dml/load-data/
- AGGREGATOR SYNC AUTO\_INCREMENT: https://docs.singlestore.com/db/v10/reference/sql-reference/data-manipulation-language-dml/aggregator-sync-auto-increment/
- CLEAR LOAD ERRORS: https://docs.singlestore.com/db/v10/reference/sql-reference/data-manipulation-language-dml/clear-load-errors/
- REOPTIMIZE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-manipulation-language-dml/reoptimize/
- PROFILE: https://docs.singlestore.com/db/v10/reference/sql-reference/data-manipulation-language-dml/profile/
- EXPLAIN: https://docs.singlestore.com/db/v10/reference/sql-reference/data-manipulation-language-dml/explain/

## Procedural SQL

- CREATE FUNCTION (TVF): https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/create-function-tvf/
- CREATE PROCEDURE: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/create-procedure/
- CREATE FUNCTION (UDF): https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/create-function-udf/
- Control Flow Statements: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/control-flow-statements/
- Exceptions and Exception Handling: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/exceptions-and-exception-handling/
- QUERY: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/query/
- %ROWTYPE and %TYPE: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/rowtype-and-type/
- RECORD: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/record/
- COLLECT: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/collect/
- SCALAR: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/scalar/
- ECHO: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/echo/
- CALL: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/call/
- EXECUTE IMMEDIATE: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/execute-immediate/
- TO\_QUERY: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/to-query/
- INSERT\_ALL: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/insert-all/
- CREATE TEMPORARY PROCEDURE: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/create-or-replace-temporary-procedure/
- Anonymous Code Blocks: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/anonymous-code-blocks/
- CREATE AGGREGATE: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/create-aggregate/
- CREATE EXTERNAL FUNCTION: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/create-or-replace-external-function/
- Create Wasm UDFs: https://docs.singlestore.com/db/v10/reference/code-engine-powered-by-wasm/create-wasm-udfs/
- DROP FUNCTION: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/drop-function/
- DROP AGGREGATE: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/drop-aggregate/
- SHOW AGGREGATES: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/show-aggregates/
- SHOW FUNCTIONS: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/show-functions/
- SHOW PROCEDURES: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/show-procedures/
- SHOW CREATE AGGREGATE: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/show-create-aggregate/
- ARRAY: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/array/
- MySQL Client Delimiters: https://docs.singlestore.com/db/v10/reference/sql-reference/procedural-sql-reference/mysql-client-delimiters/
- Create Wasm TVFs: https://docs.singlestore.com/db/v10/reference/code-engine-powered-by-wasm/create-wasm-tvfs/

## Pipelines

- CREATE PIPELINE: https://docs.singlestore.com/db/v10/reference/sql-reference/pipelines-commands/create-pipeline/
- ALTER PIPELINE: https://docs.singlestore.com/db/v10/reference/sql-reference/pipelines-commands/alter-pipeline/
- START PIPELINE: https://docs.singlestore.com/db/v10/reference/sql-reference/pipelines-commands/start-pipeline/
- STOP PIPELINE: https://docs.singlestore.com/db/v10/reference/sql-reference/pipelines-commands/stop-pipeline/
- TEST PIPELINE: https://docs.singlestore.com/db/v10/reference/sql-reference/pipelines-commands/test-pipeline/
- PROFILE PIPELINE: https://docs.singlestore.com/db/v10/reference/sql-reference/pipelines-commands/profile-pipeline/
- DETACH PIPELINE: https://docs.singlestore.com/db/v10/reference/sql-reference/pipelines-commands/detach-pipeline/
- DROP PIPELINE: https://docs.singlestore.com/db/v10/reference/sql-reference/pipelines-commands/drop-pipeline/

## Cluster management

- ADD AGGREGATOR: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/add-aggregator/
- ADD LEAF: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/add-leaf/
- AGGREGATOR SET AS MASTER: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/aggregator-set-as-master/
- ATTACH LEAF: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/attach-leaf/
- ATTACH LEAF ALL: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/attach-leaf-all/
- BOOTSTRAP AGGREGATOR: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/bootstrap-aggregator/
- DETACH LEAF: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/detach-leaf/
- EXPLAIN REBALANCE ALL DATABASES: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/explain-rebalance-all-databases/
- EXPLAIN REBALANCE PARTITIONS: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/explain-rebalance-partitions/
- EXPLAIN RESTORE REDUNDANCY: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/explain-restore-redundancy/
- FILL and FLUSH CONNECTION POOLS: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/fill-and-flush-connection-pools/
- PROMOTE AGGREGATOR … TO MASTER: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/promote-aggregator-to-master/
- REBALANCE ALL DATABASES: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/rebalance-all-databases/
- REBALANCE PARTITIONS: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/rebalance-partitions/
- REMOVE AGGREGATOR: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/remove-aggregator/
- REMOVE LEAF: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/remove-leaf/
- RESTORE REDUNDANCY: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/restore-redundancy/
- SHOW AGGREGATORS: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/show-aggregators/
- SHOW CLUSTER STATUS: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/show-cluster-status/
- SHOW LEAVES: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/show-leaves/
- SHOW REBALANCE ALL DATABASES STATUS: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/show-rebalance-all-databases-status/
- SHOW REBALANCE STATUS: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/show-rebalance-status/
- TRIGGER GC: https://docs.singlestore.com/db/v10/reference/sql-reference/cluster-management-commands/trigger-gc/

## Operations

- ALTER NODE: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/alter-node/
- ATTACH DATABASE: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/attach-database/
- ATTACH DATABASE: https://docs.singlestore.com/cloud/reference/sql-reference/operational-commands/attach-database/
- DETACH DATABASE: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/detach-database/
- BACKUP DATABASE: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/backup-database/
- RESTORE DATABASE: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/restore-database/
- SNAPSHOT DATABASE: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/snapshot-database/
- SYNC BOTTOMLESS DATABASE: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/sync-bottomless-database/
- PAUSE REPLICATING: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/pause-replicating/
- CONTINUE REPLICATING: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/continue-replicating/
- STOP REPLICATING: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/stop-replicating/
- REPLICATE DATABASE: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/replicate-database/
- CHECK BLOB CHECKSUM: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/check-blob-checksum/
- CHECK BOTTOMLESS: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/check-bottomless/
- CLEAR ORPHAN DATABASES: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/clear-orphan-databases/
- EXPORT TELEMETRY: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/export-telemetry/
- FULLTEXT SERVICE STOP: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/fulltext-service-stop/
- KILL CONNECTION and KILL QUERY: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/kill-connection-and-kill-query/
- KILLALL QUERIES: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/killall-queries/
- ANALYZE: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/analyze/
- SET AGGREGATOR: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/set-aggregator/
- SET CLUSTER: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/set-cluster/
- SET LEAF: https://docs.singlestore.com/db/v10/reference/sql-reference/operational-commands/set-leaf/

## Resource pools

- CREATE RESOURCE POOL: https://docs.singlestore.com/db/v10/reference/sql-reference/resource-pool-commands/create-resource-pool/
- ALTER RESOURCE POOL: https://docs.singlestore.com/db/v10/reference/sql-reference/resource-pool-commands/alter-resource-pool/
- DROP RESOURCE POOL: https://docs.singlestore.com/db/v10/reference/sql-reference/resource-pool-commands/drop-resource-pool/
- SHOW RESOURCE POOLS: https://docs.singlestore.com/db/v10/reference/sql-reference/resource-pool-commands/show-resource-pools/

## Security

- CREATE LINK: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/create-link/
- ALTER LINK: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/alter-link/
- DROP LINK: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/drop-link/
- SHOW LINKS: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/show-links/
- CREATE GROUP: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/create-group/
- DROP GROUP: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/drop-group/
- GRANT GROUP: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/grant-group/
- REVOKE GROUP: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/revoke-group/
- GRANT ROLE: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/grant-role/
- REVOKE ROLE: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/revoke-role/
- SHOW GROUPS FOR ROLE: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/show-groups-for-role/
- SHOW ROLES FOR USER: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/show-roles-for-user/
- SHOW USERS FOR GROUP: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/show-users-for-group/
- GRANT: https://docs.singlestore.com/db/v10/reference/sql-reference/security-management-commands/grant/

## SHOW

- SHOW PIPELINES: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-pipelines/
- SHOW CREATE PIPELINE: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-create-pipeline/
- SHOW CREATE LINK: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-create-link/
- SHOW PARTITIONS: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-partitions/
- SHOW PLANCACHE: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-plancache/
- SHOW PROJECTIONS: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-projections/
- SHOW FULLTEXT INDEX STATUS: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-fulltext-index-status/
- SHOW FULLTEXT SERVICE METRICS: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-fulltext-service-metrics/
- SHOW PLAN: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-plan/
- SHOW DATABASES: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-databases/
- SHOW TABLES: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-tables/
- SHOW CREATE PROJECTION: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-create-projection/
- SHOW REPRODUCTION: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-reproduction/
- SHOW CDC EXTRACTOR POOL: https://docs.singlestore.com/db/v10/reference/sql-reference/show-commands/show-cdc-extractor-pool/
