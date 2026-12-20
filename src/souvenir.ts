import type { Goods } from './lib'

/** public/data/souvenirs.json：スーベニア（カップ・ランチケースなど）を付けられるフード */
export interface SouvenirFile {
  updatedAt: string
  /** フードの商品ID（food_5160 の形） → お店ごとの対象メニュー */
  items: Record<string, Souvenir>
  /** 公式のフード番号 → 写真など */
  foods: Record<string, TargetFood>
}
export interface Souvenir {
  /** 対象メニューと一緒でないと買えない */
  addOn: boolean
  shops: SouvenirShop[]
}
export interface SouvenirShop {
  shop: string
  /** そのお店で売っている期間（決まっていなければ空） */
  from: string
  to: string
  /** name は公式の「対象メニュー」の名前。foods は写真の見つかったフードの番号 */
  menus: { name: string; foods: string[] }[]
}
export interface TargetFood {
  name: string
  image: string
  from: string
  to: string
}

const within = (x: { from: string; to: string }, date: string) => (!x.from || x.from <= date) && (!x.to || date <= x.to)

export const souvenirOf = (f: SouvenirFile | null, g: Goods): Souvenir | undefined => f?.items[g.id.split('_').slice(0, 2).join('_')]

/** そのお店の、その日の情報。売っていない日なら、いちばん近い期間を off で返す */
export function souvenirAt(s: Souvenir | undefined, shop: string, date: string): (SouvenirShop & { off: boolean }) | undefined {
  const rows = s?.shops.filter((r) => r.shop === shop) ?? []
  const now = rows.find((r) => within(r, date))
  if (now) return { ...now, off: false }
  const next = rows.filter((r) => r.from > date).sort((a, b) => a.from.localeCompare(b.from))[0] ?? rows[rows.length - 1]
  return next && { ...next, off: true }
}

/** 対象フードの一覧。季節で中身が変わるものは、その日に売っているほうを選ぶ。写真がなければ名前だけ */
export function targetsOn(f: SouvenirFile, row: SouvenirShop, date: string): { key: string; name: string; image: string; id: string }[] {
  const out = row.menus.flatMap((m) => {
    const all = m.foods.filter((id) => f.foods[id])
    const now = all.filter((id) => within(f.foods[id], date))
    const use = now.length ? now : all
    // 対象が「〜セット」なのに写真が単品の名前のときは、単品でもよいと誤解しないよう「セット」と分かる名前にする
    const label = (n: string) => (/セット$/.test(m.name) && !/セット/.test(n) ? (use.length === 1 ? m.name : `${n}のセット`) : n)
    return use.length ? use.map((id) => ({ key: id, id, name: label(f.foods[id].name), image: f.foods[id].image })) : [{ key: m.name, id: '', name: m.name, image: '' }]
  })
  return out.filter((x, i) => out.findIndex((y) => y.key === x.key) === i)
}
