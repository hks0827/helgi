import { db, type Entry, type Equipment, type Exercise, type Gym, type Session, type SetRecord } from '../db.ts'

const TABLES = ['gyms', 'exercises', 'equipment', 'sessions', 'entries', 'sets'] as const
type TableName = (typeof TABLES)[number]

export interface Backup {
  app: 'helgi'
  version: 1
  exportedAt: string
  data: Record<TableName, unknown[]>
}

export async function exportBackup(): Promise<Backup> {
  const data = {} as Record<TableName, unknown[]>
  for (const name of TABLES) data[name] = await db.table(name).toArray()
  return { app: 'helgi', version: 1, exportedAt: new Date().toISOString(), data }
}

export async function downloadBackup(): Promise<void> {
  const backup = await exportBackup()
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `helgi-backup-${backup.exportedAt.slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}

/** 백업 파일로 전체 데이터를 교체한다. */
export async function importBackup(text: string): Promise<void> {
  const parsed = JSON.parse(text) as Partial<Backup>
  if (parsed.app !== 'helgi' || parsed.version !== 1 || !parsed.data) {
    throw new Error('헬기 백업 파일이 아닙니다.')
  }
  for (const name of TABLES) {
    if (!Array.isArray(parsed.data[name])) throw new Error(`백업에 ${name} 데이터가 없습니다.`)
  }
  const data = parsed.data
  await db.transaction('rw', TABLES.map((n) => db.table(n)), async () => {
    for (const name of TABLES) {
      await db.table(name).clear()
      await db.table(name).bulkAdd(data[name])
    }
  })
}

/**
 * 백업 파일을 현재 데이터에 합친다. 기존 데이터는 지우지 않는다.
 * 헬스장과 동작은 이름으로, 기구는 (헬스장, 동작)으로 기존 것과 맞추고,
 * 세션, 종목, 세트는 id가 이미 있으면 건너뛴다(같은 파일을 두 번 가져와도 중복되지 않는다).
 */
export async function mergeBackup(text: string): Promise<{ sessions: number }> {
  let parsed: Partial<Backup>
  try {
    parsed = JSON.parse(stripCodeFence(text)) as Partial<Backup>
  } catch (err) {
    throw new Error(`JSON 형식이 올바르지 않습니다. 복사가 중간에 끊기지 않았는지 확인하세요.\n(${(err as Error).message})`)
  }
  if (parsed.app !== 'helgi' || parsed.version !== 1 || !parsed.data) {
    throw new Error('헬기 백업 파일이 아닙니다.')
  }
  const d = parsed.data as unknown as {
    gyms: Gym[]
    exercises: Exercise[]
    equipment: Equipment[]
    sessions: Session[]
    entries: Entry[]
    sets: SetRecord[]
  }
  let added = 0
  await db.transaction('rw', [db.gyms, db.exercises, db.equipment, db.sessions, db.entries, db.sets], async () => {
    const gymMap = new Map<string, string>()
    let gymOrder = await db.gyms.count()
    for (const g of d.gyms ?? []) {
      const found = await db.gyms.filter((x) => x.name === g.name).first()
      if (found) gymMap.set(g.id, found.id)
      else {
        await db.gyms.add({ ...g, order: gymOrder++ })
        gymMap.set(g.id, g.id)
      }
    }
    const exMap = new Map<string, string>()
    for (const e of d.exercises ?? []) {
      const found = await db.exercises.where('name').equals(e.name).first()
      if (found) exMap.set(e.id, found.id)
      else {
        await db.exercises.add(e)
        exMap.set(e.id, e.id)
      }
    }
    const eqMap = new Map<string, string>()
    for (const q of d.equipment ?? []) {
      const gymId = gymMap.get(q.gymId) ?? q.gymId
      const exerciseId = exMap.get(q.exerciseId) ?? q.exerciseId
      const found = await db.equipment
        .where('gymId')
        .equals(gymId)
        .filter((x) => x.exerciseId === exerciseId)
        .first()
      if (found) eqMap.set(q.id, found.id)
      else {
        const order = await db.equipment.where('gymId').equals(gymId).count()
        await db.equipment.add({ ...q, gymId, exerciseId, order })
        eqMap.set(q.id, q.id)
      }
    }
    for (const s of d.sessions ?? []) {
      if (await db.sessions.get(s.id)) continue
      await db.sessions.add({ ...s, gymId: gymMap.get(s.gymId) ?? s.gymId })
      added++
    }
    for (const e of d.entries ?? []) {
      if (await db.entries.get(e.id)) continue
      await db.entries.add({ ...e, equipmentId: eqMap.get(e.equipmentId) ?? e.equipmentId })
    }
    for (const s of d.sets ?? []) {
      if (await db.sets.get(s.id)) continue
      await db.sets.add(s)
    }
  })
  return { sessions: added }
}

/** 채팅에서 복사할 때 함께 딸려 오는 ```json ... ``` 코드 블록 표시를 걷어낸다. */
function stripCodeFence(text: string): string {
  const t = text.trim()
  const m = /^```[a-zA-Z]*\s*\n([\s\S]*?)\n?```$/.exec(t)
  return m ? m[1] : t
}
