import { ChevronLeft } from 'lucide-react-native';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { Button, color, styles, Text, TextInput } from '../ui';
import {
  GOAL_COUNT_DIGITS,
  GOAL_TITLE_LIMIT,
  type Goal,
  type GoalCriterion,
} from './rules';

const criteria = [
  ['count', '총 횟수'],
  ['weekly', '주간 횟수'],
  ['once', '완료 여부'],
] as const;

export function GoalEditorScreen({
  goal,
  upcoming,
  visible,
  busy,
  onClose,
  onSave,
}: {
  goal?: Goal;
  upcoming: boolean;
  visible: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (title: string, criterion: GoalCriterion) => void;
}) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const existing = goal?.criterion;
  const [title, setTitle] = useState(goal?.title ?? '');
  const [kind, setKind] = useState<(typeof criteria)[number][0]>(
    existing?.kind ?? 'once',
  );
  const [targets, setTargets] = useState({
    count: existing?.kind === 'count' ? String(existing.target) : '',
    weekly: existing?.kind === 'weekly' ? String(existing.target) : '',
  });
  const [unit, setUnit] = useState(
    existing?.kind === 'count' ? existing.unit : '',
  );
  const requiresTarget = kind === 'count' || kind === 'weekly';
  const amount = requiresTarget ? Number(targets[kind]) : 0;
  const canSave =
    !busy && Boolean(title.trim()) && (!requiresTarget || amount > 0);
  const titleLabel = upcoming ? '내년에 해보고 싶은 일' : '올해 해보고 싶은 일';

  function submit() {
    if (!canSave) return;
    const cleanTitle = title.trim();
    switch (kind) {
      case 'once':
        onSave(cleanTitle, { kind: 'once' });
        break;
      case 'count':
        onSave(cleanTitle, {
          kind: 'count',
          target: amount,
          unit: unit.trim() || '회',
        });
        break;
      case 'weekly':
        onSave(cleanTitle, { kind: 'weekly', target: amount });
        break;
    }
  }

  return (
    <Modal
      visible={visible}
      presentationStyle="fullScreen"
      animationType={reducedMotion ? 'none' : 'slide'}
      onRequestClose={onClose}
    >
      <SafeAreaView
        style={styles.safe}
        edges={['top', 'left', 'right']}
        onAccessibilityEscape={onClose}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={editorStyles.viewport}
        >
          <View style={[editorStyles.column, editorStyles.header]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="취소하고 뒤로 가기"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={onClose}
              style={editorStyles.back}
            >
              <ChevronLeft color={color.ink} size={22} />
            </Pressable>
            <Text style={styles.heading} accessibilityRole="header">
              {goal ? '목표 수정' : '목표 추가'}
            </Text>
          </View>
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[editorStyles.column, editorStyles.content]}
          >
            <Text style={styles.body}>{titleLabel}</Text>
            <TextInput
              accessibilityLabel={titleLabel}
              placeholder="예. 혼자 해외여행 가기"
              placeholderTextColor={color.muted}
              value={title}
              onChangeText={setTitle}
              maxLength={GOAL_TITLE_LIMIT}
              editable={!busy}
              style={editorStyles.input}
              returnKeyType="done"
            />
            <View style={editorStyles.criteria}>
              <Text style={styles.body}>연말 기록 방식</Text>
              <View style={editorStyles.choices}>
                {criteria.map(([value, label]) => (
                  <View key={value} style={editorStyles.choice}>
                    <Button
                      label={label}
                      disabled={busy}
                      selected={kind === value}
                      primary={kind === value}
                      fullWidth
                      onPress={() => setKind(value)}
                    />
                  </View>
                ))}
              </View>
              {requiresTarget ? (
                <View style={editorStyles.measure}>
                  <Text style={styles.muted}>
                    {kind === 'count'
                      ? '연간 목표 횟수와 단위'
                      : '매주 목표 횟수'}
                  </Text>
                  <View
                    style={[
                      editorStyles.choices,
                      kind === 'weekly' && editorStyles.weeklyInput,
                    ]}
                  >
                    {kind === 'weekly' && <Text style={styles.body}>매주</Text>}
                    <TextInput
                      accessibilityLabel={
                        kind === 'count' ? '목표 횟수' : '매주 목표 횟수'
                      }
                      placeholder={kind === 'count' ? '12' : '2'}
                      placeholderTextColor={color.muted}
                      inputMode="numeric"
                      value={targets[kind]}
                      maxLength={GOAL_COUNT_DIGITS}
                      onChangeText={(value) => {
                        if (/^\d*$/.test(value)) {
                          setTargets((current) => ({
                            ...current,
                            [kind]: value,
                          }));
                        }
                      }}
                      editable={!busy}
                      style={[editorStyles.input, editorStyles.target]}
                    />
                    {kind === 'count' ? (
                      <TextInput
                        accessibilityLabel="단위"
                        placeholder="회 (예. 권)"
                        placeholderTextColor={color.muted}
                        value={unit}
                        onChangeText={setUnit}
                        maxLength={12}
                        editable={!busy}
                        style={[editorStyles.input, editorStyles.unit]}
                      />
                    ) : (
                      <Text style={styles.body}>회</Text>
                    )}
                  </View>
                </View>
              ) : (
                <Text style={styles.muted}>
                  총 횟수나 주간 횟수를 고르면 목표 숫자도 정할 수 있어요.
                </Text>
              )}
            </View>
          </ScrollView>
          <View
            style={[
              editorStyles.column,
              editorStyles.footer,
              { paddingBottom: Math.max(16, insets.bottom) },
            ]}
          >
            <Button
              label="저장"
              primary
              fullWidth
              disabled={!canSave}
              onPress={submit}
            />
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const editorStyles = StyleSheet.create({
  viewport: { flex: 1 },
  column: { width: '100%', maxWidth: 620, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  back: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: 24, gap: 12 },
  criteria: { gap: 12, marginTop: 14 },
  footer: { paddingHorizontal: 24, paddingTop: 10 },
  input: {
    ...styles.body,
    minHeight: 48,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: color.line,
  },
  choices: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  choice: { flexBasis: '30%', flexGrow: 1 },
  weeklyInput: { columnGap: 16 },
  measure: { gap: 6 },
  target: { minWidth: 56 },
  unit: { minWidth: 110, flexGrow: 1 },
});
