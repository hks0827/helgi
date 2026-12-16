import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { BODY_PARTS, LOAD_TYPES, db, type Equipment, type Exercise } from '../db.ts'
import { EquipmentForm } from '../components/EquipmentForm.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { createEquipment, deleteGym, removeEquipment, renameGym, updateEquipment } from '../lib/records.ts'
import { PageHeader } from '../components/ui.tsx'

const LOAD_LABEL = Object.fromEntries(LOAD_TYPES.map((t) => [t.value, t.label]))

function unitText(eq: Equipment): string {
  switch (eq.loadType) {
    case 'kg':
    case 'lb':
      return `${eq.loadType}, ${eq.step}${eq.loadType}씩`
    case 'pin':
      return '핀 번호'
    default:
      return LOAD_LABEL[eq.loadType]
  }
}

export function GymDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const gym = useLiveQuery(() => db.gyms.get(id), [id])
  const items = useLiveQuery(async () => {
    const eqs = (await db.equipment.where('gymId').equals(id).toArray()).filter((e) => e.active)
    const exercises = await db.exercises.bulkGet(eqs.map((e) => e.exerciseId))
    return eqs
      .map((eq, i) => ({ eq, ex: exercises[i] }))
      .filter((x): x is { eq: Equipment; ex: Exercise } => !!x.ex)
  }, [id])
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<{ eq: Equipment; ex: Exercise } | null>(null)

  if (gym === undefined) return null
  if (gym === null) return <p>헬스장을 찾을 수 없습니다.</p>

  const rename = async () => {
    const name = window.prompt('헬스장 이름', gym.name)
    if (name?.trim()) await renameGym(gym.id, name)
  }
  const remove = async () => {
    if (!window.confirm(`${gym.name} 헬스장을 삭제할까요?`)) return
    try {
      await deleteGym(gym.id)
      navigate('/gyms', { replace: true })
    } catch (e) {
      window.alert((e as Error).message)
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="헬스장"
        title={gym.name}
        right={
          <div className="flex gap-3 text-sm text-zinc-400">
            <button onClick={rename}>이름 변경</button>
            <button className="text-rose-400" onClick={remove}>
              삭제
            </button>
          </div>
        }
      />

      {items && items.length === 0 && (
        <p className="card p-4 text-sm text-zinc-300">
          아직 기구가 없습니다. 이 헬스장에 있는 기구를 이름과 단위로 등록해 주세요.
        </p>
      )}

      {BODY_PARTS.map((part) => {
        const list = items?.filter((x) => x.ex.bodyPart === part).sort((a, b) => a.eq.order - b.eq.order)
        if (!list?.length) return null
        return (
          <section key={part}>
            <h2 className="mb-2 px-1 text-sm font-semibold text-zinc-400">{part}</h2>
            <ul className="card divide-y divide-zinc-800">
              {list.map(({ eq, ex }) => (
                <li key={eq.id}>
                  <button className="flex w-full items-center justify-between p-4 text-left" onClick={() => setEditing({ eq, ex })}>
                    <span>
                      {ex.name}
                      {ex.unilateral && <span className="ml-1 text-xs text-zinc-500">한쪽씩</span>}
                    </span>
                    <span className="text-sm text-zinc-400">{unitText(eq)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}

      <button className="btn h-12 w-full bg-zinc-900 text-emerald-400" onClick={() => setAdding(true)}>
        + 기구 추가
      </button>

      <Sheet open={adding} onClose={() => setAdding(false)} title={`${gym.name}에 기구 추가`}>
        <EquipmentForm
          submitLabel="추가"
          onSubmit={async (input) => {
            await createEquipment(gym.id, input)
            setAdding(false)
          }}
        />
      </Sheet>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title="기구 수정">
        {editing && (
          <div className="space-y-4">
            <EquipmentForm
              key={editing.eq.id}
              initial={{
                name: editing.ex.name,
                bodyPart: editing.ex.bodyPart,
                loadType: editing.eq.loadType,
                step: editing.eq.step,
                unilateral: editing.ex.unilateral,
                aliases: editing.ex.aliases,
              }}
              submitLabel="저장"
              onSubmit={async (input) => {
                await updateEquipment(editing.eq.id, input)
                setEditing(null)
              }}
            />
            <button
              className="h-11 w-full rounded-xl text-red-400"
              onClick={async () => {
                if (!window.confirm(`${editing.ex.name}을(를) 목록에서 뺄까요? 기존 기록은 남습니다.`)) return
                await removeEquipment(editing.eq.id)
                setEditing(null)
              }}
            >
              목록에서 빼기
            </button>
          </div>
        )}
      </Sheet>
    </div>
  )
}
