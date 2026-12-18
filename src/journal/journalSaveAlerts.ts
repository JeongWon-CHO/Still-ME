import { Alert } from 'react-native';
import type { SaveResult } from './saveJournalEdit';

export function confirmJournalConflict(
  version: string | null,
): Promise<boolean> {
  const deleted = version === null;
  return new Promise((resolve) => {
    Alert.alert(
      deleted ? '저장된 일기가 삭제됐어요' : '저장된 일기가 바뀌었어요',
      deleted
        ? '현재 작성한 내용과 사진으로 일기를 다시 만들까요?'
        : '현재 작성한 내용과 사진으로 바꿀까요?',
      [
        { text: '계속 작성', style: 'cancel', onPress: () => resolve(false) },
        {
          text: deleted ? '다시 저장' : '덮어쓰기',
          style: deleted ? 'default' : 'destructive',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

export function showSaveAlerts(
  result: SaveResult,
  messages: {
    failure: string;
    conflict?: string;
  },
) {
  switch (result.status) {
    case 'cancelled':
      return;
    case 'empty':
      Alert.alert('일기 내용을 입력해 주세요.');
      return;
    case 'conflict':
      Alert.alert(
        messages.conflict ??
          '저장된 일기가 바뀌었어요. 작성 중인 내용은 아직 저장되지 않았어요.',
      );
      return;
    case 'error':
      Alert.alert(messages.failure);
      return;
    case 'success':
      return result.entry;
  }
}
