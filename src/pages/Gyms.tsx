import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { db } from '../db.ts'
import { createGym } from '../lib/records.ts'

export function Gyms() {
  const navigate = useNavigate()
  const gyms = useLiveQuery(async () => {
    const list = await db.gyms.orderBy('order').toArray()
    return Promise.all(
      list.map(async (g) => ({
        gym: g,
        count: await db.equipment.where('gymId').equals(g.id).filter((e) => e.active).count(),
      })),
    )
  })
  const [name, setName] = useState('')

  const nameRef = useRef<HTMLInputElement>(null)

  // 한글 조합 중인 글자가 상태에 늦게 들어와도 되게 입력 칸의 실제 값을 읽는다.
  const add = async () => {
    const typed = (nameRef.current?.value ?? name).trim()
    if (!typed) return
    const id = await createGym(typed)
    setName('')
    navigate(`/gyms/${id}`)
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">헬스장</h1>
      <p className="text-sm text-slate-400">헬스장마다 기구와 단위(kg, lb, 핀 번호)를 등록해 두면 기록할 때 그대로 불러옵니다.</p>
      <ul className="space-y-2">
        {gyms?.map(({ gym, count }) => (
          <li key={gym.id}>
            <Link to={`/gyms/${gym.id}`} className="flex items-center justify-between rounded-xl bg-slate-900 p-4">
              <span className="text-lg font-semibold">{gym.name}</span>
              <span className="text-sm text-slate-400">기구 {count}개</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input
          className="h-11 flex-1 rounded-lg bg-slate-900 px-3"
          placeholder="새 헬스장 이름 (예: 회사)"
          ref={nameRef}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <button className="h-11 rounded-lg bg-emerald-500 px-4 font-semibold text-slate-950" onClick={add}>
          추가
        </button>
      </div>
    </div>
  )
}
