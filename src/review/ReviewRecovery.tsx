import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Dialog } from '../Dialog';
import { Button, styles, Text } from '../ui';
import type { useReview } from './useReview';

type Props = Pick<
  ReturnType<typeof useReview>,
  | 'status'
  | 'busy'
  | 'online'
  | 'deleteStatus'
  | 'setDeleteStatus'
  | 'reload'
  | 'remove'
> & { year: string };

export function ReviewRecovery({
  status,
  year,
  busy,
  online,
  deleteStatus,
  setDeleteStatus,
  reload,
  remove,
}: Props) {
  const router = useRouter();
  return (
    <>
      {status === 'loading' && (
        <Text style={styles.muted}>회고를 불러오는 중이에요.</Text>
      )}
      {status === 'error' && (
        <View style={reviewStyles.recovery}>
          <Text style={styles.muted}>회고를 불러오지 못했어요.</Text>
          <Button label="다시 시도" disabled={busy} onPress={reload} />
        </View>
      )}
      {status === 'damaged-review' && (
        <View style={[styles.card, reviewStyles.recovery]}>
          <Text style={styles.body}>저장된 회고가 손상돼 열 수 없어요.</Text>
          <Text style={styles.muted}>
            다시 시도해도 열리지 않으면 회고를 지워 주세요.
          </Text>
          <View style={reviewStyles.actions}>
            <Button label="다시 시도" disabled={busy} onPress={reload} />
            <Button
              label="회고 지우기"
              disabled={busy || !online}
              onPress={() => setDeleteStatus('confirm')}
            />
          </View>
        </View>
      )}
      {status === 'damaged-goals' && (
        <View style={[styles.card, reviewStyles.recovery]}>
          <Text style={styles.body}>
            {year}년 목표가 손상돼 연간 회고를 열 수 없어요.
          </Text>
          <Text style={styles.muted}>
            목표 화면에서 손상된 목표를 정리한 뒤 다시 시도해 주세요.
          </Text>
          <View style={reviewStyles.actions}>
            <Button label="다시 시도" disabled={busy} onPress={reload} />
            <Button
              label="목표 화면으로"
              disabled={busy}
              onPress={() =>
                router.push({
                  pathname: '/yearly-goals',
                  params: { year },
                })
              }
            />
          </View>
        </View>
      )}
      {online && status === 'damaged-review' && deleteStatus && (
        <Dialog
          title="손상된 회고를 지울까요?"
          message={
            deleteStatus === 'error'
              ? '회고를 지우지 못했어요. 다시 시도해 주세요.'
              : '작성한 답변도 함께 지워지며 복구할 수 없어요.'
          }
          onClose={() => {
            if (!busy) setDeleteStatus(undefined);
          }}
        >
          <Button
            label="취소"
            disabled={busy}
            onPress={() => setDeleteStatus(undefined)}
          />
          <Button
            label={busy ? '지우는 중…' : '지우기'}
            primary
            disabled={busy}
            onPress={remove}
          />
        </Dialog>
      )}
    </>
  );
}

const reviewStyles = StyleSheet.create({
  recovery: { gap: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
