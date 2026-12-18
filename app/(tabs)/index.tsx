import { useState } from 'react';
import { Alert, Modal, StyleSheet, View } from 'react-native';
import { dateLabel } from '../../src/dates';
import { Dialog } from '../../src/Dialog';
import type { EntryPhoto } from '../../src/journal/entryPhotos';
import { JournalEntryModal } from '../../src/journal/JournalEntryModal';
import { JournalPhotoPeek } from '../../src/journal/JournalPhotoPeek';
import { JournalPhotoViewer } from '../../src/journal/JournalPhotoViewer';
import { RecordCardHeader } from '../../src/RecordCardHeader';
import type { Entry } from '../../src/store';
import { JournalComposer } from '../../src/today/JournalComposer';
import { JournalHistory } from '../../src/today/JournalHistory';
import { TodayHeader } from '../../src/today/TodayHeader';
import { useToday } from '../../src/today/useToday';
import { Button, Page, styles, Text } from '../../src/ui';

export default function Today() {
  const today = useToday();
  const [selectedEntry, setSelectedEntry] = useState<Entry>();
  const [viewing, setViewing] = useState<{
    photos: EntryPhoto[];
    index: number;
  }>();
  const [pendingDelete, setPendingDelete] =
    useState<Pick<Entry, 'date' | 'updatedAt'>>();
  const [deleteError, setDeleteError] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const savedEntry = today.editing ? null : today.entry;

  async function confirmDelete() {
    if (!pendingDelete) return;
    const result = await today.remove(pendingDelete);
    if (result !== 'failed') {
      setPendingDelete(undefined);
      if (result === 'conflict')
        Alert.alert(
          '일기가 변경되어 삭제하지 않았어요.',
          '최신 내용을 확인해 주세요.',
        );
    } else {
      setDeleteError(true);
    }
  }

  return (
    <Page>
      <TodayHeader
        date={today.date}
        cycle={today.cycle}
        disabled={today.status !== 'ready'}
        onSelectCycle={today.selectCycle}
      />
      {today.status === 'loading' && (
        <Text style={styles.muted}>일기를 불러오는 중이에요.</Text>
      )}
      {today.status === 'error' && (
        <View style={styles.card}>
          <Text style={styles.body}>일기 저장소를 열지 못했어요.</Text>
          <Button label="다시 시도" onPress={today.retryToday} />
        </View>
      )}
      {today.status === 'ready' && (
        <>
          <View style={[styles.card, todayStyles.journalCard]}>
            <RecordCardHeader
              label={today.editing ? '일기 수정' : '오늘의 일기'}
              heading
              busy={today.busy}
              onEdit={savedEntry ? today.edit : undefined}
              onDelete={
                savedEntry
                  ? () => {
                      setDeleteError(false);
                      setPendingDelete({
                        date: savedEntry.date,
                        updatedAt: savedEntry.updatedAt,
                      });
                    }
                  : undefined
              }
            />
            {savedEntry ? (
              <>
                <JournalPhotoPeek
                  photos={savedEntry.photos}
                  onOpen={(index) =>
                    setViewing({ photos: savedEntry.photos, index })
                  }
                />
                <Text style={styles.body}>{savedEntry.body}</Text>
              </>
            ) : (
              <JournalComposer
                key={today.date}
                body={today.body}
                saving={today.busy}
                message={today.message}
                onChangeBody={today.changeBody}
                photos={today.draftPhotos}
                onChangePhotos={today.changePhotos}
                onSave={today.save}
                saveLabel={today.editing ? '변경 사항 저장' : '저장'}
                onCancel={
                  today.isDraftOpen
                    ? () => setDiscarding(true)
                    : today.editing
                      ? today.cancelEdit
                      : undefined
                }
              />
            )}
          </View>
          {today.draftDates.some(
            (date) => date !== today.date || !today.isDraftOpen,
          ) && (
            <View style={styles.card}>
              <Text style={styles.heading}>저장된 초안</Text>
              {today.draftDates
                .filter((date) => date !== today.date || !today.isDraftOpen)
                .map((date) => (
                  <Button
                    key={date}
                    label={dateLabel(date)}
                    disabled={today.busy}
                    onPress={() => today.openDraft(date)}
                  />
                ))}
            </View>
          )}
          <JournalHistory
            past={today.past}
            pastStatus={today.pastStatus}
            limit={today.limit}
            onRetry={today.retryPast}
            onLoadMore={today.loadMore}
            onOpenEntry={setSelectedEntry}
          />
        </>
      )}
      {discarding && (
        <Dialog
          title="작성하던 내용을 어떻게 할까요?"
          onClose={() => setDiscarding(false)}
        >
          <Button
            label="초안으로 남기기"
            primary
            onPress={() => {
              setDiscarding(false);
              today.cancelEdit();
            }}
          />
          <Button
            label="변경 내용 버리기"
            onPress={() => {
              setDiscarding(false);
              void today.discardDraft();
            }}
          />
        </Dialog>
      )}
      {today.entry && pendingDelete?.date === today.date && (
        <Dialog
          title="일기를 삭제할까요?"
          message={
            deleteError
              ? '일기를 삭제하지 못했어요. 다시 시도해 주세요.'
              : '삭제한 일기는 복구할 수 없어요.'
          }
          onClose={() => {
            if (!today.busy) setPendingDelete(undefined);
          }}
        >
          <Button
            label="취소"
            disabled={today.busy}
            onPress={() => setPendingDelete(undefined)}
          />
          <Button
            label={today.busy ? '삭제 중…' : '삭제'}
            primary
            disabled={today.busy}
            onPress={confirmDelete}
          />
        </Dialog>
      )}
      {selectedEntry && (
        <JournalEntryModal
          entry={selectedEntry}
          onSaved={(entry) => {
            setSelectedEntry(entry);
            today.applySavedPastEntry(entry);
          }}
          onClose={() => setSelectedEntry(undefined)}
        />
      )}
      {viewing && (
        <Modal
          presentationStyle="fullScreen"
          animationType="slide"
          onRequestClose={() => setViewing(undefined)}
        >
          <JournalPhotoViewer
            photos={viewing.photos}
            initialIndex={viewing.index}
            onClose={() => setViewing(undefined)}
          />
        </Modal>
      )}
    </Page>
  );
}

const todayStyles = StyleSheet.create({
  journalCard: { gap: 14 },
});
