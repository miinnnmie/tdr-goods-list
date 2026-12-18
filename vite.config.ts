import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// GitHub Actions 上では GITHUB_REPOSITORY（例: yourname/tdr-goods-app）が自動で入る。
// これを使って GitHub Pages 用の base パスと「手動更新」リンク先を自動設定する。
const repoFull = process.env.GITHUB_REPOSITORY ?? ''
const repoName = repoFull.split('/')[1] ?? ''
const isUserSite = /\.github\.io$/i.test(repoName)
const base = repoName && !isUserSite ? `/${repoName}/` : '/'

export default defineConfig({
  base,
  plugins: [react(), tailwindcss()],
  define: {
    __REPO__: JSON.stringify(repoFull),
  },
})
