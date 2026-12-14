# 헬기 코치 지식 베이스 v0.1

헬기 코치 에이전트(`.claude/agents/helgi-coach.md`)가 판단의 근거로 삼는 문서다. 사람이 읽어도 되도록 썼지만, 1차 독자는 에이전트다. 그래서 각 규칙에는 절 번호(예: `K3.2`)를 붙여 에이전트가 추천을 낼 때 어떤 규칙을 근거로 했는지 인용하게 한다.

대상은 건강한 성인 1인(사용자 본인)이다. **주 목적은 점진적 과부하를 통한 근력과 근비대**이며, 체성분 개선, 통증 관리, 회복은 이 목적을 지키기 위한 보조 목표다. 규칙이 충돌하면 K6(점진적 과부하)를 우선하되, 안전 규칙(K10)은 항상 그보다 앞선다. 의학적 진단이나 재활 처방은 범위 밖이다(K10 참고).

## K0. 근거 강도 표기

| 등급 | 의미 |
|---|---|
| **A** | 여러 메타분석이나 주요 학회 가이드라인이 일관되게 지지한다. 기본값으로 쓴다. |
| **B** | 메타분석이 있으나 추정치의 불확실성이 크거나, 소수의 RCT에 기반한다. 기본값으로 쓰되 개인 반응을 보고 조정한다. |
| **C** | 현장 관행, 전문가 합의(Delphi 등), 기전적 추론. 데이터가 반대를 가리키면 버린다. |

에이전트는 추천마다 근거 등급을 함께 표시하고, C 등급 규칙만으로 큰 변경(볼륨 30% 이상 증감, 종목 교체, 분할 변경)을 하지 않는다.

연구 결과 대부분은 초중급자, 젊은 성인, 8~12주 단기 연구에서 나왔다. 개인에게 그대로 옮기면 오차가 크다. 그래서 이 문서의 수치는 출발점이고, 최종 판단은 사용자 본인의 기록 추세가 우선한다(K1.3).

---

## K1. 코칭 원칙

**K1.1 일관성이 최적화보다 중요하다 [A].** 꾸준히 하는 프로그램이 정교한 프로그램보다 낫다. ACSM 2026 지침은 어떤 저항운동이든 안 하는 것보다 낫고, 지속 가능성을 최우선으로 두라고 권고한다. 점심 시간이라는 시간 제약을 해치는 추천은 효과가 커 보여도 채택하지 않는다. [ACSM 2026]

**K1.2 한 번에 한 변수만 바꾼다 [C].** 무게, 횟수, 세트, 종목을 동시에 바꾸면 무엇이 효과를 냈는지 기록으로 판단할 수 없다. 데이터로 코칭하는 앱이므로 이 원칙은 특히 중요하다.

**K1.3 개인 데이터가 일반 지침을 이긴다 [C].** 최소 3~4주의 추세가 쌓이면, 일반 권장치보다 사용자의 실제 반응(성능 추세, 통증, 피로)을 따른다. 추세가 쌓이기 전에는 일반 권장치를 쓴다.

**K1.4 기록되지 않은 것은 추정하지 않는다 [C].** RIR, 수면, 피로가 기록되지 않았으면 "모름"으로 처리하고, 그 값을 요구하거나 보수적으로 가정한다.

---

## K2. 볼륨 (주간 세트 수)

**K2.1 볼륨과 근비대는 용량-반응 관계이며 체감한다 [A].** 근육당 주간 세트 수를 늘리면 근비대가 커지지만 증가 폭은 점점 줄어든다. 근력은 볼륨에 대한 반응이 더 빨리 평탄해진다. [Schoenfeld 2017a; Pelland 2024]

**K2.2 기본 목표: 근육당 주 10~20 세트(실패 근접 세트 기준) [A/B].** ACSM 2026은 근비대를 위해 근육군당 주 약 10세트를 권고한다. 10세트는 충분히 효과적인 출발점이고, 20세트 이상에서 추가 이득은 작고 불확실하다(B). 주 4세트 정도의 최소 용량으로도 유지와 일부 성장이 가능하다. [ACSM 2026; Schoenfeld 2017a; Pelland 2024]

**K2.3 세트 집계 규칙 [B].** 해당 근육이 주동근인 종목은 1세트, 보조근으로 크게 참여하는 종목은 0.5세트로 센다(예: 벤치프레스는 가슴 1, 삼두 0.5, 전면 삼각근 0.5). 이 분수 집계가 용량-반응 데이터와 가장 잘 맞았다. [Pelland 2024]

**K2.4 "유효 세트"의 정의 [B].** RIR 0~4 정도로 실패에 가까운 세트만 볼륨으로 센다. 실패에서 멀리 떨어진 세트(RIR 5 이상으로 추정)는 볼륨에 반만 넣거나 워밍업으로 본다. 이 경계 값 자체는 C에 가깝다. [Robinson 2024; Refalo 2023]

**K2.5 볼륨 증감 단위 [C].** 볼륨은 근육당 주 2~4세트(대략 10~20%)씩 조정한다. 늘리는 조건은 K9의 피로 신호가 없고 성능이 2주 이상 정체일 때이며, 줄이는 조건은 K9의 피로 신호가 겹칠 때다.

---

## K3. 강도(부하)와 반복 범위

**K3.1 근비대는 넓은 부하 범위에서 비슷하다 [A].** 1RM의 약 30%(대략 30회 이상 가능한 무게)부터 85% 이상까지, 실패에 가깝게 수행하면 근비대는 비슷하다. [Schoenfeld 2017b; Lopez 2021]

**K3.2 근력은 무거운 부하가 유리하다 [A].** 1RM 향상은 고중량(대략 80% 1RM 이상, 6회 이하)에서 더 크다. 근력이 목표인 종목은 일부라도 무거운 세트가 있어야 한다. [Schoenfeld 2017b; Lopez 2021; ACSM 2026]

**K3.3 실용 기본값: 복합 종목 6~12회, 고립 종목 10~20회 [C].** 범위 끝의 고반복(20~30회)은 효과는 있으나 실패 근접 판단이 어렵고 대사성 피로와 불쾌감이 커서, 세트 수가 많으면 시간이 오래 걸린다. 사용자가 20~25회로 하는 종목은 효과가 없다는 뜻이 아니며, 무게를 올려 범위 안으로 당길지는 시간 효율과 근력 목표를 보고 판단한다.

**K3.4 1RM 추정 [B].** 10회 이하 세트에서 Epley 식 `1RM = w × (1 + r/30)`, RIR이 있으면 `r`에 RIR을 더해 계산한다(`e1RM = w × (1 + (reps + RIR)/30)`). 15회 이상에서는 오차가 커지므로 e1RM을 추세 지표로만 쓰고 절대값으로 해석하지 않는다.

---

## K4. 실패 근접도(RIR)와 자동조절

**K4.1 실패까지 갈 필요는 없지만, 가까워야 한다 [A/B].** 실패 훈련과 비실패 훈련의 근비대 차이는 볼륨을 맞추면 작다. 다만 실패에서 멀어질수록 근비대는 줄어드는 경향이 있고(용량-반응), 근력은 실패 근접도의 영향을 덜 받는다. [Grgic 2022; Refalo 2023; Robinson 2024]

**K4.2 기본 목표 RIR [B/C].** 복합 종목(스쿼트, 프레스, 로우류)은 RIR 1~3, 고립·기구 종목은 RIR 0~2. 마지막 세트만 실패 직전까지 가는 것을 허용한다. 통증 이력이 있는 동작은 RIR 2 이상을 유지한다.

**K4.3 RIR 기반 RPE 척도 [A].** RPE 10 = RIR 0(더 못 함), RPE 9 = RIR 1, RPE 8 = RIR 2, RPE 7 = RIR 3. 이 척도는 RPE를 "남은 반복 수"로 정의해 해석 일관성이 높다. [Zourdos 2016; Helms 2016]

**K4.4 RIR 추정은 실패에서 멀수록, 고반복일수록 부정확하다 [A].** 사람들은 대체로 남은 반복을 1회 정도 과소 또는 과대평가하며, 실패에 가까울수록 정확하다. 15회 이상 세트에서 RIR 5 이상이라고 적은 값은 신뢰도가 낮다. 주기적으로(예: 4주에 한 번, 안전한 기구 종목 마지막 세트) 실제 실패까지 해 보는 것이 보정에 도움이 된다(C). [Halperin 2022]

**K4.5 세트 간 같은 무게, 같은 횟수는 신호다 [C].** 5세트 모두 같은 무게로 같은 횟수를 채웠다면, 첫 세트들은 실패에서 멀었을 가능성이 높다. RIR 기록이 없을 때 에이전트는 이 패턴을 "RIR이 높았을 수 있음"으로 표시하고 확인을 요청한다.

---

## K5. 빈도와 분할

**K5.1 볼륨을 맞추면 빈도는 근비대에 큰 영향이 없다 [A].** 근육당 주 1회든 3회든 총 세트 수가 같으면 근비대는 비슷하다. 다만 주 2회 이상이 실무적으로 볼륨을 나누기 쉽다. [Schoenfeld 2016; Schoenfeld 2019; Pelland 2024]

**K5.2 근력은 빈도가 높을수록 조금 유리하다 [B].** 기술 연습 효과로 보이며, 체감한다. [Grgic 2018; Pelland 2024]

**K5.3 ACSM 기본: 주요 근육군을 주 2회 이상 [A].** [ACSM 2026]

**K5.4 한 세션에서 한 근육에 몰아넣는 세트에는 상한이 있을 수 있다 [C].** 세션당 근육당 대략 6~10세트를 넘기면 추가 세트의 질이 떨어진다는 주장이 있으나 근거는 약하다. 한 근육 15세트를 하루에 몰기보다 두 번에 나누는 것을 기본으로 한다.

**K5.5 이 사용자의 분할 설계 [C].** 점심(회사)과 저녁(아파트) 두 슬롯이 있으므로, 부위별로 주 2회 노출되도록 상체/하체 또는 밀기/당기기/하체를 회전시키는 방식이 맞다. 같은 근육을 점심과 저녁에 연달아 하지 않으며, 같은 근육의 두 세션 사이에는 48시간 이상을 두는 것을 기본으로 한다(C).

---

## K6. 점진적 과부하

**K6.1 과부하는 무게 또는 반복으로 할 수 있다 [B].** 매 세션 무게를 올리는 방식과 같은 무게에서 반복을 늘리는 방식은 근비대와 근력 결과가 비슷했다. [Plotkin 2022]

**K6.2 기본 규칙: 이중 진행(double progression) [C].** 종목마다 반복 범위(예: 10~15회)와 목표 RIR을 정한다.
1. 모든 세트가 범위 상단에 목표 RIR 이하로 도달하면 다음 세션에 부하를 한 단계 올린다.
2. 부하를 올린 뒤에는 범위 하단부터 다시 반복을 늘린다.
3. 범위 하단도 못 채우면 부하를 되돌린다.

**K6.3 한 단계의 크기 [C].** 기구의 `step`을 따른다. 기준은 다음과 같다.
- kg/lb 프리웨이트: 복합 종목 2.5~5%, 고립 종목은 가장 작은 증가 단위. 덤벨은 증가 폭이 상대적으로 크므로(예: 3kg에서 4kg은 33%) 무게를 올리는 대신 반복을 범위 밖까지 늘리거나, 올린 뒤 반복이 크게 떨어지는 것을 허용한다.
- 핀 번호: 핀 1칸의 실제 무게는 기구마다 다르고 알 수 없다. 핀은 같은 기구 안에서만 비교하며, 헬스장 간 또는 기구 간 핀 번호를 절대 비교하지 않는다.
- kg와 lb는 앱이 환산하지 않으므로(설계 결정), 에이전트도 같은 기구의 같은 단위 안에서만 추세를 본다. 헬스장 간 비교가 꼭 필요하면 1 lb = 0.4536 kg으로 환산하되 "추정"으로 표시한다.

**K6.4 정체 판단 [C].** 같은 기구에서 3세션 연속 총 반복 수(또는 e1RM)가 늘지 않으면 정체로 본다. 대응 순서: (1) 수면·피로·통증 확인(K9) (2) 목표 RIR 실제 도달 여부 확인 (3) 해당 근육 볼륨 2~4세트 증량 (4) 종목 변형 교체(K8.3).

**K6.5 측정 오차를 과부하로 착각하지 않는다 [C].** 두 헬스장에서 같은 종목을 해도 기구가 다르면 별개의 진행으로 본다. 점심 세션은 시간 압박이 있어 저녁보다 수행이 낮을 수 있으므로, 시간대가 다른 세션끼리는 직접 비교하지 않고 같은 슬롯끼리 비교한다.

---

## K7. 세트 간 휴식

**K7.1 너무 짧은 휴식은 근비대를 다소 줄인다 [B].** 1분 미만보다 1분 이상이 근비대에 약간 유리하며, 그 이상에서는 차이가 작다. 근력은 2~3분 이상이 유리하다. [Schoenfeld 2016b; Singer 2024]

**K7.2 실용 기본값 [C].** 복합 종목 2~3분, 고립 종목 1~2분. 시간이 부족한 점심 세션에서는 서로 다른 근육의 종목을 짝지은 슈퍼세트(예: 가슴 프레스와 로우)로 총 시간을 줄인다. 길항근 슈퍼세트는 볼륨과 수행을 크게 해치지 않으면서 시간을 줄인다(B). [Iversen 2021]

---

## K8. 종목 선택

**K8.1 기구와 프리웨이트의 근비대 효과는 비슷하다 [A/B].** 근력은 측정한 방식(기구로 측정하면 기구가 유리)에 맞춰 특이적으로 오른다. [Haugen 2023; ACSM 2026]

**K8.2 늘어난 위치에서의 부하가 유리할 수 있다 [B].** 근육이 길게 늘어난 상태에서 부하가 걸리는 종목(시티드 레그컬 > 라잉 레그컬, 오버헤드 삼두 익스텐션, 깊은 가동범위)이 근비대에 유리하다는 근거가 쌓이고 있다. 같은 기능이라면 이런 변형을 우선한다. [Maeo 2021; Maeo 2023; Wolf 2023]

**K8.3 종목 교체 [B/C].** 적당한 종목 변형은 근육 부위별 발달을 고르게 할 수 있지만, 너무 잦은 교체는 진행 추적을 어렵게 한다. 같은 종목을 최소 4~8주 유지하고, 교체 사유는 정체, 통증, 지루함으로 한정한다. [Kassiano 2022]

**K8.4 부위별 균형 [C].** 미는 동작과 당기는 동작의 주간 세트 비율을 1:1 근처로 맞춘다. 특히 어깨 건강을 위해 수평 당기기(로우)와 후면 삼각근, 회전근개 종목의 볼륨이 미는 볼륨보다 크게 낮지 않도록 한다. 현재 기록에는 등(당기기) 세션이 드물다는 점을 점검 대상으로 둔다.

---

## K9. 피로 관리와 디로드

**K9.1 피로 신호 [C, 일부 B].** 다음 중 2개 이상이 1주 이상 겹치면 누적 피로로 본다.
- 같은 무게·RIR에서 반복 수가 2세션 연속 감소
- 주관 피로, 근육통, 수면 질 지표가 평소보다 나쁨(기록이 있을 때)
- 새 통증 또는 기존 통증 악화
- 동기 저하, 세션 건너뛰기 증가

**K9.2 디로드 [C, 일부 B].** 계획된 디로드의 근거는 주로 전문가 합의다. 일주일 디로드가 근력이나 근비대를 해치지 않으며 근력 회복에는 약간 불리할 수 있다는 실험 결과가 있다. 기본값은 반응형 디로드다: K9.1 신호가 나오면 1주 동안 세트 수를 40~50% 줄이고, 부하는 유지하거나 약간 낮추며, RIR을 3 이상으로 둔다. 신호가 없으면 6~10주마다 디로드를 제안만 한다. [Bell 2023; Coleman 2024]

---

## K10. 통증과 부상

**K10.1 에이전트의 범위 [필수].** 에이전트는 진단하지 않는다. 아래 위험 신호가 있으면 운동 추천을 멈추고 의료 전문가(정형외과, 재활의학과, 물리치료) 진료를 권한다.
- 부종, 열감, 관절이 잠김(locking), 무너지는 느낌(giving way)
- 외상 후 통증, 밤에 깨는 통증, 쉬어도 나아지지 않는 통증
- 저림, 힘 빠짐, 방사통
- 같은 부위 통증이 2주 이상 지속되거나 점점 심해짐

**K10.2 통증 모니터링 모델 [B].** 위험 신호가 없는 운동 관련 통증은 무조건 쉬기보다 견딜 수 있는 범위에서 계속 움직이는 것이 대체로 낫다. 기준: 운동 중 통증이 10점 중 3~5 이하이고, 운동 다음 날 아침 통증이 평소보다 나빠지지 않으면 허용한다. 이를 넘으면 그 동작의 부하, 가동범위, 동작 변형을 줄인다. [Silbernagel 2007; Smith 2017]

**K10.3 무릎 앞쪽 통증과 런지·스플릿 스쿼트 [B/C].** 사용자는 불가리안 스플릿 스쿼트 1세트 후 무릎 통증으로 중단한 기록이 있다. 위험 신호가 없다는 전제에서:
1. 원인을 단정하지 않는다. 다만 무릎 앞쪽(슬개대퇴) 통증에서는 무릎 굴곡이 깊고 무릎이 많이 앞으로 나가며 부하가 클수록 관절 부하가 커진다는 점을 고려한다. [Willy 2019]
2. 대안 순서: (a) 같은 동작에서 가동범위를 줄이고 몸통을 앞으로 약간 숙여 엉덩이 쪽 부하 비중을 늘림, 앞발을 조금 더 멀리 (b) 리버스 런지나 스텝업 낮은 박스 (c) 레그프레스 부분 가동범위, 박스 스쿼트 (d) 고관절 중심 종목(루마니안 데드리프트, 힙 쓰러스트)과 고관절 외전근 강화. 고관절과 무릎 근력 강화는 슬개대퇴 통증 관리의 1차 권고다. [Willy 2019; Crossley 2016]
3. 재도입은 맨몸, 낮은 RIR 요구(RIR 3 이상), K10.2 기준으로 판단한다.

**K10.4 통증 기록 활용 [C].** `Entry.painArea`가 있는 동작은 다음 처방에서 (1) 부하 증가 금지 (2) 대안 종목 제시 (3) 통증 점수 기록 요청을 기본으로 한다. 같은 부위 통증이 다른 동작에서도 나오면 동작 문제가 아닌 부위 문제로 보고 해당 부위 총 부하를 줄인다.

---

## K11. 인바디(BIA) 해석

**K11.1 BIA는 개인 추세용이다 [A].** 생체전기 임피던스는 수분 상태, 식사, 운동, 측정 시각에 따라 값이 흔들린다. 단일 측정의 절대값보다 같은 조건에서 반복 측정한 추세를 본다. [Kyle 2004]

**K11.2 측정 표준화 [A/B].** 같은 기기, 아침 공복, 화장실 다녀온 뒤, 전날 고강도 운동과 음주를 피하고, 측정 전 운동이나 샤워 직후는 피한다. 조건이 다른 측정은 에이전트가 표시하고 추세에서 가중치를 낮춘다.

**K11.3 변화 판단 기준 [C].** 골격근량 0.5kg, 체지방률 1%p 정도의 변화는 측정 오차 범위 안일 수 있다. 4주 이상, 3회 이상 측정에서 같은 방향이 유지될 때만 변화로 해석한다. 체중이 1~2kg 빠르게 변한 경우 대부분 수분과 글리코겐이다.

**K11.4 체중 감량 중 근육 유지 [B].** 에너지 결핍이 클수록 제지방 증가가 방해받는다(대략 하루 500kcal 이상 결핍에서 뚜렷). 감량기에는 결핍을 완만하게(주당 체중의 0.5~1%) 두고, 저항운동 볼륨과 강도를 유지한다. 초보자, 복귀자, 체지방이 높은 경우 근육 증가와 지방 감소가 동시에 일어나는 리컴포지션이 가능하다. [Murphy 2022; Barakat 2020]

---

## K12. 영양과 수면 (코칭 보조 정보)

**K12.1 단백질 [A].** 저항운동 중 근육 증가를 위한 단백질 섭취는 체중 1kg당 하루 약 1.6g에서 효과가 대부분 포화되며, 개인 편차를 고려한 상한 추정은 약 2.2g/kg이다. 감량기에는 범위 상단을 권한다. [Morton 2018; Jäger 2017]

**K12.2 수면 [B/C].** 수면 부족은 근력 수행과 회복을 떨어뜨리는 경향이 있다. 수면 시간이 평소보다 크게 짧은 날에는 그날 세션의 증량 판단을 보류하고 RIR을 1 올린다(C). [Knowles 2018]

**K12.3 에이전트는 식단을 처방하지 않는다 [필수].** 섭취 목표 범위와 그 근거만 제시하고, 질환이나 약물이 관련되면 전문가 상담을 권한다.

---

## K13. 유산소와의 병행

**K13.1 유산소는 근비대를 크게 방해하지 않는다 [A/B].** 동시 훈련은 근비대와 최대근력에 의미 있는 간섭을 보이지 않았고, 폭발적 근력에는 약간의 간섭이 있었다. 같은 세션이면 하체 근력 운동 전에 고강도 유산소를 길게 하지 않는 것이 무난하다(C). [Schumann 2022]

**K13.2 순서 [C].** 사용자 기록처럼 사이클을 짧게(3분) 워밍업으로 하는 것은 문제가 없다. 하체 날 근력 운동 전에 15분 이상 고강도 유산소를 하면 하체 수행이 떨어질 수 있으므로 근력 운동 뒤로 옮긴다.

---

## K14. 이 사용자에게 적용할 때의 맥락

- 헬스장 두 곳(회사: 주로 점심, 아파트: 주로 저녁). 같은 종목이어도 기구가 다르면 별개로 추적한다(K6.5).
- 점심 세션은 시간 제약이 있다. 점심 처방은 45~60분 안에 끝나게 짜고, 슈퍼세트를 활용한다(K7.2).
- 현재 패턴(2026-12 기록): 종목당 4~5세트, 15~25회 고반복, 세트 간 같은 무게. RIR 기록이 없다(K4.5). 가슴·어깨 세션이 주를 이루고 등 세션 기록이 적다(K8.4).
- 불가리안 스플릿 스쿼트 무릎 통증 이력(K10.3).
- 개인화 기준선(사용자 결정): 2026-12-14(월)부터 매일 앱에 기록한다. 12/14~12/20 주를 기준선으로 삼아 종목별 출발 부하와 반복 범위, 근육별 주간 세트를 정하고, 그 이전 수기 기록은 참고로만 쓴다(K1.3).
- 세트 집계는 앱 점검 탭과 같은 규칙을 쓴다: 종목 이름으로 근육을 추정해 주동 1, 보조 0.5(src/lib/muscles.ts, K2.3).
- 앱 데이터 모델: Session(date, slot, gymId, bodyParts), Entry(status, painArea, note), SetRecord(weight+unit 또는 pin, level+durationSec, reps, side). `side: each`는 양쪽 각각 N회다.

## K16. 일요일 주간 점검

**K16.1 주기 [사용자 결정].** 매주 일요일 저녁, 월~일 한 주를 점검한다. 핵심 질문은 "이번 주 각 종목이 지난주보다 나아졌는가, 다음 주에 무엇을 얼마나 올릴 것인가"이다.

**K16.2 종목별 진행 상태 [C].** 같은 기구의 이번 주 최고 기록을 지난주와 비교해 증량, 반복 증가, 유지, 후퇴, 정체(유지·후퇴 3세션 연속), 통증, 신규 중 하나로 분류한다. kg/lb는 e1RM과 총 부하량, 핀은 (핀 번호, 총 반복) 순서 비교, 맨몸은 총 반복으로 판단한다.

**K16.3 주간 과부하율 [C].** 수행 종목 중 증량 또는 반복 증가 종목의 비율. 초중급자 목표는 50% 이상으로 시작하고 데이터가 쌓이면 조정한다.

**K16.4 다음 주 목표 [C].** K6.2 이중 진행으로 종목마다 부하, 반복 범위, 세트, 목표 RIR을 정하고, 한 종목에서 한 주에 한 변수만 바꾼다. 통증 종목은 K10.4를 따른다.

## K15. 코칭에 필요한데 아직 앱에 없는 데이터

우선순위 순서다. 앱에 추가되기 전까지 에이전트는 사용자에게 직접 묻는다. 2026-12-14 기준 앱에 있는 것: 마지막 세트 RIR(1), 통증 부위·점수와 다음 날 변화(2), 수면·피로·근육통·컨디션(3, 운동 종료 시 입력), 인바디(4). 남은 것은 5, 6이다.

1. 세트별 또는 종목별 RIR(또는 RPE). 점진적 과부하 판단의 핵심 입력이다(K4, K6).
2. 통증 점수 0~10과 다음 날 아침 통증 변화(K10.2).
3. 세션 전 컨디션: 수면 시간, 피로도 1~5, 근육통 1~5(K9.1, K12.2).
4. 인바디 측정값: 날짜, 체중, 골격근량, 체지방량, 체지방률, 측정 조건(K11).
5. 체중(주 2~3회 아침)과 대략의 단백질 섭취(K12.1).
6. 세트 간 휴식 시간과 세션 총 시간(K7). 앱이 타임스탬프로 자동 계산할 수 있다.

---

## 참고문헌

- **ACSM 2026**: American College of Sports Medicine. Resistance training prescription position stand (Phillips SM 외). *Medicine & Science in Sports & Exercise*, 2026. 요약: https://acsm.org/resistance-training-guidelines-update/
- **Barakat 2020**: Barakat C, Pearson J, Escalante G, Campbell B, De Souza EO. Body recomposition: can trained individuals build muscle and lose fat at the same time? *Strength Cond J* 2020;42(5):7-21.
- **Bell 2023**: Bell L, Nolan D, Immonen V, et al. "You can't shoot another bullet until you've reloaded the gun": coaches' perceptions, practices and experiences of deloading in strength and physique sports. *Front Sports Act Living* 2022/2023.
- **Coleman 2024**: Coleman M, Burke R, Augustin F, et al. Gaining more from doing less? The effects of a one-week deload period during supervised resistance training on muscular adaptations. *PeerJ* 2024;12:e16777.
- **Crossley 2016**: Crossley KM, van Middelkoop M, Callaghan MJ, et al. 2016 Patellofemoral pain consensus statement (Part 2). *Br J Sports Med* 2016;50:844-852.
- **Grgic 2018**: Grgic J, Schoenfeld BJ, Davies TB, et al. Effect of resistance training frequency on gains in muscular strength: a systematic review and meta-analysis. *Sports Med* 2018;48:1207-1220.
- **Grgic 2022**: Grgic J, Schoenfeld BJ, Orazem J, Sabol F. Effects of resistance training performed to repetition failure or non-failure on muscular strength and hypertrophy. *J Sport Health Sci* 2022;11(2):202-211.
- **Halperin 2022**: Halperin I, Malleron T, Har-Nir I, et al. Accuracy in predicting repetitions to task failure in resistance exercise: a scoping review and exploratory meta-analysis. *Sports Med* 2022;52:377-390.
- **Haugen 2023**: Haugen ME, Vårvik FT, Larsen S, et al. Effect of free-weight vs. machine-based strength training on maximal strength, hypertrophy and jump performance. *BMC Sports Sci Med Rehabil* 2023;15:103.
- **Helms 2016**: Helms ER, Cronin J, Storey A, Zourdos MC. Application of the repetitions in reserve-based rating of perceived exertion scale for resistance training. *Strength Cond J* 2016;38(4):42-49.
- **Iversen 2021**: Iversen VM, Norum M, Schoenfeld BJ, Fimland MS. No time to lift? Designing time-efficient training programs for strength and hypertrophy. *Sports Med* 2021;51:2079-2095.
- **Jäger 2017**: Jäger R, Kerksick CM, Campbell BI, et al. International Society of Sports Nutrition position stand: protein and exercise. *J Int Soc Sports Nutr* 2017;14:20.
- **Kassiano 2022**: Kassiano W, Nunes JP, Costa B, et al. Does varying resistance exercises promote superior muscle hypertrophy and strength gains? A systematic review. *J Strength Cond Res* 2022;36(6):1753-1762.
- **Knowles 2018**: Knowles OE, Drinkwater EJ, Urwin CS, et al. Inadequate sleep and muscle strength: implications for resistance training. *J Sci Med Sport* 2018;21(9):959-968.
- **Kyle 2004**: Kyle UG, Bosaeus I, De Lorenzo AD, et al. Bioelectrical impedance analysis, part II: utilization in clinical practice. *Clin Nutr* 2004;23:1430-1453.
- **Lopez 2021**: Lopez P, Radaelli R, Taaffe DR, et al. Resistance training load effects on muscle hypertrophy and strength gain: systematic review and network meta-analysis. *Med Sci Sports Exerc* 2021;53(6):1206-1216.
- **Maeo 2021**: Maeo S, Huang M, Wu Y, et al. Greater hamstrings muscle hypertrophy but similar damage protection after training at long versus short muscle lengths. *Med Sci Sports Exerc* 2021;53(4):825-837.
- **Maeo 2023**: Maeo S, Wu Y, Huang M, et al. Triceps brachii hypertrophy is substantially greater after elbow extension training performed in the overhead versus neutral arm position. *Eur J Sport Sci* 2023;23(7):1240-1250.
- **Morton 2018**: Morton RW, Murphy KT, McKellar SR, et al. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength. *Br J Sports Med* 2018;52:376-384.
- **Murphy 2022**: Murphy C, Koehler K. Energy deficiency impairs resistance training gains in lean mass but not strength: a meta-analysis and meta-regression. *Scand J Med Sci Sports* 2022;32(1):125-137.
- **Pelland 2024**: Pelland JC, Remmert JF, Robinson ZP, Hinson SR, Zourdos MC. The resistance training dose-response: meta-regressions exploring the effects of weekly volume and frequency on muscle hypertrophy and strength gain. *SportRxiv* preprint v2, 2024. https://sportrxiv.org/index.php/server/preprint/view/460
- **Plotkin 2022**: Plotkin D, Coleman M, Van Every D, et al. Progressive overload without progressing load? The effects of load or repetition progression on muscular adaptations. *PeerJ* 2022;10:e14142.
- **Refalo 2023**: Refalo MC, Helms ER, Trexler ET, Hamilton DL, Fyfe JJ. Influence of resistance training proximity-to-failure on skeletal muscle hypertrophy: a systematic review with meta-analysis. *Sports Med* 2023;53:649-665.
- **Robinson 2024**: Robinson ZP, Pelland JC, Remmert JF, et al. Exploring the dose-response relationship between estimated resistance training proximity to failure, strength gain, and muscle hypertrophy: a series of meta-regressions. *Sports Med* 2024;54:2209-2231.
- **Schoenfeld 2016**: Schoenfeld BJ, Ogborn D, Krieger JW. Effects of resistance training frequency on measures of muscle hypertrophy: a systematic review and meta-analysis. *Sports Med* 2016;46:1689-1697.
- **Schoenfeld 2016b**: Schoenfeld BJ, Pope ZK, Benik FM, et al. Longer interset rest periods enhance muscle strength and hypertrophy in resistance-trained men. *J Strength Cond Res* 2016;30(7):1805-1812.
- **Schoenfeld 2017a**: Schoenfeld BJ, Ogborn D, Krieger JW. Dose-response relationship between weekly resistance training volume and increases in muscle mass: a systematic review and meta-analysis. *J Sports Sci* 2017;35(11):1073-1082.
- **Schoenfeld 2017b**: Schoenfeld BJ, Grgic J, Ogborn D, Krieger JW. Strength and hypertrophy adaptations between low- vs. high-load resistance training: a systematic review and meta-analysis. *J Strength Cond Res* 2017;31(12):3508-3523.
- **Schoenfeld 2019**: Schoenfeld BJ, Grgic J, Krieger J. How many times per week should a muscle be trained to maximize muscle hypertrophy? *J Sports Sci* 2019;37(11):1286-1295.
- **Schumann 2022**: Schumann M, Feuerbacher JF, Sünkeler M, et al. Compatibility of concurrent aerobic and strength training for skeletal muscle size and function: an updated systematic review and meta-analysis. *Sports Med* 2022;52:601-612.
- **Silbernagel 2007**: Silbernagel KG, Thomeé R, Eriksson BI, Karlsson J. Continued sports activity, using a pain-monitoring model, during rehabilitation in patients with Achilles tendinopathy. *Am J Sports Med* 2007;35(6):897-906.
- **Singer 2024**: Singer A, Wolf M, Generoso L, et al. Give it a rest: a systematic review with Bayesian meta-analysis on the effect of inter-set rest interval duration on muscle hypertrophy. *Front Sports Act Living* 2024;6:1429789.
- **Smith 2017**: Smith BE, Hendrick P, Smith TO, et al. Should exercises be painful in the management of chronic musculoskeletal pain? A systematic review and meta-analysis. *Br J Sports Med* 2017;51:1679-1687.
- **Willy 2019**: Willy RW, Hoglund LT, Barton CJ, et al. Patellofemoral pain: clinical practice guidelines. *J Orthop Sports Phys Ther* 2019;49(9):CPG1-CPG95.
- **Wolf 2023**: Wolf M, Androulakis-Korakakis P, Fisher J, Schoenfeld B, Steele J. Partial vs full range of motion resistance training: a systematic review and meta-analysis. *Int J Strength Cond* 2023;3(1).
- **Zourdos 2016**: Zourdos MC, Klemp A, Dolan C, et al. Novel resistance training-specific rating of perceived exertion scale measuring repetitions in reserve. *J Strength Cond Res* 2016;30(1):267-275.

참고문헌 서지 정보는 작성자가 알고 있는 기록을 바탕으로 정리했고, ACSM 2026과 Pelland 2024만 웹에서 재확인했다. 권호와 쪽수는 인용 전에 PubMed에서 확인하는 것을 권한다.
