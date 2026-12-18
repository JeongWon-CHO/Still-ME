# 겹날 프로젝트 지침

## Git 브랜치

기능 작업 브랜치 이름은 항상 `feat/#<번호>/<kebab-case-작업명>` 형식을 사용한다. 예시는 `feat/#2/social-login`이다. 작업과 연결된 GitHub 이슈 또는 PR 번호가 있으면 그 번호를 사용한다. 프로젝트의 기능 브랜치에는 `codex/` 접두사 대신 이 형식을 적용한다.

## 개발 및 운영 환경

- 로컬 Expo 기본값은 `development`다. 운영 빌드와 제출에만 `APP_VARIANT=production`을 명시한다. 환경 설정 변경 후 `npm run test:config`를 실행한다.
- 기존 `ios/`, `android/`가 있으면 환경을 바꾸기 전에 네이티브 변경 사항을 확인하고 대상 환경으로 다시 생성한다. 앱 ID가 개발용 `com.ahinarium.stillme.dev`인지 확인한다.

## Supabase 마이그레이션

- 한 프로젝트에서 운영은 `public`, 개발은 `dev`를 사용한다. 이미 적용된 마이그레이션은 수정하지 않고 새 파일을 추가한다.
- 일기 테이블 변경은 두 스키마를 명시하고 컬럼, 제약조건, 인덱스, 트리거, RLS 정책과 권한을 함께 검토한다. 의도적으로 시차를 두면 차이와 후속 적용 계획을 PR에 기록한다. 개발 데이터는 운영으로 복사하지 않는다.
- 새 테이블을 두 환경에 추가할 때는 비교 검사도 확장한다. 사진은 같은 버킷의 서로 다른 경로를 사용하므로 업로드 정책과 탈퇴 시 정리 범위를 별도로 확인한다.
- 로컬 DB에 마이그레이션을 적용한 뒤 `npm run check:db`로 구조와 정책을 비교한다. 계정별 동작 검사는 로컬에서 `supabase/tests/dev_journal_rls.sql`을 실행한다.
- 원격 적용 전 `npx supabase db push --remote --dry-run`으로 대상과 변경 목록을 확인한다. 적용 후 `npm run check:db -- --remote`로 다시 비교한다.
