import { memo, useState } from 'react'
import { DECISION_LABEL, PARK_LABEL, imageSrc, monthDay, yen, type Decision, type Goods, type Pick } from '../lib'
import { Mark } from './Mark'

interface Props {
  item: Goods
  pick: Pick
  /** シリーズの見出しの下に並べるときは、カードにシリーズ名を出さない */
  showSeries: boolean
  onDecision: (id: string, d: Decision) => void
  onQuantity: (id: string, delta: number) => void
  onEdit: (item: Goods) => void
}

function GoodsCardBase({ item, pick, showSeries, onDecision, onQuantity, onEdit }: Props) {
  const [imgError, setImgError] = useState(false)
  const src = imageSrc(item.imageUrl)
  const d = pick.decision
  const status = item.removedAt ? '掲載終了' : item.saleStatus === 'upcoming' ? (item.releaseDate ? `${monthDay(item.releaseDate)}発売` : '発売予定') : ''
  const meta = [PARK_LABEL[item.park], item.source === 'manual' ? '手動で追加' : ''].filter(Boolean).join('・')

  const photo =
    src && !imgError ? (
      <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className={`aspect-square w-full bg-soft object-cover ${item.removedAt ? 'opacity-40' : ''}`} onError={() => setImgError(true)} />
    ) : (
      <div className="grid aspect-square w-full place-items-center bg-soft text-xs text-sub">写真なし</div>
    )
  const name = <h3 className="text-sm leading-snug [overflow-wrap:anywhere]">{item.name}</h3>

  return (
    <article className="flex flex-col">
      <div className="relative">
        {item.officialUrl ? (
          <a href={item.officialUrl} target="_blank" rel="noopener noreferrer" tabIndex={-1} aria-hidden="true">
            {photo}
          </a>
        ) : (
          photo
        )}
        {d && <Mark kind={d} halo className={`pointer-events-none absolute right-1.5 top-1.5 size-13 ${d === 'buy' ? 'text-buy' : 'text-maybe'}`} />}
      </div>

      <div className="flex flex-1 flex-col pt-2">
        {item.officialUrl ? (
          <a href={item.officialUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
            {name}
            <span className="sr-only">（公式ページを開く）</span>
          </a>
        ) : (
          name
        )}
        <p className="mt-0.5 text-base font-bold tabular-nums">{yen(item.price)}</p>
        <p className="mt-0.5 text-xs leading-normal text-sub">
          {status && <strong className="mr-1.5 text-ink">{status}</strong>}
          {item.isNew && !item.removedAt && <strong className="mr-1.5 text-ink">新商品</strong>}
          {meta}
          {item.source !== 'official' && (
            <button type="button" onClick={() => onEdit(item)} aria-label={`${item.name}を編集`} className="-my-2 ml-1.5 py-2 text-ink underline underline-offset-2">
              編集
            </button>
          )}
        </p>
        {showSeries && item.series && <p className="truncate text-xs text-sub">{item.series}</p>}
        {item.memo && <p className="mt-0.5 text-xs [overflow-wrap:anywhere]">{item.memo}</p>}

        <div className="pt-2">
          <div className="grid grid-cols-2 border border-ink" role="group" aria-label="振り分け">
            {(['buy', 'maybe'] as const).map((k) => {
              const on = d === k
              const color = k === 'buy' ? (on ? 'bg-buy text-white' : 'text-buy') : on ? 'bg-maybe text-white' : 'text-maybe'
              return (
                <button key={k} type="button" aria-pressed={on} onClick={() => onDecision(item.id, k)} className={`flex min-h-11 items-center justify-center gap-1.5 text-sm font-bold ${k === 'maybe' ? 'border-l border-ink' : ''} ${color}`}>
                  <Mark kind={k} className="size-4" />
                  <span className={on ? '' : 'text-ink'}>{DECISION_LABEL[k]}</span>
                </button>
              )
            })}
          </div>
          {(d || pick.quantity > 1) && (
            <div className="flex items-center border border-t-0 border-ink">
              <button type="button" onClick={() => onQuantity(item.id, -1)} disabled={pick.quantity <= 1} aria-label="個数を減らす" className="size-11 text-xl disabled:opacity-25">
                −
              </button>
              <p className="flex-1 text-center text-sm leading-tight tabular-nums">
                <output aria-live="polite" className="font-bold">
                  {pick.quantity}
                </output>
                個{pick.quantity > 1 && <span className="block text-xs text-sub">{yen(item.price * pick.quantity)}</span>}
              </p>
              <button type="button" onClick={() => onQuantity(item.id, 1)} aria-label="個数を増やす" className="size-11 text-xl">
                ＋
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

export const GoodsCard = memo(GoodsCardBase)
