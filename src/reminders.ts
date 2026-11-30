import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { getDatabase } from './store';

const channelId = 'journal-reminders';
const prefix = 'still-me-reminder-';
const scheduleVersion = 2;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function ensurePermission() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(channelId, {
      name: '일기와 회고',
      importance: AndroidImportance.DEFAULT,
    });
  }
  if (
    !(await Notifications.getPermissionsAsync()).granted &&
    !(await Notifications.requestPermissionsAsync()).granted
  )
    return 'notifications';
  if (
    Platform.OS === 'android' &&
    !(await Notifications.requestExactAlarmPermissionsAsync()).granted
  )
    return 'exact';
  return 'granted';
}

export async function scheduleReminders(diary: boolean, review: boolean) {
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  const granted = (await Notifications.getPermissionsAsync()).granted;
  const reminders = [
    ...(diary
      ? Array.from({ length: 7 }, (_, index) => ({
          identifier: prefix + (index + 1),
          weekday: index + 1,
          isReview: false,
        }))
      : []),
    ...(review
      ? [{ identifier: prefix + 'review', weekday: 1, isReview: true }]
      : []),
  ];
  const scheduled = granted ? reminders : [];
  for (const { identifier, weekday, isReview } of scheduled) {
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: {
        title: isReview
          ? '한 주를 돌아볼 시간이에요'
          : '오늘을 기록할 시간이에요',
        body: isReview
          ? '이번 주의 일기를 읽고 회고를 남겨 보세요.'
          : '기억하고 싶은 순간을 일기에 남겨 보세요.',
        data: { screen: isReview ? '/review' : '/' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday,
        hour: isReview ? 21 : 22,
        minute: 0,
        channelId,
      },
    });
  }
  await Promise.all(
    pending
      .filter(
        (item) =>
          item.identifier.startsWith(prefix) &&
          !scheduled.some(({ identifier }) => item.identifier === identifier),
      )
      .map((item) =>
        Notifications.cancelScheduledNotificationAsync(item.identifier),
      ),
  );
  const db = await getDatabase();
  await db.runAsync(
    'INSERT OR REPLACE INTO settings VALUES (?, ?)',
    'reminder-schedule',
    scheduleKey(),
  );
}

function scheduleKey() {
  return (
    scheduleVersion + '/' + Intl.DateTimeFormat().resolvedOptions().timeZone
  );
}

export async function refreshReminderTimeZone() {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    "SELECT * FROM settings WHERE key IN ('diary-reminder', 'review-reminder', 'reminder-schedule')",
  );
  const values = new Map(rows.map((row) => [row.key, row.value]));
  const diary = values.get('diary-reminder') === '1';
  const review = values.get('review-reminder') === '1';
  if ((diary || review) && values.get('reminder-schedule') !== scheduleKey()) {
    await scheduleReminders(diary, review);
  }
}
