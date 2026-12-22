// 로컬 DB에 저장한 JSON 열이 기대한 모양이 아닐 때 던진다.
// 사용자가 작성한 내용이 로그에 남지 않도록 위치만 기록한다.
export class StoredDataError extends Error {
  constructor(
    readonly column: string,
    readonly path: string,
    options?: { cause?: unknown },
  ) {
    super(`Invalid stored data in ${column} at ${path || '$'}`, options);
    this.name = 'StoredDataError';
  }
}

export type Check<T> = (value: unknown, path: string) => T;

export function parseStoredJson<T>(
  column: string,
  raw: string,
  check: Check<T>,
) {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (cause) {
    throw new StoredDataError(column, '', { cause });
  }
  try {
    return check(value, '');
  } catch (error) {
    if (error instanceof InvalidPath)
      throw new StoredDataError(column, error.path);
    throw error;
  }
}

class InvalidPath extends Error {
  constructor(readonly path: string) {
    super(path);
  }
}

export function fail(path: string): never {
  throw new InvalidPath(path);
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function record(value: unknown, path: string) {
  if (!isRecord(value)) fail(path);
  return value;
}

export function array<T>(check: Check<T>): Check<T[]> {
  return (value, path) => {
    if (!Array.isArray(value)) fail(path);
    return value.map((item, index) => check(item, `${path}[${index}]`));
  };
}

export function string(value: unknown, path: string) {
  if (typeof value !== 'string') fail(path);
  return value;
}

export function boolean(value: unknown, path: string) {
  if (typeof value !== 'boolean') fail(path);
  return value;
}

export function finiteNumber(value: unknown, path: string) {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(path);
  return value;
}

export function nullable<T>(check: Check<T>): Check<T | null> {
  return (value, path) => (value === null ? null : check(value, path));
}
