// 작품 자동 인식
// mode "meta"  : 1·2차 — 썸네일(하단 작품 로고·배우 얼굴) + 제목·설명·태그를 한 번에 보고 판단 (최대 12개씩)
// mode "video" : 3차 — 그래도 모르는 영상 1개를 Gemini가 직접 보고(장면·자막·배우·줄거리) 판단
const MODELS = ['gemini-2.5-flash', 'gemini-3.5-flash', 'gemini-2.5-flash-lite', 'gemini-3.1-flash-lite'];
const okId = id => /^[A-Za-z0-9_-]{11}$/.test(id);

async function ask(key, parts, extra = {}) {
  const failures = [];
  for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ parts }], generationConfig: { temperature: 0.1, responseMimeType: 'application/json', ...extra } })
      });
      const d = await r.json();
      if (d.error) {
        const m = d.error.message || '';
        if (d.error.code === 401 || d.error.code === 403) throw Object.assign(new Error('Gemini API 키가 올바르지 않아요.'), { stop: 401 });
        if (/prepay/i.test(m)) throw Object.assign(new Error('이 Gemini 키는 선불 크레딧이 다 떨어졌어요. 무료 키(결제 수단이 없는 구글 계정)로 바꿔주세요.'), { stop: 429 });
        failures.push(`${model}: ${m.slice(0, 80)}`); continue;
      }
      const text = d.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      return JSON.parse(text.replace(/^```json|```$/g, '').trim());
    } catch (e) { if (e.stop) throw e; failures.push(`${model}: ${e.message}`); }
  }
  throw Object.assign(new Error(`작품을 찾지 못했어요. 잠시 후 다시 시도해주세요. (${failures.join(' / ')})`), { stop: 503 });
}

const clean = w => (w && w !== 'null' && !/^(모름|unknown|없음)$/i.test(String(w).trim())) ? String(w).trim() : null;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { key, items = [], works = [], mode = 'meta' } = req.body || {};
  if (!key && mode !== 'page' && mode !== 'verify') return res.status(400).json({ error: 'Gemini API 키가 필요해요' });
  const workList = works.slice(0, 400).join(', ');
  // 확인: 찾은 작품명이 실제로 있는 작품인지 TMDB에서 확인하고 정식 제목·포스터를 붙임 (없는 작품이면 null)
  if (mode === 'verify') {
    const token = process.env.TMDB_TOKEN || '';
    const bearer = token.length > 40;
    const names = [...new Set((req.body.names || []).map(n => String(n || '').trim()).filter(Boolean))].slice(0, 60);
    const n = t => String(t || '').replace(/[\s:·.,!?'"#\-~()[\]]/g, '').toLowerCase();
    const out = {};
    await Promise.all(names.map(async name => {
      try {
        const u = new URL('https://api.themoviedb.org/3/search/multi');
        u.searchParams.set('query', name.replace(/\s*(시즌|season)\s*\d+.*$/i, '')); u.searchParams.set('language', 'ko-KR');
        if (!bearer) u.searchParams.set('api_key', token);
        const r = await fetch(u, { headers: bearer ? { Authorization: 'Bearer ' + token } : {} });
        const d = await r.json();
        const cands = (d.results || []).filter(x => x.media_type === 'tv' || x.media_type === 'movie');
        const key = n(name.replace(/\s*(시즌|season)\s*\d+.*$/i, ''));
        const exact = cands.find(x => [x.name, x.title, x.original_name, x.original_title].some(t => t && n(t) === key));
        const best = exact || cands.find(x => x.original_language === 'ko' && [x.name, x.title].some(t => t && (n(t).includes(key) || key.includes(n(t))) && n(t).length >= 2));
        out[name] = best ? {
          exact: !!exact,
          title: best.name || best.title, kind: best.media_type === 'tv' ? '드라마' : '영화',
          year: (best.first_air_date || best.release_date || '').slice(0, 4),
          poster: best.poster_path ? 'https://www.themoviedb.org/t/p/w342' + best.poster_path : ''
        } : null;
      } catch { out[name] = null; }
    }));
    return res.status(200).json({ verified: out });
  }
  // 0차: 유튜브가 영상에 붙여 둔 "프로그램" 정보(설명란 아래 작품 카드)를 영상 페이지에서 읽음. Gemini 키 필요 없음
  if (mode === 'page') {
    const list = items.filter(x => okId(x.id)).slice(0, 12);
    const results = await Promise.all(list.map(async x => {
      try {
        const r = await fetch(`https://www.youtube.com/watch?v=${x.id}&hl=ko&gl=KR`, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept-Language': 'ko-KR,ko;q=0.9' }
        });
        const html = await r.text();
        const titles = [];
        const re = /"videoAttributeViewModel":\{.*?"title":"((?:[^"\\]|\\.)*)"/g;
        // 작품 카드만: 부제에 연도나 드라마·영화가 있는 것 (인물 카드는 제외)
        let m; while ((m = re.exec(html)) && titles.length < 3) {
          const sub = (html.slice(m.index, m.index + 1500).match(/"subtitle":"((?:[^"\\]|\\.)*)"/) || [])[1] || '';
          if (/드라마|영화|TV|시리즈|Series|Movie|Film|(19|20)\d\d/i.test(sub) && !/배우|인물|Actor|Person/i.test(sub)) titles.push(JSON.parse('"' + m[1] + '"'));
        }
        return { id: x.id, work: clean(titles[0]), why: titles[0] ? '유튜브 프로그램 정보' : '' };
      } catch { return { id: x.id, work: null, why: '' }; }
    }));
    return res.status(200).json({ results });
  }
  try {
    if (mode === 'video') {
      const x = items.find(i => okId(i.id));
      if (!x) return res.status(200).json({ results: [] });
      const prompt = `이 유튜브 쇼츠는 한국 드라마·영화 리뷰 영상이에요. 영상 속 장면, 화면의 작품 로고·자막, 나오는 배우, 줄거리를 보고 어떤 작품을 다루는지 알아내세요.
가능하면 아래 목록에 있는 이름 그대로, 없으면 실제 작품의 한국어 공식 제목으로 답하세요. 확실하지 않으면 null.
작품 목록: ${workList}
확실할 때만 conf를 "high"로 하세요. 등장인물 이름이나 배우만 보고 추측한 경우는 "low"예요.
JSON으로만 답하세요: {"work":"작품명 또는 null","conf":"high 또는 low","why":"근거 15자 이내"}`;
      const o = await ask(key, [{ fileData: { fileUri: `https://www.youtube.com/watch?v=${x.id}` } }, { text: prompt }], { mediaResolution: 'MEDIA_RESOLUTION_LOW' });
      return res.status(200).json({ results: [{ id: x.id, work: o?.conf === 'high' ? clean(o?.work) : null, why: o?.why || '' }] });
    }

    const list = items.filter(x => okId(x.id)).slice(0, 12);
    const parts = [];
    for (const [i, x] of list.entries()) {
      parts.push({ text: `[${i}] 제목: ${String(x.title || '').slice(0, 150)}\n설명: ${String(x.desc || '').slice(0, 1000).replace(/\s+/g, ' ')}\n태그: ${String(x.tags || '').slice(0, 200)}` });
      try {
        const r = await fetch(`https://i.ytimg.com/vi/${x.id}/hqdefault.jpg`);
        if (r.ok) parts.push({ inlineData: { mimeType: 'image/jpeg', data: Buffer.from(await r.arrayBuffer()).toString('base64') } });
      } catch {}
    }
    if (!parts.length) return res.status(200).json({ results: [] });
    const prompt = `아래는 한국 드라마·영화 리뷰 쇼츠들의 썸네일과 제목·설명·태그예요. 각 영상이 어떤 작품(드라마·영화)을 다루는지 알아내세요.
1순위: 썸네일 하단이나 구석의 작품 로고·타이틀 글자. 2순위: 제목·설명 속 작품명. 3순위: 설명란에 적힌 줄거리(등장인물 이름, 직업, 사건, 배경)로 어떤 작품인지 특정. 태그는 노출용으로 다른 인기작 이름을 넣는 경우가 많으니 근거로 쓰지 마세요.
가능하면 아래 목록에 있는 이름 그대로, 없으면 실제 작품의 한국어 공식 제목으로 답하세요. 확실하지 않으면 null로 두세요 (추측 금지).
작품 목록: ${workList}
conf "high"는 ① 작품 로고·타이틀 글자나 제목·설명에 작품명이 직접 보이거나 ② 설명란 줄거리의 등장인물 이름·설정이 한 작품과 분명히 일치할 때만이에요. 배우 얼굴만 보고 추측했거나, 줄거리가 여러 작품에 들어맞으면 "low"예요. 사람 이름(배우·등장인물)을 작품명으로 답하지 마세요.
basis는 근거 종류: "logo"(썸네일 로고·글자), "text"(제목·설명 속 작품명), "story"(설명란 줄거리), "face"(얼굴).
JSON 배열로만 답하세요: [{"i":번호,"work":"작품명 또는 null","conf":"high 또는 low","basis":"logo|text|story|face","why":"근거 10자 이내"}]`;
    const arr = await ask(key, [{ text: prompt }, ...parts]);
    const results = (Array.isArray(arr) ? arr : []).map(o => ({ id: list[o.i]?.id, work: o.conf === 'high' && o.basis !== 'face' ? clean(o.work) : null, basis: o.basis || '', why: o.why || '' })).filter(o => o.id);
    list.forEach(x => { if (!results.find(r => r.id === x.id)) results.push({ id: x.id, work: null, why: '' }); });
    return res.status(200).json({ results });
  } catch (e) {
    return res.status(e.stop || 500).json({ error: e.message });
  }
}
