# 헬기 작업 안내 (Claude용)

혼자 쓰는 운동 기록 PWA. 구조와 개발 명령은 README.md 참고.

## 수기 기록을 받아 넣을 때

사용자가 수기 운동 기록 텍스트를 주면 헬스장, 기구, 단위 등록과 기록 입력을 Claude가 대신 한다.

1. `npm run helgi -- catalog`로 현재 헬스장별 기구와 단위를 본다. 같은 기구는 기존 이름을 그대로 쓴다(별칭도 맞춰짐).
2. 텍스트를 `docs/draft-format.md` 형식의 초안 JSON으로 옮긴다. 사용자는 채팅에 올리면 바로 들어가길 원하므로 아래 기본값으로 채우고 되묻지 않는다.
   - 날짜가 없으면 기록을 올린 날(한국 시간), 시간대가 없으면 올린 시각 기준(15시 전 점심, 이후 저녁).
   - 기존 기구는 catalog의 단위를 따른다. 새 기구는 표기로 정한다("4번핀"은 pin, "kg"/"lb"는 그 단위, "단계, 분"은 cardio, 횟수만 있으면 bodyweight).
   - 헬스장이 텍스트에 없고 기구 구성으로도 추정할 수 없을 때만 묻는다.
   - 텍스트에 수면, 피로, 근육통, 통증 점수가 있으면 세션의 `checkin`에, 인바디 수치가 있으면 최상위 `inbody`에 넣는다. 없는 값은 채우지 않는다.
3. `npm run helgi -- import 초안.json --dry-run`으로 새로 생길 헬스장과 기구, 건너뛸 기록을 확인한 뒤 `--dry-run` 없이 넣는다.
4. 결과(추가된 기록, 새 기구, 기본값으로 채운 항목)를 사용자에게 짧게 알린다. 앱은 열 때 자동으로 받아온다.

클라우드에 접속할 수 없으면(환경 변수 없음, 네트워크 차단) 같은 초안 JSON을 코드 블록으로 주고 앱의 설정 > JSON 붙여넣기로 가져오기에 넣게 한다.

## 클라우드 접속

`scripts/helgi.ts`는 로그인용 `HELGI_EMAIL`/`HELGI_PASSWORD` 또는 `HELGI_SUPABASE_EMAIL`/`HELGI_SUPABASE_PASSWORD`가 필요하다(또는 `.env.local`). URL과 publishable key는 없으면 배포 앱과 같은 공개 값을 쓴다. `npm run helgi`로 실행하면 Node가 HTTPS 프록시를 따른다(NODE_USE_ENV_PROXY=1).
앱과 같은 계정으로 로그인하므로 RLS가 적용된다. 분석용 SQL 뷰는 `supabase/schema.sql`의 `helgi_log`(세트 단위 기록), `helgi_catalog`, `helgi_checkins`(체감), `helgi_inbody`(체성분).

## 일요일 주간 점검

예약 작업이 매주 일요일 저녁(한국 시간)에 실행한다. 코치 규칙은 `.claude/agents/helgi-coach.md`와 `docs/coach/knowledge.md`(K16).

1. `npm run helgi -- review`: 이번 주(월~일) 점검. 앱 점검 탭과 같은 코드로 계산한다. 다른 주는 `--week 2026-12-14`.
2. `npm run helgi -- log --days 7`, `npm run helgi -- body --days 28`: 세부 기록, 체감, 인바디.
3. 다음 주 목표를 `docs/coach/targets-format.md` 형식으로 쓰고 `npm run helgi -- targets 파일 --dry-run` 후 저장. 앱 운동 화면에 "코치 목표"로 뜬다. 저장된 목표 확인은 `npm run helgi -- targets-list`.
4. 결과를 사용자에게 보고한다: 과부하율, 종목별 진행, 근육별 세트 중 범위 밖, 통증·피로, 다음 주 목표와 이유.

클라우드에 접속할 수 없으면 `review --file 백업.json`으로 계산하고, 목표는 파일 내용을 그대로 보고한다.

## 앱 코드를 고칠 때

- 배포 워크플로가 `npm run e2e`(e2e/smoke.mjs)를 통과해야 배포한다. 화면 흐름이나 DB 스키마를 바꾸면 이 시험도 함께 고친다.
- DB 버전을 올리면 e2e의 옛 DB 업그레이드 시험이 통과하는지 확인한다(옛 기기에서 기록이 안 보이던 사고가 있었다).
- 사용자가 오류를 말하면 설정 > 최근 오류의 복사 내용을 받아 원인을 본다.
