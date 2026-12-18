import { memo, useState } from 'react'
import { DECISION_LABEL, PARK_LABEL, imageSrc, slashDate, yen, type Decision, type Goods, type Pick } from '../lib'

interface Props {
  item: Goods
  pick: Pick
  onDecision: (id: string, d: Decision) => void
  onQuantity: (id: string, delta: number) => void
  onEdit: (item: Goods) => void
}

function Placeholder() {
  return (
    <div className="grid aspect-square w-full place-items-center bg-soft text-sub" aria-hidden="true">
      <svg viewBox="0 0 100 100" className="w-2/5 opacity-50" fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
        <path d="M22 36h56l-5 48H27z" />
        <path d="M38 44V30a12 12 0 0 1 24 0v14" />
      </svg>
    </div>
  )
}

function GoodsCardBase({ item, pick, onDecision, onQuantity, onEdit }: Props) {
  const [imgError, setImgError] = useState(false)
  const src = imageSrc(item.imageUrl)
  const d = pick.decision
  const ring = d === 'buy' ? 'ring-2 ring-buy border-buy' : d === 'maybe' ? 'ring-2 ring-maybe border-maybe' : 'border-line'

  return (
    <article className={`relative flex flex-col overflow-hidden rounded-2xl border bg-white ${ring}`}>
      {src && !imgError ? (
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full bg-soft object-cover" onError={() => setImgError(true)} />
      ) : (
        <Placeholder />
      )}

      <div className="absolute left-2 top-2 flex flex-wrap gap-1">
        {item.removedAt ? (
          <span className="rounded-full bg-zinc-600 px-2 py-0.5 text-xs font-bold text-white shadow">掲載終了</span>
        ) : item.saleStatus === 'upcoming' ? (
          <span className="rounded-full bg-maybe px-2 py-0.5 text-xs font-bold text-ink shadow">
            発売予定{item.releaseDate ? ` (${slashDate(item.releaseDate)})` : ''}
          </span>
        ) : (
          <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-ink shadow">販売中</span>
        )}
        {item.isNew && !item.removedAt && <span className="rounded-full bg-buy px-2 py-0.5 text-xs font-bold text-white shadow">NEW</span>}
      </div>

      {item.source !== 'official' && (
        <button
          type="button"
          onClick={() => onEdit(item)}
          aria-label={`${item.name}を編集`}
          className="absolute right-2 top-2 grid size-10 place-items-center rounded-full bg-white/95 text-ink shadow"
        >
          <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 20h4L19 9l-4-4L4 16v4z" />
            <path d="m13.5 6.5 4 4" />
          </svg>
        </button>
      )}

      <div className="flex flex-1 flex-col gap-1.5 p-2.5 sm:p-3">
        <h3 className="text-[15px] font-bold leading-snug [overflow-wrap:anywhere]">{item.name}</h3>
        <p className="text-lg font-extrabold tabular-nums sm:text-xl">
          {yen(item.price)}
          <span className="ml-1 text-xs font-normal text-sub">税込</span>
        </p>
        <div className="flex flex-wrap gap-1 text-xs">
          {item.park && (
            <span className={`rounded-md px-1.5 py-0.5 font-bold ${item.park === 'TDL' ? 'bg-pink-50 text-pink-800' : item.park === 'TDS' ? 'bg-sky-50 text-sky-800' : 'bg-violet-50 text-violet-800'}`}>
              {PARK_LABEL[item.park]}
            </span>
          )}
          {item.source === 'manual' && <span className="rounded-md bg-soft px-1.5 py-0.5 text-sub">手動追加</span>}
          {item.series && <span className="rounded-md bg-soft px-1.5 py-0.5 text-sub [overflow-wrap:anywhere]">{item.series}</span>}
        </div>
        {item.memo && <p className="text-xs text-sub [overflow-wrap:anywhere]">{item.memo}</p>}
        {item.officialUrl && (
          <a href={item.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center gap-1 text-sm font-bold text-buy underline underline-offset-2">
            公式ページ
            <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />
            </svg>
          </a>
        )}

        <div className="mt-auto flex items-center gap-1.5 pt-1">
          <span className="mr-auto text-xs text-sub">個数</span>
          <button
            type="button"
            onClick={() => onQuantity(item.id, -1)}
            disabled={pick.quantity <= 1}
            aria-label="個数を減らす"
            className="grid size-10 place-items-center rounded-full border-2 border-line text-xl font-bold disabled:opacity-35"
          >
            −
          </button>
          <output className="min-w-[2ch] text-center text-lg font-extrabold tabular-nums" aria-live="polite">
            {pick.quantity}
          </output>
          <button type="button" onClick={() => onQuantity(item.id, 1)} aria-label="個数を増やす" className="grid size-10 place-items-center rounded-full border-2 border-line text-xl font-bold">
            ＋
          </button>
        </div>
        <p className="min-h-4 text-right text-xs text-sub">{pick.quantity > 1 ? `小計 ${yen(item.price * pick.quantity)}` : ''}</p>

        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="振り分け">
          {(['buy', 'maybe'] as const).map((k) => {
            const on = d === k
            const color = k === 'buy' ? (on ? 'bg-buy border-buy text-white' : 'border-line') : on ? 'bg-maybe border-maybe text-ink' : 'border-line'
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => onDecision(item.id, k)} className={`min-h-11 rounded-xl border-2 text-sm font-bold ${color}`}>
                {DECISION_LABEL[k]}
              </button>
            )
          })}
        </div>
      </div>
    </article>
  )
}

export const GoodsCard = memo(GoodsCardBase)
