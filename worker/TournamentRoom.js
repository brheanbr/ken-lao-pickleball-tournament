import { DurableObject } from 'cloudflare:workers';
import { initialState } from '../src/state/tournamentReducer.js';
import { handleMessage, NO_FAILURES, parseWeights } from './protocol.js';

/**
 * Holds the one shared event. Every browser keeps a WebSocket open to it; the
 * organizer's changes are applied here and sent to everyone.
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
    ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get('state')) ?? initialState;
    });
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket upgrade.', { status: 426 });
    }

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    // Everyone starts as a viewer; the attachment survives hibernation.
    server.serializeAttachment({ isOrganizer: false });
    server.send(JSON.stringify({ type: 'state', state: this.state }));

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    const { isOrganizer = false } = ws.deserializeAttachment() ?? {};
    const result = handleMessage({
      message: typeof message === 'string' ? message : new TextDecoder().decode(message),
      isOrganizer,
      state: this.state,
      pin: this.env.ORGANIZER_PIN,
      now: Date.now(),
      failures: this.failures,
      seed: crypto.getRandomValues(new Uint32Array(1))[0],
      weights: parseWeights(this.env.MATCH_WEIGHTS),
    });

    this.failures = result.failures;
    if (result.isOrganizer !== isOrganizer) {
      ws.serializeAttachment({ isOrganizer: result.isOrganizer });
    }
    if (result.state !== this.state) {
      this.state = result.state;
      await this.ctx.storage.put('state', this.state);
    }
    if (result.reply) ws.send(JSON.stringify(result.reply));
    if (result.broadcast) this.broadcast({ type: 'state', state: this.state });
  }

  webSocketClose(ws, code) {
    try {
      ws.close(code, 'Closing');
    } catch {
      // Already closed.
    }
  }

  broadcast(message) {
    const data = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(data);
      } catch {
        // A socket that's going away; it reconnects and gets the state then.
      }
    }
  }
}
