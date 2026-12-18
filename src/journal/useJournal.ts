import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { dayKey, fromKey } from '../dates';
import type { Entry } from '../store';
import { useTodayDate } from '../useTodayDate';
import { emptyPhotos, photoSummary, type EntryPhoto } from './entryPhotos';

import { useJournalDraft } from './useJournalDraft';
import { useJournalEntry } from './useJournalEntry';

const emptyEntries: Entry[] = [];

export function useJournal(openDate?: string) {
  const { loadEntriesInRange, loadEntryPhotos, saveEntry, deleteEntry } =
    useJournalEntry();
  const drafts = useJournalDraft();
  const [originalVersion, setOriginalVersion] = useState<string>();
  const today = useTodayDate();
  const [browsedMonth, setBrowsedMonth] = useState<Date>();
  const [entries, setEntries] = useState(emptyEntries);
  const [loadedMonthKey, setLoadedMonthKey] = useState<string>();
  const writeVersion = useRef(0);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string>();
  const [draft, setDraft] = useState('');
  const [draftPhotos, setDraftPhotos] = useState(emptyPhotos);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [pendingDelete, setPendingDelete] = useState<Entry>();
  const [reload, setReload] = useState(0);
  const [deleteError, setDeleteError] = useState(false);
  const month =
    browsedMonth ??
    fromKey(openDate ?? editing ?? pendingDelete?.date ?? today);
  const year = month.getFullYear();
  const index = month.getMonth();
  const start = dayKey(new Date(year, index, 1));
  const end = dayKey(new Date(year, index + 1, 1));

  const monthKey = start + ':' + reload;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const version = writeVersion.current;
      setLoading(true);
      loadEntriesInRange(start, end)
        .then(
          (rows) => {
            if (active) {
              if (version === writeVersion.current) {
                setEntries((current) =>
                  current.length === rows.length &&
                  current.every(
                    (entry, index) =>
                      entry.date === rows[index].date &&
                      entry.body === rows[index].body &&
                      entry.updatedAt === rows[index].updatedAt,
                  )
                    ? current
                    : rows,
                );
                setLoadedMonthKey(monthKey);
              }
              setError(false);
            }
          },
          () => {
            if (active) setError(true);
          },
        )
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [monthKey, start, end, loadEntriesInRange]),
  );

  async function edit(entry: Entry) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      const stored = await drafts.load(entry.date);
      const photos = stored?.photos ?? (await loadEntryPhotos(entry.date));
      setEditing(entry.date);
      setDraft(stored?.body ?? entry.body);
      setOriginalVersion(
        stored ? (stored.originalVersion ?? undefined) : entry.updatedAt,
      );
      setDraftPhotos(photos);
    } catch {
      Alert.alert('첨부 사진을 불러오지 못했어요. 다시 시도해 주세요.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  function cancelEdit() {
    setEditing(undefined);
    setDraftPhotos(emptyPhotos);
  }

  const goToMonth = useCallback(
    (targetYear: number, targetIndex: number) => {
      if (working.current || (targetYear === year && targetIndex === index))
        return;
      const target = new Date(targetYear, targetIndex, 1);
      setEditing(undefined);
      setDraftPhotos(emptyPhotos);
      setLoading(true);
      setError(false);
      setBrowsedMonth(
        dayKey(target).slice(0, 7) === today.slice(0, 7) ? undefined : target,
      );
    },
    [year, index, today],
  );
  const move = useCallback(
    (delta: number) => goToMonth(year, index + delta),
    [goToMonth, year, index],
  );

  function applySavedEntry(entry: Entry) {
    writeVersion.current += 1;
    setEntries((rows) =>
      rows.map((row) => (row.date === entry.date ? entry : row)),
    );
  }

  async function update(entry: Entry) {
    if (working.current) return;
    const text = draft.trim();
    if (!text) {
      Alert.alert('일기 내용을 입력해 주세요.');
      return;
    }
    working.current = true;
    setBusy(true);
    try {
      await drafts.flush(entry.date);
      const saved = await saveEntry(entry.date, text, {
        photos: draftPhotos,
        onlyIfMissing: originalVersion === undefined,
        originalVersion,
      });
      if (!saved) {
        Alert.alert('저장된 일기가 바뀌었어요. 초안은 기기에 남아 있어요.');
        return;
      }
      void drafts
        .complete(entry.date, {
          body: draft,
          photos: draftPhotos,
          originalVersion: originalVersion ?? null,
        })
        .catch(() => Alert.alert('기기 초안을 정리하지 못했어요.'));
      applySavedEntry({
        ...entry,
        ...photoSummary(draftPhotos),
        body: text,
        updatedAt: saved,
      });
      cancelEdit();
    } catch {
      Alert.alert('일기를 저장하지 못했어요.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function create(date: string, body: string, photos: EntryPhoto[]) {
    if (
      working.current ||
      loadedMonthKey !== monthKey ||
      date < start ||
      date >= end ||
      date > dayKey(new Date())
    ) {
      return false;
    }
    const text = body.trim();
    if (!text) {
      Alert.alert('일기 내용을 입력해 주세요.');
      return false;
    }
    working.current = true;
    setBusy(true);
    try {
      const saved = await saveEntry(date, text, {
        onlyIfMissing: true,
        photos,
      });
      if (!saved) {
        Alert.alert('이미 이 날짜에 쓴 일기가 있어요.');
        return false;
      }
      writeVersion.current += 1;
      setEntries((rows) => {
        const next = rows.filter((row) => row.date !== date);
        const index = next.findIndex((row) => row.date < date);
        next.splice(index === -1 ? next.length : index, 0, {
          date,
          body: text,
          ...photoSummary(photos),
          updatedAt: saved,
        });
        return next;
      });
      return true;
    } catch {
      Alert.alert('일기를 저장하지 못했어요. 다시 시도해 주세요.');
      return false;
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  function requestDelete(entry: Entry) {
    setDeleteError(false);
    setPendingDelete(entry);
  }

  function cancelDelete() {
    if (!busy) setPendingDelete(undefined);
  }

  async function confirmDelete() {
    if (!pendingDelete || working.current) return;
    working.current = true;
    setBusy(true);
    try {
      if ((await deleteEntry(pendingDelete)) === 'conflict') {
        setPendingDelete(undefined);
        setLoading(true);
        setReload((value) => value + 1);
        Alert.alert(
          '일기가 변경되어 삭제하지 않았어요.',
          '최신 내용을 확인해 주세요.',
        );
        return;
      }
      writeVersion.current += 1;
      setEntries((rows) =>
        rows.filter((row) => row.date !== pendingDelete.date),
      );
      setPendingDelete(undefined);
    } catch {
      setDeleteError(true);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  return {
    year,
    index,
    today,
    entries: loadedMonthKey === monthKey ? entries : emptyEntries,
    canCreate: loadedMonthKey === monthKey && !loading && !error,
    loading: loadedMonthKey !== monthKey && loading,
    error,
    editing,
    cancelEdit,
    draft,
    setDraft: (body: string) => {
      if (editing)
        drafts.change(editing, {
          body,
          photos: draftPhotos,
          originalVersion: originalVersion ?? null,
        });
      setDraft(body);
    },
    draftPhotos,
    setDraftPhotos: (photos: EntryPhoto[]) => {
      if (editing)
        drafts.change(editing, {
          body: draft,
          photos,
          originalVersion: originalVersion ?? null,
        });
      setDraftPhotos(photos);
    },
    busy,
    edit,
    move,
    goToMonth,
    update,
    applySavedEntry,
    create,
    pendingDelete,
    deleteError,
    requestDelete,
    cancelDelete,
    confirmDelete,
  };
}
