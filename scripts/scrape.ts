/**
 * 東京ディズニーリゾート公式サイトの「おすすめグッズ」から商品情報を取得し、
 * public/data/goods.json と public/images/<商品ID>.jpg を更新するスクリプト。
 *
 * 取得の流れ
 *   1. /tdl/goods.html・/tds/goods.html から特集ページ（グッズ特集・イベントページ）の一覧を集める
 *   2. 各特集ページを開き、商品カード（/goods/<ID>/ へのリンク）から 商品ID・正式名・価格・画像URL・発売日 を読む
 *      - 商品がまだ載っていないイベントページで、販売開始日が未来のものは「発売予定のお知らせ」として記録
 *   3. 未保存の画像だけをダウンロード（保存済みはスキップ）
 *   4. 前回の goods.json と統合し、内容に変化があったときだけ書き込む
 *
 * 安全設計
 *   - 途中で失敗したら goods.json には一切書き込まずに終了コード 1 で終わる
 *   - 取得件数が前回より極端に少ない（3割未満）ときはサイト仕様変更とみなして中止
 *   - ページ遷移・画像取得の間には 1〜2 秒の待機を入れる
 *
 * 環境変数（ローカルでの試験用）
 *   OUT_DIR       出力先（既定: public）。試験時は別フォルダを指定すると本番データを汚さない
 *   MAX_FEATURES  巡回する特集ページ数の上限（既定: 0 = 無制限）
 */
import { chromium, type BrowserContext, type Page } from 'playwright'
import fs from 'node:fs/promises'
import path from 'node:path'

const BASE = 'https://www.tokyodisneyresort.jp'
const ROOT = path.resolve(import.meta.dirname, '..')
const OUT = process.env.OUT_DIR ? path.resolve(process.env.OUT_DIR) : path.join(ROOT, 'public')
const DATA_FILE = path.join(OUT, 'data', 'goods.json')
const IMG_DIR = path.join(OUT, 'images')
const MAX_FEATURES = Number(process.env.MAX_FEATURES || 0)
const KEEP_REMOVED_DAYS = 30
const MIN_RATIO = 0.3

type Park = 'TDL' | 'TDS' | '共通' | ''
export interface GoodsItem {
  id: string
  name: string
  price: number
  imageUrl: string
  officialUrl: string
  saleStatus: 'onsale' | 'upcoming'
  releaseDate: string
  park: Park
  series: string
  isNew: boolean
  firstSeen: string
  removedAt?: string
}
export interface Announcement {
  title: string
  url: string
  releaseDate: string
  park: Park
}
export interface GoodsFile {
  updatedAt: string | null
  source: string
  items: GoodsItem[]
  announcements: Announcement[]
}

interface Feature { url: string; title: string; parks: Set<'TDL' | 'TDS'> }
interface RawProduct { id: string; name: string; price: number; img: string; isNew: boolean; date: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const politeWait = () => sleep(1000 + Math.random() * 1000)
const log = (...a: unknown[]) => console.log(`[scrape ${new Date().toISOString()}]`, ...a)

/** 日本時間の今日（YYYY-MM-DD） */
function todayJst(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date())
}

function parkOf(parks: Set<'TDL' | 'TDS'>): Park {
  if (parks.size === 2) return '共通'
  return [...parks][0] ?? ''
}

async function open(page: Page, url: string) {
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 })
  if (!res || !res.ok()) throw new Error(`ページを開けませんでした: ${url} (status ${res?.status()})`)
  // スライダーなど JS で描画される部分を待つ
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})
}

/** おすすめグッズ一覧ページから特集ページの URL とタイトルを集める */
async function collectFeatures(page: Page): Promise<Map<string, Feature>> {
  const features = new Map<string, Feature>()
  for (const park of ['tdl', 'tds'] as const) {
    const listUrl = `${BASE}/${park}/goods.html`
    log('一覧ページ', listUrl)
    await open(page, listUrl)
    const found = await page.$$eval('a[href]', (as) =>
      as
        .map((a) => {
          const el = a as HTMLAnchorElement
          const img = el.querySelector('img')
          const title = (el.querySelector('p')?.textContent || img?.alt || '').replace(/のイメージ$/, '').replace(/\s+/g, ' ').trim()
          return { href: el.href, title, hasImg: !!img }
        })
        .filter((x) => x.hasImg && /\/(tdl|tds)\/goods\/detail\/\d+|\/treasure\//.test(x.href)),
    )
    for (const f of found) {
      const u = new URL(f.href)
      u.hash = ''
      const key = u.toString()
      const cur = features.get(key) ?? { url: key, title: f.title, parks: new Set() }
      cur.parks.add(park === 'tdl' ? 'TDL' : 'TDS')
      if (!cur.title) cur.title = f.title
      features.set(key, cur)
    }
    await politeWait()
  }
  return features
}

/** 特集ページから商品カードを読む。各商品には、文書の順番でその直前に現れた「販売開始日」を割り当てる */
async function readFeature(page: Page): Promise<{ products: RawProduct[]; dates: string[] }> {
  return page.evaluate(() => {
    const DATE_RE = /販売開始(?:予定)?日\s*[：:]\s*(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/
    const pad = (n: string) => n.padStart(2, '0')
    const products: { id: string; name: string; price: number; img: string; isNew: boolean; date: string }[] = []
    const dates: string[] = []
    let current = ''
    const seen = new Set<string>()
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n as HTMLElement
      // 日付：<time datetime> か「販売開始日：YYYY年M月D日」という短い文
      if (el.tagName === 'TIME' && /^\d{4}-\d{2}-\d{2}/.test(el.getAttribute('datetime') || '')) {
        const parentText = el.parentElement?.textContent || ''
        if (/販売開始/.test(parentText)) {
          current = (el.getAttribute('datetime') || '').slice(0, 10)
          dates.push(current)
        }
        continue
      }
      if (el.children.length <= 2 && (el.textContent || '').length < 80) {
        const m = (el.textContent || '').match(DATE_RE)
        if (m) {
          current = `${m[1]}-${pad(m[2])}-${pad(m[3])}`
          if (dates[dates.length - 1] !== current) dates.push(current)
        }
      }
      if (el.tagName !== 'A') continue
      const a = el as HTMLAnchorElement
      const m = a.href.match(/tokyodisneyresort\.jp\/goods\/(\d+)\/?(?:[?#].*)?$/)
      if (!m || seen.has(m[1])) continue
      const name = (a.querySelector('.linkText, h4, h3')?.textContent || '').replace(/\s+/g, ' ').trim()
      const priceText = a.querySelector('.price')?.textContent || a.textContent || ''
      const pm = priceText.match(/¥\s*([\d,]+)/)
      const img = a.querySelector('img')
      if (!name || !pm) continue
      seen.add(m[1])
      products.push({
        id: m[1],
        name,
        price: Number(pm[1].replace(/,/g, '')),
        img: img?.currentSrc || img?.src || '',
        isNew: !!a.querySelector('.new'),
        date: current,
      })
    }
    return { products, dates }
  })
}

async function downloadImage(ctx: BrowserContext, id: string, src: string, referer: string): Promise<string> {
  const ext = (new URL(src).pathname.match(/\.(jpe?g|png|webp|gif)$/i)?.[1] || 'jpg').toLowerCase().replace('jpeg', 'jpg')
  const file = `${id}.${ext}`
  const dest = path.join(IMG_DIR, file)
  try {
    await fs.access(dest)
    return file // 保存済みはスキップ
  } catch {}
  await politeWait()
  const res = await ctx.request.get(src, { headers: { Referer: referer }, timeout: 30_000 })
  const type = res.headers()['content-type'] || ''
  if (!res.ok() || !type.startsWith('image/')) throw new Error(`画像を取得できませんでした (${res.status()} ${type})`)
  await fs.writeFile(dest, await res.body())
  return file
}

async function readPrevious(): Promise<GoodsFile | null> {
  try {
    return JSON.parse(await fs.readFile(DATA_FILE, 'utf8')) as GoodsFile
  } catch {
    return null
  }
}

function daysBetween(a: string, b: string) {
  return (Date.parse(b) - Date.parse(a)) / 86_400_000
}

async function main() {
  const today = todayJst()
  const prev = await readPrevious()
  const prevItems = new Map((prev?.items ?? []).map((i) => [i.id, i]))
  await fs.mkdir(IMG_DIR, { recursive: true })
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true })

  const browser = await chromium.launch()
  try {
    const ctx = await browser.newContext({ locale: 'ja-JP', timezoneId: 'Asia/Tokyo' })
    const page = await ctx.newPage()

    // 1. 特集ページの一覧
    const featureMap = await collectFeatures(page)
    let features = [...featureMap.values()]
    log(`特集ページ ${features.length} 件`)
    if (features.length === 0) throw new Error('特集ページが1件も見つかりません。公式サイトの構成が変わった可能性があります。')
    if (MAX_FEATURES > 0) features = features.slice(0, MAX_FEATURES)

    // 2. 各特集ページから商品
    const products = new Map<string, RawProduct & { url: string; series: string; parks: Set<'TDL' | 'TDS'> }>()
    const announcements: Announcement[] = []
    let failedPages = 0
    for (const f of features) {
      await politeWait()
      try {
        await open(page, f.url)
        const { products: found, dates } = await readFeature(page)
        log(`${found.length} 商品`, f.title || f.url)
        for (const p of found) {
          const cur = products.get(p.id)
          if (cur) {
            f.parks.forEach((x) => cur.parks.add(x))
            if (!cur.date && p.date) cur.date = p.date
            continue
          }
          products.set(p.id, { ...p, url: `${BASE}/goods/${p.id}/`, series: f.title, parks: new Set(f.parks) })
        }
        const future = dates.filter((d) => d > today).sort()
        if (found.length === 0 && future.length) {
          announcements.push({ title: f.title, url: f.url, releaseDate: future[0], park: parkOf(f.parks) })
        }
      } catch (e) {
        failedPages++
        console.warn(`  ! 特集ページを読めませんでした: ${f.url}`, (e as Error).message)
      }
    }

    // 3. 取得結果の妥当性チェック（ここで止まれば goods.json は変更されない）
    if (failedPages === features.length) throw new Error('すべての特集ページで取得に失敗しました。')
    if (products.size === 0) throw new Error('商品が1件も取得できませんでした。公式サイトの構成が変わった可能性があります。')
    const prevActive = (prev?.items ?? []).filter((i) => !i.removedAt).length
    if (MAX_FEATURES === 0 && prevActive >= 20 && products.size < prevActive * MIN_RATIO) {
      throw new Error(`取得件数が前回(${prevActive}件)に比べて極端に少ない(${products.size}件)ため中止しました。`)
    }

    // 4. 画像（未保存のものだけ）
    let imgFail = 0
    const items: GoodsItem[] = []
    for (const p of products.values()) {
      let imageUrl = ''
      if (p.img) {
        try {
          imageUrl = `images/${await downloadImage(ctx, p.id, p.img, p.url)}`
        } catch (e) {
          imgFail++
          console.warn(`  ! 画像の取得に失敗: ${p.id} ${p.name}`, (e as Error).message)
          imageUrl = prevItems.get(p.id)?.imageUrl ?? ''
        }
      }
      items.push({
        id: p.id,
        name: p.name,
        price: p.price,
        imageUrl,
        officialUrl: p.url,
        saleStatus: p.date && p.date > today ? 'upcoming' : 'onsale',
        releaseDate: p.date,
        park: parkOf(p.parks),
        series: p.series,
        isNew: p.isNew,
        firstSeen: prevItems.get(p.id)?.firstSeen ?? today,
      })
    }
    log(`商品 ${items.length} 件 / 画像取得失敗 ${imgFail} 件 / 発売予定のお知らせ ${announcements.length} 件`)

    // 5. 一覧から消えた商品は「掲載終了」として一定期間残す（振り分け状態が急に見えなくならないように）
    if (MAX_FEATURES === 0) {
      for (const old of prev?.items ?? []) {
        if (products.has(old.id)) continue
        const removedAt = old.removedAt ?? today
        if (daysBetween(removedAt, today) <= KEEP_REMOVED_DAYS) {
          items.push({ ...old, removedAt })
        } else if (old.imageUrl) {
          await fs.rm(path.join(OUT, old.imageUrl), { force: true })
        }
      }
    }

    // 6. 内容に変化があったときだけ書き込む（updatedAt だけの差分コミットを防ぐ）
    items.sort((a, b) => a.id.localeCompare(b.id))
    announcements.sort((a, b) => a.releaseDate.localeCompare(b.releaseDate))
    const next: GoodsFile = { updatedAt: prev?.updatedAt ?? null, source: BASE + '/', items, announcements }
    const strip = (g: GoodsFile | null) => JSON.stringify({ items: g?.items ?? [], announcements: g?.announcements ?? [] })
    if (strip(prev) === strip(next)) {
      log('前回から変化なし。goods.json は更新しません。')
      return
    }
    next.updatedAt = new Date().toISOString()
    const tmp = DATA_FILE + '.tmp'
    await fs.writeFile(tmp, JSON.stringify(next, null, 2) + '\n')
    await fs.rename(tmp, DATA_FILE)
    log(`goods.json を更新しました (${DATA_FILE})`)
  } finally {
    await browser.close()
  }
}

main().catch((e) => {
  console.error('[scrape] エラーのため中止しました。goods.json は変更していません。')
  console.error(e)
  process.exit(1)
})
