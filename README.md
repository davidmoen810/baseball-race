# Coin Flip League

A single-player Angular baseball race game. Ten teams across the American and National divisions play a 45-game round robin. Each coin flip advances one team a step; the first to step seven wins. The season runs at 50ms per flip. Afterward, click **Start playoffs** to run any division tiebreakers and a best-of-three World Series at 300ms per flip. Team records and championship titles are saved to the browser's IndexedDB archive.

Click any team in the standings to see its season history, all-time win-loss record, and championships.

## Run locally

```bash
npm install
npm start
```

Open `http://localhost:4200` and click **Start season**. Standings update as games finish.

## Verify

```bash
npm test
npm run build
```
