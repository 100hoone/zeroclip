// 무료 키로 쓸 수 있는 모델을 먼저 시도 (3.6/3.7/3.8은 무료 티어가 명시돼 있지 않아 제외)
const MODELS = [
  'gemini-3.5-flash',
  'gemini-2.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

// 429가 어떤 한도 때문인지 구분: minute(1분 한도) / day(하루 한도) / zero(이 키는 무료 한도 0) / unknown
function quotaKind(err) {
  const msg = err?.message || '';
  const ids = (err?.details || []).flatMap(d => (d.violations || []).map(v => v.quotaId || '')).join(' ');
  const retry = (err?.details || []).find(d => (d['@type'] || '').includes('RetryInfo'))?.retryDelay || '';
  const retrySec = parseInt(retry) || 0;
  if (/prepayment credits are depleted|prepay/i.test(msg)) return { kind: 'prepay', retrySec };
  if (/limit:\s*0\b/.test(msg)) return { kind: 'zero', retrySec };
  if (/PerDay/i.test(ids)) return { kind: 'day', retrySec };
  if (/PerMinute/i.test(ids)) return { kind: 'minute', retrySec };
  return { kind: 'unknown', retrySec };
}
const KIND_TEXT = { minute: '1분 한도 초과', day: '하루 한도 초과', zero: '무료 한도 없음', prepay: '선불 크레딧 소진', unknown: '사용량 초과' };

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
  const kinds = [];
  let waited = false;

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
      // 1분 한도면 안내된 시간만큼(최대 20초, 한 번만) 기다렸다가 같은 모델로 다시
      if ((data.error?.code === 429 || data.error?.status === 'RESOURCE_EXHAUSTED') && !waited) {
        const q = quotaKind(data.error);
        if (q.kind === 'minute' && q.retrySec > 0 && q.retrySec <= 20) {
          waited = true;
          await sleep(q.retrySec * 1000 + 500);
          data = await callGemini(model, key, { contents: [{ parts }], generationConfig: lowRes });
        }
      }
      if (data.error?.code === 429 || data.error?.status === 'RESOURCE_EXHAUSTED') {
        const q = quotaKind(data.error);
        quotaCount++; kinds.push(q.kind);
        const raw = q.kind === 'unknown' ? ` [${(data.error?.message || JSON.stringify(data.error) || '').slice(0, 220)}]` : '';
        failures.push(`${model}: ${KIND_TEXT[q.kind]}${q.retrySec ? ` (${q.retrySec}초 후 가능)` : ''}${raw}`);
        continue;
      }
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
    let msg;
    if (kinds.every(k => k === 'prepay')) msg = `이 Gemini 키는 결제가 연결된 유료 프로젝트 키인데, 충전해 둔 선불 크레딧이 다 떨어졌어요. 유료 프로젝트 키는 무료 사용량이 적용되지 않아요. 무료로 쓰려면 Google AI Studio(aistudio.google.com/apikey)에서 결제가 연결되지 않은 새 프로젝트로 키를 새로 만들어 설정에 넣어주세요.`;
    else if (kinds.includes('minute')) msg = `Gemini 1분 사용량을 잠깐 넘었어요. 1분쯤 뒤에 다시 눌러주세요. (하루 사용량이 끝난 건 아니에요)`;
    else if (kinds.every(k => k === 'zero')) msg = `이 Gemini 키는 무료 사용량이 0으로 잡혀 있어요. Google AI Studio(aistudio.google.com/apikey)에서 "새 프로젝트에 키 만들기"로 키를 새로 받아 설정에 넣어주세요.`;
    else msg = `오늘 Gemini 무료 사용량을 다 썼어요. 매일 오후 5시(한국 시간)에 초기화돼요. 계속 쓰려면 Google AI Studio에서 결제 수단을 등록하면 한도가 올라가요.`;
    return res.status(429).json({ error: msg + detail });
  }
  return res.status(503).json({ error: `Gemini 서버가 지금 바빠요. 1~2분 후 다시 시도해주세요.${detail}` });
}
