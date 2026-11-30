import { useEffect, useMemo } from 'react';
import { Alert, AppState } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import {
  deleteDraft,
  listDraftDates,
  loadDraft,
  saveDraft,
  type JournalDraft,
} from './draftStore';

type Pending = {
  timer: ReturnType<typeof setTimeout>;
  flush: () => Promise<void>;
};
const pending = new Map<string, Pending>();
const writes = new Map<string, Promise<void>>();

function enqueue(key: string, write: () => Promise<void>) {
  const previous = writes.get(key) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(write);
  writes.set(key, next);
  const cleanup = () => {
    if (writes.get(key) === next) writes.delete(key);
  };
  void next.then(cleanup, cleanup);
  return next;
}

export function useJournalDraft(offlineUserId?: string) {
  const { session } = useAuth();
  const owner = session?.user.id ?? offlineUserId ?? 'guest';

  const drafts = useMemo(() => {
    const prefix = owner + ':';
    function flush(date: string) {
      return (
        pending.get(prefix + date)?.flush() ??
        writes.get(prefix + date) ??
        Promise.resolve()
      );
    }
    function reportFailure() {
      Alert.alert('기기에 초안을 저장하지 못했어요.');
    }
    return {
      async load(date: string) {
        await flush(date);
        return loadDraft(owner, date);
      },
      async dates() {
        await Promise.all(
          [...pending.keys()]
            .filter((key) => key.startsWith(prefix))
            .map((key) => flush(key.slice(prefix.length))),
        );
        return listDraftDates(owner);
      },
      change(date: string, draft: JournalDraft) {
        const key = prefix + date;
        clearTimeout(pending.get(key)?.timer);
        let inFlight: Promise<void> | undefined;
        const write = () => {
          clearTimeout(change.timer);
          inFlight ??= enqueue(key, () => saveDraft(owner, date, draft)).then(
            () => {
              if (pending.get(key) === change) pending.delete(key);
            },
            (error: unknown) => {
              inFlight = undefined;
              throw error;
            },
          );
          return inFlight;
        };
        const change: Pending = {
          timer: setTimeout(() => void write().catch(reportFailure), 200),
          flush: write,
        };
        pending.set(key, change);
      },
      flush,
      async complete(date: string, saved: JournalDraft) {
        await flush(date);
        await enqueue(prefix + date, () => deleteDraft(owner, date, saved));
      },
      async clear(date: string) {
        const key = prefix + date;
        clearTimeout(pending.get(key)?.timer);
        pending.delete(key);
        await enqueue(key, () => deleteDraft(owner, date));
      },
      flushAll() {
        for (const key of pending.keys()) {
          if (key.startsWith(prefix))
            void flush(key.slice(prefix.length)).catch(reportFailure);
        }
      },
    };
  }, [owner]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') drafts.flushAll();
    });
    return () => {
      drafts.flushAll();
      subscription.remove();
    };
  }, [drafts]);

  return drafts;
}
