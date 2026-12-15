import { Component, type ReactNode } from 'react'
import { isStaleAppError, recordError, reloadOnce } from '../lib/errors.ts'

interface State {
  error: Error | null
}

/** 화면을 그리다 오류가 나도 앱 전체가 하얗게 멈추지 않게, 이 영역만 복구 화면으로 바꾼다. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error) {
    if (isStaleAppError(error)) reloadOnce('화면', error)
    else recordError('화면', error)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="space-y-3 rounded-2xl bg-slate-900 p-5">
        <h1 className="text-lg font-semibold text-rose-400">이 화면에서 문제가 생겼습니다</h1>
        <p className="text-sm text-slate-400">기록은 그대로 저장되어 있습니다. 다시 시도하거나 홈으로 가 주세요.</p>
        <p className="text-xs break-all text-slate-500">{error.message}</p>
        <div className="flex gap-2">
          <button className="h-11 flex-1 rounded-lg bg-slate-800" onClick={() => this.setState({ error: null })}>
            다시 시도
          </button>
          <button
            className="h-11 flex-1 rounded-lg bg-slate-800"
            onClick={() => {
              location.hash = '#/'
              this.setState({ error: null })
            }}
          >
            홈으로
          </button>
          <button className="h-11 flex-1 rounded-lg bg-slate-800" onClick={() => location.reload()}>
            새로 고침
          </button>
        </div>
      </div>
    )
  }
}
