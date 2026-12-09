export interface CacheRecord<T> {
  schemaVersion: number;
  provider: string;
  sourceLabel: string;
  payload: T;
  marketTime: string | null;
  fetchedAt: string;
  isDelayed: boolean;
  warning: string | null;
}

export type PayloadValidator<T> = (value: unknown) => value is T;

export interface CacheStore {
  read<T>(
    key: string,
    validate?: PayloadValidator<T>,
  ): Promise<CacheRecord<T> | null>;
  write<T>(key: string, record: CacheRecord<T>): Promise<void>;
}
