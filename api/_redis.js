// Upstash Redis(REST) 최소 클라이언트. Vercel 저장소 연결 시 들어오는 환경변수를 그대로 사용
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';

export const hasRedis = () => !!(URL_ && TOKEN);

// 명령 여러 개를 한 번에 보냄: [["SADD","k","v"], ...] → 결과 배열
export async function pipe(cmds) {
  if (!cmds.length) return [];
  const r = await fetch(URL_ + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds)
  });
  const d = await r.json();
  if (!Array.isArray(d)) throw new Error(d.error || 'redis 오류');
  return d.map(x => x.result);
}

export const kstDate = (t = Date.now()) => new Date(t + 9 * 3600000).toISOString().slice(0, 10);
export const KEEP_DAYS = 35;          // 기록 보관 기간
export const TRACK_MAX_AGE = 60;      // 올린 지 60일 넘은 영상은 추적 종료

// 유튜브에서 조회수를 가져와 오늘 날짜로 기록. ids는 최대 수백 개
export async function snapshot(ids, ytKey) {
  const today = kstDate();
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=statistics,snippet&fields=items(id,statistics/viewCount,snippet/publishedAt)&id=${chunk.join(',')}&key=${ytKey}`);
    const d = await r.json();
    if (d.error) throw new Error(d.error.message);
    const cmds = [];
    const found = new Set();
    (d.items || []).forEach(v => {
      found.add(v.id);
      const views = parseInt(v.statistics?.viewCount || 0);
      const age = (Date.now() - new Date(v.snippet?.publishedAt)) / 86400000;
      out[v.id] = views;
      cmds.push(['HSET', 'gb:v:' + v.id, today, String(views)], ['EXPIRE', 'gb:v:' + v.id, String(KEEP_DAYS * 86400)]);
      if (age > TRACK_MAX_AGE) cmds.push(['SREM', 'gb:track', v.id]);
    });
    chunk.filter(id => !found.has(id)).forEach(id => cmds.push(['SREM', 'gb:track', id])); // 삭제·비공개 영상
    await pipe(cmds);
  }
  return out;
}
