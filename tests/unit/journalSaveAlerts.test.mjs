import { expect, test, vi } from 'vitest';
import { Alert } from 'react-native';
import {
  confirmJournalConflict,
  showSaveAlerts,
} from '../../src/journal/journalSaveAlerts';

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

test.each([
  ['v2', '덮어쓰기'],
  [null, '다시 저장'],
])('asks before retrying against %s', async (version, label) => {
  const answer = confirmJournalConflict(version);
  const buttons = Alert.alert.mock.lastCall[2];
  expect(buttons.map((button) => button.text)).toEqual(['계속 작성', label]);
  buttons[1].onPress();
  expect(await answer).toBe(true);
});
test('dismissing the conflict prompt never confirms', async () => {
  const answer = confirmJournalConflict('v2');
  Alert.alert.mock.lastCall[3].onDismiss();
  expect(await answer).toBe(false);
});
