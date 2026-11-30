import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppHeader } from '../AppHeader';
import { dateLabel, dayKey } from '../dates';
import { JournalComposer } from '../today/JournalComposer';
import { Button, Page, styles, Text } from '../ui';
import type { JournalDraft } from './draftStore';
import { emptyPhotos } from './entryPhotos';
import { useJournalDraft } from './useJournalDraft';

type Props = { userId: string; onRetry: () => void };

export function OfflineDraftScreen({ userId, onRetry }: Props) {
  const [date, setDate] = useState(() => dayKey(new Date()));
  const drafts = useJournalDraft(userId);
  const [dates, setDates] = useState<string[]>([]);

  function refreshDates() {
    void drafts
      .dates()
      .then((rows) => setDates(rows.map((row) => row.date)))
      .catch(() => {});
  }

  useEffect(() => {
    let active = true;
    void drafts
      .dates()
      .then((rows) => {
        if (active) setDates(rows.map((row) => row.date));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [drafts]);

  return (
    <Page modal>
      <AppHeader />
      <Text style={styles.heading} accessibilityRole="header">
        기기 초안
      </Text>
      <Text style={styles.body}>
        연결이 돌아오면 로그인 상태를 다시 확인하고 일기를 저장할 수 있어요.
      </Text>
      <Button label="연결 다시 확인" onPress={onRetry} />
      <DraftEditor key={date} date={date} drafts={drafts} />
      {[...new Set([dayKey(new Date()), ...dates])]
        .filter((item) => item !== date)
        .map((item) => (
          <Button
            key={item}
            label={dateLabel(item)}
            onPress={() => {
              refreshDates();
              setDate(item);
            }}
          />
        ))}
    </Page>
  );
}

function DraftEditor({
  date,
  drafts,
}: {
  date: string;
  drafts: ReturnType<typeof useJournalDraft>;
}) {
  const [draft, setDraft] = useState<JournalDraft>();
  const [message, setMessage] = useState('초안을 불러오는 중이에요.');
  useEffect(() => {
    let active = true;
    void drafts
      .load(date)
      .then((stored) => {
        if (!active) return;
        setDraft(
          stored ?? { body: '', photos: emptyPhotos, originalVersion: null },
        );
        setMessage(stored ? '기기에 저장된 초안을 불러왔어요.' : '');
      })
      .catch(() => {
        if (active) setMessage('기기 초안을 불러오지 못했어요.');
      });
    return () => {
      active = false;
    };
  }, [date, drafts]);

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>{dateLabel(date)}</Text>
      {draft ? (
        <JournalComposer
          body={draft.body}
          photos={draft.photos}
          onChangePhotos={(photos) => {
            const next = { ...draft, photos };
            setDraft(next);
            drafts.change(date, next);
            setMessage('');
          }}
          saving={false}
          message={message}
          saveLabel="초안 저장"
          onChangeBody={(body) => {
            const next = { ...draft, body };
            setDraft(next);
            drafts.change(date, next);
            setMessage('');
          }}
          onSave={() => {
            void drafts.flush(date).then(
              () => setMessage('기기에 초안을 저장했어요.'),
              () => setMessage('기기에 초안을 저장하지 못했어요.'),
            );
          }}
        />
      ) : (
        <Text style={styles.muted}>{message}</Text>
      )}
    </View>
  );
}
