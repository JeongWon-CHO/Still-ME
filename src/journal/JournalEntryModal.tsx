import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  View,
} from 'react-native';
import { dateLabel } from '../dates';
import type { Entry } from '../store';
import { Button, Page, styles, Text } from '../ui';
import { EntryEditor } from './EntryEditor';
import { photoSummary, type EntryPhoto } from './entryPhotos';
import { JournalPhotoPeek } from './JournalPhotoPeek';
import { JournalPhotoViewer } from './JournalPhotoViewer';

import { useJournalDraft } from './useJournalDraft';
import { useJournalEntry } from './useJournalEntry';

type Props = {
  entry: Entry;
  onClose: () => void;
  onSaved: (entry: Entry) => void;
};

export function JournalEntryModal({ entry, onClose, onSaved }: Props) {
  const { loadEntryPhotos, saveEntry } = useJournalEntry();
  const drafts = useJournalDraft();
  const [photos, setPhotos] = useState<EntryPhoto[]>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [viewing, setViewing] = useState<{
    photos: EntryPhoto[];
    index: number;
  }>();
  const [draft, setDraft] = useState<import('./draftStore').JournalDraft>();
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);

  useEffect(() => {
    let active = true;
    loadEntryPhotos(entry.date).then(
      (result) => {
        if (active) setPhotos(result);
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [entry.date, retry, loadEntryPhotos]);

  function close() {
    if (writing.current) return;
    if (draft) {
      Keyboard.dismiss();
      setDraft(undefined);
    } else if (viewing) setViewing(undefined);
    else onClose();
  }

  async function save() {
    if (!draft || writing.current) return;
    const body = draft.body.trim();
    if (!body) {
      Alert.alert('일기 내용을 입력해 주세요.');
      return;
    }
    writing.current = true;
    setSaving(true);
    try {
      await drafts.flush(entry.date);
      const saved = await saveEntry(entry.date, body, {
        photos: draft.photos,
        onlyIfMissing: draft.originalVersion === null,
        originalVersion: draft.originalVersion ?? undefined,
      });
      if (!saved) {
        Alert.alert('저장된 일기가 바뀌었어요. 초안은 기기에 남아 있어요.');
        return;
      }
      void drafts
        .complete(entry.date, draft)
        .catch(() => Alert.alert('기기 초안을 정리하지 못했어요.'));
      setPhotos(draft.photos);
      setDraft(undefined);
      onSaved({
        ...entry,
        ...photoSummary(draft.photos),
        body,
        updatedAt: saved,
      });
      Keyboard.dismiss();
    } catch {
      Alert.alert('일기를 저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal
      visible
      presentationStyle="fullScreen"
      animationType="slide"
      onRequestClose={close}
    >
      {viewing ? (
        <JournalPhotoViewer
          photos={viewing.photos}
          initialIndex={viewing.index}
          onClose={close}
        />
      ) : (
        <KeyboardAvoidingView
          style={styles.safe}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Page modal>
            {!draft && (
              <View style={styles.row}>
                <Button label="닫기" onPress={close} />
                <Button
                  label="수정"
                  disabled={!photos}
                  onPress={() => {
                    if (!photos || writing.current) return;
                    writing.current = true;
                    void drafts
                      .load(entry.date)
                      .then(
                        (stored) =>
                          setDraft(
                            stored ?? {
                              body: entry.body,
                              photos,
                              originalVersion: entry.updatedAt,
                            },
                          ),
                        () => Alert.alert('기기 초안을 불러오지 못했어요.'),
                      )
                      .finally(() => {
                        writing.current = false;
                      });
                  }}
                />
              </View>
            )}
            <Text accessibilityRole="header" style={styles.heading}>
              {dateLabel(entry.date)}
            </Text>
            {draft ? (
              <EntryEditor
                body={draft.body}
                photos={draft.photos}
                busy={saving}
                onChange={(body) => {
                  const next = { ...draft, body };
                  drafts.change(entry.date, next);
                  setDraft(next);
                }}
                onChangePhotos={(photos) => {
                  const next = { ...draft, photos };
                  drafts.change(entry.date, next);
                  setDraft(next);
                }}
                onCancel={close}
                onSave={save}
              />
            ) : (
              <>
                {error ? (
                  <Button
                    label="사진 다시 불러오기"
                    onPress={() => {
                      setError(false);
                      setRetry((count) => count + 1);
                    }}
                  />
                ) : !photos ? (
                  <JournalPhotoPeek preview={entry} />
                ) : (
                  <JournalPhotoPeek
                    preview={entry}
                    photos={photos}
                    onOpen={(index) => setViewing({ photos, index })}
                  />
                )}
                <Text style={styles.body}>{entry.body}</Text>
              </>
            )}
          </Page>
        </KeyboardAvoidingView>
      )}
    </Modal>
  );
}
