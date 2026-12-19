import type { BodyPart } from '../db.ts'

/**
 * 종목 이름으로 근육별 세트 기여도를 추정한다(K2.3).
 * 주동근 1세트, 보조근 0.5세트. 맞는 규칙이 없으면 기구의 부위로 1세트를 센다.
 * 이름 기반 추정이라 틀릴 수 있다. 위에서부터 먼저 맞는 규칙 하나만 쓴다.
 */

export const MUSCLES = [
  '가슴',
  '전면 삼각근',
  '측면 삼각근',
  '후면 삼각근',
  '등',
  '이두',
  '삼두',
  '대퇴사두',
  '햄스트링',
  '둔근',
  '내전근',
  '종아리',
  '복근',
] as const
export type Muscle = (typeof MUSCLES)[number]

export type Contribution = Partial<Record<Muscle, number>>

const RULES: { words: string[]; c: Contribution }[] = [
  { words: ['레터럴', '사레레', '사이드레이즈'], c: { '측면 삼각근': 1 } },
  { words: ['페이스풀'], c: { '후면 삼각근': 1, 등: 0.5 } },
  { words: ['리어델트', '리버스플라이', '리버스펙덱'], c: { '후면 삼각근': 1 } },
  { words: ['숄더프레스', '오버헤드프레스', '밀리터리', '숄프'], c: { '전면 삼각근': 1, '측면 삼각근': 0.5, 삼두: 0.5 } },
  { words: ['딥스'], c: { 가슴: 1, 삼두: 1, '전면 삼각근': 0.5 } },
  { words: ['플라이', '펙덱', '크로스오버'], c: { 가슴: 1 } },
  { words: ['벤치', '체스트프레스', '인클라인', '디클라인', '푸시업', '푸쉬업'], c: { 가슴: 1, '전면 삼각근': 0.5, 삼두: 0.5 } },
  { words: ['풀오버'], c: { 가슴: 0.5, 등: 0.5 } },
  { words: ['로우'], c: { 등: 1, '후면 삼각근': 0.5, 이두: 0.5 } },
  { words: ['풀다운', '랫풀', '풀업', '친업', '턱걸이'], c: { 등: 1, 이두: 0.5 } },
  { words: ['레그컬'], c: { 햄스트링: 1 } },
  { words: ['레그익스텐션'], c: { 대퇴사두: 1 } },
  { words: ['루마니안', 'rdl', '데드'], c: { 햄스트링: 1, 둔근: 1, 등: 0.5 } },
  { words: ['힙쓰러스트', '글루트브릿지', '킥백머신', '아우터', '어브덕'], c: { 둔근: 1 } },
  { words: ['이너', '어덕'], c: { 내전근: 1 } },
  { words: ['스쿼트', '레그프레스', '런지', '스플릿', '스텝업', '핵'], c: { 대퇴사두: 1, 둔근: 0.5, 내전근: 0.5 } },
  { words: ['카프'], c: { 종아리: 1 } },
  { words: ['푸시다운', '푸쉬다운', '트라이셉', '삼두', '킥백', '스컬'], c: { 삼두: 1 } },
  { words: ['컬'], c: { 이두: 1 } },
  { words: ['윗몸', '크런치', '싯업', '레그레이즈', '플랭크', '복근'], c: { 복근: 1 } },
]

const PART_FALLBACK: Record<BodyPart, Contribution> = {
  가슴: { 가슴: 1 },
  등: { 등: 1 },
  어깨: { '측면 삼각근': 1 },
  하체: { 대퇴사두: 1 },
  팔: { 이두: 1 },
  복근: { 복근: 1 },
  유산소: {},
}

export function contributionOf(name: string, bodyPart: BodyPart): { c: Contribution; guessed: boolean } {
  const n = name.replace(/\s+/g, '').toLowerCase()
  const rule = RULES.find((r) => r.words.some((w) => n.includes(w)))
  return rule ? { c: rule.c, guessed: false } : { c: PART_FALLBACK[bodyPart], guessed: true }
}

/** "주동 1: 가슴 / 보조 0.5: 전면 삼각근, 삼두" */
export function contributionLabel(c: Contribution): string {
  const main = Object.entries(c).filter(([, v]) => v === 1).map(([k]) => k)
  const sub = Object.entries(c).filter(([, v]) => v !== 1).map(([k]) => k)
  return [main.length && `주동 1: ${main.join(', ')}`, sub.length && `보조 0.5: ${sub.join(', ')}`].filter(Boolean).join(' / ')
}

/** 근육당 주간 세트 기준(K2.2): 10~20세트 */
export const VOLUME_MIN = 10
export const VOLUME_MAX = 20
