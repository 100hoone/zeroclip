// 임시 조회용: 국밥리스트 후보 수집 후 삭제 예정
const CODE = 'gb-7f3a91c2e5';
const SKIP_GENRES = '10764,10767,99,10763,10762,16'; // 리얼리티, 토크, 다큐, 뉴스, 키즈, 애니

export default async function handler(req, res) {
  const { code, mode, q, network } = req.query || {};
  if (code !== CODE) return res.status(404).end();
  const token = process.env.TMDB_TOKEN || '';
  if (!token) return res.status(500).json({ error: 'TMDB_TOKEN 없음' });
  const useBearer = token.length > 40;
  const get = async (path, params = {}) => {
    const u = new URL('https://api.themoviedb.org/3' + path);
    Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
    if (!useBearer) u.searchParams.set('api_key', token);
    const r = await fetch(u, { headers: useBearer ? { Authorization: 'Bearer ' + token } : {} });
    return r.json();
  };

  try {
    if (mode === 'find') {
      const s = await get('/search/tv', { query: q, language: 'ko-KR' });
      const out = [];
      for (const it of (s.results || []).slice(0, 3)) {
        const d = await get('/tv/' + it.id, { language: 'ko-KR' });
        out.push({ id: it.id, name: d.name, date: d.first_air_date, networks: (d.networks || []).map(n => ({ id: n.id, name: n.name })) });
      }
      return res.status(200).json(out);
    }

    if (mode === 'scan') {
      const ids = [];
      let page = 1, total = 1;
      do {
        const d = await get('/discover/tv', { with_networks: network, with_original_language: 'ko', without_genres: SKIP_GENRES, sort_by: 'first_air_date.desc', page, language: 'ko-KR' });
        if (d.status_message) return res.status(400).json({ error: d.status_message });
        total = Math.min(d.total_pages || 1, 25);
        (d.results || []).forEach(r => ids.push(r.id));
        page++;
      } while (page <= total);

      const out = [];
      for (let i = 0; i < ids.length; i += 8) {
        const batch = await Promise.all(ids.slice(i, i + 8).map(id => get('/tv/' + id, { language: 'ko-KR' })));
        batch.forEach(d => out.push({
          id: d.id, name: d.name, original: d.original_name, date: d.first_air_date || '', seasons: d.number_of_seasons,
          genres: (d.genres || []).map(g => g.name),
          networks: (d.networks || []).map(n => n.name),
          companies: (d.production_companies || []).map(c => c.name),
          poster: d.poster_path ? 'https://www.themoviedb.org/t/p/w1280' + d.poster_path : ''
        }));
      }
      return res.status(200).json({ network, count: out.length, items: out });
    }
    return res.status(400).json({ error: 'mode=find|scan' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
