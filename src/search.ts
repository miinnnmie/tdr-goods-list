/** 公式の商品ページには作品名だけが載っていることが多いので、出てくるキャラの名前でも探せるようにする */
const ALSO: Record<string, string> = {
  アナと雪の女王: 'エルサ／オラフ',
  'リトル・マーメイド': 'アリエル',
  塔の上のラプンツェル: 'パスカル',
  'トイ・ストーリー': 'ウッディ／バズ・ライトイヤー／ジェシー／エイリアン／リトルグリーンメン／ロッツォ',
  ズートピア: 'ジュディ／ニック',
  おしゃれキャット: 'マリー',
  ピーターパン: 'ティンカーベル',
  'ナイトメアー・ビフォア・クリスマス': 'ジャック／サリー／ゼロ',
  'モンスターズ・インク': 'マイク／サリー／ブー',
  カーズ: 'マックィーン／メーター',
  'ライオン・キング': 'シンバ',
  美女と野獣: 'ベル',
  眠れる森の美女: 'オーロラ',
  チップとデール: 'チップ＆デール',
  くまのプーさん: 'ピグレット／ティガー／イーヨー',
}
const FRIENDS = 'ダッフィー＆フレンズ'
/** 特集の名前にも使われるキャラ */
const STARS = ['ミッキーマウス', 'ミニーマウス', 'ドナルドダック', 'デイジーダック', 'ダッフィー', 'シェリーメイ']

const cache = new Map<string, string>()
/** 全角・半角、大文字・小文字、ひらがな・カタカナ、「・」や空白の違いを無視して比べられる形にする */
function plain(s: string): string {
  let p = cache.get(s)
  if (p === undefined) {
    p = s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
      .replace(/[\s・&!“”"'’]/g, '')
    cache.set(s, p)
  }
  return p
}

/** 「ミッキー カチューシャ」のように空けて書いた言葉を分ける */
export const searchWords = (q: string) => q.split(/\s+/).map(plain).filter(Boolean)

const hasChar = (char: string, w: string) => plain(char).includes(w) || (ALSO[char]?.split('／').some((n) => plain(n).includes(w)) ?? false)

/**
 * どの言葉も、名前・特集・キャラなどのどれかに入っていれば true。
 * キャラの名前で探したときは、特集の名前（「ミニーのファンダーランド」など）だけに入っている別のキャラの商品は出さない
 */
export function matchWords(words: string[], texts: string[], series: string, chars: string[]): boolean {
  return words.every((w) => {
    if (texts.some((t) => plain(t).includes(w))) return true
    // 「ダッフィー」だけのときは、ステラ・ルーなどほかの子だけの商品は出さない
    const own = chars.length > 1 && !w.includes('フレンズ') ? chars.filter((c) => c !== FRIENDS) : chars
    if (own.some((c) => hasChar(c, w))) return true
    return !(chars.length && STARS.some((c) => plain(c).startsWith(w))) && plain(series).includes(w)
  })
}
