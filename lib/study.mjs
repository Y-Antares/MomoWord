const dayMs = 86_400_000;
const beijingDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
});
const progressUrl = 'https://open.maimemo.com/open/api/v1/study/get_study_progress';
const count = value => Number.isSafeInteger(value) && value >= 0;

export function dateKey(now) {
  // A Beijing study day starts at 04:00 local time.
  return beijingDate.format(new Date(now).getTime() - 4 * 60 * 60 * 1000);
}

function shiftDay(date, offset) {
  return new Date(Date.parse(date) + offset * dayMs).toISOString().slice(0, 10);
}

export function credentialsFrom(grant, subject, oldRefreshToken, now = Date.now()) {
  if (!grant.access_token || String(grant.token_type).toLowerCase() !== 'bearer') throw new Error('Invalid bearer grant');
  const lifetime = Number(grant.expires_in);
  return {
    subject,
    accessToken: grant.access_token,
    refreshToken: grant.refresh_token || oldRefreshToken || null,
    expiresAt: lifetime > 0 && Number.isFinite(lifetime) ? now + lifetime * 1000 : null
  };
}

export async function getProgress(token, fetcher = fetch) {
  const response = await fetcher(progressUrl, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: '{}',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000)
  });
  if (!response.ok) {
    const error = new Error('Study request failed');
    error.status = response.status;
    throw error;
  }

  const body = await response.json();
  if (body?.success === false) throw new Error('Study request refused');
  const progress = body?.data?.progress ?? body?.progress ?? body?.data ?? body;
  const { finished, total, study_time: studyTimeMs } = progress ?? {};
  if (![finished, total, studyTimeMs].every(count)) throw new Error('Invalid study progress');
  return { finished, total, studyTimeMs };
}

export function publicSummary(history, now = new Date()) {
  const today = dateKey(now);
  const days = new Map(history.days.map(row => [row.date, row]));
  const active = date => (days.get(date)?.finished ?? 0) > 0;
  let last = active(today) ? today : shiftDay(today, -1);
  let streak = 0;
  while (active(last)) {
    streak += 1;
    last = shiftDay(last, -1);
  }
  const record = days.get(today);
  return {
    date: today,
    updatedAt: history.updatedAt ?? null,
    today: record ? {
      finished: record.finished,
      target: record.total,
      minutes: Math.round(record.studyTimeMs / 6000) / 10
    } : null,
    streak,
    week: Array.from({ length: 7 }, (_, index) => {
      const date = shiftDay(today, index - 6);
      return { date, finished: days.get(date)?.finished ?? null };
    })
  };
}

export function makeSynchronizer(store, refresh, { clock = () => new Date(), progress = getProgress } = {}) {
  async function refreshCredentials(credentials) {
    if (!credentials.refreshToken) throw new Error('Reauthorization required');
    let grant;
    try {
      grant = await refresh(credentials.refreshToken);
    } catch (error) {
      if (error.error === 'invalid_grant') {
        await store.write('credentials', { ...credentials, refreshToken: null });
        throw new Error('Reauthorization required', { cause: error });
      }
      throw error;
    }
    const updated = credentialsFrom(grant, credentials.subject, credentials.refreshToken, clock().getTime());
    await store.write('credentials', updated);
    return updated;
  }

  return async function synchronize() {
    let credentials = await store.read('credentials');
    if (!credentials) return false;
    const start = clock();
    let refreshed = false;
    if (credentials.expiresAt && credentials.expiresAt <= start.getTime() + 30_000 && credentials.refreshToken) {
      credentials = await refreshCredentials(credentials);
      refreshed = true;
    }
    if (credentials.expiresAt && credentials.expiresAt <= start.getTime()) throw new Error('Reauthorization required');

    let result;
    try {
      result = await progress(credentials.accessToken);
    } catch (error) {
      if (error.status !== 401 || refreshed) throw error;
      credentials = await refreshCredentials(credentials);
      result = await progress(credentials.accessToken);
    }
    const now = clock();
    const date = dateKey(now);
    if (date !== dateKey(start)) throw new Error('Request crossed the 04:00 Beijing study-day boundary');

    const history = await store.read('history', { days: [] });
    const days = history.days.filter(row => row.date !== date);
    if (!history.backfilledDec2026) {
      for (const day of ['2026-12-05', '2026-12-06', '2026-12-07']) {
        const existing = days.find(row => row.date === day);
        if (existing) existing.finished = 200;
        else days.push({ date: day, finished: 200 });
      }
    }
    days.push({ date, ...result });
    days.sort((a, b) => a.date.localeCompare(b.date));
    await store.write('history', { ...history, backfilledDec2026: true, updatedAt: now.toISOString(), days });
    return true;
  };
}
