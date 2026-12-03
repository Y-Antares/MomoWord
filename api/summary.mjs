import { store } from '../lib/backend.mjs';
import { publicSummary } from '../lib/study.mjs';
export default { async fetch(req) {
  const headers = { 'Access-Control-Allow-Origin':'https://yantares.cn','Cache-Control':'no-store' };
  if (req.method !== 'GET') return new Response(null,{status:405,headers});
  try {
    const history = await store.read('history',{days:[]});
    // Expire both caches when the Beijing study day changes (20:00 UTC).
    const now = new Date();
    const data = publicSummary(history, now);
    const cutoff = new Date(now);
    cutoff.setUTCHours(20,0,0,0);
    if (cutoff <= now) cutoff.setUTCDate(cutoff.getUTCDate()+1);
    const seconds = Math.floor((cutoff-now)/1000);
    return Response.json(data,{headers:{...headers,
      'Cache-Control':'public, max-age='+Math.min(seconds,60),
      'Vercel-CDN-Cache-Control':'public, s-maxage='+Math.min(seconds,60)
    }});
  } catch { return Response.json({error:'Statistics unavailable'},{status:503,headers}); }
} };
