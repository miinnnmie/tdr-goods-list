/** public/data/hours.json：公式サイトのレストラン一覧から集めた、日付ごとの営業時間など */
export interface HoursFile {
  updatedAt: string
  /** 時間が分かっている日（YYYY-MM-DD、続いた日付） */
  dates: string[]
  /** 営業時間の一覧。0番は空（営業予定なし） */
  times: string[]
  /** 店の名前 → 情報 */
  shops: Record<string, ShopInfo>
}

export interface ShopInfo {
  park: 'TDL' | 'TDS'
  /** 公式のお店のページ（/tdl/restaurant/detail/…） */
  url: string
  /** dates と同じ並びで、times の番号。-1 は情報なし */
  hours: number[]
  /** モバイルオーダー：yes＝使える、only＝モバイルオーダーだけ */
  mobile?: 'yes' | 'only'
  /** プライオリティ・シーティング（席の優先案内）の対象 */
  priority?: boolean
  /** 予約が必須（ショーレストラン） */
  reserve?: boolean
  /** スタンバイパスの対象期間 [始まり, 終わり（決まっていなければ空）] */
  standby?: [string, string][]
}

/** その日の営業時間。'' は営業予定なし、null は情報なし */
export function hoursOn(f: HoursFile, shop: string, date: string): string | null {
  const i = f.shops[shop]?.hours[f.dates.indexOf(date)]
  return i === undefined || i < 0 ? null : (f.times[i] ?? null)
}

export const needsStandby = (s: ShopInfo, date: string) => !!s.standby?.some(([from, to]) => from <= date && (!to || date <= to))

/** 「10:30–20:00」→ [開く時刻, 閉まる時刻]（分）。時間がなければ null */
export function openClose(time: string): [number, number] | null {
  const m = time.match(/^(\d{1,2}):(\d\d)\D+(\d{1,2}):(\d\d)$/)
  return m && [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])]
}
