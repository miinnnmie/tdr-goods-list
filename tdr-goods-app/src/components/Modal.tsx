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
      className="m-auto max-h-[calc(100dvh-24px)] w-[min(560px,calc(100%-24px))] rounded-3xl bg-white p-0 text-ink shadow-2xl"
    >
      {open && (
        <>
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-5 py-3">
            <h2 className="text-lg font-extrabold">{title}</h2>
            <button type="button" onClick={onClose} aria-label="閉じる" className="grid size-11 place-items-center rounded-full bg-soft text-2xl">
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

export const btn = {
  primary: 'inline-flex min-h-11 items-center justify-center gap-1 rounded-full bg-buy px-5 font-bold text-white',
  outline: 'inline-flex min-h-11 items-center justify-center gap-1 rounded-full border-2 border-line bg-white px-5 font-bold',
  danger: 'inline-flex min-h-11 items-center justify-center gap-1 rounded-full border-2 border-buy px-5 font-bold text-buy',
}
export const field = 'w-full min-h-11 rounded-xl border-2 border-line bg-white px-3 py-2 text-base font-normal'
