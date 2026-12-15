# 기록 초안 형식 (helgi-draft)

수기 기록 텍스트를 앱 데이터로 옮길 때 쓰는 간단한 JSON. id, 순서, 시각, 기구 단위 같은 기계적인 값은
가져오기 코드(`src/lib/draft.ts`)가 채운다. 헬스장, 동작, 기구는 이름(공백 무시)이나 별칭으로 기존 것을 찾아 쓰고,
없으면 새로 만든다. 같은 날짜, 시간대, 헬스장의 기록이 이미 있으면 건너뛴다.

넣는 방법은 둘이다.

- 클라우드로 바로: `npm run helgi -- import 초안.json` (먼저 `--dry-run`으로 확인)
- 앱에서: 설정 > JSON 합쳐서 가져오기(또는 붙여넣기)

## 예시

수기 기록:

```
12/14(일) 점심 회사 - 가슴
케이블 플라이 4번핀 15개 5세트
펙덱 90lb 12개 4세트
천국의 계단 8단계 10분
푸시업 30개 3세트 (손목 약간 시큰)
```

초안:

```json
{
  "app": "helgi-draft",
  "sessions": [
    {
      "date": "2026-12-14",
      "slot": "lunch",
      "gym": "회사",
      "bodyParts": ["가슴"],
      "start": "12:10",
      "end": "12:55",
      "entries": [
        { "exercise": "케이블 플라이", "sets": [{ "pin": 4, "reps": 15, "count": 5 }] },
        { "exercise": "펙덱 플라이", "bodyPart": "가슴", "load": "lb", "aliases": ["펙덱"], "sets": [{ "weight": 90, "reps": 12, "count": 4 }] },
        { "exercise": "천국의 계단", "bodyPart": "유산소", "sets": [{ "level": 8, "minutes": 10 }] },
        { "exercise": "푸시업", "bodyPart": "가슴", "sets": [{ "reps": 30, "count": 3 }], "pain": "손목", "note": "손목 약간 시큰" }
      ]
    }
  ]
}
```

## 필드

세션(`sessions[]`)

| 필드 | 필수 | 설명 |
| --- | --- | --- |
| date | O | `YYYY-MM-DD` |
| slot | O | `lunch` 또는 `dinner` |
| gym | O | 헬스장 이름. 없으면 새로 만든다 |
| bodyParts | | `가슴, 등, 어깨, 하체, 팔, 복근, 유산소` 중. 종목의 부위가 자동으로 더해진다 |
| start, end | | `HH:MM`(기본 한국 시간, 최상위 `tz`로 변경). 없으면 점심 12:00, 저녁 19:00부터 60분 |
| note | | 세션 메모 |
| entries | O | 한 일의 순서대로 |

종목(`entries[]`)

| 필드 | 설명 |
| --- | --- |
| exercise | 동작 이름. 기존 동작의 이름이나 별칭과 맞으면 그것을 쓴다 |
| bodyPart | 새 동작일 때만 필요. 세션 bodyParts가 하나뿐이면 그것을 쓴다 |
| load | 새 기구일 때만 의미 있음. `kg, lb, pin, cardio, bodyweight`. 생략하면 세트 값으로 추정(pin이면 핀, weight면 kg/lb, level/minutes/km면 유산소, 횟수만 있으면 맨몸) |
| aliases, unilateral, step | 새 동작/기구일 때의 별칭, 한쪽씩 여부, 증감 폭 |
| status | `done`(기본), `stopped`(중단), `skipped`(생략, 세트 없으면 기본) |
| pain | 통증 부위(무릎, 허리, 어깨, 손목, 팔꿈치, 목, 발목, 기타) |
| note | 메모 |
| sets | 세트 목록 |

세트(`sets[]`): `weight`+`unit`(kg/lb), `pin`, `level`, `minutes`, `km`(유산소 거리), `reps`, `side`(`both` 기본, 한쪽씩 동작은 `each`), `count`(같은 세트 반복 수).
"40kg 15개 5세트"는 `{ "weight": 40, "reps": 15, "count": 5 }`, 세트마다 다르면 줄을 나눈다.

## 체감과 인바디

세션에 `checkin`을 붙이면 그 운동의 체감 기록이 함께 들어간다. 모든 값은 선택이다.

```json
{
  "date": "2026-12-15", "slot": "lunch", "gym": "회사", "entries": [ ... ],
  "checkin": {
    "condition": 4, "sleep": 6.5, "fatigue": 3, "soreness": 2, "sorenessAreas": ["가슴"],
    "pains": [{ "area": "무릎", "score": 4 }],
    "note": "전날 야근"
  }
}
```

| 필드 | 설명 |
| --- | --- |
| condition | 컨디션 1(매우 나쁨)~5(매우 좋음) |
| sleep | 지난밤 수면 시간 |
| fatigue | 피로도 1(매우 개운)~5(매우 피곤) |
| soreness, sorenessAreas | 운동 전 근육통 1(없음)~5(심함)과 부위 |
| pains | `{ area, score(0~10), nextDay?(better/same/worse), nextDayScore? }` |

인바디는 최상위 `inbody` 배열로 넣는다. 세션 없이 인바디만 넣어도 된다. 같은 날짜의 측정이 이미 있으면 건너뛴다.

```json
{
  "app": "helgi-draft",
  "inbody": [
    {
      "date": "2026-12-15", "weight": 74.2, "muscle": 34.1, "fatKg": 14.5, "fatPct": 19.5,
      "segments": { "leftArm": 3.6, "rightArm": 3.7, "trunk": 26.0, "leftLeg": 9.1, "rightLeg": 9.2 },
      "conditions": ["아침 공복", "화장실 후"]
    }
  ]
}
```

`muscle`은 골격근량, `segments`는 부위별 근육량(kg)이다. 측정 조건은 `아침 공복, 화장실 후, 운동 전, 전날 음주, 식후, 운동 후` 중에서 쓴다.

## 기구만 등록하기

기록 없이 헬스장 기구만 만들 수도 있다.

```json
{
  "app": "helgi-draft",
  "gyms": [
    { "name": "회사", "equipment": [
      { "exercise": "랫 풀다운", "bodyPart": "등", "load": "pin" },
      { "exercise": "덤벨 컬", "bodyPart": "팔", "load": "kg", "step": 1 }
    ] }
  ]
}
```
