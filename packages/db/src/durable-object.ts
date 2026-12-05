import { applySchema } from "./schema.ts";
import type { DbRunResult, DbStore, SqlParam } from "./store.ts";

export interface DurableObjectSqlCursorLike<
  Row extends Record<string, unknown> = Record<string, unknown>,
> {
  toArray(): Row[];
  readonly rowsWritten?: number;
  readonly rowsRead?: number;
}

export interface DurableObjectSqlStorageLike {
  exec<Row extends Record<string, unknown> = Record<string, unknown>>(
    query: string,
    ...bindings: readonly unknown[]
  ): DurableObjectSqlCursorLike<Row>;
}

export interface DurableObjectStorageLike {
  readonly sql: DurableObjectSqlStorageLike;
  transactionSync?<T>(closure: () => T): T;
}

export interface DurableObjectSqlOptions {
  readonly applyMigrations?: boolean;
}

function isStorageWrapper(
  input: DurableObjectStorageLike | DurableObjectSqlStorageLike,
): input is DurableObjectStorageLike {
  return "sql" in input && typeof input.sql === "object" && input.sql !== null;
}

function normalizeRow<Row extends Record<string, unknown>>(raw: unknown): Row {
  return { ...(raw as Record<string, unknown>) } as Row;
}

function toBindings(params: readonly SqlParam[]): readonly unknown[] {
  return params.map((value) => (typeof value === "bigint" ? Number(value) : value));
}

export function createDurableObjectSqlDbStore(
  storage: DurableObjectStorageLike | DurableObjectSqlStorageLike,
  options: DurableObjectSqlOptions = {},
): DbStore {
  const sqlStorage = isStorageWrapper(storage) ? storage.sql : storage;
  const transactionSync = isStorageWrapper(storage) ? storage.transactionSync?.bind(storage) : undefined;

  const queryOne = <Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params: readonly SqlParam[] = [],
  ): Row | undefined => {
    const rows = sqlStorage.exec<Row>(sql, ...toBindings(params)).toArray();
    const first = rows[0];
    return first === undefined ? undefined : normalizeRow<Row>(first);
  };

  const execute = (sql: string, params: readonly SqlParam[] = []): DbRunResult => {
    const cursor = sqlStorage.exec(sql, ...toBindings(params));
    cursor.toArray();
    const changes = typeof cursor.rowsWritten === "number" ? cursor.rowsWritten : 0;
    const lastRow = sqlStorage
      .exec<{ readonly id: number }>("SELECT last_insert_rowid() AS id")
      .toArray()[0];
    return {
      changes,
      lastInsertRowid: typeof lastRow?.id === "number" ? lastRow.id : 0,
    };
  };

  const store: DbStore = {
    exec(sql: string): void {
      const trimmed = sql.trim();
      if (!trimmed) {
        return;
      }
      sqlStorage.exec(trimmed).toArray();
    },
    query<Row extends Record<string, unknown> = Record<string, unknown>>(
      sql: string,
      params: readonly SqlParam[] = [],
    ): readonly Row[] {
      const rows = sqlStorage.exec<Row>(sql, ...toBindings(params)).toArray();
      return rows.map((row) => normalizeRow<Row>(row));
    },
    get: queryOne,
    queryOne,
    run: execute,
    execute,
    transaction<T>(fn: () => T): T {
      if (transactionSync) {
        return transactionSync(fn);
      }
      return fn();
    },
    close(): void {
      return undefined;
    },
  };

  if (options.applyMigrations !== false) {
    applySchema(store);
  }
  return store;
}
