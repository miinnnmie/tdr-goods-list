/**
 * 新しい版が公開されていたら、自動で読み直す。
 * アプリを開いたとき・ほかの画面から戻ったときに公開中の index.html を取り直し、
 * 読み込むファイル名（中身が変わると名前も変わる）が今の画面と違えば新しい版とみなす。
 */
const TRIED_KEY = 'tdr-goods-update-tried'
const INTERVAL = 60_000

const assetNames = (html: string) => [...new Set(html.match(/assets\/[\w.-]+\.(?:js|css)/g) ?? [])].sort().join(',')

/** 入力中や、公式サイトからの取り込みを待っている間は切り替えない */
const busy = () =>
  !!window.opener ||
  !!document.querySelector('dialog[open]') ||
  !!document.activeElement?.matches('input, textarea, select')

export function startAutoUpdate() {
  const current = assetNames([...document.querySelectorAll('script[src], link[rel="stylesheet"]')].map((e) => e.outerHTML).join(''))
  if (!current) return
  let last = 0

  const check = async () => {
    if (document.visibilityState !== 'visible' || busy() || Date.now() - last < INTERVAL) return
    last = Date.now()
    try {
      // cache: 'reload' はブラウザが覚えている古い index.html も新しいものに置き換える
      const res = await fetch(import.meta.env.BASE_URL, { cache: 'reload' })
      if (!res.ok) return
      const next = assetNames(await res.text())
      if (!next || next === current) return
      if (busy()) {
        last = 0 // 入力が終わって次に戻ってきたときに、もう一度確かめる
        return
      }
      // 同じ版への読み直しは1回だけ（うまく切り替わらないときに繰り返さない）
      if (sessionStorage.getItem(TRIED_KEY) === next) return
      sessionStorage.setItem(TRIED_KEY, next)
      location.reload()
    } catch {
      // 圏外など。次に開いたときに確かめる
      last = 0
    }
  }

  document.addEventListener('visibilitychange', check)
  window.addEventListener('pageshow', check)
  void check()
}
