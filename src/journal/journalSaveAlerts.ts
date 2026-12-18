import { Alert } from 'react-native';
import type { SaveResult } from './saveJournalDraft';

export function showSaveAlerts(
  result: SaveResult,
  messages: {
    failure: string;
    conflict?: string;
    draftFailure?: string;
  },
) {
  switch (result.status) {
    case 'empty':
      Alert.alert('일기 내용을 입력해 주세요.');
      return;
    case 'conflict':
      Alert.alert(
        messages.conflict ??
          '저장된 일기가 바뀌었어요. 초안은 기기에 남아 있어요.',
      );
      return;
    case 'error':
      Alert.alert(
        result.stage === 'draft'
          ? (messages.draftFailure ?? messages.failure)
          : messages.failure,
      );
      return;
    case 'success':
      void result.cleanup.then((ok) => {
        if (!ok) Alert.alert('기기 초안을 정리하지 못했어요.');
      });
      return result.entry;
  }
}
