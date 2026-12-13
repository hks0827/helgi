import { db, SYNCED_TABLES } from '../db.ts'
import { parseBackup, type Backup, type Dataset, type MergePlan } from './merge.ts'
import { planImport } from './draft.ts'

export async function loadDataset(): Promise<Dataset> {
  const data = {} as Record<string, unknown[]>
  for (const name of SYNCED_TABLES) data[name] = await db.table(name).toArray()
  return data as unknown as Dataset
}

export async function exportBackup(): Promise<Backup> {
  return { app: 'helgi', version: 1, exportedAt: new Date().toISOString(), data: await loadDataset() }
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

/** 백업 파일로 전체 데이터를 교체한다. 동기화 중이면 지운 행은 클라우드에서도 지워진다. */
export async function importBackup(text: string): Promise<void> {
  const data = parseBackup(text)
  await db.transaction('rw', SYNCED_TABLES.map((n) => db.table(n)), async () => {
    for (const name of SYNCED_TABLES) {
      await db.table(name).clear()
      await db.table(name).bulkAdd(data[name])
    }
  })
}

/**
 * 백업 JSON 또는 기록 초안(helgi-draft)을 현재 데이터에 합친다. 기존 데이터는 지우지 않는다.
 * 규칙은 planMerge, 초안 형식은 draft.ts 참고.
 */
export async function mergeBackup(text: string): Promise<MergePlan> {
  let plan: MergePlan | undefined
  await db.transaction('rw', SYNCED_TABLES.map((n) => db.table(n)), async () => {
    plan = planImport(text, await loadDataset())
    for (const name of SYNCED_TABLES) {
      if (plan.add[name].length) await db.table(name).bulkAdd(plan.add[name])
    }
  })
  return plan!
}
