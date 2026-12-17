# Coin Flip League

A single-player Angular baseball race game with all 30 MLB teams across the American and National Leagues and their six divisions. Every team plays every other team once for a 435-game season. Each coin flip advances one team a step; the first to step seven wins. The season runs at 50ms per flip.

After the regular season, click **Start playoffs** to run the current 12-team MLB format: six division winners and six wild cards, seeded by record, with byes for the top two division winners in each league. Ties affecting playoff qualification or seeding are decided by one-game tiebreakers. Every playoff series is best-of-seven and runs at 300ms per flip. Team records, playoff results, and championship titles are saved to the browser's IndexedDB archive.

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
