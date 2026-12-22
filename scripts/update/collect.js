/**
 * 週1回の自動更新：公式サイトのページの中で動き、公開中のアプリのデータとの違いだけをまとめる。
 * ビルドのとき、src/bookmarklet.ts の読み取り関数と合わせて collect.js として公開される。
 *
 * - 1.2秒以上あけて1ページずつ読む。断られたら（403 / 429 / 503）そこでやめる
 * - window.__up に進み具合と結果を入れる（done / error / summary / chunks）
 */
;(() => {
  const DATA = 'https://miinnnmie.github.io/tdr-goods-list/data/'
  const T = window.__tdr
  const S = (window.__up = { phase: '準備', done: false, error: '', summary: null, sha: '', chunks: [] })
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim()
  const stop = (m) => {
    throw new Error(m)
  }
  const load = async (name) => {
    const r = await fetch(`${DATA}${name}.json?t=${Date.now()}`)
    if (!r.ok) stop(`公開中の ${name}.json を読めない（${r.status}）`)
    return r.json()
  }

  /** 商品ページを1つ読む。なくなっていれば null */
  const page = async (path) => {
    await sleep(1200)
    const r = await fetch(path, { credentials: 'same-origin' })
    if (r.status === 404 || r.status === 410) return null
    if (!r.ok) stop(`${path} を読めない（${r.status}）`)
    return new DOMParser().parseFromString(await r.text(), 'text/html')
  }
  /** 商品ページの販売店舗 → [店の名前, 「TDL/エリア名」] */
  const shopsOn = (doc) =>
    [...doc.querySelectorAll('.linkList7 li')]
      .map((li) => [clean(li.querySelector('h3')?.textContent), clean(li.querySelector('p')?.textContent)])
      .filter(([name, p]) => name && p.includes('/'))
      .map(([name, p]) => [name, p.replace(/^東京ディズニーランド\//, 'TDL/').replace(/^東京ディズニーシー\//, 'TDS/')])

  /** 商品ページのキーワード（キャラ・種類・パーク・お店の名前）。キャラだけにするのは apply.ts */
  const tagsOn = (doc) => (doc.querySelector('meta[name="keywords"]')?.content ?? '').split(',').map(clean).filter(Boolean)

  const FIELDS = {
    goods: ['name', 'price', 'imageUrl', 'releaseDate', 'park', 'series', 'isNew'],
    food: ['name', 'option', 'price', 'imageUrl', 'releaseDate', 'endDate', 'shops', 'park', 'series'],
  }

  /** ランドとシーのレストラン一覧のページ（営業時間とメニュー集めの両方で使うので、1回だけ読む） */
  let lists
  const restaurantLists = () =>
    (lists ??= (async () => {
      const out = []
      for (const park of ['TDL', 'TDS']) out.push([park, await page(`/${park.toLowerCase()}/restaurant/list/`)])
      return out
    })())
  /** 見出しには「NEW」の札が入ることがあるので、最初の文字だけを使う */
  const restaurantName = (li) => clean(li.querySelector('h3')?.firstChild?.textContent)

  /** ライスやパンなど、料理に足すだけのもの（値段が「プラス ¥…」のものや、ソース・トッピングだけのもの） */
  const SIDE = /^(ライス|パン|ナン|パオ|メンマ|白髪ねぎ|半熟玉子|パルメザンチーズ|チーズ（\d+g）|だしセット|.*トッピング.*|.*ソース)$/
  /**
   * 特集ページには載らず、レストランごとのメニューにだけあるフードを足す（ハングリーベアのカレーなど）。
   * 特集ページで見つかったものは、特集ページの情報のまま触らない
   */
  const addRestaurantMenus = async (store) => {
    const mine = new Set()
    for (const [park, doc] of await restaurantLists()) {
      for (const li of doc?.querySelectorAll('li[data-tags]') ?? []) {
        const name = restaurantName(li)
        const url = li.querySelector('a')?.getAttribute('href') ?? ''
        if (!name || !/\/restaurant\/detail\/\d+\/?$/.test(url)) continue
        const menu = await page(url.replace('/detail/', '/food/'))
        for (const a of menu?.querySelectorAll('a[href^="/food/"]') ?? []) {
          const head = clean(a.querySelector('h3')?.textContent)
          const priceText = clean(a.querySelector('.text')?.textContent)
          if (!head || SIDE.test(head) || (/^プラス/.test(priceText) && !/スーベニア/.test(head))) continue
          // 「[販売期間] 2026年4月8日 ～ 2027年4月11日」
          const term = clean(a.querySelector('.definitionList')?.textContent)
          const paused = /販売休止/.test(term)
          const d = [...(paused ? '' : term).matchAll(/(\d{4})年(\d{1,2})月(\d{1,2})日/g)].map((m) => `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`)
          for (const g of window.__tdrFood(a.parentElement, { park, title: '' })) {
            // 写真のないものは、アプリのデータの確認で止まるので入れない
            const had = store.all[g.id]
            if (had) {
              // ほかのお店でも売っているもの
              if (!mine.has(g.id)) continue
              if (!had.shops.includes(name)) had.shops.push(name)
              if (had.park !== park) had.park = '共通'
              if (!paused) had.endDate = had.endDate && d[1] ? (d[1] > had.endDate ? d[1] : had.endDate) : ''
              continue
            }
            if (!g.imageUrl) continue
            store.all[g.id] = { ...g, shops: [name], series: '', releaseDate: d[0] ?? '', endDate: d[1] ?? '', paused, menu: true }
            store.order.push(g.id)
            mine.add(g.id)
          }
        }
      }
    }
    return mine.size
  }

  /**
   * レストラン一覧とスタンバイパスのページ → 日付ごとの営業時間など（src/hours.ts の HoursFile と同じ形）。
   * 一覧には、来月末までの日付ごとの時間が最初から入っているので、読むのは3ページだけ
   */
  const readHours = async () => {
    const H = { updatedAt: new Date().toISOString(), dates: [], times: [''], shops: {}, standbyOthers: [] }
    for (const [park, doc] of await restaurantLists()) {
      const list = [...(doc?.querySelectorAll('li[data-tags]') ?? [])]
      if (!list.length) stop(`${park} のレストラン一覧を読めない（公式サイトの作りが変わった可能性）`)
      for (const li of list) {
        const name = restaurantName(li)
        const days = new Map()
        for (const d of li.querySelectorAll('[class*="date-"]')) {
          const m = d.className.match(/date-(\d{4})(\d\d)(\d\d)/)
          if (!m) continue
          const t = [...d.textContent.matchAll(/(\d{1,2}:\d\d)\s*[-–～〜]\s*(\d{1,2}:\d\d)/g)].map((x) => `${x[1]}–${x[2]}`)
          days.set(`${m[1]}-${m[2]}-${m[3]}`, t.join(' / '))
        }
        if (!H.dates.length) H.dates = [...days.keys()].sort()
        const tags = [...li.querySelectorAll('.tagArea > *, [class*="iconTag"]')].map((x) => clean(x.textContent)).join(' ')
        const notes = [...li.querySelectorAll('p.text:not([class*="PopCorn"])')].map((x) => clean(x.textContent))
        const s = { park, url: li.querySelector('a')?.getAttribute('href') ?? '' }
        s.hours = H.dates.map((d) => {
          // 一覧に載っていない日は -1（お休みの 0 と分ける）
          if (!days.has(d)) return -1
          const t = days.get(d)
          if (!H.times.includes(t)) H.times.push(t)
          return H.times.indexOf(t)
        })
        if (/モバイルオーダー/.test(tags)) s.mobile = notes.some((t) => /モバイルオーダーでのみ/.test(t)) ? 'only' : 'yes'
        if (/プライオリティ・シーティング/.test(tags)) s.priority = true
        if (/予約が必須/.test(tags)) s.reserve = true
        H.shops[name] = s
      }
    }
    const doc = await page('/tdr/guide/app_service/standbypass.html')
    const cards = [...(doc?.querySelectorAll('li') ?? [])].filter((li) => li.querySelector('a[href*="/detail/"]') && /対象期間/.test(li.textContent))
    H.standbyRead = !!doc && cards.length > 0
    for (const li of cards) {
      if (!/\/restaurant\//.test(li.querySelector('a').getAttribute('href'))) continue
      const name = clean(li.querySelector('.heading3')?.textContent)
      // 「対象期間：2026年11月10日（火）から当面の間」→ [始まり, 終わり（決まっていなければ空）]
      const spans = clean(li.textContent)
        .split('対象期間：')
        .slice(1)
        .map((t) => {
          const d = [...t.matchAll(/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日/g)]
          let y = ''
          return d.slice(0, 2).map((m) => `${(y = m[1] ?? y)}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`)
        })
        .filter((d) => d.length)
        .map(([a, b]) => [a, b ?? ''])
      if (H.shops[name]) H.shops[name].standby = spans
      else H.standbyOthers.push(name)
    }
    return H
  }

  /**
   * スーベニア（カップ・ランチケースなど）を付けられるフードを、写真つきで集める（src/souvenir.ts の SouvenirFile と同じ形）。
   * スーベニアの商品ページの「対象メニュー：」をお店ごとに読み、そのお店のメニューページから同じ名前のものを探す
   */
  const readSouvenirs = async (foods) => {
    const V = { updatedAt: new Date().toISOString(), items: {}, foods: {} }
    const menus = new Map()
    const days = (t) => [...t.matchAll(/(\d{4})年(\d{1,2})月(\d{1,2})日/g)].map((m) => `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`)
    /** お店のメニュー全部 */
    const menuOf = async (url) => {
      if (!menus.has(url)) {
        const doc = await page(url)
        const list = [...(doc?.querySelectorAll('li') ?? [])].flatMap((li) => {
          const id = li.querySelector('a')?.getAttribute('href')?.match(/^\/food\/(\d+)\//)?.[1]
          const img = li.querySelector('img')?.getAttribute('src')
          if (!id || !img) return []
          const [from = '', to = ''] = days(clean(li.querySelector('.definitionList')?.textContent))
          return [{ id, name: clean(li.querySelector('h3')?.textContent), image: img.replace(/\?.*$/, ''), from, to }]
        })
        menus.set(url, list)
      }
      return menus.get(url)
    }
    // （）の中や記号の違いは無視して比べる
    const key = (s) => s.replace(/\[[^\]]*\]|（[^）]*）/g, '').replace(/[･]/g, '・').replace(/\s+/g, '')
    /** 対象メニューの名前 → お店のメニュー。ぴったり → 「〜セット」の中身 → 続きのある名前 → 前に言葉の付く名前 の順に探す */
    const find = (target, list, from, to) => {
      // 低アレルゲンのメニューは、名前の似た別の料理（ナッツ入りなど）と取り違えると危ないので、写真を付けない
      if (/アレルゲン/.test(target)) return []
      const t = key(target)
      const base = /スペシャル|おすすめ/.test(t) ? t : t.replace(/セット$/, '')
      const inTime = list.filter((m) => (!m.from || !to || m.from <= to) && (!m.to || !from || m.to >= from))
      const rules = [(n) => n === t, (n) => n === t.replace(/セット$/, ''), (n) => n.startsWith(base), (n) => /^[ァ-ヶー]+$/.test(base) && n.endsWith(base)]
      for (const r of rules) {
        const hit = inTime.filter((m) => r(key(m.name)))
        if (hit.length) return hit
      }
      return []
    }
    for (const id of [...new Set(foods.map((g) => g.id.split('_')[1]))]) {
      const doc = await page(`/food/${id}/`)
      if (!doc) continue
      const rows = []
      for (const li of doc.querySelectorAll('.linkList7 li')) {
        const text = clean(li.querySelector('.definitionList')?.textContent)
        const url = li.querySelector('a')?.getAttribute('href') ?? ''
        const [from = '', to = ''] = days(text.split('対象メニュー')[0])
        const row = { shop: clean(li.querySelector('h3')?.textContent), from, to, menus: [] }
        const targets = (text.split('対象メニュー：')[1] ?? '').split('※')[0].split(/、(?![^（]*）)/).map(clean).filter(Boolean)
        for (const name of targets) {
          const hit = find(name, await menuOf(url.replace('/detail/', '/food/')), from, to)
          for (const { id: f, ...m } of hit) V.foods[f] = m
          row.menus.push({ name, foods: [...new Set(hit.map((m) => m.id))] })
        }
        rows.push(row)
      }
      // 「単品で購入することはできません」と書かれているか
      V.items[`food_${id}`] = { addOn: /単品で購入することはできません/.test(doc.body.textContent), shops: rows }
    }
    // そのお店のメニューにまだ載っていないものは、ほかのお店の同じ名前のものを使う（お店で中身が違う「スペシャル〜」などは除く）
    const every = [...menus.values()].flat()
    for (const m of Object.values(V.items).flatMap((x) => x.shops.flatMap((r) => r.menus))) {
      if (m.foods.length || /アレルゲン|スペシャル|おすすめ|セット$/.test(m.name)) continue
      const hit = every.filter((x) => x.name === m.name)
      for (const { id, ...x } of hit) V.foods[id] = x
      m.foods = [...new Set(hit.map((x) => x.id))]
    }
    return V
  }

  /** 対象メニューのあるスーベニア。「〜付き」は最初からセットになっているので読まない */
  const isSouvenir = (g) => !g.removedAt && /スーベニア/.test(g.name) && !/付き/.test(g.name)

  const run = async () => {
    // 営業時間（hours）やスーベニア（souvenirs）だけを集めたいとき：先に window.__tdrOnly = 'hours' などとしてから動かす
    if (window.__tdrOnly === 'hours') {
      S.phase = '営業時間'
      const hours = await readHours()
      S.summary = { days: hours.dates.length, shops: Object.keys(hours.shops).length }
      return pack({ v: 1, at: hours.updatedAt, hours })
    }
    if (window.__tdrOnly === 'souvenirs') {
      S.phase = 'スーベニアの対象フード'
      const souvenirs = await readSouvenirs((await load('food')).items.filter(isSouvenir))
      S.summary = { souvenirs: Object.keys(souvenirs.items).length, foods: Object.keys(souvenirs.foods).length }
      return pack({ v: 1, at: souvenirs.updatedAt, souvenirs })
    }
    const live = { goods: (await load('goods')).items, food: (await load('food')).items }
    const areas = await load('areas')
    const out = { v: 1, at: new Date().toISOString(), seen: {}, add: {}, change: {}, removed: {}, goodsShops: {}, goodsTags: {}, shops: {} }
    const addShops = (list) => {
      for (const [name, place] of list) {
        const a = (out.shops[name] ??= [...(areas.shops[name] ?? [])])
        if (!a.includes(place)) a.push(place)
      }
    }

    for (const kind of ['goods', 'food']) {
      S.phase = `${kind} の一覧`
      const store = T.newStore()
      const queue = await T.listQueue(kind)
      if (!queue.length) stop(`${kind} の特集ページが見つからない（公式サイトの作りが変わった可能性）`)
      await T.crawl(queue, store, kind)
      if (kind === 'goods') {
        S.phase = 'goods の種類別の一覧'
        const before = store.order.length
        // 断られていたら、続きは読まずにすぐ下でやめる
        if (!T.fails.some(([, e]) => /^(403|429|503)$/.test(e))) await T.goodsLists(store)
        out.seen.goodsFromLists = store.order.length - before
      }
      // リンク切れ（404）だけのページは飛ばしてよい。それ以外の失敗が1つでもあれば、欠けたデータになるのでやめる
      const bad = T.fails.filter(([, e]) => e !== '404')
      if (bad.length) stop(`読めないページ：${bad.map((b) => b.join(' ')).join(' / ')}`)

      if (kind === 'food') {
        S.phase = 'レストランごとのメニュー'
        out.seen.foodFromMenus = await addRestaurantMenus(store)
      }
      const now = new Map(T.listOf(store).map((g) => [g.id, { ...g, imageUrl: g.imageUrl.replace(/\?.*$/, '') }]))
      const old = new Map(live[kind].map((g) => [g.id, g]))
      const alive = live[kind].filter((g) => !g.removedAt)
      if (now.size < alive.length * 0.7) stop(`${kind} が ${alive.length}件から ${now.size}件に急に減った`)

      const pick = (g) => Object.fromEntries(['id', ...FIELDS[kind]].map((k) => [k, g[k] ?? (k === 'shops' ? [] : k === 'isNew' ? false : '')]))
      out.seen[kind] = now.size
      out.add[kind] = [...now.values()].filter((g) => !old.has(g.id)).map(pick)
      out.change[kind] = []
      for (const g of now.values()) {
        const o = old.get(g.id)
        if (!o) continue
        const a = pick(g)
        const b = pick(o)
        // 種類別の一覧やレストランのメニューには、特集の名前や（発売後の）発売日が載っていない。前に分かっていれば残す
        for (const k of ['series', 'releaseDate']) if (!a[k]) a[k] = b[k]
        if (g.paused) a.endDate = b.endDate
        if (g.menu) {
          // メニューに載っているのは、お店ごとの販売期間と単品の値段だけ。前に分かっている発売日と、セットなどの値段は残す
          if (b.releaseDate) a.releaseDate = b.releaseDate
          if (old.has(`${g.id}_2`) && !now.has(`${g.id}_2`)) for (const k of ['option', 'price']) a[k] = b[k]
        }
        const d = FIELDS[kind].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
        if (d.length || o.removedAt) out.change[kind].push({ id: g.id, ...Object.fromEntries(d.map((k) => [k, a[k]])) })
      }

      // 一覧から消えた商品は、商品ページがなくなっているときだけ「掲載終了」にする
      S.phase = `${kind} の掲載終了の確認`
      const gone = alive.filter((g) => !now.has(g.id))
      out.removed[kind] = []
      const known = {}
      for (const g of gone) {
        const path = new URL(g.officialUrl).pathname
        known[path] ??= (await page(path)) ? 'alive' : 'gone'
        if (known[path] === 'gone') out.removed[kind].push(g.id)
      }
      out.seen[`${kind}Unlisted`] = gone.length
    }

    S.phase = '売っているお店'
    for (const g of out.add.goods) {
      const d = await page(`/goods/${g.id}/`)
      if (d) out.goodsTags[g.id] = tagsOn(d)
      const list = d ? shopsOn(d) : []
      if (!list.length) continue
      out.goodsShops[g.id] = list.map(([n]) => n)
      addShops(list.filter(([n]) => !areas.shops[n]))
    }
    const foods = [...out.add.food, ...out.change.food.filter((g) => g.shops)]
    for (const g of foods) {
      if (g.shops.every((s) => areas.shops[s] || out.shops[s])) continue
      const d = await page(`/food/${g.id.split('_')[1]}/`)
      if (d) addShops(shopsOn(d).filter(([n]) => !areas.shops[n]))
    }

    // 営業時間は商品とは別のデータ。読めなくても、商品の更新は続ける
    S.phase = '営業時間'
    try {
      out.hours = await readHours()
    } catch (e) {
      S.hoursError = String(e?.message || e)
    }

    S.phase = 'スーベニアの対象フード'
    try {
      const gone = new Set(out.removed.food)
      out.souvenirs = await readSouvenirs([...live.food.filter((g) => !gone.has(g.id)), ...out.add.food].filter(isSouvenir))
    } catch (e) {
      S.souvenirsError = String(e?.message || e)
    }

    S.phase = 'まとめ'
    const count = (o) => [o.goods.length, o.food.length]
    S.summary = { seen: out.seen, 'add[goods,food]': count(out.add), 'change[goods,food]': count(out.change), 'removed[goods,food]': count(out.removed), newShops: Object.keys(out.shops).length, hours: out.hours ? Object.keys(out.hours.shops).length : `読めない：${S.hoursError}`, souvenirs: out.souvenirs ? Object.keys(out.souvenirs.items).length : `読めない：${S.souvenirsError}` }
    await pack(out)
  }

  const pack = async (out) => {
    // 大きいので圧縮し、アプリ側で照合できるように SHA-256 も付ける
    const txt = JSON.stringify(out)
    const buf = new Uint8Array(await new Response(new Blob([txt]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
    let bin = ''
    for (const c of buf) bin += String.fromCharCode(c)
    const b64 = btoa(bin)
    S.sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)))].map((x) => x.toString(16).padStart(2, '0')).join('')
    const n = Math.ceil(b64.length / 15000)
    S.chunks = Array.from({ length: n }, (_, i) => `TDRUP:${S.sha.slice(0, 12)}:${i + 1}/${n}:${b64.slice(i * 15000, (i + 1) * 15000)}:END`)
  }

  run()
    .catch((e) => {
      S.error = String(e?.message || e)
    })
    .finally(() => {
      S.done = true
    })
})()
