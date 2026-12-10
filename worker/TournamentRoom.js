import { DurableObject } from 'cloudflare:workers';
import { initialState } from '../src/state/tournamentReducer.js';
import {
  activePlayers,
  eventsForSession,
  migrateLegacy,
  RANKING_VERSION,
  summarize,
  visibleEvents,
  waitlistCount,
} from './events.js';
import { syncPlayerTypes } from './members.js';
import { rankingOf } from '../src/utils/leaderboard.js';
import {
  eventsFor,
  handleMessage,
  NO_FAILURES,
  parseWeights,
  targetEventId,
  viewerSession,
  wantsAllStates,
} from './protocol.js';

const VIEWER = { isOrganizer: false, isOwner: false, subEventId: null, eventId: null };

// Full admins, signed in with the organizer or owner passcode, not a
// sub-organizer's.
const isFullAdmin = (session) => session.isOrganizer && !session.subEventId;

/**
 * Holds every event: the list of events with their details and status, and
 * each event's game state. Every browser keeps a WebSocket open; it gets the
 * list of events it may see, and the game state of the one event it is
 * watching. Admin changes are applied here and sent on.
 *
 * Storage: `events` (the list), `event:<id>` (each event's game state,
 * loaded only when needed), `members` (the admins' roster of members and
 * guests, sent to signed-in admins only), `ownerList` (the owner's private
 * list for registering several people at once, sent to the owner only) and
 * `subPasscodes` (each event's sub-organizer passcode, sent to full admins
 * only).
 *
 * Uses the hibernation API, so the object can sleep between messages while
 * sockets stay open: idle viewers cost almost nothing.
 */
export class TournamentRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Kept in memory only. Waking from hibernation resets it, which at worst
    // ends a lockout early.
    this.failures = NO_FAILURES;
    this.states = new Map();
    // The homepage rankings' replies by message, kept until anything they're
    // worked out from changes, so visitors opening the page don't each load
    // every event.
    this.rankingsCache = new Map();
    ctx.blockConcurrencyWhile(async () => {
      this.events = (await ctx.storage.get('events')) ?? (await this.migrate());
      await this.addMissingResults();
      await this.addMissingCounts();
      this.members = (await ctx.storage.get('members')) ?? [];
      this.ownerList = (await ctx.storage.get('ownerList')) ?? [];
      this.subPasscodes = (await ctx.storage.get('subPasscodes')) ?? {};
      // Kept apart from game state so it's never broadcast (see protocol.js).
      this.claims = (await ctx.storage.get('claims')) ?? {};
    });
  }

  // Events from before sign-up and court counts were kept on the list get
  // theirs now.
  async addMissingCounts() {
    const missing = this.events.filter((e) => e.signups === undefined || e.courts === undefined);
    if (!missing.length) return;
    const counts = new Map();
    for (const event of missing) {
      const state = await this.ctx.storage.get(`event:${event.id}`);
      counts.set(event.id, {
        signups: state ? activePlayers(state).length : 0,
        waitlisted: state ? waitlistCount(state) : 0,
        courts: state?.courts?.length ?? 0,
      });
    }
    this.events = this.events.map((e) => (counts.has(e.id) ? { ...e, ...counts.get(e.id) } : e));
    await this.ctx.storage.put('events', this.events);
  }

  // Events that ended before results were saved with them get theirs now.
  async addMissingResults() {
    // Also podiums worked out under an older ranking rule.
    const missing = this.events.filter(
      (e) => e.status === 'ended' && e.results?.ranking !== RANKING_VERSION
    );
    if (!missing.length) return;
    const results = new Map();
    for (const event of missing) {
      results.set(event.id, summarize(await this.ctx.storage.get(`event:${event.id}`), rankingOf(event)));
    }
    this.events = this.events.map((e) =>
      results.has(e.id) ? { ...e, results: results.get(e.id) } : e
    );
    await this.ctx.storage.put('events', this.events);
  }

  // Before events existed there was one event under `state`; it becomes a
  // past event so its results stay viewable.
  async migrate() {
    const legacy = await this.ctx.storage.get('state');
    const events = [];
    if (legacy) {
      const { event, state } = migrateLegacy(legacy, { id: crypto.randomUUID(), now: Date.now() });
      events.push(event);
      await this.ctx.storage.put(`event:${event.id}`, state);
      await this.ctx.storage.delete('state');
    }
    await this.ctx.storage.put('events', events);
    return events;
  }

  async loadState(eventId) {
    if (!this.events.some((e) => e.id === eventId)) return null;
    if (!this.states.has(eventId)) {
      this.states.set(eventId, (await this.ctx.storage.get(`event:${eventId}`)) ?? initialState);
    }
    return this.states.get(eventId);
  }

  // Every event's game state, for the Dashboard: from memory where loaded,
  // the rest from storage in batches (a get takes at most 128 keys).
  async loadAllStates() {
    const states = {};
    const missing = [];
    for (const event of this.events) {
      if (this.states.has(event.id)) states[event.id] = this.states.get(event.id);
      else missing.push(`event:${event.id}`);
    }
    for (let i = 0; i < missing.length; i += 128) {
      const found = await this.ctx.storage.get(missing.slice(i, i + 128));
      for (const [key, state] of found) states[key.slice('event:'.length)] = state;
    }
    return states;
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket upgrade.', { status: 426 });
    }

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    // Everyone starts as a viewer watching nothing; the attachment survives
    // hibernation. The browser then picks an event to watch.
    server.serializeAttachment(VIEWER);
    server.send(JSON.stringify({ type: 'events', events: visibleEvents(this.events, false) }));

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    const text = typeof message === 'string' ? message : new TextDecoder().decode(message);
    const session = ws.deserializeAttachment() ?? VIEWER;
    const eventId = targetEventId(text);
    const rankingsKey = rankingsRequest(text);
    if (rankingsKey && this.rankingsCache.has(rankingsKey)) {
      ws.send(this.rankingsCache.get(rankingsKey));
      return;
    }
    const state = eventId ? await this.loadState(eventId) : null;
    // The Dashboard is for admins (the protocol refuses anyone else); the
    // rankings are for everyone.
    const allStates =
      wantsAllStates(text) && (session.isOrganizer || rankingsKey) ? await this.loadAllStates() : undefined;

    const result = handleMessage({
      message: text,
      session,
      events: this.events,
      members: this.members,
      claims: this.claims,
      ownerList: this.ownerList,
      subPasscodes: this.subPasscodes,
      eventId,
      state,
      pin: this.env.ORGANIZER_PIN,
      ownerPin: this.env.OWNER_PIN,
      now: Date.now(),
      failures: this.failures,
      seed: crypto.getRandomValues(new Uint32Array(1))[0],
      weights: parseWeights(this.env.MATCH_WEIGHTS),
      newId: crypto.randomUUID(),
      newToken: crypto.randomUUID(),
      makeId: () => crypto.randomUUID(),
      allStates,
    });

    this.failures = result.failures;
    ws.serializeAttachment(result.session);
    // Anything the rankings are worked out from changing makes them stale.
    const changed =
      result.events !== this.events ||
      result.members !== this.members ||
      Boolean(result.deletedEventId) ||
      Boolean(result.eventId && result.state && result.state !== state);
    if (changed) this.rankingsCache.clear();
    else if (rankingsKey && result.replies[0]?.type === 'rankings') {
      this.rankingsCache.set(rankingsKey, JSON.stringify(result.replies[0]));
    }
    if (result.events !== this.events) {
      this.events = result.events;
      await this.ctx.storage.put('events', this.events);
    }
    if (result.claims !== this.claims) {
      this.claims = result.claims;
      await this.ctx.storage.put('claims', this.claims);
    }
    if (result.members !== this.members) {
      this.members = result.members;
      await this.ctx.storage.put('members', this.members);
    }
    if (result.ownerList !== this.ownerList) {
      this.ownerList = result.ownerList;
      await this.ctx.storage.put('ownerList', this.ownerList);
    }
    if (result.subPasscodes !== this.subPasscodes) {
      this.subPasscodes = result.subPasscodes;
      await this.ctx.storage.put('subPasscodes', this.subPasscodes);
    }
    if (result.deletedEventId) {
      this.states.delete(result.deletedEventId);
      await this.ctx.storage.delete(`event:${result.deletedEventId}`);
    }
    if (result.eventId && result.state && result.state !== state) {
      this.states.set(result.eventId, result.state);
      await this.ctx.storage.put(`event:${result.eventId}`, result.state);
    }

    for (const reply of result.replies) ws.send(JSON.stringify(reply));
    if (result.signOutSubs) this.signOutSubs(result.signOutSubs);
    if (result.broadcastEvents) this.broadcastEvents();
    if (result.broadcastState) this.broadcastState(result.eventId, result.state);
    if (result.broadcastMembers) {
      this.broadcastMembers();
      await this.syncLiveBadges();
    }
    if (result.broadcastOwnerList) this.broadcastOwnerList();
    if (result.broadcastSubPasscodes) this.broadcastSubPasscodes();
  }

  // A sub-organizer passcode that's changed, removed or whose event is over
  // signs out everyone using it, the sender included.
  signOutSubs({ eventId, reason }) {
    for (const socket of this.ctx.getWebSockets()) {
      const session = socket.deserializeAttachment() ?? VIEWER;
      if (session.subEventId !== eventId) continue;
      const viewer = viewerSession(this.events, session);
      socket.serializeAttachment(viewer);
      send(socket, { type: 'auth', ok: false, reason });
      send(socket, eventsFor(this.events, viewer));
    }
  }

  // Sub-organizer passcodes go to full admins only, never to sub-organizers.
  broadcastSubPasscodes() {
    const message = { type: 'subPasscodes', passcodes: this.subPasscodes };
    for (const socket of this.ctx.getWebSockets()) {
      if (isFullAdmin(socket.deserializeAttachment() ?? VIEWER)) send(socket, message);
    }
  }

  // Moving someone between members and guests updates their badge in the
  // live event too.
  async syncLiveBadges() {
    const live = this.events.find((e) => e.status === 'live');
    const state = live && (await this.loadState(live.id));
    if (!state) return;
    const synced = syncPlayerTypes(state, this.members);
    if (synced === state) return;
    this.rankingsCache.clear();
    this.states.set(live.id, synced);
    await this.ctx.storage.put(`event:${live.id}`, synced);
    this.broadcastState(live.id, synced);
  }

  // The roster has names and genders, so only signed-in admins (sub-organizers
  // too, to add players) get it.
  broadcastMembers() {
    const message = { type: 'members', members: this.members };
    for (const socket of this.ctx.getWebSockets()) {
      if ((socket.deserializeAttachment() ?? VIEWER).isOrganizer) send(socket, message);
    }
  }

  // The owner's list is private: only connections signed in as the owner get it.
  broadcastOwnerList() {
    const message = { type: 'ownerList', memberIds: this.ownerList };
    for (const socket of this.ctx.getWebSockets()) {
      if ((socket.deserializeAttachment() ?? VIEWER).isOwner) send(socket, message);
    }
  }

  webSocketClose(ws, code) {
    try {
      ws.close(code, 'Closing');
    } catch {
      // Already closed.
    }
  }

  // Each connection gets the events its role may see. Viewers watching an
  // event that's no longer visible to them (it can't happen today, but a
  // draft must never leak) are moved off it.
  broadcastEvents() {
    for (const socket of this.ctx.getWebSockets()) {
      const session = socket.deserializeAttachment() ?? VIEWER;
      const events = eventsForSession(this.events, session);
      if (session.eventId && !events.some((e) => e.id === session.eventId)) {
        socket.serializeAttachment({ ...session, eventId: null });
      }
      send(socket, { type: 'events', events });
    }
  }

  broadcastState(eventId, state) {
    const message = { type: 'state', eventId, state };
    for (const socket of this.ctx.getWebSockets()) {
      if ((socket.deserializeAttachment() ?? VIEWER).eventId === eventId) send(socket, message);
    }
  }
}

/** The cache key for a homepage rankings request (its range), if it is one. */
function rankingsRequest(text) {
  try {
    const msg = JSON.parse(text);
    return msg?.type === 'rankings' ? `rankings:${msg.range}` : null;
  } catch {
    return null;
  }
}

function send(socket, message) {
  try {
    socket.send(JSON.stringify(message));
  } catch {
    // A socket that's going away; it reconnects and catches up then.
  }
}
