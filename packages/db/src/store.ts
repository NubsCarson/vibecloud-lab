import { applySchema } from "./schema.ts";

export type SqlParam = string | number | bigint | Uint8Array | null;

export interface DbRunResult {
  readonly changes: number;
  readonly lastInsertRowid: number | bigint;
}

export interface DbStore {
  exec(sql: string): void;
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: readonly SqlParam[],
  ): readonly Row[];
  get<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: readonly SqlParam[],
  ): Row | undefined;
  queryOne<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: readonly SqlParam[],
  ): Row | undefined;
  run(sql: string, params?: readonly SqlParam[]): DbRunResult;
  execute(sql: string, params?: readonly SqlParam[]): DbRunResult;
  transaction<T>(fn: () => T): T;
  close(): void;
}

export interface NodeSqliteOptions {
  readonly applyMigrations?: boolean;
  readonly walMode?: boolean;
}

interface NodeSqliteStatementLike {
  all(...params: readonly SqlParam[]): unknown[];
  get(...params: readonly SqlParam[]): unknown;
  run(...params: readonly SqlParam[]): {
    readonly changes: number | bigint;
    readonly lastInsertRowid: number | bigint;
  };
}

interface NodeSqliteDatabaseLike {
  exec(sql: string): void;
  prepare(sql: string): NodeSqliteStatementLike;
  close(): void;
}

interface NodeSqliteModuleLike {
  readonly DatabaseSync: new (location: string) => NodeSqliteDatabaseLike;
}

interface NodeFsModuleLike {
  mkdirSync(dirPath: string, options: { readonly recursive: boolean }): void;
}

interface NodePathModuleLike {
  dirname(filePath: string): string;
}

function loadNodeBuiltin<T>(specifier: string): T {
  const proc = process as unknown as {
    readonly getBuiltinModule?: (id: string) => unknown;
  };
  if (typeof proc.getBuiltinModule !== "function") {
    throw new Error(`Node builtin loader unavailable for ${specifier}`);
  }
  const mod = proc.getBuiltinModule(specifier);
  if (!mod) {
    throw new Error(`Node builtin module ${specifier} is not available in this runtime`);
  }
  return mod as T;
}

function normalizeRow<Row extends Record<string, unknown>>(raw: unknown): Row {
  return { ...(raw as Record<string, unknown>) } as Row;
}

export function createNodeSqliteDbStore(
  dbPath: string,
  options: NodeSqliteOptions = {},
): DbStore {
  if (dbPath !== ":memory:" && !dbPath.startsWith("file:")) {
    const fsMod = loadNodeBuiltin<NodeFsModuleLike>("node:fs");
    const pathMod = loadNodeBuiltin<NodePathModuleLike>("node:path");
    fsMod.mkdirSync(pathMod.dirname(dbPath), { recursive: true });
  }
  const sqliteMod = loadNodeBuiltin<NodeSqliteModuleLike>("node:sqlite");
  const sqlite = new sqliteMod.DatabaseSync(dbPath);
  sqlite.exec("PRAGMA foreign_keys = ON;");
  if (options.walMode !== false && dbPath !== ":memory:") {
    sqlite.exec("PRAGMA journal_mode = WAL;");
  }

  let savepointDepth = 0;

  const queryOne = <Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params: readonly SqlParam[] = [],
  ): Row | undefined => {
    const stmt = sqlite.prepare(sql);
    const row = stmt.get(...params);
    return row === undefined ? undefined : normalizeRow<Row>(row);
  };

  const execute = (sql: string, params: readonly SqlParam[] = []): DbRunResult => {
    const stmt = sqlite.prepare(sql);
    const res = stmt.run(...params);
    return {
      changes: Number(res.changes),
      lastInsertRowid: res.lastInsertRowid,
    };
  };

  const store: DbStore = {
    exec(sql: string): void {
      sqlite.exec(sql);
    },
    query<Row extends Record<string, unknown> = Record<string, unknown>>(
      sql: string,
      params: readonly SqlParam[] = [],
    ): readonly Row[] {
      const stmt = sqlite.prepare(sql);
      const rows = stmt.all(...params);
      return rows.map((row) => normalizeRow<Row>(row));
    },
    get: queryOne,
    queryOne,
    run: execute,
    execute,
    transaction<T>(fn: () => T): T {
      const sp = `vc_sp_${String(savepointDepth++)}`;
      sqlite.exec(`SAVEPOINT ${sp}`);
      try {
        const result = fn();
        sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
        return result;
      } catch (err) {
        sqlite.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
        sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
        throw err;
      }
    },
    close(): void {
      sqlite.close();
    },
  };

  if (options.applyMigrations !== false) {
    applySchema(store);
  }
  return store;
}
