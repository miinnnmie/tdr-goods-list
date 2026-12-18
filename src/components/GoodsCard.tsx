import { memo, useState } from 'react'
import { DECISION_LABEL, PARK_LABEL, imageSrc, monthDay, yen, type Decision, type Goods, type Pick } from '../lib'

interface Props {
  item: Goods
  pick: Pick
  onDecision: (id: string, d: Decision) => void
  onQuantity: (id: string, delta: number) => void
  onEdit: (item: Goods) => void
}

function GoodsCardBase({ item, pick, onDecision, onQuantity, onEdit }: Props) {
  const [imgError, setImgError] = useState(false)
  const src = imageSrc(item.imageUrl)
  const d = pick.decision
  const ring = d === 'buy' ? 'border-buy ring-1 ring-buy' : d === 'maybe' ? 'border-maybe ring-1 ring-maybe' : 'border-line'
  // 販売中が大半なので札は付けず、それ以外のときだけ知らせる
  const label = item.removedAt ? '掲載終了' : item.saleStatus === 'upcoming' ? (item.releaseDate ? `${monthDay(item.releaseDate)} 発売` : '発売予定') : ''

  const photo =
    src && !imgError ? (
      <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full bg-soft object-cover" onError={() => setImgError(true)} />
    ) : (
      <div className="grid aspect-square w-full place-items-center bg-soft text-xs text-sub">写真なし</div>
    )
  const name = <h3 className="line-clamp-2 text-sm font-bold leading-snug [overflow-wrap:anywhere]">{item.name}</h3>

  return (
    <article className={`relative flex flex-col overflow-hidden rounded-2xl border bg-white ${ring}`}>
      {item.officialUrl ? (
        <a href={item.officialUrl} target="_blank" rel="noopener noreferrer" tabIndex={-1} aria-hidden="true">
          {photo}
        </a>
      ) : (
        photo
      )}
      {label && <span className="pointer-events-none absolute right-0 top-3 rounded-l-lg bg-white py-1 pl-2.5 pr-2 text-xs font-bold text-buy">{label}</span>}

      <div className="px-2.5 pb-2.5 pt-2">
        {item.officialUrl ? (
          <a href={item.officialUrl} target="_blank" rel="noopener noreferrer" className="block hover:underline">
            {name}
            <span className="sr-only">（公式ページを開く）</span>
          </a>
        ) : (
          name
        )}
        <p className="flex flex-wrap items-baseline justify-between gap-1">
          <span className="text-lg font-bold tabular-nums">{yen(item.price)}</span>
          <span className="whitespace-nowrap text-xs text-sub">{PARK_LABEL[item.park]}</span>
        </p>
        {item.memo && <p className="text-xs text-sub [overflow-wrap:anywhere]">{item.memo}</p>}

        <div className="mt-1.5 grid grid-cols-2 gap-1.5" role="group" aria-label="振り分け">
          {(['buy', 'maybe'] as const).map((k) => {
            const on = d === k
            const color = !on ? 'bg-soft' : k === 'buy' ? 'bg-buy text-white' : 'bg-maybe'
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => onDecision(item.id, k)} className={`min-h-11 rounded-xl text-sm font-bold ${color}`}>
                {DECISION_LABEL[k]}
              </button>
            )
          })}
        </div>

        {(d || pick.quantity > 1) && (
          <div className="mt-1 flex items-center">
            <button type="button" onClick={() => onQuantity(item.id, -1)} disabled={pick.quantity <= 1} aria-label="個数を減らす" className="size-11 text-xl font-bold disabled:opacity-25">
              −
            </button>
            <p className="flex-1 text-center text-sm leading-tight tabular-nums">
              <output aria-live="polite" className="font-bold">
                {pick.quantity}
              </output>
              個{pick.quantity > 1 && <span className="block text-xs text-sub">{yen(item.price * pick.quantity)}</span>}
            </p>
            <button type="button" onClick={() => onQuantity(item.id, 1)} aria-label="個数を増やす" className="size-11 text-xl font-bold">
              ＋
            </button>
          </div>
        )}
        {item.source !== 'official' && (
          <button type="button" onClick={() => onEdit(item)} aria-label={`${item.name}を編集`} className="mt-1 min-h-9 w-full text-xs text-sub underline underline-offset-2">
            編集
          </button>
        )}
      </div>
    </article>
  )
}

export const GoodsCard = memo(GoodsCardBase)
