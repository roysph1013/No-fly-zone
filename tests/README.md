# Zone X 回歸測試

`corpus.json` 收集了真的貼進 Zone X 的原文（錯誤回報試算表、共享禁航區），加上以前修正時做的各種寫法，每一筆都記著「正確答案」：畫出幾區、什麼形狀、每一點的經緯度、半徑、時間文字，以及有沒有跳出提醒。

`run-corpus.js` 會在模擬瀏覽器（jsdom）裡打開 `index.html`，把每段原文貼進卡片、按「繪製禁航區」，結果要跟答案一模一樣。只要有一筆不同就算失敗，用來確保修好一種寫法時，不會把其他寫法弄壞。

每次推上 GitHub 都會自動跑（`.github/workflows/tests.yml`），結果在 Actions 分頁。

## 本機執行

```
cd tests
npm ci
node run-corpus.js
node ui-checks.js   # 介面流程：預覽版不分享、正式版照常分享、手動補點
```

## 新增一筆

1. 在 `corpus.json` 加一筆：`id`（不重複）、`source`（從哪來，例如「錯誤回報 2026/12/23 07:22」）、`now`（當時的臺北時間，沒寫年份的航警靠它推年份）、`text`（原文照貼）。
2. 先把 `expect` 寫成 `{ "areas": [] }`，跑 `node run-corpus.js --show <id>` 看現在的結果。
3. 對照原文確認每一點、時間都對，再把印出來的內容貼進 `expect`。結果不對就是要修的錯誤，先修好程式再貼。

## 改了解析、有筆結果「應該」要變

跑 `node run-corpus.js --show <id>`，確認新結果是對的，再更新那一筆的 `expect`，並在 commit 說明為什麼改。

## 每天自動補進（GitHub 排程）

`.github/workflows/corpus-sync.yml` 每天臺北時間 08:30 執行 `node sync-shared.js`：從共享禁航區下載最近 30 天的資料，
把沒撤銷、上傳滿 2 天、語料庫還沒有的原文，用現在的網頁重畫一次；形狀、每個點、半徑、起訖時間都跟共享表一樣，
而且沒有任何提醒的，才補進 `corpus.json` 並自動 commit。對不上的不補，列在 Actions 分頁那次執行的摘要裡。
也可以在 Actions 分頁選「語料庫自動補進」按「Run workflow」手動跑。

本機測試可以用檔案代替下載：`ZX_SHARED_JSON=某個檔案.json node sync-shared.js`。
