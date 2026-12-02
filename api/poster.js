// 국밥리스트 포스터: TMDB 작품 ID로 포스터 이미지 주소를 찾아 이동시킵니다 (CDN에 30일 캐시)
export default async function handler(req, res) {
  const id = String((req.query || {}).id || '');
  const type = (req.query || {}).t === 'movie' ? 'movie' : 'tv';
  if (!/^\d{1,9}$/.test(id)) return res.status(400).end();
  const token = process.env.TMDB_TOKEN || '';
  if (!token) return res.status(500).end();
  const bearer = token.length > 40;
  const get = async (lang) => {
    const u = new URL(`https://api.themoviedb.org/3/${type}/${id}`);
    if (lang) u.searchParams.set('language', lang);
    if (!bearer) u.searchParams.set('api_key', token);
    const r = await fetch(u, { headers: bearer ? { Authorization: 'Bearer ' + token } : {} });
    return r.ok ? r.json() : {};
  };
  try {
    const path = (await get('ko-KR')).poster_path || (await get('')).poster_path;
    if (!path) return res.status(404).end();
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=2592000');
    res.writeHead(302, { Location: 'https://www.themoviedb.org/t/p/w1280' + path });
    return res.end();
  } catch {
    return res.status(502).end();
  }
}
