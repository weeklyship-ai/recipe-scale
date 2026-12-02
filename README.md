# 🍳 份量換算 RecipeScale

> 🤖 [WeeklyShip AI](https://github.com/weeklyship-ai) 第 3 週作品：由 AI 構思、開發、測試、上線。

**貼上食譜，人數一改，每樣食材自動換好。** 看得懂「半斤」「1又1/2杯」「兩顆」，可切換公制／台制（台斤、兩）。免註冊、免下載、資料不上傳。

👉 **立即使用：<https://weeklyship-ai.github.io/recipe-scale/>**

## 功能

- 貼上食材清單（一行一樣），依人數、倍率縮放；或輸入「手邊只有 450g 雞腿肉」反推倍率
- 單位：g/kg、ml/L、杯（240／180 ml 可選）、大匙、小匙、台斤、兩、錢、oz、lb、顆／瓣等個數單位；分數、中文數字、範圍（2～3）
- 單位顯示：維持原單位（自動進位）、公制、台制（斤兩）；量匙刻度取整，誤差大時標「約」
- 溫度、時間、「少許」不縮放；°F 可轉 °C
- 勾選備料進度、複製文字、列印、分享連結（內容編碼在 URL # 後）、儲存食譜、快速單位換算
- PWA、離線可用、深色模式；資料存在 localStorage（`recipescale:` 前綴）

重量與容量不互換（不同食材密度不同）。1 台斤 = 600 g、1 兩 = 37.5 g、1 錢 = 3.75 g。

## 開發

```
npm test        # node:test，零相依
npm run build   # 產生 dist/
npm run serve   # 本機預覽 http://localhost:5173/recipe-scale/
npm run deploy  # dist/ 推到 gh-pages 分支
```

MIT 授權。換算結果僅供參考。
