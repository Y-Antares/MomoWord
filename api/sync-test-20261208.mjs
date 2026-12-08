import sync from './sync.mjs';

export default {
  async fetch(request) {
    if (new Date().toISOString().slice(0, 10) !== '2026-12-08') {
      return new Response(null, { status: 410 });
    }
    return sync.fetch(request);
  }
};
