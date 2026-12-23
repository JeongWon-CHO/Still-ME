const annualSteps = [
  { id: 'memory', title: '한 해를 기억하며', start: 0, end: 3 },
  { id: 'goals', title: '올해의 목표 돌아보기', start: 3, end: 3 },
  { id: 'present', title: '지금의 나를 기록하며', start: 3, end: 7 },
  { id: 'future', title: '다가올 한 해를 바라보며', start: 7, end: 9 },
] as const;

export type AnnualPageId = `question:${number}` | `goal:${string}`;
export const firstAnnualPage: AnnualPageId = 'question:0';

type AnnualPage =
  | { id: `question:${number}`; answerIndex: number }
  | { id: `goal:${string}`; goalId: string };

export function getAnnualSections(goalIds: string[]) {
  return annualSteps
    .filter(({ id }) => id !== 'goals' || goalIds.length > 0)
    .map((section) => {
      const { id, start, end } = section;
      const pages: AnnualPage[] =
        id === 'goals'
          ? goalIds.map((goalId) => ({ id: `goal:${goalId}`, goalId }))
          : Array.from({ length: end - start }, (_, offset) => {
              const answerIndex = start + offset;
              return { id: `question:${answerIndex}`, answerIndex };
            });
      return { ...section, pages };
    });
}

export function restoreAnnualPage(
  saved: string | null | undefined,
  goalIds: string[],
) {
  const sections = getAnnualSections(goalIds);
  const savedPage = sections
    .flatMap(({ pages }) => pages)
    .find(({ id }) => id === saved);
  if (savedPage) return savedPage.id;
  const sectionId =
    saved?.startsWith('goal:') || saved === 'goals'
      ? goalIds.length
        ? 'goals'
        : 'present'
      : saved;
  return (
    sections.find(({ id }) => id === sectionId)?.pages[0]?.id ?? firstAnnualPage
  );
}

export function getAnnualNavigation(
  goalIds: string[],
  annualPage: AnnualPageId,
) {
  const annualSections = getAnnualSections(goalIds);
  const annualPages = annualSections.flatMap(({ pages }, sectionIndex) =>
    pages.map((page, indexInSection) => ({
      ...page,
      sectionIndex,
      indexInSection,
    })),
  );
  const pageIndex = Math.max(
    0,
    annualPages.findIndex(({ id }) => id === annualPage),
  );
  const currentPage = annualPages[pageIndex];
  const currentSection = annualSections[currentPage.sectionIndex];
  const previousPage = annualPages[pageIndex - 1];
  const nextPage = annualPages[pageIndex + 1];
  return {
    annualSections,
    currentPage,
    currentSection,
    previousPage,
    nextPage,
  };
}
