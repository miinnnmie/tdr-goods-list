export type Decision = 'buy' | 'maybe'
export type Park = 'TDL' | 'TDS' | '共通' | ''
export type Source = 'official' | 'imported' | 'manual'

export interface Goods {
  id: string
  name: string
  price: number
  imageUrl: string
  officialUrl: string
  saleStatus: 'onsale' | 'upcoming'
  releaseDate: string
  park: Park
  series: string
  isNew?: boolean
  firstSeen?: string
  removedAt?: string
  memo?: string
  source: Source
}

export interface Announcement {
  title: string
  url: string
  releaseDate: string
  park: Park
}

export interface GoodsFile {
  updatedAt: string | null
  items: Omit<Goods, 'source'>[]
  announcements: Announcement[]
}

export interface Pick {
  decision?: Decision
  quantity: number
}

/** localStorage に保存するユーザーデータ（JSONバックアップもこの形） */
export interface UserData {
  app: 'tdr-goods-list'
  version: 1
  picks: Record<string, Pick>
  imported: Goods[]
  manual: Goods[]
  importedAt?: string
}

/** ブックマークレットが作る取り込みデータ */
export interface ImportPayload {
  type: 'tdr-goods-import'
  version: 1
  page: string
  title: string
  items: Partial<Goods>[]
}

export const DECISION_LABEL: Record<Decision, string> = { buy: '買う', maybe: '迷う' }
export const OFFICIAL_ORIGIN = 'https://www.tokyodisneyresort.jp'

const USER_KEY = 'tdrGoods.user.v1'
const FILTER_KEY = 'tdrGoods.filters.v1'

export const yen = (n: number) => '¥' + Math.round(n || 0).toLocaleString('ja-JP')
export const slashDate = (d: string) => d.replace(/-/g, '/')

/** 端末の現地日付（YYYY-MM-DD） */
export function today(): string {
  const t = new Date()
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '未取得'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '未取得'
  return d.toLocaleString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** 画像の表示用URL。goods.json の相対パス（images/xxx.jpg）は GitHub Pages の base を付ける */
export function imageSrc(url: string): string {
  if (!url) return ''
  if (/^(https?:|data:|blob:)/.test(url)) return url
  return import.meta.env.BASE_URL + url.replace(/^\//, '')
}

const PARKS: Park[] = ['TDL', 'TDS', '共通', '']

/** 外部から来たデータ（取り込み・インポート）を安全な形にそろえる */
export function normalizeGoods(o: Partial<Goods> & Record<string, unknown>, source: Source): Goods | null {
  const name = String(o.name ?? '').replace(/\s+/g, ' ').trim()
  if (!name) return null
  const price = Math.max(0, Math.round(Number(String(o.price ?? 0).replace(/[^\d.]/g, '')) || 0))
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(o.releaseDate ?? '')) ? String(o.releaseDate) : ''
  const img = String(o.imageUrl ?? '')
  const safeImg = /^(https:\/\/|data:image\/|images\/)/.test(img) ? img : ''
  const url = String(o.officialUrl ?? '')
  return {
    id: String(o.id ?? '').trim() || `manual_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name,
    price,
    imageUrl: safeImg,
    officialUrl: /^https:\/\//.test(url) ? url : '',
    saleStatus: date && date > today() ? 'upcoming' : o.saleStatus === 'upcoming' ? 'upcoming' : 'onsale',
    releaseDate: date,
    park: PARKS.includes(o.park as Park) ? (o.park as Park) : '',
    series: String(o.series ?? '').trim(),
    isNew: !!o.isNew,
    firstSeen: /^\d{4}-\d{2}-\d{2}$/.test(String(o.firstSeen ?? '')) ? String(o.firstSeen) : today(),
    removedAt: o.removedAt ? String(o.removedAt) : undefined,
    memo: o.memo ? String(o.memo) : undefined,
    source,
  }
}

export function emptyUserData(): UserData {
  return { app: 'tdr-goods-list', version: 1, picks: {}, imported: [], manual: [] }
}

export function parseUserData(raw: unknown): UserData {
  const d = emptyUserData()
  if (!raw || typeof raw !== 'object') return d
  const r = raw as Partial<UserData>
  if (r.picks && typeof r.picks === 'object') {
    for (const [id, p] of Object.entries(r.picks)) {
      const q = Math.max(1, Math.floor(Number((p as Pick)?.quantity) || 1))
      const dec = (p as Pick)?.decision
      d.picks[id] = { quantity: q, decision: dec === 'buy' || dec === 'maybe' ? dec : undefined }
    }
  }
  d.imported = (Array.isArray(r.imported) ? r.imported : []).map((g) => normalizeGoods(g as Goods & Record<string, unknown>, 'imported')).filter((g): g is Goods => !!g)
  d.manual = (Array.isArray(r.manual) ? r.manual : []).map((g) => normalizeGoods(g as Goods & Record<string, unknown>, 'manual')).filter((g): g is Goods => !!g)
  d.importedAt = typeof r.importedAt === 'string' ? r.importedAt : undefined
  return d
}

export function loadUserData(): UserData {
  try {
    const s = localStorage.getItem(USER_KEY)
    return s ? parseUserData(JSON.parse(s)) : emptyUserData()
  } catch {
    return emptyUserData()
  }
}

export function saveUserData(d: UserData): boolean {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(d))
    return true
  } catch {
    return false
  }
}

export interface Filters {
  decision: 'all' | 'buy' | 'maybe' | 'none'
  sale: 'all' | 'onsale' | 'upcoming'
  q: string
  sort: 'new' | 'priceDesc' | 'priceAsc'
}
export const defaultFilters: Filters = { decision: 'all', sale: 'all', q: '', sort: 'new' }

export function loadFilters(): Filters {
  try {
    return { ...defaultFilters, ...JSON.parse(localStorage.getItem(FILTER_KEY) || '{}') }
  } catch {
    return defaultFilters
  }
}
export function saveFilters(f: Filters) {
  try {
    localStorage.setItem(FILTER_KEY, JSON.stringify(f))
  } catch {
    /* 保存できなくても動作は続ける */
  }
}

/** 画像ファイルを縮小して data URL にする（localStorage を圧迫しないよう 480px・JPEG） */
export function resizeImage(file: File, size = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('decode'))
      img.onload = () => {
        const s = Math.min(1, size / Math.max(img.width, img.height))
        const c = document.createElement('canvas')
        c.width = Math.round(img.width * s)
        c.height = Math.round(img.height * s)
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
        resolve(c.toDataURL('image/jpeg', 0.82))
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

export function isImportPayload(x: unknown): x is ImportPayload {
  return !!x && typeof x === 'object' && (x as ImportPayload).type === 'tdr-goods-import' && Array.isArray((x as ImportPayload).items)
}
