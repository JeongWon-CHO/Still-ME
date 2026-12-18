import { useJournalDiscard } from './useJournalDiscard';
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

import { saveJournalDraft } from './saveJournalDraft';
import { showSaveAlerts } from './journalSaveAlerts';
import { useJournalEditor } from './useJournalEditor';
import { restoreDraft, type EditorState } from './journalEditor';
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
  const [{ draft }, editor] = useJournalEditor<EditorState>(drafts.change, {
    date: entry.date,
  });
  const discard = useJournalDiscard(editor.read, drafts.complete);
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
    if (writing.current || discard.busy) return;
    if (viewing) setViewing(undefined);
    else if (draft)
      discard.request({ ...entry, photos }, () => {
        Keyboard.dismiss();
        editor.finish();
      });
    else onClose();
  }

  async function save() {
    if (!draft || writing.current) return;
    writing.current = true;
    setSaving(true);
    try {
      const complete = editor.trackSave(draft);
      const result = await saveJournalDraft({
        date: entry.date,
        drafts,
        saveEntry,
        draft,
      });
      const updated = showSaveAlerts(result, {
        failure: '일기를 저장하지 못했어요. 다시 시도해 주세요.',
      });
      if (!updated) return;
      const { photos, ...saved } = updated;
      setPhotos(photos);
      onSaved({ ...entry, ...saved, ...photoSummary(photos) });
      if (complete(updated.updatedAt) === 'unchanged') {
        editor.finish();
        Keyboard.dismiss();
      }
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
                    void editor
                      .restore(entry.date, () =>
                        restoreDraft(drafts.load, entry, photos),
                      )
                      .catch(() =>
                        Alert.alert('기기 초안을 불러오지 못했어요.'),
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
                busy={saving || discard.busy}
                onChange={(body) => editor.change(entry.date, { body })}
                onChangePhotos={(photos) =>
                  editor.change(entry.date, { photos })
                }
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
      {discard.dialog}
    </Modal>
  );
}
