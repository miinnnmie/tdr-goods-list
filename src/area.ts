import { matchPark, type Goods } from './lib'

/** パークのエリア。名前は公式サイトの店舗ページの表記に合わせる */
export const AREAS = {
  TDL: ['ワールドバザール', 'アドベンチャーランド', 'ウエスタンランド', 'クリッターカントリー', 'ファンタジーランド', 'トゥーンタウン', 'トゥモローランド'],
  TDS: ['メディテレーニアンハーバー', 'アメリカンウォーターフロント', 'ポートディスカバリー', 'ロストリバーデルタ', 'アラビアンコースト', 'マーメイドラグーン', 'ミステリアスアイランド', 'ファンタジースプリングス'],
} as const

/**
 * public/data/areas.json
 * shops: 店の名前 → エリア（「TDL/ワールドバザール」の形。複数の場所にある店もある）
 * goods: グッズの商品ID → 売っている店の名前（フードは food.json の shops を使う）
 * chars: グッズの商品ID → キャラや作品の名前（公式の商品ページのキーワードから）
 */
export interface AreaFile {
  shops: Record<string, string[]>
  goods: Record<string, string[]>
  chars?: Record<string, string[]>
}

/** 売っているお店。フードは food.json の shops、グッズは areas.json の goods */
export function shopsOf(g: Goods, f: AreaFile): string[] {
  return g.shops?.length ? g.shops : (f.goods[g.id] ?? [])
}

export function areasOf(g: Goods, f: AreaFile): string[] {
  return [...new Set(shopsOf(g, f).flatMap((s) => f.shops[s] ?? []))]
}

/** place は all / TDL / TDS / 「TDL/エリア名」。エリアを選んだときは、そのエリアの店で売っているものだけ */
export function matchPlace(g: Goods, place: string, f: AreaFile): boolean {
  return place.includes('/') ? areasOf(g, f).includes(place) : matchPark(g.park, place)
}

export function isPlace(v: string): boolean {
  const [park, area] = v.split('/')
  if (area === undefined) return ['all', 'TDL', 'TDS'].includes(park)
  return (park === 'TDL' || park === 'TDS') && (AREAS[park] as readonly string[]).includes(area)
}
