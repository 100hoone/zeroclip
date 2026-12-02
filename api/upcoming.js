// 오픈런: 앞으로 120일 안에 공개되는 한국 OTT 오리지널 드라마 (TMDB). CDN에 12시간 캐시
const NETWORKS = { 213: '넷플릭스', 2739: '디즈니+', 5169: '쿠팡플레이', 3357: '웨이브' };
const SKIP_GENRES = '10764,10767,99,10763,10762,16'; // 리얼리티, 토크, 다큐, 뉴스, 키즈, 애니
const OTT_NAMES = /^(Netflix|Disney\+|Coupang Play|wavve|TVING|watcha)$/i;
const BAD = /Next Entertainment|Studio & New|Studio&New|Music & New|Cine ?Q|Bravo ?& ?New|Contents Panda|KT ?alpha|Engine Visual|New ?Point|Studio S\b|Monster Union|Seoul Broadcasting|SBS|KBS|MBC|Munhwa|Korean Broadcasting/i;

export default async function handler(req, res) {
  const token = process.env.TMDB_TOKEN || '';
  if (!token) return res.status(500).json({ error: 'TMDB_TOKEN 없음' });
  const bearer = token.length > 40;
  const get = async (path, params = {}) => {
    const u = new URL('https://api.themoviedb.org/3' + path);
    Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
    if (!bearer) u.searchParams.set('api_key', token);
    const r = await fetch(u, { headers: bearer ? { Authorization: 'Bearer ' + token } : {} });
    return r.ok ? r.json() : {};
  };
  try {
    const kst = new Date(Date.now() + 9 * 3600000);
    const today = kst.toISOString().slice(0, 10);
    const until = new Date(kst.getTime() + 120 * 86400000).toISOString().slice(0, 10);
    const found = new Map();
    await Promise.all(Object.entries(NETWORKS).map(async ([id, platform]) => {
      const d = await get('/discover/tv', {
        with_networks: id, with_original_language: 'ko', without_genres: SKIP_GENRES,
        'first_air_date.gte': today, 'first_air_date.lte': until, sort_by: 'first_air_date.asc', language: 'ko-KR'
      });
      (d.results || []).forEach(r => { if (!found.has(r.id)) found.set(r.id, { id: r.id, platform }); });
    }));
    const items = [];
    const ids = [...found.values()].slice(0, 40);
    for (let i = 0; i < ids.length; i += 8) {
      const batch = await Promise.all(ids.slice(i, i + 8).map(x => get('/tv/' + x.id, { language: 'ko-KR' }).then(d => ({ d, x }))));
      batch.forEach(({ d, x }) => {
        if (!d.id || !d.first_air_date) return;
        const companies = (d.production_companies || []).map(c => c.name);
        const networks = (d.networks || []).map(n => n.name);
        const caution = companies.some(c => BAD.test(c)) || !networks.every(n => OTT_NAMES.test(n));
        items.push({
          id: d.id, title: d.name, date: d.first_air_date, platform: x.platform,
          genres: (d.genres || []).map(g => g.name).slice(0, 2),
          safety: caution ? '주의' : '안전',
          poster: d.poster_path ? 'https://www.themoviedb.org/t/p/w342' + d.poster_path : ''
        });
      });
    }
    items.sort((a, b) => a.date.localeCompare(b.date));
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=43200, stale-while-revalidate=86400');
    return res.status(200).json({ today, items });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
