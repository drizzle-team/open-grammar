// The SQLite that the tests and the tools compare with: the pinned package @sqlite.org/sqlite-wasm, which runs the same
// SQLite in each Node version. The package builds SQLite with double-quoted strings off; `hasDoubleQuotedStrings` turns them
// on, as in the default build.

import initialize from '@sqlite.org/sqlite-wasm';

const sqlite3 = await initialize();
const { capi } = sqlite3;
// The package also prints each failed step, and the error that it throws already holds the message.
sqlite3.config.warn = () => {};

/** The answer of SQLite to the first statement of a text: the error message, or null and the text of that statement. */
export type Prepared = { readonly message: string } | { readonly message: null; readonly statement: string };

export interface Database {
	prepare(sql: string): Prepared;
	/** Runs all statements of the text. An error of SQLite is thrown as an `Error` with the message of SQLite. */
	exec(sql: string): void;
	rows(sql: string): Record<string, unknown>[];
	value(sql: string): unknown;
	/** Calls the function with the action code of each check of the authorizer, and allows each action. */
	watchActions(onAction: (action: number) => void): void;
	close(): void;
}

/** The action codes of the authorizer, as `SQLITE_READ`. */
export const actionCodes = capi;

/**
 * Opens an in-memory database, or the database of a URI such as `file:/name.db?vfs=unix-excl`, which lives in the memory of
 * the package. The VFS `unix-excl` holds the WAL index in memory, so journal_mode WAL works there.
 */
export function openDatabase(name = ':memory:', options: { readonly hasDoubleQuotedStrings?: boolean } = {}): Database {
	const database = new sqlite3.oo1.DB(name, 'c');
	if (options.hasDoubleQuotedStrings === true) {
		capi.sqlite3_db_config(database, capi.SQLITE_DBCONFIG_DQS_DML, 1, 0);
		capi.sqlite3_db_config(database, capi.SQLITE_DBCONFIG_DQS_DDL, 1, 0);
	}
	/** Runs the function and gives an error of SQLite the plain message of `sqlite3_errmsg`. Other errors, such as a trap of the WebAssembly code, stay as they are. */
	const run = <Result>(action: () => Result): Result => {
		try {
			return action();
		} catch (error) {
			if (error instanceof sqlite3.SQLite3Error) throw new Error(capi.sqlite3_errmsg(database));
			throw error;
		}
	};
	return {
		prepare(sql) {
			let statement;
			try {
				statement = database.prepare(sql);
			} catch (error) {
				if (error instanceof sqlite3.SQLite3Error) return { message: capi.sqlite3_errmsg(database) };
				throw error;
			}
			const text = capi.sqlite3_sql(statement) ?? '';
			statement.finalize();
			return { message: null, statement: text };
		},
		exec: (sql) => void run(() => database.exec(sql)),
		rows: (sql) => run(() => database.selectObjects(sql)),
		value: (sql) => run(() => database.selectValue(sql)),
		watchActions(onAction) {
			capi.sqlite3_set_authorizer(
				database,
				(_, action) => {
					onAction(action);
					return capi.SQLITE_OK;
				},
				0,
			);
		},
		close: () => database.close(),
	};
}
