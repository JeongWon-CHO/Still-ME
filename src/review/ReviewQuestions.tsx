import { Platform, StyleSheet, Text as NativeText, View } from 'react-native';
import type { Cycle } from '../dates';
import { GoalAssessments } from '../goals/GoalAssessments';
import type { GoalAssessment } from '../goals/rules';
import { color, styles, Text, TextInput } from '../ui';
import type { getAnnualNavigation } from './annualSteps';
import type { useReview } from './useReview';

export const weeklyPrompt = '한 주를 돌아보며';
const yearly = [
  '올해를 한 문장으로 표현한다면?',
  '올해 가장 기억에 남는 순간은 무엇인가요?',
  '올해 ‘하길 잘했다’ 싶은 일이 있나요?',
  '1년 전의 나와 비교했을 때, 어떤 점에서 성장했다고 느끼나요?',
  '올해를 함께해 준 소중한 사람은 누구인가요?',
  '올해 바쁜 와중에도 시간을 내서 챙긴 건 뭐였나요?',
  '올해의 나에게 해주고 싶은 말은 무엇인가요?',
  '내년에는 어떤 사람이 되고 싶나요?',
  '1년 뒤의 나에게 편지를 남겨 주세요.',
];

type Props = Pick<
  ReturnType<typeof useReview>,
  | 'start'
  | 'reading'
  | 'busy'
  | 'done'
  | 'inAnnualFunnel'
  | 'content'
  | 'original'
  | 'changeAnswer'
  | 'changeAssessment'
> & {
  cycle: Cycle;
  navigation: ReturnType<typeof getAnnualNavigation>;
};

export function ReviewQuestions({
  cycle,
  start,
  reading,
  busy,
  done,
  inAnnualFunnel,
  content,
  original,
  changeAnswer,
  changeAssessment,
  navigation,
}: Props) {
  const { annualSections, currentPage } = navigation;
  const { answers: draft, assessments: goalDraft } = content;
  const month = Number(start.slice(5, 7));
  const prompts =
    cycle === 'week'
      ? [weeklyPrompt]
      : cycle === 'month'
        ? [
            `${month}월을 한 문장으로 표현한다면?`,
            `${month}월에는 뭘 할 때 가장 행복했나요?`,
            `${month}월에 가장 힘들었던 순간을 어떻게 보냈나요?`,
            `${month}월에 조금 더 익숙해지거나 잘하게 된 건 무엇인가요?`,
            `${month}월에 평소와 다르게 해본 일 중 뭐가 기억에 남나요?`,
            `${month}월에 이루고 싶었던 일을 위해 뭘 했나요?`,
          ]
        : yearly;
  const hints =
    cycle === 'month'
      ? [
          `나의 ${month}월은…`,
          '산책, 좋아하는 사람과 보낸 시간 등',
          '그때 했던 일이나 도움을 받은 일',
          '전보다 수월해진 일이나 익숙해진 습관',
          '새로 가본 곳이나 바꿔본 일상',
          '목표를 위해 실제로 해본 일',
        ]
      : cycle === 'year'
        ? [
            '나의 한 해는…',
            '오래도록 기억하고 싶은 순간',
            '먼저 연락한 일이나 미뤄뒀다가 해본 일',
            '예전보다 편하게 내 의견을 말한 순간',
            '고마운 사람과 그 이유',
            '잠깐이라도 산책한 시간이나 가족에게 안부를 전한 일',
            '수고한 자신에게 전하는 이야기',
            '이루고 싶은 것, 닮고 싶은 모습',
            '안녕, ' + (Number(start.slice(0, 4)) + 1) + '년의 나야.',
          ]
        : [];
  // 수정 중 답변을 추가해도 질문의 순서와 입력 포커스를 유지한다.
  const fields = prompts.map((prompt, index) => ({
    prompt,
    prefix: cycle === 'week' ? '' : `Q${index + 1}. `,
    index,
    answered: Boolean(original.answers[index]?.trim()),
  }));
  const answeredFields = fields.filter(({ answered }) => answered);
  const unansweredFields = fields.filter(({ answered }) => !answered);
  const renderGoalAssessments = (goals: GoalAssessment[]) => (
    <GoalAssessments
      goals={goals}
      reading={reading}
      busy={busy}
      inFunnel={inAnnualFunnel}
      onChange={changeAssessment}
    />
  );
  const pageFields = !inAnnualFunnel
    ? fields
    : 'answerIndex' in currentPage
      ? [fields[currentPage.answerIndex]]
      : [];

  function renderPrompt({ prompt, prefix }: (typeof fields)[number]) {
    return (
      <>
        {prefix !== '' && (
          <NativeText style={reviewStyles.questionNumber}>{prefix}</NativeText>
        )}
        {prompt}
      </>
    );
  }

  function renderCompletedField(field: (typeof fields)[number]) {
    const { prompt, prefix, index } = field;
    const editingQuestion = cycle !== 'week' && !reading;
    const value = draft[index] ?? '';
    const hint = hints[index] ?? '한 주를 돌아본 생각을 적어 보세요.';
    const showHint = editingQuestion && value.length === 0;
    const input = (
      <TextInput
        multiline
        scrollEnabled={false}
        accessibilityLabel={reading ? undefined : prefix + prompt}
        accessibilityHint={showHint ? hint : undefined}
        value={value}
        editable={!reading && !busy}
        placeholder={editingQuestion ? undefined : hint}
        placeholderTextColor={color.muted}
        underlineColorAndroid="transparent"
        style={
          editingQuestion
            ? [
                styles.body,
                reviewStyles.questionInput,
                showHint && StyleSheet.absoluteFill,
              ]
            : reviewStyles.completedInput
        }
        onChangeText={(text) => changeAnswer(index, text)}
      />
    );
    return (
      <View key={prompt} style={reviewStyles.answer}>
        {cycle !== 'week' && (
          <Text
            style={editingQuestion ? reviewStyles.questionPrompt : styles.muted}
          >
            {renderPrompt(field)}
          </Text>
        )}
        {editingQuestion ? (
          <View
            style={[
              reviewStyles.outlinedInput,
              reviewStyles.questionInputFrame,
            ]}
          >
            {showHint && (
              <Text
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[styles.muted, reviewStyles.questionPlaceholder]}
              >
                {hint}
              </Text>
            )}
            {input}
          </View>
        ) : (
          input
        )}
      </View>
    );
  }

  return done ? (
    <>
      {cycle === 'year' ? (
        annualSections
          .flatMap(({ id, title, start, end }) => {
            const sectionFields = fields
              .slice(start, end)
              .filter(({ answered }) => !reading || answered);
            return id === 'goals' || sectionFields.length
              ? [{ id, title, sectionFields }]
              : [];
          })
          .map(({ id, title, sectionFields }, index) => (
            <View
              key={id}
              style={[
                reviewStyles.annualSection,
                index > 0
                  ? reviewStyles.annualSectionBreak
                  : reviewStyles.annualFirstSection,
              ]}
            >
              <Text style={styles.heading} accessibilityRole="header">
                {title}
              </Text>
              {id === 'goals'
                ? renderGoalAssessments(goalDraft)
                : sectionFields.map(renderCompletedField)}
            </View>
          ))
      ) : cycle === 'month' ? (
        <View style={reviewStyles.monthlyQuestions}>
          {answeredFields.map(renderCompletedField)}
          {!reading &&
            answeredFields.length > 0 &&
            unansweredFields.length > 0 && (
              <View style={reviewStyles.monthlyQuestionDivider} />
            )}
          {!reading && unansweredFields.map(renderCompletedField)}
        </View>
      ) : (
        (reading ? answeredFields : fields).map(renderCompletedField)
      )}
    </>
  ) : (
    <>
      {inAnnualFunnel &&
        'goalId' in currentPage &&
        renderGoalAssessments(
          goalDraft.filter(({ id }) => id === currentPage.goalId),
        )}
      {pageFields.map((field) => (
        <View
          key={field.prompt}
          style={inAnnualFunnel ? reviewStyles.annualAnswer : styles.card}
        >
          <Text style={styles.body}>{renderPrompt(field)}</Text>
          <TextInput
            multiline
            accessibilityLabel={field.prefix + field.prompt}
            value={draft[field.index] ?? ''}
            editable={!busy}
            placeholder={
              hints[field.index] ?? '한 주를 돌아본 생각을 적어 보세요.'
            }
            placeholderTextColor={color.muted}
            style={[styles.input, inAnnualFunnel && reviewStyles.outlinedInput]}
            onChangeText={(value) => changeAnswer(field.index, value)}
          />
        </View>
      ))}
    </>
  );
}

const reviewStyles = StyleSheet.create({
  annualSection: { gap: 14 },
  annualFirstSection: { marginTop: 8 },
  annualSectionBreak: {
    borderTopWidth: 1,
    borderTopColor: color.line,
    marginTop: 16,
    paddingTop: 26,
  },
  annualAnswer: { gap: 10 },
  outlinedInput: {
    padding: 12,
    borderWidth: 1,
    borderColor: '#d6d3d1',
    borderRadius: 12,
  },
  answer: { gap: 4 },
  monthlyQuestions: { gap: 22 },
  monthlyQuestionDivider: {
    height: 1,
    marginVertical: 8,
    backgroundColor: color.line,
  },
  questionPrompt: { ...styles.body, fontWeight: '500' },
  questionNumber: { color: '#8B5E46' },
  questionInputFrame: {
    minHeight: 48,
    justifyContent: 'center',
    padding: 0,
  },
  questionInput: {
    minHeight: 46,
    paddingHorizontal: 12,
    // The iOS multiline input draws the text below the visual center.
    paddingTop: Platform.OS === 'ios' ? 7 : 10,
    paddingBottom: Platform.OS === 'ios' ? 13 : 10,
    textAlignVertical: 'top',
  },
  questionPlaceholder: { paddingHorizontal: 12, paddingVertical: 8 },
  completedInput: {
    ...styles.body,
    padding: 0,
    textAlignVertical: 'top',
    // Align the native input's text with the diary card's Text baseline.
    top: -3,
  },
});
