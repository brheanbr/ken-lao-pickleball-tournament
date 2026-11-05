import { describe, it, expect } from 'vitest';
import {
  cancelMatches,
  courtLabel,
  isTakingPart,
  tournamentReducer,
  waitlistOf,
  initialState,
  newEventState,
  teamUpPlayerIds,
  unrankedIds,
  validCourtName,
} from './tournamentReducer';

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
        courtName: 'Court 1',
        teams: [
          ['P1', 'P2'],
          ['P3', 'P4'],
        ],
        playerIds: ['1', '2', '3', '4'],
        teamUp: [false, false],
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

  it('brings a removed player back with the same record when they are added again', () => {
    let state = finishMatch(startMatch(addPlayers(initialState, 5)));
    state = tournamentReducer(state, { type: 'REMOVE_PLAYER', playerId: '4' });
    state = tournamentReducer(state, {
      type: 'ADD_PLAYER',
      player: { id: 'new', name: 'p4', skill: 'Advanced' },
    });
    expect(state.players.new).toBeUndefined();
    expect(Object.keys(state.players)).toHaveLength(5);
    expect(state.players['4']).toMatchObject({ removed: false, losses: 1, pointsFor: 7, skill: 'Advanced' });
    expect(state.queue).toContain('4');
  });

  it('matches a returning player by their list link before their name', () => {
    let state = tournamentReducer(initialState, {
      type: 'ADD_PLAYER',
      player: { id: '1', name: 'Ana', skill: 'Beginner', memberId: 'm1' },
    });
    state = tournamentReducer(state, { type: 'REMOVE_PLAYER', playerId: '1' });
    // A different person who happens to share the name is someone new.
    const other = tournamentReducer(state, {
      type: 'ADD_PLAYER',
      player: { id: '2', name: 'Ana', skill: 'Beginner', memberId: 'm2' },
    });
    expect(other.players['1'].removed).toBe(true);
    expect(other.players['2']).toBeTruthy();
    // Renamed on the list since, but the same person.
    const back = tournamentReducer(state, {
      type: 'ADD_PLAYER',
      player: { id: '3', name: 'Ana R', skill: 'Beginner', memberId: 'm1' },
    });
    expect(back.players['1']).toMatchObject({ removed: false, name: 'Ana R' });
    expect(back.players['3']).toBeUndefined();
  });

  it('brings a returning player in level with those waiting, without catch-up games', () => {
    // 1-4 play a match while 5 is removed; 5 then comes back.
    let state = addPlayers(initialState, 5);
    state = tournamentReducer(state, { type: 'REMOVE_PLAYER', playerId: '5' });
    state = finishMatch(startMatch(state));
    state = tournamentReducer(state, { type: 'ADD_PLAYER', player: { id: 'x', name: 'P5', skill: 'Beginner' } });
    expect(state.players['5'].gamesOffset).toBe(1);
  });

  it('with auto-start on, starts the next match on the court as soon as a result is recorded', () => {
    let state = addPlayers(initialState, 8);
    state = tournamentReducer(state, { type: 'SET_AUTO_START', on: true });
    // Turning it on doesn't start matchups already waiting.
    expect(state.courts.every((c) => c.status === 'pending')).toBe(true);

    state = finishMatch(startMatch(state));
    expect(state.courts[0]).toMatchObject({ status: 'playing', startedAt: FINISHED_AT, autoStarted: true });
    expect(state.courts[1].status).toBe('pending');

    state = tournamentReducer(state, { type: 'SET_AUTO_START', on: false });
    state = finishMatch(state);
    expect(state.courts[0].status).toBe('pending');
  });

  it('corrects a recorded result, moving the win and the points', () => {
    // P1 & P2 beat P3 & P4 11-7, but it was really 9-11.
    let state = finishMatch(startMatch(addPlayers(initialState, 5)));
    state = tournamentReducer(state, { type: 'EDIT_RESULT', matchId: 1, scores: [9, 11], editedAt: FINISHED_AT });
    expect(state.players['1']).toMatchObject({ wins: 0, losses: 1, pointsFor: 9, pointsAgainst: 11 });
    expect(state.players['3']).toMatchObject({ wins: 1, losses: 0, pointsFor: 11, pointsAgainst: 9 });
    expect(state.matchHistory[0]).toMatchObject({ scores: [9, 11], originalScores: [11, 7], editedAt: FINISHED_AT });

    // A second correction keeps the first recorded scores.
    state = tournamentReducer(state, { type: 'EDIT_RESULT', matchId: 1, scores: [11, 5] });
    expect(state.players['1']).toMatchObject({ wins: 1, losses: 0, pointsFor: 11, pointsAgainst: 5 });
    expect(state.matchHistory[0].originalScores).toEqual([11, 7]);
  });

  it('ignores corrections that are tied, unchanged or for unknown matches', () => {
    const state = finishMatch(startMatch(addPlayers(initialState, 4)));
    for (const action of [
      { matchId: 1, scores: [8, 8] },
      { matchId: 1, scores: [11, 7] },
      { matchId: 9, scores: [11, 2] },
    ]) {
      expect(tournamentReducer(state, { type: 'EDIT_RESULT', ...action })).toEqual(state);
    }
  });

  it('stops a match in play without a result, back to Next up with the same players', () => {
    const playing = startMatch(addPlayers(initialState, 5));
    const stopped = tournamentReducer(playing, { type: 'STOP_MATCH', courtId: 1 });
    expect(stopped.courts[0]).toMatchObject({
      playerIds: playing.courts[0].playerIds,
      status: 'pending',
      startedAt: null,
    });
    expect(stopped.players).toEqual(playing.players);
    expect(stopped.matchHistory).toEqual([]);

    // Now the court can be removed: its players go to the front of Up Next,
    // so the open court 2 calls them up next.
    const removed = tournamentReducer(stopped, { type: 'REMOVE_COURT', courtId: 1 });
    expect(removed.courts.map((c) => c.id)).toEqual([2]);
    expect(removed.courts[0].playerIds).toEqual(playing.courts[0].playerIds);

    // Only a match in play can be stopped.
    expect(tournamentReducer(stopped, { type: 'STOP_MATCH', courtId: 1 })).toEqual(stopped);
  });

  it('calls off every match on court when an event ends, without recording anything', () => {
    // Court 1 in play, court 2 called up, one player waiting.
    const state = startMatch(addPlayers(initialState, 9));
    const ended = cancelMatches(state);
    expect(ended.courts.every((c) => c.playerIds === null)).toBe(true);
    expect(ended.queue).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
    expect(ended.players).toEqual(state.players);
    expect(ended.matchHistory).toEqual([]);
    expect(cancelMatches(ended)).toBe(ended);
  });

  describe('court names', () => {
    it('shows numbers as "Court N" and other names as given', () => {
      expect(courtLabel({ id: 3 })).toBe('Court 3');
      expect(courtLabel({ id: 3, name: '7' })).toBe('Court 7');
      expect(courtLabel({ id: 3, name: 'Center Court' })).toBe('Center Court');
    });

    it('adds a court with a name, or the next number without one', () => {
      let state = tournamentReducer(initialState, { type: 'ADD_COURT', name: '  Center   Court ' });
      expect(state.courts[2]).toMatchObject({ id: 3, name: 'Center Court' });
      state = tournamentReducer(state, { type: 'ADD_COURT' });
      expect(courtLabel(state.courts[3])).toBe('Court 4');
    });

    it('refuses empty, too long and duplicate names', () => {
      const state = tournamentReducer(initialState, { type: 'ADD_COURT', name: 'Center Court' });
      for (const name of ['  ', 'x'.repeat(25), 'center court', '1']) {
        expect(tournamentReducer(state, { type: 'ADD_COURT', name })).toBe(state);
      }
      expect(validCourtName(state.courts, '2').error).toMatch(/already a Court 2/);
      // A court keeps its own name when renamed to it.
      expect(validCourtName(state.courts, 'Center Court', 3).name).toBe('Center Court');
    });

    it('renames a court in play without stopping the match, and keeps names through resets', () => {
      let state = startMatch(addPlayers(initialState, 5));
      state = tournamentReducer(state, { type: 'RENAME_COURT', courtId: 1, name: 'Center Court' });
      expect(state.courts[0]).toMatchObject({ name: 'Center Court', status: 'playing' });

      state = finishMatch(state);
      expect(state.matchHistory[0].courtName).toBe('Center Court');
      expect(state.courts[0].name).toBe('Center Court');

      state = cancelMatches(startMatch(state));
      expect(state.courts[0].name).toBe('Center Court');
      // "2" would clash with Court 2.
      const clash = tournamentReducer(state, { type: 'RENAME_COURT', courtId: 1, name: '2' });
      expect(clash.courts[0].name).toBe('Center Court');
    });
  });

  describe('waitlist', () => {
    const waitlisted = (id, registeredAt) => ({
      type: 'ADD_PLAYER',
      player: { id, name: `W${id}`, skill: 'Beginner', waitlisted: true, registeredAt },
    });

    it('keeps waitlisted players off the queue and out of the count, in sign-up order', () => {
      let state = addPlayers(initialState, 5);
      state = tournamentReducer(state, waitlisted('b', '2026-10-31T10:05:00Z'));
      state = tournamentReducer(state, waitlisted('a', '2026-10-31T10:01:00Z'));
      expect(state.queue).not.toContain('a');
      expect(Object.values(state.players).filter(isTakingPart)).toHaveLength(5);
      expect(waitlistOf(state).map((p) => p.id)).toEqual(['a', 'b']);
    });

    it('moves a waiting player to the waitlist (not one on court), ending a Team-up', () => {
      // 1–4 on court; 5 waits.
      let state = addPlayers(initialState, 5);
      expect(tournamentReducer(state, { type: 'MOVE_TO_WAITLIST', playerId: '1' })).toEqual(state);
      state = tournamentReducer(state, { type: 'MOVE_TO_WAITLIST', playerId: '5' });
      expect(state.players['5'].waitlisted).toBe(true);
      expect(state.queue).not.toContain('5');
    });

    it('moves someone in at the end of Up Next, level with those waiting', () => {
      let state = finishMatch(startMatch(addPlayers(initialState, 6)));
      state = tournamentReducer(state, waitlisted('w', 'x'));
      state = tournamentReducer(state, { type: 'PROMOTE_PLAYER', playerId: 'w' });
      expect(state.players.w.waitlisted).toBeUndefined();
      expect(state.queue.at(-1)).toBe('w');
      // No catch-up games: those waiting (3 and 4) have had a turn, so they're
      // counted as having had one too.
      expect(state.players.w.gamesOffset).toBe(1);
    });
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

  describe('Team-up', () => {
    const act = (state, action) => tournamentReducer(state, action);
    const hold = (state, playerId) => act(state, { type: 'HOLD_PLAYER', playerId });
    const teamUp = (state, a, b) => act(state, { type: 'TEAM_UP', playerIds: [a, b] });
    const turns = (state, id) => {
      const p = state.players[id];
      return p.wins + p.losses + p.gamesOffset;
    };

    // 8 players: 1–4 are called up to court 1, 5–8 to court 2. Add 9–10 and
    // hold them so they can team up.
    function withTwoHeld() {
      let state = addPlayers(initialState, 10);
      state = hold(hold(state, '9'), '10');
      return state;
    }

    it('teams up two players on hold and sends them to the end of the queue together', () => {
      let state = withTwoHeld();
      state = teamUp(state, '9', '10');
      expect(state.teams).toEqual([['9', '10']]);
      expect(state.onHold).toEqual([]);
      expect(state.queue.slice(-2)).toEqual(['9', '10']);
      expect(turns(state, '9')).toBe(turns(state, '10'));
    });

    it('only teams up two different players who are both on hold and not teamed', () => {
      const state = withTwoHeld();
      expect(teamUp(state, '9', '9')).toBe(state);
      expect(teamUp(state, '9', '1')).toBe(state); // 1 is on court
      const teamed = teamUp(hold(hold(teamUp(state, '9', '10'), '9'), '9'), '9', '10');
      expect(teamed.teams).toEqual([['9', '10']]);
    });

    it('levels a pair to the same turns even if one has played more', () => {
      // 5 goes on hold with no games; 4 plays a match first, then holds.
      let state = hold(addPlayers(initialState, 6), '5');
      state = finishMatch(startMatch(state));
      state = hold(state, '4');
      expect([turns(state, '4'), turns(state, '5')]).toEqual([1, 0]);

      state = teamUp(state, '4', '5');
      expect(turns(state, '4')).toBe(1);
      expect(turns(state, '5')).toBe(1);
    });

    it('holds and returns partners together', () => {
      let state = teamUp(withTwoHeld(), '9', '10');
      state = hold(state, '10');
      expect(state.onHold).toEqual(['10', '9']);
      expect(state.queue).not.toContain('9');

      state = act(state, { type: 'RETURN_PLAYER', playerId: '9' });
      expect(state.onHold).toEqual([]);
      expect(state.queue.slice(-2)).toEqual(['9', '10']);
    });

    it('cancels a Team-up only while both are on hold', () => {
      let state = teamUp(withTwoHeld(), '9', '10');
      expect(act(state, { type: 'CANCEL_TEAM_UP', playerId: '9' })).toBe(state);

      state = hold(state, '9');
      state = act(state, { type: 'CANCEL_TEAM_UP', playerId: '9' });
      expect(state.teams).toEqual([]);
      expect(state.onHold).toEqual(['9', '10']);
    });

    it('ends the Team-up when a partner is removed; the other stays queued', () => {
      let state = teamUp(withTwoHeld(), '9', '10');
      state = act(state, { type: 'REMOVE_PLAYER', playerId: '9' });
      expect(state.teams).toEqual([]);
      expect(state.players['9'].removed).toBe(true);
      expect(state.queue).toContain('10');
    });

    it('calls partners up together on the same side', () => {
      // Two pairs and four singles; play long enough for everyone to rotate.
      let state = addPlayers(initialState, 8);
      for (const id of ['9', '10', '11', '12']) {
        state = act(state, { type: 'ADD_PLAYER', player: { id, name: `P${id}`, skill: 'Beginner' } });
      }
      for (const id of ['9', '10', '11', '12']) state = hold(state, id);
      state = teamUp(teamUp(state, '9', '10'), '11', '12');

      const sides = [];
      for (let i = 0; i < 12; i++) {
        state = finishMatch(startMatch(startMatch(state, 2), 1), [11, 4], 1);
        for (const court of state.courts.filter((c) => c.playerIds)) {
          const ids = court.playerIds;
          for (const [a, b] of state.teams) {
            if (ids.includes(a)) sides.push(Math.floor(ids.indexOf(a) / 2) === Math.floor(ids.indexOf(b) / 2));
          }
        }
        state = finishMatch(state, [11, 6], 2);
      }
      expect(sides.length).toBeGreaterThan(0);
      expect(sides.every(Boolean)).toBe(true);
    });

    it('rejects a hand-picked matchup that splits a pair', () => {
      let state = teamUp(withTwoHeld(), '9', '10');
      // Court 1 has 1–4 waiting to start; 9 and 10 are in the queue.
      const split = act(state, { type: 'CHANGE_MATCHUP', courtId: 1, playerIds: ['9', '1', '10', '2'] });
      expect(split).toBe(state);
      const alone = act(state, { type: 'CHANGE_MATCHUP', courtId: 1, playerIds: ['9', '1', '2', '3'] });
      expect(alone).toBe(state);
      const together = act(state, { type: 'CHANGE_MATCHUP', courtId: 1, playerIds: ['9', '10', '1', '2'] });
      expect(together.courts[0].playerIds).toEqual(['9', '10', '1', '2']);
    });

    it('works with events saved before Team-ups existed', () => {
      const { teams: _ignored, ...older } = withTwoHeld();
      const state = teamUp(older, '9', '10');
      expect(state.teams).toEqual([['9', '10']]);
    });
  });

  describe('levels and registrations', () => {
    it('changes a player\'s level', () => {
      let state = addPlayers(initialState, 2);
      state = tournamentReducer(state, { type: 'SET_SKILL', playerId: '1', skill: 'Advanced' });
      expect(state.players['1'].skill).toBe('Advanced');
      expect(tournamentReducer(state, { type: 'SET_SKILL', playerId: '1', skill: 'Pro' })).toBe(state);
    });

    it('deletes a registration completely, wherever they are waiting', () => {
      let state = addPlayers(initialState, 6);
      state = tournamentReducer(state, { type: 'HOLD_PLAYER', playerId: '6' });
      for (const id of ['5', '6']) {
        state = tournamentReducer(state, { type: 'UNREGISTER_PLAYER', playerId: id });
      }
      expect(state.players['5']).toBeUndefined();
      expect(state.players['6']).toBeUndefined();
      expect(state.queue).toEqual([]);
      expect(state.onHold).toEqual([]);
    });

    it('deletes a player on court by calling off the match; the court calls up the next four', () => {
      // 1–4 play on court 1; 5 waits.
      let state = startMatch(addPlayers(initialState, 5));
      state = tournamentReducer(state, { type: 'UNREGISTER_PLAYER', playerId: '1' });
      expect(state.players['1']).toBeUndefined();
      expect(state.matchHistory).toEqual([]);
      // The other three go first, so they're called straight back with 5.
      expect(state.courts[0]).toMatchObject({ status: 'pending', startedAt: null });
      expect([...state.courts[0].playerIds].sort()).toEqual(['2', '3', '4', '5']);
      expect(state.queue).toEqual([]);
    });
  });

  describe('starting matches', () => {
    const waiting = { ...initialState, playStarted: false };

    it("doesn't call anyone up to a court until matches start", () => {
      let state = addPlayers(waiting, 8);
      expect(state.courts.every((c) => c.playerIds === null)).toBe(true);
      expect(state.queue).toHaveLength(8);

      state = tournamentReducer(state, { type: 'START_PLAY' });
      expect(state.playStarted).toBe(true);
      expect(state.courts.map((c) => c.playerIds?.length)).toEqual([4, 4]);
    });

    it('fills courts as before for events without the switch', () => {
      expect(addPlayers(initialState, 4).courts[0].playerIds).toHaveLength(4);
    });

    it('goes back to how a new event starts on reset: waiting, with no courts', () => {
      let state = tournamentReducer(addPlayers(waiting, 4), { type: 'START_PLAY' });
      state = tournamentReducer(state, { type: 'RESET_EVENT' });
      expect(state.playStarted).toBe(false);
      expect(state.courts).toEqual([]);
    });

    it('numbers the first court added to a new event as Court 1', () => {
      const state = tournamentReducer(newEventState, { type: 'ADD_COURT' });
      expect(state.courts.map((c) => c.id)).toEqual([1]);
    });
  });
});


describe('Hide Team-ups', () => {
  // Match records keep which sides were Team-up pairs, even after a pair splits.
  const state = {
    ...initialState,
    matchHistory: [
      { playerIds: ['1', '2', '3', '4'], teamUp: [false, true] },
      { playerIds: ['5', '6', '7', '8'], teamUp: [false, false] },
      { playerIds: ['9', '1', '5', '3'] }, // from before Team-ups existed
    ],
  };

  it('finds everyone who played as a Team-up pair', () => {
    expect([...teamUpPlayerIds(state)].sort()).toEqual(['3', '4']);
    expect(teamUpPlayerIds(initialState).size).toBe(0);
  });

  it('leaves them out of the rankings only while hidden', () => {
    expect(unrankedIds(state).size).toBe(0);
    const hidden = tournamentReducer(state, { type: 'SET_HIDE_TEAM_UPS', on: true });
    expect(hidden.hideTeamUps).toBe(true);
    expect([...unrankedIds(hidden)].sort()).toEqual(['3', '4']);
    const shown = tournamentReducer(hidden, { type: 'SET_HIDE_TEAM_UPS', on: false });
    expect(unrankedIds(shown).size).toBe(0);
  });
});

describe('new players starting On Hold', () => {
  const add = (state, id, extra = {}) =>
    tournamentReducer(state, { type: 'ADD_PLAYER', hold: true, player: { id, name: `P${id}`, skill: 'Beginner', ...extra } });

  it('puts a player added with hold On Hold, not in the queue', () => {
    const state = add(add(initialState, '1'), '2');
    expect(state.onHold).toEqual(['1', '2']);
    expect(state.queue).toEqual([]);
    expect(state.courts.every((c) => c.playerIds === null)).toBe(true);
  });

  it('keeps someone on the waitlist off both lists', () => {
    const state = add(initialState, '1', { waitlisted: true });
    expect(state.onHold).toEqual([]);
    expect(state.queue).toEqual([]);
  });

  it('puts everyone back in at once, in the order they were held, pairs together', () => {
    let state = initialState;
    for (const id of ['1', '2', '3', '4', '5', '6']) state = add(state, id);
    state = tournamentReducer(state, { type: 'TEAM_UP', playerIds: ['2', '5'] });
    // A Team-up goes straight to the queue; hold the pair again.
    state = tournamentReducer(state, { type: 'HOLD_PLAYER', playerId: '2' });
    const all = tournamentReducer(state, { type: 'RETURN_ALL' });
    expect(all.onHold).toEqual([]);
    const waiting = [...all.courts.flatMap((c) => c.playerIds ?? []), ...all.queue];
    expect(waiting.sort()).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(Object.values(all.players).every((p) => p.gamesOffset === 0)).toBe(true);
  });
});
