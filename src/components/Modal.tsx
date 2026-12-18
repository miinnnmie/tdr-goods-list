import { useEffect, useRef, type ReactNode } from 'react'

interface Props {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}

/** ネイティブ <dialog> を使ったモーダル（Esc・背景タップで閉じる） */
export function Modal({ open, title, onClose, children, footer }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto max-h-[calc(100dvh-24px)] w-[min(560px,calc(100%-24px))] rounded-sm bg-white p-0 text-ink"
    >
      {open && (
        <>
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-5 py-3">
            <h2 className="text-base font-bold">{title}</h2>
            <button type="button" onClick={onClose} aria-label="閉じる" className="grid -mr-3 size-11 place-items-center text-2xl">
              ×
            </button>
          </div>
          <div className="grid gap-4 px-5 py-4">{children}</div>
          {footer && <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-line bg-white px-5 py-3">{footer}</div>}
        </>
      )}
    </dialog>
  )
}

const base = 'inline-flex min-h-11 items-center justify-center gap-1 rounded-sm px-4 text-sm font-bold disabled:opacity-35'
export const btn = {
  primary: base + ' bg-ink text-white',
  outline: base + ' border border-ink bg-white',
  danger: base + ' border border-buy text-buy',
}
export const field = 'w-full min-h-11 rounded-sm border border-[#8a8a8a] bg-white px-3 py-2 text-base font-normal'
