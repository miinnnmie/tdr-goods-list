import { useEffect, useRef, type ReactNode } from 'react'

interface Props<K extends string> {
  open: boolean
  onClose: () => void
  /** メニューの上に置くもの（グッズ / フードの切り替え） */
  top: ReactNode
  /** 種類の一覧の下に置くもの（設定） */
  bottom: ReactNode
  options: { key: K; label: string; count: number }[]
  value: K
  onPick: (k: K) => void
}

/** 左から開く種類のメニュー（Esc・背景タップで閉じる） */
export function CategoryMenu<K extends string>({ open, onClose, top, bottom, options, value, onPick }: Props<K>) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      // そのままだと「閉じる」が選ばれて枠が出るので、メニュー自体を選んだ状態にする
      d.focus()
    }
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label="メニュー"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-0 h-dvh max-h-none w-[min(300px,82vw)] max-w-none overflow-y-auto overscroll-contain bg-white p-0 text-ink outline-none open:animate-[slide-in_0.18s_ease-out]"
    >
      <div className="min-h-full pb-[max(16px,env(safe-area-inset-bottom))] pt-[max(10px,env(safe-area-inset-top))]">
        <div className="flex justify-end px-3">
          <button type="button" onClick={onClose} className="min-h-11 px-2 text-sm -outline-offset-2!">
            閉じる
          </button>
        </div>
        <div className="px-3 pb-2">{top}</div>
        <div role="group" aria-label="種類で絞り込み">
          {options.map(({ key, label, count }) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === value}
              onClick={() => onPick(key)}
              className={`flex min-h-12 w-full items-center justify-between px-5 text-left text-base ${key === value ? 'bg-buy-soft font-bold text-buy' : ''}`}
            >
              {label}
              <span className={`text-sm font-normal ${key === value ? '' : 'text-sub'}`}>{count}</span>
            </button>
          ))}
        </div>
        {bottom}
      </div>
    </dialog>
  )
}
