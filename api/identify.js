// 작품 자동 인식: 제목·태그로 못 찾은 영상의 썸네일(하단 작품 로고 등)을 Gemini로 읽어 작품명을 찾음
const MODELS = ['gemini-2.5-flash', 'gemini-3.5-flash', 'gemini-2.5-flash-lite', 'gemini-3.1-flash-lite'];

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { key, items = [], works = [] } = req.body || {};
  if (!key) return res.status(400).json({ error: 'Gemini API 키가 필요해요' });
  const list = items.filter(x => /^[A-Za-z0-9_-]{11}$/.test(x.id)).slice(0, 12);
  if (!list.length) return res.status(200).json({ results: [] });

  // 썸네일은 서버에서 받아 이미지로 직접 전달 (유튜브 썸네일 주소만 허용)
  const parts = [];
  for (const [i, x] of list.entries()) {
    try {
      const r = await fetch(`https://i.ytimg.com/vi/${x.id}/hqdefault.jpg`);
      if (!r.ok) continue;
      const b64 = Buffer.from(await r.arrayBuffer()).toString('base64');
      parts.push({ text: `[${i}] 영상 제목: ${String(x.title || '').slice(0, 150)}` });
      parts.push({ inlineData: { mimeType: 'image/jpeg', data: b64 } });
    } catch {}
  }
  if (!parts.length) return res.status(200).json({ results: [] });

  const prompt = `아래는 한국 드라마·영화 리뷰 쇼츠의 썸네일과 제목이에요. 각 영상이 어떤 작품(드라마·영화)을 다루는지 알아내세요.
썸네일 하단이나 구석의 작품 로고·타이틀 글자, 배우 얼굴, 제목 속 등장인물 이름을 근거로 판단하세요.
가능하면 아래 목록에 있는 이름 그대로 답하고, 목록에 없으면 실제 작품의 한국어 공식 제목으로 답하세요. 확실하지 않으면 null.
작품 목록: ${works.slice(0, 400).join(', ')}
JSON 배열로만 답하세요: [{"i":번호,"work":"작품명 또는 null","why":"근거 10자 이내"}]`;

  const failures = [];
  for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, ...parts] }], generationConfig: { temperature: 0.1, responseMimeType: 'application/json' } })
      });
      const d = await r.json();
      if (d.error) {
        const m = d.error.message || '';
        if (d.error.code === 401 || d.error.code === 403) return res.status(401).json({ error: 'Gemini API 키가 올바르지 않아요.' });
        if (/prepay/i.test(m)) return res.status(429).json({ error: '이 Gemini 키는 선불 크레딧이 다 떨어졌어요. 무료 키(결제 수단이 없는 구글 계정)로 바꿔주세요.' });
        failures.push(`${model}: ${m.slice(0, 80)}`); continue;
      }
      const text = d.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      const arr = JSON.parse(text.replace(/^```json|```$/g, '').trim());
      const results = (Array.isArray(arr) ? arr : []).map(o => ({ id: list[o.i]?.id, work: o.work && o.work !== 'null' ? String(o.work).trim() : null, why: o.why || '' })).filter(o => o.id);
      return res.status(200).json({ results, model });
    } catch (e) { failures.push(`${model}: ${e.message}`); }
  }
  return res.status(503).json({ error: `작품을 찾지 못했어요. 잠시 후 다시 시도해주세요. (${failures.join(' / ')})` });
}
