// 무료 키로 쓸 수 있는 모델을 먼저 시도 (3.6/3.7/3.8은 무료 티어가 명시돼 있지 않아 제외)
const MODELS = [
  'gemini-3.5-flash',
  'gemini-2.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function callGemini(model, key, payload) {
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(payload) }
  );
  return r.json();
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST만 허용해요' });

  const { key, prompt, videoUrl, mode } = req.body || {};
  if (!key) return res.status(400).json({ error: 'Gemini API 키가 필요해요' });
  if (!prompt && !videoUrl) return res.status(400).json({ error: 'prompt 또는 videoUrl이 필요해요' });

  const textPrompt = prompt || (mode === 'transcript'
    ? '이 유튜브 영상의 나레이션/대본을 한국어로 추출해줘. 실제로 말하는 내용만, 설명 없이 대본 텍스트만 출력해줘.'
    : '이 영상을 분석해줘.');

  const parts = [];
  if (videoUrl) parts.push({ fileData: { fileUri: videoUrl } }); // YouTube URL은 mimeType 없이 fileUri만
  parts.push({ text: textPrompt });

  const baseConfig = { temperature: 0.3, maxOutputTokens: 8192 };
  // 영상은 저해상도로 보내서 사용량(토큰)을 크게 줄임. 대사·장면 파악엔 충분함
  const lowRes = videoUrl ? { ...baseConfig, mediaResolution: 'MEDIA_RESOLUTION_LOW' } : baseConfig;

  const failures = [];
  let quotaCount = 0, busyCount = 0;

  for (const model of MODELS) {
    try {
      let data = await callGemini(model, key, { contents: [{ parts }], generationConfig: lowRes });

      // 저해상도 옵션을 안 받는 모델이면 옵션 빼고 같은 모델로 한 번 더
      if (videoUrl && (data.error?.code === 400 || data.error?.status === 'INVALID_ARGUMENT')) {
        data = await callGemini(model, key, { contents: [{ parts }], generationConfig: baseConfig });
      }
      // 진짜 과부하면 3초 쉬고 같은 모델로 한 번 더
      if (data.error?.code === 503 || data.error?.status === 'UNAVAILABLE') {
        await sleep(3000);
        data = await callGemini(model, key, { contents: [{ parts }], generationConfig: lowRes });
      }

      if (data.error?.code === 401 || data.error?.code === 403 || data.error?.status === 'UNAUTHENTICATED' || data.error?.status === 'PERMISSION_DENIED') {
        return res.status(401).json({ error: `Gemini API 키가 올바르지 않아요. 설정에서 키를 다시 확인해주세요. (${data.error.message})` });
      }
      if (data.error?.code === 404 || data.error?.status === 'NOT_FOUND') { failures.push(`${model}: 모델 없음`); continue; }
      if (data.error?.code === 429 || data.error?.status === 'RESOURCE_EXHAUSTED') { quotaCount++; failures.push(`${model}: 사용량 초과`); continue; }
      if (data.error?.code === 503 || data.error?.status === 'UNAVAILABLE') { busyCount++; failures.push(`${model}: 과부하`); continue; }
      if (videoUrl && (data.error?.code === 400 || data.error?.status === 'INVALID_ARGUMENT')) { failures.push(`${model}: 영상 입력 거부 - ${data.error.message}`); continue; }
      if (data.error) return res.status(400).json({ error: `${data.error.message} (${model})` });

      const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      const finishReason = data.candidates?.[0]?.finishReason;
      if (!text) { failures.push(`${model}: 빈 응답 (${finishReason || '?'})`); continue; }

      return res.status(200).json({ result: text, model });
    } catch (e) {
      failures.push(`${model}: 예외 - ${e.message}`);
    }
  }

  const detail = `\n(상세: ${failures.join(' / ')})`;
  if (quotaCount > 0 && busyCount === 0) {
    return res.status(429).json({
      error: `오늘 Gemini 무료 사용량을 다 썼어요. 매일 오후 5시(한국 시간)에 초기화돼요. 계속 쓰려면 Google AI Studio에서 결제 수단을 등록하면 한도가 올라가요.${detail}`
    });
  }
  return res.status(503).json({ error: `Gemini 서버가 지금 바빠요. 1~2분 후 다시 시도해주세요.${detail}` });
}
