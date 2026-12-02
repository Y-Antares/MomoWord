import { store } from '../lib/backend.mjs';
import { publicSummary } from '../lib/study.mjs';
export default { async fetch(req) {
  const headers = { 'Access-Control-Allow-Origin':'https://yantares.cn','Cache-Control':'no-store' };
  if (req.method !== 'GET') return new Response(null,{status:405,headers});
  try {
    const data = publicSummary(await store.read('history',{days:[]}));
    return Response.json(data,{headers:{...headers,'Cache-Control':'public, max-age=60'}});
  } catch { return Response.json({error:'Statistics unavailable'},{status:503,headers}); }
} };
