// 조회수 추이
// POST {ids:[...]}  → 추적 목록에 추가하고, 오늘 기록이 없는 영상은 바로 오늘 조회수를 기록
// GET  ?ids=a,b,c   → 영상별 최근 기록 [[날짜, 조회수], ...]
import { hasRedis, pipe, snapshot, kstDate } from './_redis.js';

const ok = id => /^[A-Za-z0-9_-]{11}$/.test(id);

export default async function handler(req, res) {
  if (!hasRedis()) return res.status(200).json({ enabled: false, series: {} });
  try {
    if (req.method === 'POST') {
      const ids = [...new Set(((req.body || {}).ids || []).filter(ok))].slice(0, 300);
      if (!ids.length) return res.status(200).json({ enabled: true, added: 0 });
      const today = kstDate();
      const has = await pipe([['SADD', 'gb:track', ...ids], ...ids.map(id => ['HEXISTS', 'gb:v:' + id, today])]);
      const need = ids.filter((id, i) => !has[i + 1]);
      const ytKey = process.env.YT_SERVER_KEY || '';
      if (need.length && ytKey) await snapshot(need, ytKey);
      return res.status(200).json({ enabled: true, added: ids.length, recorded: ytKey ? need.length : 0 });
    }
    const ids = [...new Set(String((req.query || {}).ids || '').split(',').filter(ok))].slice(0, 200);
    const raw = await pipe(ids.map(id => ['HGETALL', 'gb:v:' + id]));
    const series = {};
    ids.forEach((id, i) => {
      const arr = raw[i] || [];
      const pts = [];
      for (let j = 0; j < arr.length; j += 2) pts.push([arr[j], parseInt(arr[j + 1])]);
      pts.sort((a, b) => a[0].localeCompare(b[0]));
      series[id] = pts.slice(-14);
    });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ enabled: true, series });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
