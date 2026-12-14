/** 체성분 관련 상수. Dexie에 의존하지 않아 CLI(Node)에서도 쓴다. */

export const SEGMENTS = ['leftArm', 'rightArm', 'trunk', 'leftLeg', 'rightLeg'] as const
export type Segment = (typeof SEGMENTS)[number]
export const SEGMENT_LABEL: Record<Segment, string> = {
  leftArm: '왼팔',
  rightArm: '오른팔',
  trunk: '몸통',
  leftLeg: '왼다리',
  rightLeg: '오른다리',
}

/** 측정 조건. 같은 조건끼리 비교해야 추세가 의미 있다(K11). */
export const INBODY_CONDITIONS = ['아침 공복', '화장실 후', '운동 전', '전날 음주', '식후', '운동 후'] as const
