export { TournamentRoom } from './TournamentRoom.js';

// There is one event, so every browser connects to the same room.
const ROOM_NAME = 'main';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (pathname === '/api/live') {
      const room = env.TOURNAMENT.get(env.TOURNAMENT.idFromName(ROOM_NAME));
      return room.fetch(request);
    }
    if (pathname.startsWith('/api/')) {
      return new Response('Not found', { status: 404 });
    }
    return env.ASSETS.fetch(request);
  },
};
