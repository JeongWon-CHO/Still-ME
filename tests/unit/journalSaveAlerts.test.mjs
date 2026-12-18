import { expect, test, vi } from 'vitest';
import { Alert } from 'react-native';
import { showSaveAlerts } from '../../src/journal/journalSaveAlerts';

vi.mock('react-native', () => ({ Alert: { alert: vi.fn() } }));

test.each([
  ['draft', '기기에 초안을 저장하지 못했어요.'],
  ['save', '일기를 저장하지 못했어요.'],
])('shows the correct message for a %s failure', (stage, message) => {
  showSaveAlerts(
    { status: 'error', stage, error: new Error(stage) },
    { failure: '일기를 저장하지 못했어요.' },
  );
  expect(Alert.alert).toHaveBeenLastCalledWith(message);
});
