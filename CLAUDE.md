# 헬기 작업 안내 (Claude용)

혼자 쓰는 운동 기록 PWA. 구조와 개발 명령은 README.md 참고.

## 수기 기록을 받아 넣을 때

사용자가 수기 운동 기록 텍스트를 주면 헬스장, 기구, 단위 등록과 기록 입력을 Claude가 대신 한다.

1. `npm run helgi -- catalog`로 현재 헬스장별 기구와 단위를 본다. 같은 기구는 기존 이름을 그대로 쓴다(별칭도 맞춰짐).
2. 텍스트를 `docs/draft-format.md` 형식의 초안 JSON으로 옮긴다. 모호한 것(날짜, 시간대, 헬스장, 핀인지 kg인지)은 추측하지 말고 묻는다.
3. `npm run helgi -- import 초안.json --dry-run`으로 새로 생길 헬스장과 기구, 건너뛸 기록을 확인한 뒤 `--dry-run` 없이 넣는다.
4. 결과(추가된 기록, 새 기구)를 사용자에게 짧게 알린다. 앱은 열 때 자동으로 받아온다.

클라우드에 접속할 수 없으면(환경 변수 없음, 네트워크 차단) 같은 초안 JSON을 파일로 주고 앱의 설정 > JSON 합쳐서 가져오기로 넣게 한다.

## 클라우드 접속

`scripts/helgi.ts`는 `HELGI_SUPABASE_URL`, `HELGI_SUPABASE_KEY`, `HELGI_EMAIL`, `HELGI_PASSWORD` 환경 변수(또는 `.env.local`)가 필요하다.
앱과 같은 계정으로 로그인하므로 RLS가 적용된다. 분석용 SQL 뷰는 `supabase/schema.sql`의 `helgi_log`(세트 단위 기록), `helgi_catalog`.
