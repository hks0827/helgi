import { db } from '../db.ts'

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
