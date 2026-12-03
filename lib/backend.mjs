import { randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { createOAuth } from './oidc.mjs';
import { makeSynchronizer } from './study.mjs';

export const origin = 'https://word.yantares.cn';
export const cookieName = '__Host-maimemo';
const prefix = 'maimemo:';
export async function command(...args) {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error('REDIS_CONFIG');
  try {
    const response = await fetch(url.trim(), { method: 'POST', redirect: 'error',
      headers: { Authorization: 'Bearer ' + token.trim(), 'Content-Type': 'application/json' },
      body: JSON.stringify(args), signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw Object.assign(new Error(), { status: response.status });
    const data = await response.json();
    if (data.error) throw new Error();
    return data.result;
  } catch (error) {
    error.stage = 'REDIS_' + args[0];
    throw error;
  }
}
export const store = {
  async read(key, fallback = null) {
    const raw = await command('GET', prefix + key);
    return raw === null ? fallback : JSON.parse(raw);
  },
  async write(key, value) { await command('SET', prefix + key, JSON.stringify(value)); }
};
export async function locked(job) {
  const id = randomUUID();
  const key = prefix + 'lock';
  if (!await command('SET', key, id, 'NX', 'EX', 120)) throw new Error('Sync in progress');
  try { return await job(); }
  finally { await command('EVAL', "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) end return 0", 1, key, id); }
}
export async function oauth() {
  const { MAIMEMO_CLIENT_ID: clientId, MAIMEMO_CLIENT_SECRET: clientSecret } = process.env;
  if (!clientId?.trim()) throw new Error('MAIMEMO_CLIENT_ID');
  if (!clientSecret?.trim()) throw new Error('MAIMEMO_CLIENT_SECRET');
  let oidc;
  try { oidc = await import('openid-client'); }
  catch { throw new Error('OIDC_MODULE'); }
  return createOAuth(oidc, { clientId: clientId.trim(), clientSecret: clientSecret.trim(), publicOrigin: origin,
    scope: (process.env.MAIMEMO_SCOPE || 'openid profile open.memo.study').trim().split(/\s+/),
    tokenAuth: process.env.MAIMEMO_TOKEN_AUTH || 'client_secret_post' });
}
export const sync = makeSynchronizer(store, async token => (await oauth()).refresh(token));
export function matches(input, secret, minLength = 32) {
  if (!secret || secret.length < minLength || typeof input !== 'string') return false;
  const hash = s => createHash('sha256').update(s).digest();
  return timingSafeEqual(hash(input), hash(secret));
}
export function page(message, status = 200, inner = '') {
  return new Response('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>墨墨学习记录</title><main><h1>墨墨学习记录</h1><p>'+message+'</p>'+inner+'</main></html>', {
    status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'" }
  });
}
export function failure(e) {
  if (e.message === 'Reauthorization required') return page('请回到管理页重新授权。', 401);
  if (e.message === 'Sync in progress') return page('正在同步，请稍后重试。', 409);
  const hints = {
    MAIMEMO_CLIENT_ID: '当前部署缺少 MAIMEMO_CLIENT_ID。',
    MAIMEMO_CLIENT_SECRET: '当前部署缺少 MAIMEMO_CLIENT_SECRET。',
    REDIS_CONFIG: '当前部署缺少 Redis REST 地址或令牌。',
    OIDC_MODULE: '无法载入 openid-client。请检查部署根目录的 package.json 和安装日志。',
    OIDC_DISCOVERY: '无法读取或验证墨墨的 OIDC 服务配置。',
    OIDC_START: '生成墨墨授权请求失败。',
    OIDC_CALLBACK: '墨墨回调换取令牌或校验身份失败。请核对回调地址和客户端认证方式。',
    OIDC_REFRESH: '刷新墨墨令牌失败。',
    STUDY: '读取学习进度失败。请确认应用已获学习权限，并在墨墨 App 开启自动同步。',
    REDIS_GET: '从 Redis 读取记录失败。',
    REDIS_SET: '向 Redis 写入失败。请核对数据库 REST 地址和可读写 Token。',
    REDIS_GETDEL: '读取并清除 Redis 中的一次性授权会话失败。',
    REDIS_EVAL: 'Redis 未能释放同步锁。请稍后重试。'
  };
  const studyErrors = ['Study request failed', 'Study request refused', 'Invalid study progress'];
  const code = e.stage || (studyErrors.includes(e.message) ? 'STUDY' : e.message);
  const known = Object.hasOwn(hints, code);
  const label = known ? code : 'REQUEST';
  const status = e.status ?? e.cause?.status;
  const http = Number.isInteger(status) && status >= 100 && status <= 599 ? ' HTTP ' + status : '';
  const reason = ['invalid_client','invalid_scope','invalid_grant','access_denied','unauthorized_client'].includes(e.error) ? ' ' + e.error : '';
  console.error('[maimemo]', label + http + reason);
  return page('[' + label + http + reason + '] ' + (known ? hints[code] : '请求处理失败。请记录操作按钮和当前页面路径。'), 502);
}
export function cookie(value, seconds) {
  return cookieName+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+seconds;
}
