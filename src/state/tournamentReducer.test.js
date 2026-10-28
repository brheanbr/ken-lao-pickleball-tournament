import { describe, it, expect } from 'vitest';
import { tournamentReducer, initialState } from './tournamentReducer';

function addPlayers(state, count, skill = 'Beginner', startId = 1) {
  for (let i = 0; i < count; i++) {
    const id = String(startId + i);
    state = tournamentReducer(state, {
      type: 'ADD_PLAYER',
      player: { id, name: `P${id}`, skill },
    });
  }
  return state;
}

const STARTED_AT = '2026-10-28T09:47:30.000Z';
const FINISHED_AT = '2026-10-28T10:00:00.000Z';

const startMatch = (state, courtId = 1) =>
  tournamentReducer(state, { type: 'START_MATCH', courtId, startedAt: STARTED_AT });

const finishMatch = (state, scores = [11, 7], courtId = 1) =>
  tournamentReducer(state, {
    type: 'FINISH_MATCH',
    courtId,
    scores,
    finishedAt: FINISHED_AT,
  });

describe('tournamentReducer', () => {
  it('queues players until a match is possible', () => {
    const state = addPlayers(initialState, 3);
    expect(state.queue).toEqual(['1', '2', '3']);
    expect(state.courts[0].playerIds).toBeNull();
  });

  it('calls up the next matchup as soon as four players are waiting', () => {
    const state = addPlayers(initialState, 5);
    expect(state.courts[0]).toEqual({
      id: 1,
      playerIds: ['1', '2', '3', '4'],
      status: 'pending',
      startedAt: null,
      matchedBy: 'games',
    });
    expect(state.queue).toEqual(['5']);
  });

  it('starts a called-up match and records when it started', () => {
    const state = startMatch(addPlayers(initialState, 4));
    expect(state.courts[0].status).toBe('playing');
    expect(state.courts[0].startedAt).toBe(STARTED_AT);
  });

  it('keeps the start time when the matchup changes mid-match', () => {
    let state = startMatch(addPlayers(initialState, 5));
    state = tournamentReducer(state, {
      type: 'CHANGE_MATCHUP',
      courtId: 1,
      playerIds: ['1', '2', '3', '5'],
    });
    expect(state.courts[0].startedAt).toBe(STARTED_AT);
  });

  it('records no duration for a match started before timing existed', () => {
    const started = startMatch(addPlayers(initialState, 4));
    const legacy = {
      ...started,
      courts: started.courts.map((c) => ({ ...c, startedAt: undefined })),
    };
    const state = finishMatch(legacy);
    expect(state.matchHistory[0]).toMatchObject({ startedAt: null, durationMs: null });
  });

  it('cannot record a result before the match starts', () => {
    const before = addPlayers(initialState, 4);
    expect(finishMatch(before)).toBe(before);
  });

  it('fills every open court it can', () => {
    let state = addPlayers(initialState, 4, 'Beginner', 1);
    state = addPlayers(state, 4, 'Advanced', 5);
    expect(state.courts[0].playerIds).toEqual(['1', '2', '3', '4']);
    expect(state.courts[1].playerIds).toEqual(['5', '6', '7', '8']);
  });

  it('records results and requeues players for the next match', () => {
    const state = finishMatch(startMatch(addPlayers(initialState, 5)));

    expect(state.players['1']).toMatchObject({
      wins: 1,
      losses: 0,
      pointsFor: 11,
      pointsAgainst: 7,
    });
    expect(state.players['3']).toMatchObject({
      wins: 0,
      losses: 1,
      pointsFor: 7,
      pointsAgainst: 11,
    });
    expect(state.matchHistory).toEqual([
      {
        id: 1,
        courtId: 1,
        teams: [
          ['P1', 'P2'],
          ['P3', 'P4'],
        ],
        playerIds: ['1', '2', '3', '4'],
        scores: [11, 7],
        startedAt: STARTED_AT,
        finishedAt: FINISHED_AT,
        durationMs: 750_000, // 12:30
      },
    ]);
    // The court clears and calls up the next matchup. Player 5 waited
    // longest with the fewest games, so they lead it.
    expect(state.courts[0]).toEqual({
      id: 1,
      playerIds: ['5', '1', '2', '3'],
      status: 'pending',
      startedAt: null,
      matchedBy: 'games',
    });
    expect(state.queue).toEqual(['4']);
  });

  it('ignores a tied result', () => {
    const before = startMatch(addPlayers(initialState, 4));
    expect(finishMatch(before, [9, 9])).toBe(before);
  });

  it('swaps a waiting player into a match and bumps the replaced player to the front', () => {
    let state = addPlayers(initialState, 6);
    // Court 1: 1-4, queue: 5, 6
    state = tournamentReducer(state, {
      type: 'CHANGE_MATCHUP',
      courtId: 1,
      playerIds: ['1', '6', '3', '4'],
    });
    expect(state.courts[0].playerIds).toEqual(['1', '6', '3', '4']);
    expect(state.queue).toEqual(['2', '5']);
  });

  it('auto-starts a balanced mixed-level match when four players are waiting', () => {
    let state = addPlayers(initialState, 2, 'Beginner', 1);
    state = addPlayers(state, 2, 'Advanced', 3);
    // Each team pairs a Beginner (1, 2) with an Advanced player (3, 4).
    const [teamA, teamB] = [state.courts[0].playerIds.slice(0, 2), state.courts[0].playerIds.slice(2)];
    for (const team of [teamA, teamB]) {
      expect(team.map((id) => state.players[id].skill).sort()).toEqual(['Advanced', 'Beginner']);
    }
    expect(state.queue).toEqual([]);
  });

  it('keeps games played within one of each other across rotations', () => {
    let state = addPlayers(initialState, 6);
    for (let round = 0; round < 6; round++) {
      state = finishMatch(startMatch(state));
      const games = Object.values(state.players).map((p) => p.wins + p.losses);
      expect(Math.max(...games) - Math.min(...games)).toBeLessThanOrEqual(1);
    }
  });

  it('rejects a matchup with duplicate or unavailable players', () => {
    const before = addPlayers(initialState, 5);
    const duplicate = tournamentReducer(before, {
      type: 'CHANGE_MATCHUP',
      courtId: 1,
      playerIds: ['1', '1', '3', '4'],
    });
    const unknown = tournamentReducer(before, {
      type: 'CHANGE_MATCHUP',
      courtId: 1,
      playerIds: ['1', '2', '3', '99'],
    });
    expect(duplicate).toBe(before);
    expect(unknown).toBe(before);
  });

  it('removes a waiting player from the event but keeps their record', () => {
    // After one match, 4 (one loss) is left waiting.
    let state = finishMatch(startMatch(addPlayers(initialState, 5)));
    state = tournamentReducer(state, { type: 'REMOVE_PLAYER', playerId: '4' });
    expect(state.queue).toEqual([]);
    expect(state.players['4']).toMatchObject({ removed: true, losses: 1, pointsFor: 7 });
  });

  it('never calls up a removed player', () => {
    let state = addPlayers(initialState, 3);
    state = tournamentReducer(state, { type: 'REMOVE_PLAYER', playerId: '1' });
    state = addPlayers(state, 3, 'Beginner', 4);
    expect(state.courts[0].playerIds).toEqual(['2', '3', '4', '5']);
  });

  it('does not remove a player who is on court', () => {
    const before = addPlayers(initialState, 4);
    const after = tournamentReducer(before, {
      type: 'REMOVE_PLAYER',
      playerId: '1',
    });
    expect(after).toBe(before);
  });

  it('fills a newly added court from the queue', () => {
    let state = addPlayers(initialState, 12);
    expect(state.queue).toHaveLength(4);
    state = tournamentReducer(state, { type: 'ADD_COURT' });
    expect(state.courts[2].playerIds).toEqual(['9', '10', '11', '12']);
  });

  it('does not remove a court with a match in play', () => {
    const before = startMatch(addPlayers(initialState, 4));
    expect(
      tournamentReducer(before, { type: 'REMOVE_COURT', courtId: 1 })
    ).toBe(before);
  });

  it('returns a called-up matchup to the front of the queue when its court is removed', () => {
    let state = addPlayers(initialState, 5);
    state = tournamentReducer(state, { type: 'REMOVE_COURT', courtId: 2 });
    state = tournamentReducer(state, { type: 'REMOVE_COURT', courtId: 1 });
    expect(state.courts).toEqual([]);
    expect(state.queue).toEqual(['1', '2', '3', '4', '5']);
  });

  it('resets the event', () => {
    const state = tournamentReducer(addPlayers(initialState, 5), {
      type: 'RESET_EVENT',
    });
    expect(state).toEqual(initialState);
  });

  it("marks a hand-picked matchup as the organizer's pick", () => {
    let state = addPlayers(initialState, 5);
    expect(state.courts[0].matchedBy).toBe('games');
    state = tournamentReducer(state, {
      type: 'CHANGE_MATCHUP',
      courtId: 1,
      playerIds: ['1', '2', '3', '5'],
    });
    expect(state.courts[0].matchedBy).toBe('organizer');
  });

  it('uses the matchmaking rule the server rolls for', () => {
    let state = addPlayers(initialState, 3);
    state = tournamentReducer(state, {
      type: 'ADD_PLAYER',
      player: { id: '4', name: 'P4', skill: 'Beginner' },
      match: { seed: 123, weights: [0, 100, 0] },
    });
    expect(state.courts[0].matchedBy).toBe('record');
  });

  describe('latecomers', () => {
    const addLate = (state, id = 'late') =>
      tournamentReducer(state, {
        type: 'ADD_PLAYER',
        player: { id, name: 'Late', skill: 'Beginner' },
      });

    it('counts early arrivals as having taken no turns', () => {
      const state = addPlayers(initialState, 5);
      for (const player of Object.values(state.players)) {
        expect(player.gamesOffset).toBe(0);
      }
    });

    it('starts a latecomer level with the players waiting, not those on court', () => {
      // After one match, 5 (no games) and 1–3 are called up; 4 (one game) waits.
      const state = addLate(finishMatch(startMatch(addPlayers(initialState, 5))));
      expect(state.courts[0].playerIds).toContain('5');
      expect(state.queue).toEqual(['4', 'late']);
      expect(state.players.late.gamesOffset).toBe(1);
    });

    it('uses everyone when nobody is waiting', () => {
      // All four are back on court with one game each; the queue is empty.
      let state = finishMatch(startMatch(addPlayers(initialState, 4)));
      expect(state.queue).toEqual([]);
      state = addLate(state);
      expect(state.players.late.gamesOffset).toBe(1);
    });
  });

  describe('hold', () => {
    const hold = (state, playerId) => tournamentReducer(state, { type: 'HOLD_PLAYER', playerId });
    const comeBack = (state, playerId) => tournamentReducer(state, { type: 'RETURN_PLAYER', playerId });

    it('takes a waiting player out of the queue but keeps their records', () => {
      // After one match, 1–3 and 5 are called up; 4 (one win) waits.
      let state = finishMatch(startMatch(addPlayers(initialState, 5)));
      state = hold(state, '4');
      expect(state.queue).toEqual([]);
      expect(state.onHold).toEqual(['4']);
      expect(state.players['4']).toMatchObject({ losses: 1, pointsFor: 7 });
    });

    it('only holds players who are waiting', () => {
      const state = addPlayers(initialState, 5);
      // 1–4 are called up to a court; 9 doesn't exist.
      expect(hold(state, '1')).toBe(state);
      expect(hold(state, '9')).toBe(state);
    });

    it('never calls up a held player', () => {
      let state = addPlayers(initialState, 3);
      state = hold(state, '1');
      state = addPlayers(state, 3, 'Beginner', 4);
      expect(state.courts[0].playerIds).not.toContain('1');
      expect(state.courts[0].playerIds).toEqual(['2', '3', '4', '5']);
    });

    it('brings a player back at the end of the line with no catch-up games', () => {
      let state = addPlayers(initialState, 6);
      state = hold(state, '5');
      // Two rounds go by while 5 is out.
      for (let round = 0; round < 2; round++) state = finishMatch(startMatch(state));
      state = comeBack(state, '5');

      expect(state.onHold).toEqual([]);
      expect(state.queue.at(-1)).toBe('5');
      const turns = (id) => state.players[id].wins + state.players[id].losses + state.players[id].gamesOffset;
      const waiting = state.queue.filter((id) => id !== '5');
      expect(turns('5')).toBe(Math.min(...waiting.map(turns)));
      // Their real record is untouched.
      expect(state.players['5'].wins + state.players['5'].losses).toBe(0);
    });

    it('only brings back players who are on hold', () => {
      const state = addPlayers(initialState, 5);
      expect(comeBack(state, '5')).toBe(state);
    });

    it('works with events saved before the hold list existed', () => {
      const { onHold: _ignored, ...older } = addPlayers(initialState, 5);
      const state = hold(older, '5');
      expect(state.onHold).toEqual(['5']);
      expect(comeBack(state, '5').queue).toEqual(['5']);
    });
  });
});

