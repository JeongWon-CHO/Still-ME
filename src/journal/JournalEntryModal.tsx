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
import type { Entry, EntryWithPhotos } from '../store';
import { Button, Page, styles, Text } from '../ui';
import { EntryEditor } from './EntryEditor';
import { photoSummary, type EntryPhoto } from './entryPhotos';
import { JournalPhotoPeek } from './JournalPhotoPeek';
import { JournalPhotoViewer } from './JournalPhotoViewer';
import { saveJournalEdit } from './saveJournalEdit';
import { confirmJournalConflict, showSaveAlerts } from './journalSaveAlerts';
import { useJournalEditor } from './useJournalEditor';
import { initialEdit, type EditorState } from './journalEditor';
import { useJournalEntry } from './useJournalEntry';

type Props = {
  date: string;
  onClose: () => void;
  onSaved: (entry: Entry) => void;
};

export function JournalEntryModal({ date, onClose, onSaved }: Props) {
  const { loadEntry, loadVersion, saveEntry } = useJournalEntry();

  const [entry, setEntry] = useState<EntryWithPhotos | null>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [viewing, setViewing] = useState<{
    photos: EntryPhoto[];
    index: number;
  }>();
  const [{ content }, editor] = useJournalEditor<EditorState>({
    date,
  });
  const discard = useJournalDiscard(editor.read);
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);

  useEffect(() => {
    let active = true;
    loadEntry(date).then(
      (result) => {
        if (active) setEntry(result);
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [date, retry, loadEntry]);

  function close() {
    if (writing.current) return;
    if (viewing) setViewing(undefined);
    else if (content && entry)
      discard.request(entry, () => {
        Keyboard.dismiss();
        editor.finish();
      });
    else onClose();
  }

  async function save() {
    if (!content || writing.current) return;
    writing.current = true;
    setSaving(true);
    try {
      const complete = editor.trackSave(content);
      const result = await saveJournalEdit({
        date,
        saveEntry,
        conflict: {
          loadVersion,
          confirm: confirmJournalConflict,
          read: editor.read,
        },
        content,
      });
      const updated = showSaveAlerts(result, {
        failure: '일기를 저장하지 못했어요. 다시 시도해 주세요.',
      });
      if (!updated) return;
      const { photos, ...saved } = updated;
      setEntry(updated);
      onSaved({ ...saved, ...photoSummary(photos) });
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
            {!content && (
              <View style={styles.row}>
                <Button label="닫기" onPress={close} />
                <Button
                  label="수정"
                  disabled={!entry}
                  onPress={() => {
                    if (!entry || writing.current) return;
                    editor.set({
                      date,
                      content: initialEdit(entry),
                    });
                  }}
                />
              </View>
            )}
            <Text accessibilityRole="header" style={styles.heading}>
              {dateLabel(date)}
            </Text>
            {content ? (
              <EntryEditor
                body={content.body}
                photos={content.photos}
                busy={saving}
                onChange={(body) => editor.change(date, { body })}
                onChangePhotos={(photos) => editor.change(date, { photos })}
                onCancel={close}
                onSave={save}
              />
            ) : error ? (
              <Button
                label="일기 다시 불러오기"
                onPress={() => {
                  setError(false);
                  setRetry((count) => count + 1);
                }}
              />
            ) : entry === undefined ? (
              <Text style={styles.muted}>일기를 불러오는 중이에요.</Text>
            ) : entry === null ? (
              <Text style={styles.muted}>저장된 일기가 삭제됐어요.</Text>
            ) : (
              <>
                <JournalPhotoPeek
                  preview={entry}
                  photos={entry.photos}
                  onOpen={(index) =>
                    setViewing({ photos: entry.photos, index })
                  }
                />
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
