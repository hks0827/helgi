# 헬기 (헬스 기록)

혼자 쓰는 운동 기록 PWA. 수기 기록을 대체하는 것이 목표이며, 헬스장마다 기구와 단위(kg, lb, 핀 번호, 유산소, 맨몸)를 등록해 두고 그곳을 눌러 바로 기록을 시작한다.

## 기능 (v1)

- 헬스장 만들기, 기구 등록(이름, 부위, 단위, 증감 폭, 한쪽씩 여부, 검색용 별칭)
- 홈에서 헬스장을 눌러 시작. 시간대(점심/저녁)는 현재 시각으로 자동 선택, 부위를 고르면 같은 헬스장의 지난번 같은 부위 운동 순서를 불러온다
- 종목 하나를 끝낼 때마다 세트 표(세트, 지난번 같은 세트, 부하, 횟수)로 기록: 지난번 값이 미리 채워지고 "지난번과 같게" 또는 "이대로 완료" 한 번으로 확정
- 세트별로 다른 값, 생략, 중단(완료 세트 수, 통증 부위, 메모). 통증 기록은 다음에 같은 동작을 할 때 경고로 표시
- 운동 요약을 수기 기록과 같은 텍스트로 복사, 기록 목록과 동작별 이력
- 주간 점검(점검 탭): 주간 과부하율, 종목별 진행 상태(증량, 반복 증가, 유지, 후퇴, 정체, 통증), 부위별 주간 세트와 빈도, 다음 목표
- 운동 뒤 분석(점검 탭 위 칸 주간, 추이, 월간, 종목)
  - 종목 상세: 기구(헬스장)별 e1RM, 최고 부하, 볼륨 추이 그래프(1개월, 3개월, 전체). 핀은 핀 번호와 최고 핀 반복, 맨몸은 반복. 개인 기록(최고 e1RM, 최고 부하, 최고 볼륨, 무게별 최고 반복)과 PR을 세운 날 표시
  - 추이: 주별 과부하율 꺾은선(목표 50%)과 근육별 주간 세트 8·12주 막대(기준 10~20세트 띠). 과부하율은 주간 점검과 같은 계산
  - 월간: 운동 달력, 운동 횟수·세트·평균 시간과 지난달 비교, 헬스장·시간대별 비교, 근육별 주당 세트, 이달 PR
  - 운동 요약의 "이번 운동 성과": 이번 운동에서 세운 PR, 직전 수행 대비 증량·반복 증가·후퇴 종목, 직전 같은 부위 운동과 세트·반복·무게 볼륨 비교
  - 계산은 `src/lib/analysis.ts`. 같은 기구끼리만 비교하며, 세션 전체 무게 볼륨 하나만 lb를 kg로 환산해 더한다
- 운동 화면의 "이번 목표": 이중 진행 규칙(docs/coach/knowledge.md K6)으로 계산. 마지막 세트 RIR을 선택 입력하면 증량 판단에 반영된다
- 운동 체감: 운동을 끝내면 요약 화면에서 컨디션, 지난밤 수면, 피로도, 근육통, 통증 부위와 강도(0~10)를 칩 몇 번으로 남긴다. 통증을 남긴 다음 날에는 홈에서 "나아짐, 같음, 나빠짐"을 한 번 눌러 기록한다(K10.2)
- 인바디: 점검 탭 > 인바디 기록(몸 상태 화면)에서 측정일별 체중, 골격근량, 체지방량·률, 부위별 근육량, 측정 조건을 넣고 직전 측정과의 차이를 본다. 점검 탭에 그 주의 체감 요약과 체성분 변화가 나온다
- JSON 백업 내보내기와 가져오기
- Supabase 클라우드 동기화(선택). 데이터는 기기의 IndexedDB에 먼저 저장되고, 로그인하면 변경분이 자동으로 오간다
- 기록 초안(helgi-draft) 가져오기: 수기 기록을 간단한 JSON으로 옮기면 헬스장, 기구, 단위까지 자동으로 만든다(docs/draft-format.md)

## 개발

```bash
npm install
npm run dev      # 개발 서버
npm run build    # 타입 체크 + 프로덕션 빌드
npm run lint
npm run e2e      # 빌드 결과로 핵심 흐름 시험(옛 DB 업그레이드, 시작, 기록, 종료, 수정, 삭제). CI가 배포 전에 실행
```

스택: React 19, TypeScript, Vite, Tailwind CSS v4, Dexie(IndexedDB), vite-plugin-pwa, React Router(HashRouter).

화면 모양: 검정 배경, zinc 카드, emerald 강조 한 가지(Hevy의 화면 구조를 참고). 공통 클래스는 `src/index.css`의 `card`, `btn`, `btn-primary`, `field`, 제목·묶음·숫자 줄·아이콘은 `src/components/ui.tsx`.

## 배포

`main`에 푸시하면 GitHub Actions가 빌드해서 GitHub Pages로 배포한다(Settings > Pages: Source = GitHub Actions). 배포 주소는 `https://<사용자>.github.io/helgi/`이며, 휴대폰 브라우저에서 열어 홈 화면에 추가해 쓴다.

## 클라우드 동기화 설정

1. [supabase.com](https://supabase.com)에서 프로젝트를 만든다(무료 플랜으로 충분).
2. SQL Editor에 `supabase/schema.sql` 내용을 붙여 넣고 Run.
3. Authentication > Users > Add user > Create new user로 내 이메일과 비밀번호를 만든다(Auto Confirm 체크). 다른 사람이 가입하지 못하게 Authentication > Sign In / Providers에서 "Allow new users to sign up"을 끈다.
4. Project Settings > API Keys에서 Project URL과 Publishable key를 확인한다.
5. 앱의 설정 > 클라우드 동기화에 URL, 키, 이메일, 비밀번호를 넣고 로그인한다. 처음 로그인하면 기기에 있던 기록이 모두 올라간다.

동작 방식: 서버에는 `helgi_rows` 테이블 하나에 앱 테이블의 행을 jsonb로 저장한다. 기기의 쓰기는 Dexie 미들웨어가 outbox에 쌓아 두었다가 올리고(push), 서버가 매긴 seq 이후의 변경을 받는다(pull). 앱을 열 때, 화면으로 돌아올 때, 기록이 바뀐 2초 뒤에 동기화한다.

## CLI (Claude용 통로)

```bash
cp .env.example .env.local   # URL, 키, 이메일, 비밀번호 입력
npm run helgi -- catalog                    # 헬스장별 기구와 단위
npm run helgi -- log --days 14              # 최근 기록(세션별 체감 포함)
npm run helgi -- body --days 90             # 인바디와 체감 기록
npm run helgi -- import 초안.json --dry-run  # 백업 JSON이나 기록 초안을 클라우드에 합쳐 넣기
npm run helgi -- export backup.json
npm run helgi -- review                     # 이번 주 주간 점검(앱 점검 탭과 같은 계산)
npm run helgi -- targets 목표.json --dry-run  # 코치 목표 저장(docs/coach/targets-format.md)
npm run helgi -- targets-list               # 다음 주 코치 목표
```

## 데이터 모델

- Gym: 헬스장
- Exercise: 운동 동작(헬스장 무관, 이름으로 헬스장 간 기록을 묶음)
- Equipment: 특정 헬스장의 기구. 단위(loadType)와 증감 폭을 가진다
- Session: 한 번의 운동(날짜, 시간대, 헬스장, 부위)
- Entry: 세션 안의 종목 한 줄(대기, 완료, 중단, 생략)
- SetRecord: 세트 하나. 무게는 기록 당시 단위(kg 또는 lb) 그대로 저장하고 서로 환산하지 않는다
- Checkin: 운동 한 번의 체감(세션과 1:1, id가 세션 id와 같다). 수면, 피로, 근육통, 컨디션, 통증 목록(부위, 0~10, 다음 날 변화)
- InBody: 체성분 측정 한 번. 측정일, 체중, 골격근량, 체지방량·률, 부위별 근육량, 측정 조건

로컬 DB(Dexie) 버전: v1 기본 테이블, v2 outbox(동기화), v3 checkins와 inbody. 테이블을 더할 때는 `supabase/schema.sql`의 tbl 제약도 고쳐서 다시 실행해야 서버가 그 행을 받는다. 스키마를 바꾸면 기존 데이터가 있는 프로필에서 구버전에서 신버전으로 올리는 업그레이드를 브라우저로 확인한다.

## 코치 에이전트

`.claude/agents/helgi-coach.md`는 운동 기록을 읽고 다음 세션 처방, 점진적 과부하, 통증 대응을 제안하는 Claude Code 서브에이전트다. 판단 근거는 `docs/coach/knowledge.md`(출처와 근거 등급이 달린 지식 베이스)에 있고, 앱에 아직 없는 체감·인바디 정보는 `docs/coach/checkin-template.md` 형식으로 넘긴다. 저장소에서 Claude Code를 열고 "helgi-coach로 이 백업 JSON 봐줘"처럼 요청하면 된다.
