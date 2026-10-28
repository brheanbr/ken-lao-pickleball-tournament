import { describe, it, expect } from 'vitest';
import { initialState, tournamentReducer } from '../state/tournamentReducer';
import { forecastMatches } from './forecast';

function withQueue(count) {
  // No courts, so everyone waits.
  let state = { ...initialState, courts: [] };
  for (let i = 1; i <= count; i++) {
    state = tournamentReducer(state, {
      type: 'ADD_PLAYER',
      player: { id: String(i), name: `P${i}`, skill: 'Beginner' },
    });
  }
  return state;
}

const ids = (match) => match.map((p) => p.id).sort();

describe('forecastMatches', () => {
  it('forecasts up to two matches from different players', () => {
    const [first, second] = forecastMatches(withQueue(10));
    expect(first).toHaveLength(4);
    expect(second).toHaveLength(4);
    expect(ids(first).some((id) => ids(second).includes(id))).toBe(false);
  });

  it('forecasts nothing with fewer than four waiting, and one match with fewer than eight', () => {
    expect(forecastMatches(withQueue(3))).toEqual([]);
    expect(forecastMatches(withQueue(6))).toHaveLength(1);
  });

  it('picks what a court opening right now would take', () => {
    const state = withQueue(9);
    const [first] = forecastMatches(state);
    const opened = tournamentReducer(state, { type: 'ADD_COURT' });
    expect(opened.courts[0].playerIds.slice().sort()).toEqual(ids(first));
  });

  it('keeps Team-up partners together', () => {
    let state = withQueue(2);
    state = tournamentReducer(state, { type: 'HOLD_PLAYER', playerId: '1' });
    state = tournamentReducer(state, { type: 'HOLD_PLAYER', playerId: '2' });
    state = tournamentReducer(state, { type: 'TEAM_UP', playerIds: ['1', '2'] });
    for (let i = 3; i <= 8; i++) {
      state = tournamentReducer(state, {
        type: 'ADD_PLAYER',
        player: { id: String(i), name: `P${i}`, skill: 'Beginner' },
      });
    }
    for (const match of forecastMatches(state)) {
      const matchIds = match.map((p) => p.id);
      if (matchIds.includes('1')) {
        expect(Math.floor(matchIds.indexOf('1') / 2)).toBe(Math.floor(matchIds.indexOf('2') / 2));
      }
    }
  });

  it('counts on the court that started first finishing first when few are waiting', () => {
    // Two courts and ten players: 1–4 and 5–8 are called up; 9 and 10 wait.
    let state = initialState;
    for (let i = 1; i <= 10; i++) {
      state = tournamentReducer(state, {
        type: 'ADD_PLAYER',
        player: { id: String(i), name: `P${i}`, skill: 'Beginner' },
      });
    }
    state = tournamentReducer(state, { type: 'START_MATCH', courtId: 2, startedAt: '2026-10-28T18:00:00Z' });
    state = tournamentReducer(state, { type: 'START_MATCH', courtId: 1, startedAt: '2026-10-28T18:05:00Z' });

    const [first] = forecastMatches(state);
    // Court 2 started first, so its players (5–8) join 9 and 10.
    expect(ids(first).filter((id) => ['9', '10'].includes(id))).toEqual(['10', '9']);
    expect(ids(first).every((id) => ['5', '6', '7', '8', '9', '10'].includes(id))).toBe(true);
  });
});

