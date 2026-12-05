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
  queryOne<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: readonly SqlParam[],
  ): Row | undefined;
  execute(sql: string, params?: readonly SqlParam[]): DbRunResult;
  transaction<T>(fn: () => T): T;
  close(): void;
}
