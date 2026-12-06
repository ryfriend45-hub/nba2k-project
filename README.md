# CourtSide (working name)

A private newspaper for an NBA 2K27 MyNBA franchise, built the way PressBox was for
College Football 27. Start with `HANDOFF.md`; the data findings are in `docs/DATA-SPIKE.md`.

Data comes from **Sigil 2K27** (Daex's free tool, used with his permission): once a
week, with the league loaded and EAC off, export into one folder:

- **Box Scores → Export box scores…** (`2026-27_games.csv`, `2026-27_lines.csv`)
- **Player → Export players…**, "every team and the free agents", JSON

```
npm install
npm test
node src/cli.js sync --exports <export folder> --data <data folder>   # read the exports into the archive
node src/cli.js standings --data <data folder>
node src/cli.js game <game id> --data <data folder>
node src/cli.js next <team, e.g. PHI> --data <data folder>                # next games on the real schedule
npm run spike -- <games.csv> <lines.csv> [game id]                      # box score + standings straight from a file
```

The app only reads the export folder. Personal files (saves, exports, screenshots)
are never committed. `COURTSIDE_TEST_EXPORTS=<folder>` runs the tests against real exports.
