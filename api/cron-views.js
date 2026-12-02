// 매일 새벽 4시(한국 시간) Vercel이 자동으로 실행: 추적 중인 모든 영상의 오늘 조회수 기록
import { hasRedis, pipe, snapshot, kstDate } from './_redis.js';

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) return res.status(401).end();
  if (!hasRedis()) return res.status(200).json({ skipped: '저장소 없음' });
  const ytKey = process.env.YT_SERVER_KEY || '';
  if (!ytKey) return res.status(200).json({ skipped: 'YT_SERVER_KEY 없음' });
  try {
    const today = kstDate();
    const [ids] = await pipe([['SMEMBERS', 'gb:track']]);
    const all = ids || [];
    const done = await pipe(all.map(id => ['HEXISTS', 'gb:v:' + id, today]));
    const need = all.filter((_, i) => !done[i]);
    const started = Date.now();
    let recorded = 0;
    for (let i = 0; i < need.length && Date.now() - started < 50000; i += 500) {
      const r = await snapshot(need.slice(i, i + 500), ytKey);
      recorded += Object.keys(r).length;
    }
    return res.status(200).json({ tracked: all.length, recorded });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
