import { Alert } from 'react-native';
import type { SaveResult } from './saveJournalEdit';

export function showSaveAlerts(
  result: SaveResult,
  messages: {
    failure: string;
    conflict?: string;
  },
) {
  switch (result.status) {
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
