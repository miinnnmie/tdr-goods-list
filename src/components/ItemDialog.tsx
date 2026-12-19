import { useEffect, useState } from 'react'
import { imageSrc, normalizeGoods, resizeImage, today, type Goods, type Park } from '../lib'
import { Modal, btn, field } from './Modal'

interface Props {
  open: boolean
  item: Goods | null // null = 新規追加
  food: boolean // 新規追加のとき、最初からフードを選んでおくか
  onClose: () => void
  onSave: (g: Goods) => void
  onDelete: (g: Goods) => void
}

const blank = { name: '', price: '', imageUrl: '', officialUrl: '', releaseDate: '', park: '' as Park, series: '', memo: '', upcoming: false, food: false, shops: '', endDate: '' }

export function ItemDialog({ open, item, food, onClose, onSave, onDelete }: Props) {
  const [f, setF] = useState(blank)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (!open) return
    setErr('')
    setF(
      item
        ? {
            name: item.name,
            price: String(item.price),
            imageUrl: item.imageUrl,
            officialUrl: item.officialUrl,
            releaseDate: item.releaseDate,
            park: item.park,
            series: item.series,
            memo: item.memo ?? '',
            upcoming: item.saleStatus === 'upcoming',
            food: item.kind === 'food',
            shops: item.shops?.join('、') ?? '',
            endDate: item.endDate ?? '',
          }
        : { ...blank, food },
    )
  }, [open, item, food])

  const set = <K extends keyof typeof blank>(k: K, v: (typeof blank)[K]) => setF((s) => ({ ...s, [k]: v }))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!f.name.trim() || f.price === '') return setErr('商品正式名と価格を入力してください')
    const g = normalizeGoods(
      {
        id: item?.id,
        name: f.name,
        price: Number(f.price),
        imageUrl: f.imageUrl,
        officialUrl: f.officialUrl.trim(),
        releaseDate: f.releaseDate,
        saleStatus: f.upcoming ? 'upcoming' : 'onsale',
        park: f.park,
        series: f.series,
        memo: f.memo.trim() || undefined,
        firstSeen: item?.firstSeen,
        isNew: item?.isNew,
        kind: f.food ? 'food' : undefined,
        option: item?.option,
        shops: f.shops.split(/[、,]/),
        endDate: f.endDate,
      },
      item?.source === 'imported' ? 'imported' : 'manual',
    )
    if (!g) return setErr('入力内容を確認してください')
    onSave(g)
  }

  const pickFile = async (file?: File) => {
    if (!file) return
    try {
      set('imageUrl', await resizeImage(file))
    } catch {
      setErr('画像を読み込めませんでした')
    }
  }

  const preview = imageSrc(f.imageUrl)
  return (
    <Modal
      open={open}
      title={item ? '編集' : '手動で追加'}
      onClose={onClose}
      footer={
        <>
          {item && (
            <button type="button" className={`${btn.danger} mr-auto`} onClick={() => onDelete(item)}>
              削除
            </button>
          )}
          <button type="button" className={btn.outline} onClick={onClose}>
            キャンセル
          </button>
          <button type="submit" form="item-form" className={btn.primary}>
            保存
          </button>
        </>
      }
    >
      <form id="item-form" onSubmit={submit} className="grid gap-3.5">
        {!item && (
          <div className="grid grid-cols-2 rounded-xl bg-soft p-1" role="group" aria-label="グッズかフードか">
            {([[false, 'グッズ'], [true, 'フード']] as const).map(([v, label]) => (
              <button key={label} type="button" aria-pressed={f.food === v} onClick={() => set('food', v)} className={`min-h-10 rounded-lg text-sm ${f.food === v ? 'bg-white font-bold text-buy shadow-sm' : ''}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-[96px_minmax(0,1fr)] items-start gap-3">
          {preview ? <img src={preview} alt="" className="aspect-square w-24 rounded-xl border border-line object-cover" /> : <div className="aspect-square w-24 rounded-xl bg-soft" />}
          <div className="grid gap-2">
            <label className="grid gap-1 text-sm font-bold">
              画像URL
              <input
                id="it-img"
                className={field}
                type="url"
                inputMode="url"
                placeholder="https://..."
                value={f.imageUrl.startsWith('data:') ? '' : f.imageUrl}
                onChange={(e) => set('imageUrl', e.target.value.trim())}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <label className={`${btn.outline} cursor-pointer text-sm`}>
                写真を選ぶ
                <input type="file" accept="image/*" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
              </label>
              {f.imageUrl && (
                <button type="button" className={`${btn.outline} text-sm`} onClick={() => set('imageUrl', '')}>
                  画像を外す
                </button>
              )}
            </div>
          </div>
        </div>
        <label className="grid gap-1 text-sm font-bold">
          商品正式名
          <input id="it-name" className={field} required value={f.name} onChange={(e) => set('name', e.target.value)} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-sm font-bold">
            価格（税込・円）
            <input id="it-price" className={field} type="number" min={0} step={1} inputMode="numeric" required value={f.price} onChange={(e) => set('price', e.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-bold">
            販売パーク
            <select id="it-park" className={field} value={f.park} onChange={(e) => set('park', e.target.value as Park)}>
              <option value="">未設定</option>
              <option value="TDL">ランド</option>
              <option value="TDS">シー</option>
              <option value="共通">ランド・シー両方</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4">
          <label className="grid min-w-0 gap-1 text-sm font-bold">
            発売日
            <input
              id="it-date"
              className={`${field} min-w-0`}
              type="date"
              value={f.releaseDate}
              onChange={(e) => setF((s) => ({ ...s, releaseDate: e.target.value, upcoming: e.target.value ? e.target.value > today() : s.upcoming }))}
            />
          </label>
          <label className="flex min-h-11 items-center gap-2 self-end text-sm font-bold">
            <input id="it-upcoming" type="checkbox" className="size-5 accent-[var(--color-buy)]" checked={f.upcoming} onChange={(e) => set('upcoming', e.target.checked)} />
            発売予定
          </label>
        </div>
        {f.food && (
          <div className="grid grid-cols-2 gap-3">
            <label className="grid min-w-0 gap-1 text-sm font-bold">
              販売店舗
              <input id="it-shops" className={`${field} min-w-0`} value={f.shops} onChange={(e) => set('shops', e.target.value)} />
            </label>
            <label className="grid min-w-0 gap-1 text-sm font-bold">
              販売終了日
              <input id="it-end" className={`${field} min-w-0`} type="date" value={f.endDate} onChange={(e) => set('endDate', e.target.value)} />
            </label>
          </div>
        )}
        <label className="grid gap-1 text-sm font-bold">
          シリーズ・イベント名
          <input id="it-series" className={field} value={f.series} onChange={(e) => set('series', e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-bold">
          公式ページURL
          <input id="it-url" className={field} type="url" inputMode="url" value={f.officialUrl} onChange={(e) => set('officialUrl', e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-bold">
          メモ（販売店舗など）
          <textarea id="it-memo" className={field} rows={2} value={f.memo} onChange={(e) => set('memo', e.target.value)} />
        </label>
        {err && <p className="text-sm font-bold text-buy">{err}</p>}
      </form>
    </Modal>
  )
}
