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

  const FIELDS = {
    goods: ['name', 'price', 'imageUrl', 'releaseDate', 'park', 'series', 'isNew'],
    food: ['name', 'option', 'price', 'imageUrl', 'releaseDate', 'endDate', 'shops', 'park', 'series'],
  }

  const run = async () => {
    const live = { goods: (await load('goods')).items, food: (await load('food')).items }
    const areas = await load('areas')
    const out = { v: 1, at: new Date().toISOString(), seen: {}, add: {}, change: {}, removed: {}, goodsShops: {}, shops: {} }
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
      // リンク切れ（404）だけのページは飛ばしてよい。それ以外の失敗が1つでもあれば、欠けたデータになるのでやめる
      const bad = T.fails.filter(([, e]) => e !== '404')
      if (bad.length) stop(`読めないページ：${bad.map((b) => b.join(' ')).join(' / ')}`)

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

    S.phase = 'まとめ'
    const count = (o) => [o.goods.length, o.food.length]
    S.summary = { seen: out.seen, 'add[goods,food]': count(out.add), 'change[goods,food]': count(out.change), 'removed[goods,food]': count(out.removed), newShops: Object.keys(out.shops).length }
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
