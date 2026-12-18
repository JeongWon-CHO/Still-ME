import { expect, test, vi } from 'vitest';
import { Alert } from 'react-native';
import { showSaveAlerts } from '../../src/journal/journalSaveAlerts';

vi.mock('react-native', () => ({ Alert: { alert: vi.fn() } }));

test.each([
  [
    'conflict',
    '저장된 일기가 바뀌었어요. 작성 중인 내용은 아직 저장되지 않았어요.',
  ],
  ['error', '일기를 저장하지 못했어요.'],
])('shows the correct message for %s', (status, message) => {
  showSaveAlerts({ status }, { failure: '일기를 저장하지 못했어요.' });
  expect(Alert.alert).toHaveBeenLastCalledWith(message);
});
