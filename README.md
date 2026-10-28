# Ken Lao's Pickleball Tournament

A React app for running continuous doubles play: players are grouped by skill level,
courts fill automatically, and every result feeds a live leaderboard.

## Getting started

```bash
npm install
npm run dev     # start the dev server
npm test        # run unit tests
npm run build   # production build
```

## How it works

- **Auto queue:** players join the back of the queue with a skill level. Whenever a court
  is open and at least four players are waiting, the court calls up the next matchup as
  **Next up**. Press **Start Match** once those players are on court.
- **Strictly fair rotation:** games played comes first, skill level second. The waiting
  player with the fewest games always plays next (longest wait breaks ties). The other three
  spots go to players with the fewest games, preferring the closest skill level. Games played
  across all players stay within one of each other. Players who join late play until they
  catch up.
- **Balanced mixed games:** when a match mixes levels, the strongest player is paired with
  the weakest so neither team is stacked.
- **Change matchup:** on any called-up or in-play court, pick different players or teams from that court
  and the queue. Anyone bumped goes to the front of the queue so they keep their turn.
- **Results:** enter both team scores and press **Record Result**. Players' wins, losses and
  points are updated, they're cleared from the court and rejoin the back of the queue, and
  the court calls up the next matchup.
- **Match history:** every finished match is listed at the bottom, newest first.
- **Leaderboard:** ranked by wins, then point differential (points scored minus points
  allowed), then name.
- **Saved progress:** the event is saved in the browser, so a refresh doesn't lose it.
  **Reset Event** clears everything.

Players can only be removed while they are waiting in the queue, and removing a player also
removes their stats. Courts can be removed unless a match is in play; a called-up matchup
goes back to the front of the queue.

## Project structure

```
src/
  constants/skillLevels.js       Skill levels and match size
  utils/matchmaking.js           Fair match selection and team balancing (tested)
  utils/results.js               Score validation (tested)
  utils/leaderboard.js           Ranking and stats helpers (tested)
  state/tournamentReducer.js     All state changes, including auto-queueing (tested)
  state/storage.js               Saves and loads the event in localStorage
  components/                    UI components
  App.jsx                        Wires state to components
  App.css                        Theme tokens and styles (dark, with automatic light mode)
```

To change the skill levels, edit `SKILL_LEVELS` in `src/constants/skillLevels.js`
and add a matching `.badge-<level>` style in `src/App.css`.
