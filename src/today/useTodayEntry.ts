import { confirmJournalConflict } from '../journal/journalSaveAlerts';
import { useJournalDiscard } from '../journal/useJournalDiscard';
import { useEffect, useRef, useState } from 'react';
import { emptyPhotos, type EntryPhoto } from '../journal/entryPhotos';
import { type Entry, type EntryWithPhotos } from '../store';
import {
  initialEdit,
  keepLocalEdit,
  hasActiveEdit,
  type EditorState,
} from '../journal/journalEditor';
import { useJournalEditor } from '../journal/useJournalEditor';
import { saveJournalEdit } from '../journal/saveJournalEdit';
import type { useJournalEntry } from '../journal/useJournalEntry';
import type { LoadStatus } from './useToday';

type TodayJournal = EditorState & {
  entry: EntryWithPhotos | null;
  message?: string;
};

export function useTodayEntry(
  today: string,
  isFocused: boolean,
  {
    loadEntry,
    loadVersion,
    publishEntry,
    saveEntry,
    deleteEntry,
  }: ReturnType<typeof useJournalEntry>,
) {
  const [journal, editor] = useJournalEditor<TodayJournal>({
    date: today,
    entry: null,
  });
  const discard = useJournalDiscard(editor.read);
  const { set: setJournal } = editor;
  const { date, entry, content, message = '' } = journal;
  const editPhotos = content?.photos ?? emptyPhotos;
  const targetDate = hasActiveEdit(journal) ? date : today;
  const body = content?.body ?? entry?.body ?? '';
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const writeVersion = useRef(0);
  const conflictDate = useRef<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!isFocused) return;
    let active = true;
    async function load() {
      const key = targetDate;
      const before = editor.read();
      const version = writeVersion.current;
      // A write on yesterday's entry cannot invalidate the new day's read.
      const superseded = () =>
        before.date === key && version !== writeVersion.current;
      if (before.date !== key) setStatus('loading');
      try {
        const fresh = conflictDate.current === key;
        conflictDate.current = null;
        const entry = await loadEntry(key, { fresh });
        if (!active) return;
        setJournal((current) => {
          if (superseded()) return current;
          if (keepLocalEdit(before, current)) {
            if (current.date !== key) return current;
            return {
              ...current,
              entry,
            };
          }
          return { date: key, entry };
        });
        setStatus('ready');
      } catch {
        if (!active || superseded()) return;
        const current = editor.read();
        if (current.date === key && current.content) {
          setJournal({
            ...current,
            message:
              '일기를 다시 불러오지 못했어요. 작성 중인 내용은 아직 저장되지 않았어요.',
          });
          setStatus('ready');
        } else {
          setStatus('error');
        }
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [targetDate, isFocused, retry, loadEntry, setJournal, editor]);

  function edit() {
    if (!entry || writing.current) return;
    setJournal((current) =>
      current.date === date && current.entry?.updatedAt === entry.updatedAt
        ? { ...current, content: initialEdit(entry) }
        : current,
    );
  }

  async function save() {
    if (
      writing.current ||
      editor.read().date !== date ||
      editor.read().content !== content
    )
      return;
    writing.current = true;
    setBusy(true);
    try {
      const complete = editor.trackSave(content);
      const result = await saveJournalEdit({
        date,
        saveEntry,
        conflict: {
          confirmNewEntryConflict: true,
          loadVersion,
          confirm: confirmJournalConflict,
          read: editor.read,
        },
        content: content ?? initialEdit(entry ?? undefined),
      });
      if (result.status === 'empty') {
        const message = '일기 내용을 입력해 주세요.';
        setJournal((current) =>
          current.date === date ? { ...current, message } : current,
        );
        return;
      }
      if (result.status === 'error') throw result.error;
      if (result.status === 'cancelled') return;
      if (result.status === 'conflict') {
        setJournal((current) =>
          current.date === date
            ? {
                ...current,
                message:
                  '이미 이 날짜에 쓴 일기가 있어요. 작성 중인 내용은 아직 저장되지 않았어요.',
              }
            : current,
        );
        return;
      }
      const savedEntry = result.entry;
      writeVersion.current += 1;
      publishEntry(date, savedEntry);
      const outcome = complete(savedEntry.updatedAt);
      if (outcome === 'unchanged') {
        setJournal({ date, entry: savedEntry });
      } else if (outcome === 'continued')
        setJournal({ ...editor.read(), entry: savedEntry });
    } catch {
      setJournal((current) =>
        current.date === date
          ? {
              ...current,
              message: '저장하지 못했어요. 다시 시도해 주세요.',
            }
          : current,
      );
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  async function remove(target: Pick<Entry, 'date' | 'updatedAt'>) {
    if (writing.current || target.date !== date) return 'failed';
    writing.current = true;
    setBusy(true);
    try {
      const result = await deleteEntry(target);
      if (result === 'conflict') {
        if (editor.read().date !== date) return 'stale';
        conflictDate.current = date;
        retryToday();
      } else {
        if (editor.read().date === date) {
          writeVersion.current += 1;
          setJournal({ date, entry: null });
        }
        publishEntry(date, null);
      }
      return result;
    } catch {
      return 'failed';
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  function retryToday() {
    setStatus('loading');
    setRetry((count) => count + 1);
  }

  function changeContent(patch: { body: string } | { photos: EntryPhoto[] }) {
    const current = editor.read();
    if (current.date !== date || (!current.content && current.entry)) return;
    if (current.message) setJournal({ ...current, message: undefined });
    editor.change(date, patch, initialEdit());
  }

  function cancelEdit() {
    if (writing.current) return;
    discard.request(entry, () => {
      writeVersion.current++;
      setJournal((current) => ({ date: current.date, entry: current.entry }));
    });
  }

  return {
    targetDate,
    date,
    status,
    retryToday,
    entry,
    body,
    changeBody: (body: string) => changeContent({ body }),
    editPhotos,
    changePhotos: (photos: EntryPhoto[]) => changeContent({ photos }),
    editing: entry !== null && content !== undefined,
    canCancel: content !== undefined,
    discardDialog: discard.dialog,
    edit,
    cancelEdit,
    busy,
    message,
    save,
    remove,
  };
}
