import { failure, locked, matches, page, sync } from '../lib/backend.mjs';
export default { async fetch(req) {
  if (req.method !== 'GET') return page('仅支持 GET。',405);
  const header = req.headers.get('authorization') || '';
  if (!header.startsWith('Bearer ') || !matches(header.slice(7),process.env.CRON_SECRET)) return page('需要定时任务密钥。',401);
  try { return await locked(sync) ? page('同步完成。') : page('请先授权。',409); }
  catch (e) { return failure(e); }
} };
