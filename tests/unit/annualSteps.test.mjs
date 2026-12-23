import { expect, test } from 'vitest';
import {
  getAnnualNavigation,
  restoreAnnualPage,
} from '../../src/review/annualSteps';

test.each([0, 1, 3])(
  '목표 %i개일 때 모든 질문과 목표의 양방향 이동 및 단계 경계를 유지한다',
  (count) => {
    const ids = ['c', 'a', 'b'].slice(0, count);
    const sections = [
      ['memory', ['question:0', 'question:1', 'question:2']],
      ...(count ? [['goals', ids.map((id) => 'goal:' + id)]] : []),
      ['present', ['question:3', 'question:4', 'question:5', 'question:6']],
      ['future', ['question:7', 'question:8']],
    ];
    const order = sections.flatMap(([, pages]) => pages);
    let index = 0;
    sections.forEach(([section, pages], sectionIndex) => {
      pages.forEach((id, indexInSection) => {
        const { currentPage, currentSection, previousPage, nextPage } =
          getAnnualNavigation(ids, id);
        expect(currentSection.id).toBe(section);
        expect(currentPage).toMatchObject({ id, sectionIndex, indexInSection });
        expect(previousPage?.id).toBe(order[index - 1]);
        expect(nextPage?.id).toBe(order[index + 1]);
        expect(restoreAnnualPage(id, ids)).toBe(id);
        index++;
      });
    });
  },
);

test('저장한 목표가 사라지면 첫 목표 또는 평가 다음 질문에서 이어 쓴다', () => {
  expect(restoreAnnualPage('goal:old', ['b', 'a'])).toBe('goal:b');
  expect(restoreAnnualPage('goal:old', [])).toBe('question:3');
});
