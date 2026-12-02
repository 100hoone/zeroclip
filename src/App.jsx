import React, { useState, useRef, useEffect, useMemo } from "react";

// ─────────────────────────────────────────────
// 상수 데이터
// ─────────────────────────────────────────────
const DEFAULT_PASSWORD = "zeroclip2026";
const getPassword = () => localStorage.getItem("zc_password") || DEFAULT_PASSWORD;

const DEFAULT_TAXONOMY = {
  "전체":          { emoji:"🎯", color:"#374151", subs:[] },
  "드라마/영화":   { emoji:"🎬", color:"#E74C3C", subs:["전체","국내드라마","해외드라마","영화리뷰","명장면"] },
  "애니메이션":    { emoji:"🌀", color:"#9B59B6", subs:["전체","일본애니","미국애니","웹툰원작"] },
  "지식/교육":     { emoji:"📚", color:"#2980B9", subs:["전체","역사","과학","심리","경제","상식"] },
  "국뽕/해외반응": { emoji:"🇰🇷", color:"#27AE60", subs:["전체","해외반응","국뽕","한국문화"] },
  "감동/스토리":   { emoji:"❤️", color:"#FF6B9D", subs:["전체","감동","사연","브이로그"] },
  "음악":          { emoji:"🎵", color:"#E91E63", subs:["전체","커버","뮤직비디오","아이돌"] },
  "코미디/밈":     { emoji:"😂", color:"#FFC107", subs:["전체","개그","상황극","밈"] },
  "스포츠":        { emoji:"⚽", color:"#4CAF50", subs:["전체","축구","야구","농구","격투기"] },
  "게임":          { emoji:"🎮", color:"#3F51B5", subs:["전체","FPS","RPG","모바일"] },
  "쇼핑/리뷰":    { emoji:"🛍️", color:"#FF9800", subs:["전체","제품리뷰","언박싱","맛집"] },
  "뉴스/정치":     { emoji:"📰", color:"#607D8B", subs:["전체","국내정치","해외이슈","사회"] },
};

let TAXONOMY = (() => {
  try { return JSON.parse(localStorage.getItem("zc_taxonomy")||"null") || DEFAULT_TAXONOMY; } catch { return {...DEFAULT_TAXONOMY}; }
})();

const CAT_COLORS = ["#E74C3C","#9B59B6","#2980B9","#27AE60","#FF6B9D","#E91E63","#FFC107","#4CAF50","#3F51B5","#FF9800","#607D8B","#00BCD4","#795548","#8BC34A","#F39C12"];


const PERIOD_OPTIONS = [
  { label:"전체 기간", value:"all" },
  { label:"오늘",      value:"today" },
  { label:"이번 주",   value:"week" },
  { label:"이번 달",   value:"month" },
  { label:"올해",      value:"year" },
  { label:"직접 입력", value:"custom" },
];
const SORT_OPTIONS = [
  { label:"배수 순",     value:"multiplier" },
  { label:"조회수 순",   value:"views" },
  { label:"업로드 순",   value:"date" },
  { label:"최신 등록순", value:"added" },
];

const DEFAULT_TAGS = ["🔥급하게쓸것","📦장기보관","✅이미했음","❌경쟁채널있음","💡아이디어메모","⭐베스트레퍼"];

const daysMap = {"오늘":0,"3일 전":3,"1주일 전":7,"2주일 전":14,"1개월 전":30,"2개월 전":60,"3개월 전":90,"4개월 전":120,"5개월 전":150,"6개월 전":180,"8개월 전":240,"10개월 전":300,"11개월 전":330,"1년 전":365,"2년 전":730};

// publishedAt 있으면 정확한 날짜로, 없으면 daysAgo 텍스트로 계산
const getCardDays = (card) => {
  if (card.publishedAt) return Math.floor((Date.now()-new Date(card.publishedAt))/86400000);
  return daysMap[card.daysAgo]??999;
};

const calcDaysAgoText = (publishedAt) => {
  const d = Math.floor((Date.now()-new Date(publishedAt))/86400000);
  if (d===0) return "오늘";
  if (d===1) return "1일 전";
  if (d<=6)  return `${d}일 전`;
  if (d<=13) return "1주일 전";
  if (d<=20) return "2주일 전";
  if (d<=45) return "1개월 전";
  if (d<=75) return "2개월 전";
  if (d<=105) return "3개월 전";
  if (d<=210) return "6개월 전";
  if (d<=395) return "1년 전";
  return "2년 전";
};

// 표시용 날짜 - publishedAt 있으면 실시간 계산, 없으면 저장된 텍스트
const getDisplayDate = (card) => {
  if (card?.publishedAt) return calcDaysAgoText(card.publishedAt);
  return card?.daysAgo || "";
};

const isInPeriod = (card, period, from, to) => {
  if (period==="all") return true;
  // publishedAt 없는 카드는 기간 필터에서 제외 (stale daysAgo 텍스트로 오인 방지)
  if (!card.publishedAt) return false;
  const d = getCardDays(card);
  if (period==="today") return d===0;
  if (period==="week")  return d<=7;
  if (period==="month") return d<=30;
  if (period==="year")  return d<=365;
  if (period==="custom") {
    if (!from&&!to) return true;
    const pub = new Date(card.publishedAt);
    const fromTs = from ? new Date(from).getTime() : 0;
    const toTs   = to   ? new Date(to+"T23:59:59").getTime() : Date.now();
    return pub.getTime()>=fromTs && pub.getTime()<=toTs;
  }
  return true;
};

// Gemini API 키: 기존 AIzaSy 표준 키 + 신규 AQ. 인증 키(2026년 하반기부터 구글이 기본 발급) 둘 다 허용
const isValidGeminiKey = k => !!k && (k.startsWith("AIza") || k.startsWith("AQ."));

// /api/gemini 응답 파싱: 서버가 타임아웃(30초+ 걸리는 영상 처리 등)되면 JSON이 아닌
// 에러 페이지가 내려오는데, 그걸 그냥 파싱하면 "Unexpected token..." 같은 원문 JS 에러가
// 그대로 사용자에게 노출되어 버림. 여기서 미리 감지해서 이해할 수 있는 메시지로 바꿔줌.
// ─────────────────────────────────────────────
// YouTube 사용량 절감 헬퍼
// search.list(호출당 100)를 쓰지 않고 channels/playlistItems/videos(호출당 1)만 사용
// ─────────────────────────────────────────────
const resolveChannelId = async (url, apiKey) => {
  const clean = (url||"").split("?")[0].trim();
  const id = clean.match(/channel\/(UC[\w-]{22})/)?.[1] || clean.match(/(UC[\w-]{22})/)?.[1];
  if (id) return id;
  const handle = clean.match(/@([^/?#\s]+)/)?.[1];
  if (!handle) return null;
  const res = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=id&forHandle=${encodeURIComponent("@"+decodeURIComponent(handle))}&key=${apiKey}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data.items?.[0]?.id || null;
};

// 채널의 최근 업로드 영상 ID 목록 (업로드 재생목록 = 채널ID의 UC를 UU로 바꾼 것)
const fetchRecentVideoIds = async (channelId, max, apiKey) => {
  const uploads = "UU" + channelId.slice(2);
  const res = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=${uploads}&maxResults=${Math.min(max,50)}&key=${apiKey}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return (data.items||[]).map(i=>i.contentDetails?.videoId).filter(Boolean);
};

const parseGeminiResponse = async (res) => {
  const raw = await res.text();
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("영상이 길거나 서버가 지연되어 응답을 받지 못했어요. 잠시 후 다시 시도해주세요.");
  }
};

const toViewsNum = v => {
  if (!v) return 0;
  if (v.includes("천만")) return parseFloat(v)*10000000;
  if (v.includes("백만")) return parseFloat(v)*1000000;
  if (v.includes("만"))   return parseFloat(v)*10000;
  if (v.includes("천"))   return parseFloat(v)*1000;
  return parseFloat(v)||0;
};

const INIT_DATA = [];

// ─────────────────────────────────────────────
// 버전2 공통 UI
// ─────────────────────────────────────────────
const OR = "#FF6A00";
const Logo = ({ size=28 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <path d="M16 9.2V5.6" stroke="#7A3E12" strokeWidth="2" strokeLinecap="round"/>
    <path d="M16.4 6.4C17 3.4 19.6 1.6 23.4 1.8 22.9 5 20.3 6.9 16.4 6.4Z" fill="#17A34A"/>
    <rect x="3" y="8" width="26" height="22" rx="7" fill={OR}/>
    <path d="M3 15.5h26" stroke="#C24A00" strokeWidth="1.6"/>
    <rect x="12.5" y="13.3" width="7" height="4.4" rx="2.2" fill="#FFF4EA"/>
    <rect x="6.2" y="19" width="2.2" height="6.5" rx="1.1" fill="#fff" opacity=".35"/>
  </svg>
);
const FBTN = "flex items-center gap-2 h-10 pl-3.5 pr-3 text-sm font-bold border border-gray-200 rounded-[10px] bg-white text-gray-900 hover:border-gray-400 whitespace-nowrap transition-colors";
const MENU = "absolute top-full mt-1.5 bg-white border border-gray-200 rounded-xl shadow-xl z-50 overflow-hidden p-1.5";
const ITEM = (on) => `w-full text-left flex items-center justify-between gap-4 text-sm px-2.5 py-2 rounded-lg transition-colors ${on?"bg-orange-50 text-orange-700 font-bold":"text-gray-800 hover:bg-gray-100"}`;
const Chev = ({ open }) => <svg className={`w-3 h-3 transition-transform ${open?"rotate-180":""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 9l-7 7-7-7"/></svg>;
const SAFETY_LABEL = { "안전":"양호", "주의":"주의", "위험":"위험" };
const SAFETY_STYLE = { "안전":"bg-emerald-50 text-emerald-700", "주의":"bg-amber-50 text-amber-700", "위험":"bg-red-50 text-red-700" };
// 시즌·파트 표기를 뺀 검색어 (예: "경성크리처 시즌 1·2" → "경성크리처")
const searchName = t => (t||"").replace(/\s*(시즌|season|class|파트|part)\s*[\d·~,\-\s]*$/i,"").replace(/\s+\d+([·~\-]\d+)?$/,"").trim();
// 유튜브 검색 (필터: 이번 달 + 4분 미만)
const ytMonthSearch = q => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgQIBBgB`;
const fmtViews = n => n>=100000000?`${(n/100000000).toFixed(1)}억`:n>=10000?`${n>=100000?Math.round(n/10000):(n/10000).toFixed(1)}만`:n>=1000?`${(n/1000).toFixed(1)}천`:`${n}`;

// ─────────────────────────────────────────────
// 유틸 훅
// ─────────────────────────────────────────────
function useDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const h = e => { if (ref.current&&!ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return ()=>document.removeEventListener("mousedown", h);
  }, []);
  return { open, setOpen, ref };
}

// ─────────────────────────────────────────────
// 비밀번호 화면
// ─────────────────────────────────────────────
const LoginScreen = ({ onLogin }) => {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState(false);
  const submit = () => {
    if (pw === getPassword()) { onLogin(); }
    else { setErr(true); setTimeout(()=>setErr(false),1500); }
  };
  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="flex items-center justify-center gap-2 mb-8">
          <Logo size={44}/>
          <span className="text-2xl font-extrabold text-white tracking-tight">귤박스</span>
        </div>
        <p className="text-center text-gray-400 text-sm mb-6">귤쌤의 쇼츠 소재 리서치 툴</p>
        <div className={`bg-gray-900 rounded-3xl p-6 transition-all ${err?"ring-2 ring-red-500":""}`}>
          <label className="text-xs font-bold text-gray-400 block mb-2">비밀번호</label>
          <input
            type="password" value={pw} onChange={e=>setPw(e.target.value)}
            onKeyDown={e=>e.key==="Enter"&&submit()}
            placeholder="비밀번호를 입력하세요"
            className="w-full bg-gray-800 text-white text-sm rounded-2xl px-4 py-3 outline-none border-2 border-transparent focus:border-orange-400 mb-3 placeholder-gray-600"
          />
          {err && <p className="text-red-400 text-xs mb-3 font-bold text-center">❌ 비밀번호가 틀렸어요</p>}
          <button onClick={submit} className="w-full py-3 rounded-2xl text-sm font-black text-gray-900" style={{background:"#FF6A00"}}>
            입장하기
          </button>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────
// 필터 컴포넌트들
// ─────────────────────────────────────────────
const PeriodFilter = ({ period, setPeriod, customFrom, setCustomFrom, customTo, setCustomTo }) => {
  const { open, setOpen, ref } = useDropdown();
  const label = period==="custom"
    ? (customFrom||customTo?`${customFrom||"~"}~${customTo||"~"}`:"직접 입력")
    : PERIOD_OPTIONS.find(o=>o.value===period)?.label;
  return (
    <div className="relative" ref={ref}>
      <button onClick={()=>setOpen(o=>!o)} className={FBTN} aria-expanded={open}>
        <span className="text-gray-500 font-medium">기간</span>{label}
        <Chev open={open}/>
      </button>
      {open&&(
        <div className={MENU+" left-0 w-60"}>
          <div>
            {PERIOD_OPTIONS.map(opt=>(
              <button key={opt.value} onClick={()=>{setPeriod(opt.value);if(opt.value!=="custom")setOpen(false);}}
                className={ITEM(period===opt.value)}>
                {opt.label}
              </button>
            ))}
          </div>
          {period==="custom"&&(
            <div className="border-t border-gray-100 p-3 space-y-2">
              <div><label className="text-xs text-gray-400 block mb-1">시작일</label>
                <input type="date" value={customFrom} onChange={e=>setCustomFrom(e.target.value)} className="w-full text-xs border border-gray-200 rounded-xl px-3 py-2 outline-none"/></div>
              <div><label className="text-xs text-gray-400 block mb-1">종료일</label>
                <input type="date" value={customTo} onChange={e=>setCustomTo(e.target.value)} className="w-full text-xs border border-gray-200 rounded-xl px-3 py-2 outline-none"/></div>
              <button onClick={()=>setOpen(false)} className="w-full text-white text-xs font-bold py-2 rounded-xl" style={{background:OR,color:"#111"}}>적용</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const SortFilter = ({ sortBy, setSortBy, sortDir, setSortDir }) => {
  const { open, setOpen, ref } = useDropdown();
  const label = SORT_OPTIONS.find(o=>o.value===sortBy)?.label;
  return (
    <div className="relative" ref={ref}>
      <button onClick={()=>setOpen(o=>!o)} className={FBTN} aria-expanded={open}>
        <span className="text-gray-500 font-medium">정렬</span>{label} {sortDir==="desc"?"↓":"↑"}
        <Chev open={open}/>
      </button>
      {open&&(
        <div className={MENU+" left-0 w-48"}>
          <div>
            <p className="text-xs font-bold text-gray-400 px-2.5 pt-1 pb-1">정렬 기준</p>
            {SORT_OPTIONS.map(opt=>(
              <button key={opt.value} onClick={()=>setSortBy(opt.value)}
                className={ITEM(sortBy===opt.value)}>
                {opt.label}{sortBy===opt.value&&<span>✓</span>}
              </button>
            ))}
          </div>
          <div className="border-t border-gray-100 mt-1 pt-1">
            <p className="text-xs font-bold text-gray-400 px-2.5 pt-1 pb-1">방향</p>
            {[{label:"↓ 내림차순",value:"desc"},{label:"↑ 오름차순",value:"asc"}].map(opt=>(
              <button key={opt.value} onClick={()=>{setSortDir(opt.value);setOpen(false);}}
                className={ITEM(sortDir===opt.value)}>
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ─────────────────────────────────────────────
// 카테고리 드롭다운
// ─────────────────────────────────────────────
const CategoryDropdown = ({ mainCat, onSelect, cards }) => {
  const { open, setOpen, ref } = useDropdown();
  const cur = TAXONOMY[mainCat];
  return (
    <div className="relative" ref={ref}>
      <button onClick={()=>setOpen(o=>!o)} className={FBTN} aria-expanded={open} aria-label="카테고리 선택">
        {mainCat}
        <span className="text-gray-500 font-medium tabular-nums">{mainCat==="전체"?cards.length:cards.filter(c=>c.mainCat===mainCat).length}</span>
        <Chev open={open}/>
      </button>
      {open&&(
        <div className={MENU+" left-0 w-56"}>
          <div className="max-h-80 overflow-y-auto">
            {Object.keys(TAXONOMY).map(cat=>{
              const count = cat==="전체"?cards.length:cards.filter(i=>i.mainCat===cat).length;
              return (
                <button key={cat} onClick={()=>{onSelect(cat);setOpen(false);}} className={ITEM(mainCat===cat)}>
                  <span>{cat}</span>
                  <span className="text-gray-400 text-xs tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const SubCatDropdown = ({ mainCat, subCat, onSelect, cards, color }) => {
  const { open, setOpen, ref } = useDropdown();
  const subs = TAXONOMY[mainCat]?.subs||[];
  if (subs.length===0) return null;
  return (
    <div className="relative" ref={ref}>
      <button onClick={()=>setOpen(o=>!o)} className={FBTN} aria-expanded={open}>
        <span className="text-gray-500 font-medium">소분류</span>{subCat||"전체"}
        <Chev open={open}/>
      </button>
      {open&&(
        <div className={MENU+" left-0 w-48"}>
          <div>
            {subs.map(sub=>{
              const count = sub==="전체"?cards.filter(c=>c.mainCat===mainCat).length:cards.filter(c=>c.mainCat===mainCat&&c.subCat===sub).length;
              return (
                <button key={sub} onClick={()=>{onSelect(sub);setOpen(false);}} className={ITEM((subCat||"전체")===sub)}>
                  <span>{sub}</span><span className="text-gray-400 text-xs tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

// ─────────────────────────────────────────────
// 태그 필터 드롭다운
// ─────────────────────────────────────────────
const TagFilter = ({ allTags, activeTag, setActiveTag }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <button onClick={()=>setOpen(o=>!o)} className={FBTN} aria-expanded={open}>
        <span className="text-gray-500 font-medium">태그</span>{activeTag||"전체"}
        <Chev open={open}/>
      </button>
      {activeTag&&<button onClick={()=>setActiveTag("")} className="text-xs font-bold text-gray-500 hover:text-gray-900 px-1">태그 해제</button>}
      {open&&(
        <div className="flex flex-wrap gap-1.5">
          <button onClick={()=>{setActiveTag("");setOpen(false);}}
            className={`text-xs px-2.5 py-1 rounded-xl font-bold transition-all ${!activeTag?"bg-gray-900 text-white":"bg-gray-100 text-gray-500 hover:bg-gray-200"}`}>
            전체
          </button>
          {allTags.map(tag=>(
            <button key={tag} onClick={()=>{setActiveTag(activeTag===tag?"":tag);setOpen(false);}}
              className={`text-xs px-2.5 py-1 rounded-xl font-bold transition-all ${activeTag===tag?"bg-gray-900 text-white":"bg-gray-100 text-gray-500 hover:bg-gray-200"}`}>
              {tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// ─────────────────────────────────────────────
// 카드 추가 모달
// ─────────────────────────────────────────────
// ─────────────────────────────────────────────
// 대본 모달
// ─────────────────────────────────────────────
const ScriptModal = ({ item, onClose, onSave, geminiKey }) => {
  const [text, setText]       = useState(item.script||"");
  const [copied, setCopied]   = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");
  const [mode, setMode]       = useState("transcript"); // transcript | analyze

  const copy = ()=>{navigator.clipboard.writeText(text);setCopied(true);setTimeout(()=>setCopied(false),1500);};

  const runGemini = async (selectedMode) => {
    if (!isValidGeminiKey(geminiKey)) { setError("⚙️ 설정에서 Gemini API 키를 먼저 등록해주세요"); return; }
    if (!item.url) { setError("영상 URL이 없어요"); return; }
    setLoading(true); setError(""); setMode(selectedMode);
    try {
      const prompts = {
        transcript: "이 유튜브 영상의 나레이션/대본을 한국어로 추출해줘. 실제로 말하는 내용만, 타임스탬프 없이 대본 텍스트만 출력해줘.",
        hook: "이 유튜브 쇼츠 영상의 첫 3초 훅 구조를 분석해줘. 어떤 방식으로 시청자를 잡아끄는지, 핵심 패턴이 뭔지 알려줘.",
        structure: "이 유튜브 쇼츠의 대본 구조를 분석해줘. 도입-전개-결말 구조, 긴장감 조성 방식, 클리프행어 사용 여부 등을 분석해줘."
      };

      const res = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: geminiKey,
          videoUrl: item.url,
          prompt: prompts[selectedMode]
        })
      });
      const data = await parseGeminiResponse(res);
      if (!res.ok) { setError(data.error||"오류가 발생했어요"); setLoading(false); return; }
      setText(data.result);
    } catch(e) { setError("오류: " + e.message); }
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <div><p className="text-xs text-gray-400 mb-0.5">📄 대본 / 분석</p><h2 className="text-sm font-black text-gray-900 line-clamp-1">{item.title}</h2></div>
          <div className="flex items-center gap-2">
            <button onClick={copy} className={`text-xs font-bold px-3 py-1.5 rounded-xl ${copied?"bg-green-500 text-white":"bg-gray-100 text-gray-600"}`}>{copied?"✓ 복사됨":"복사"}</button>
            <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 text-gray-500">✕</button>
          </div>
        </div>

        <div className="px-5 pt-4 pb-2 space-y-2">
          {/* Gemini 버튼들 */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { mode:"transcript", label:"📄 대본 추출", desc:"나레이션 전체" },
              { mode:"hook",       label:"🪝 훅 분석",   desc:"첫 3초 패턴" },
              { mode:"structure",  label:"🏗 구조 분석", desc:"대본 구조" },
            ].map(btn=>(
              <button key={btn.mode} onClick={()=>runGemini(btn.mode)} disabled={loading}
                className="py-2 rounded-2xl text-xs font-black disabled:opacity-40 flex flex-col items-center gap-0.5 transition-all"
                style={{background: mode===btn.mode&&!loading&&text?"#111":"#f3f4f6", color: mode===btn.mode&&!loading&&text?"white":"#374151"}}>
                {loading && mode===btn.mode
                  ? <div className="w-4 h-4 rounded-full border-2 border-gray-300 border-t-gray-700 animate-spin"/>
                  : <span>{btn.label}</span>
                }
                <span className="opacity-60 font-normal" style={{fontSize:"10px"}}>{btn.desc}</span>
              </button>
            ))}
          </div>
          {error&&<p className="text-xs text-red-500 text-center">{error}</p>}
          {!geminiKey&&<p className="text-xs text-amber-600 text-center bg-amber-50 rounded-xl px-3 py-2">⚙️ 설정에서 Gemini API 키를 등록해주세요</p>}
        </div>

        <textarea value={text} onChange={e=>setText(e.target.value)}
          placeholder="Gemini 버튼을 눌러 자동으로 가져오거나 직접 입력하세요..."
          className="flex-1 p-5 text-sm text-gray-800 leading-relaxed outline-none resize-none placeholder-gray-300"
          style={{minHeight:"300px"}}/>
        <div className="p-4 border-t border-gray-100">
          <button onClick={()=>{onSave(item.id,text);onClose();}} className="w-full py-2.5 text-gray-900 text-sm font-black rounded-2xl" style={{background:"#FF6A00"}}>저장</button>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────
// 메모 모달
// ─────────────────────────────────────────────
const MemoModal = ({ item, onClose, onSave }) => {
  const [text, setText] = useState(item.memo||"");
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm" onClick={e=>e.stopPropagation()}>
        <div className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-black text-gray-900 line-clamp-1">✏️ {item.title}</h2>
            <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-full bg-gray-100 text-gray-500">✕</button>
          </div>
          <textarea value={text} onChange={e=>setText(e.target.value)} rows={5} placeholder="소재 메모를 남겨보세요" className="w-full text-sm border border-gray-200 rounded-2xl px-4 py-3 outline-none resize-none"/>
          <div className="flex gap-2 mt-3">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-2xl border border-gray-200 text-sm font-bold text-gray-500">취소</button>
            <button onClick={()=>{onSave(item.id,text);onClose();}} className="flex-1 py-2.5 text-gray-900 text-sm font-black rounded-2xl" style={{background:"#FF6A00"}}>저장</button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────
// 태그 편집 모달
// ─────────────────────────────────────────────
const TagModal = ({ item, onClose, onSave, allTags }) => {
  const [selected, setSelected] = useState(item.tags||[]);
  const toggle = tag => setSelected(p=>p.includes(tag)?p.filter(t=>t!==tag):[...p,tag]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm" onClick={e=>e.stopPropagation()}>
        <div className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-black text-gray-900">🏷️ 태그 설정</h2>
            <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-full bg-gray-100 text-gray-500">✕</button>
          </div>
          <p className="text-xs text-gray-500 mb-3 line-clamp-1">{item.title}</p>
          <div className="flex flex-wrap gap-2">
            {allTags.map(tag=>(
              <button key={tag} onClick={()=>toggle(tag)}
                className={`text-xs px-3 py-1.5 rounded-full font-bold transition-all ${selected.includes(tag)?"text-gray-900":"bg-gray-100 text-gray-500"}`}
                style={selected.includes(tag)?{background:"#FF6A00"}:{}}>
                {tag}
              </button>
            ))}
          </div>
          <div className="flex gap-2 mt-4">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-2xl border border-gray-200 text-sm font-bold text-gray-500">취소</button>
            <button onClick={()=>{onSave(item.id,selected);onClose();}} className="flex-1 py-2.5 text-gray-900 text-sm font-black rounded-2xl" style={{background:"#FF6A00"}}>저장</button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────
// 성과 기록 모달
// ─────────────────────────────────────────────
const MyViewsModal = ({ item, onClose, onSave }) => {
  const [views, setViews] = useState(item.myViews||"");
  const refViews = toViewsNum(item.views);
  const myNum = toViewsNum(views);
  const pct = refViews>0&&myNum>0 ? Math.round((myNum/refViews)*100) : null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm" onClick={e=>e.stopPropagation()}>
        <div className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-black text-gray-900">📈 내 성과 기록</h2>
            <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-full bg-gray-100 text-gray-500">✕</button>
          </div>
          <p className="text-xs text-gray-500 mb-1 line-clamp-1">{item.title}</p>
          <p className="text-xs text-gray-400 mb-4">레퍼런스 조회수: <span className="font-bold text-gray-700">{item.views}</span></p>
          <label className="text-xs font-black text-gray-500 block mb-1">내 채널 조회수</label>
          <input value={views} onChange={e=>setViews(e.target.value)} placeholder="예: 50만" className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2.5 outline-none mb-3"/>
          {pct!==null&&(
            <div className={`rounded-2xl p-3 mb-3 text-center ${pct>=100?"bg-green-50":pct>=50?"bg-yellow-50":"bg-red-50"}`}>
              <p className={`text-2xl font-black ${pct>=100?"text-green-600":pct>=50?"text-yellow-600":"text-red-500"}`}>{pct}%</p>
              <p className={`text-xs font-medium ${pct>=100?"text-green-500":pct>=50?"text-yellow-500":"text-red-400"}`}>
                {pct>=100?"🔥 레퍼런스 초과 달성!":pct>=50?"👍 절반 이상 달성":"📉 레퍼런스 대비 낮음"}
              </p>
            </div>
          )}
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-2xl border border-gray-200 text-sm font-bold text-gray-500">취소</button>
            <button onClick={()=>{onSave(item.id,views);onClose();}} className="flex-1 py-2.5 text-gray-900 text-sm font-black rounded-2xl" style={{background:"#FF6A00"}}>저장</button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────
// 설정 모달
// ─────────────────────────────────────────────
const SettingsModal = ({ apiKey, onSave, geminiKey, onSaveGemini, onClose, allTags, onAddTag, onRemoveTag, taxonomy, onAddCategory, onRemoveCategory, onAddSub, onRemoveSub, onFixDates, onFixThumbnails, onRecalcMultipliers, onChangePassword }) => {
  const [key, setKey]         = useState(apiKey);
  const [gKey, setGKey]       = useState(geminiKey);
  const [showYt, setShowYt]   = useState(false);
  const [showGm, setShowGm]   = useState(false);
  const [newTag, setNewTag]   = useState("");
  const [newCatName, setNewCatName]   = useState("");
  const [newCatEmoji, setNewCatEmoji] = useState("🎬");
  const [newCatColor, setNewCatColor] = useState("#E74C3C");
  const [expandedCat, setExpandedCat] = useState(null);
  const [newSub, setNewSub]           = useState("");
  const [newPw, setNewPw]             = useState("");
  const [showPw, setShowPw]           = useState(false);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[85vh] overflow-y-auto" onClick={e=>e.stopPropagation()}>
        <div className="p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-lg font-black text-gray-900">⚙️ 설정</h2>
            <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 text-gray-500">✕</button>
          </div>

          {/* YouTube API 키 */}
          <div className="bg-gray-50 rounded-2xl p-4 mb-3">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-base">▶️</span>
              <label className="text-xs font-black text-gray-600">YouTube Data API v3 키</label>
              <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer"
                className="ml-auto text-xs text-blue-500 font-bold hover:underline">발급받기 →</a>
            </div>
            <div className="relative">
              <input type={showYt?"text":"password"} value={key} onChange={e=>setKey(e.target.value)} placeholder="AIzaSy..."
                className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2.5 pr-12 outline-none font-mono bg-white"/>
              <button onClick={()=>setShowYt(s=>!s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs">{showYt?"숨김":"표시"}</button>
            </div>
            {key&&key.startsWith("AIza")&&<p className="text-xs text-green-600 font-bold mt-1.5">✓ 유효한 키 형식이에요</p>}
          </div>

          {/* Gemini API 키 */}
          <div className="bg-gray-50 rounded-2xl p-4 mb-3">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-base">✨</span>
              <label className="text-xs font-black text-gray-600">Gemini API 키</label>
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer"
                className="ml-auto text-xs text-blue-500 font-bold hover:underline">발급받기 →</a>
            </div>
            <div className="relative">
              <input type={showGm?"text":"password"} value={gKey} onChange={e=>setGKey(e.target.value)} placeholder="AIzaSy... 또는 AQ...."
                className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2.5 pr-12 outline-none font-mono bg-white"/>
              <button onClick={()=>setShowGm(s=>!s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs">{showGm?"숨김":"표시"}</button>
            </div>
            {gKey&&isValidGeminiKey(gKey)&&<p className="text-xs text-green-600 font-bold mt-1.5">✓ 유효한 키 형식이에요</p>}
          </div>

          {/* 카테고리 관리 */}
          <div className="bg-gray-50 rounded-2xl p-4 mb-3">
            <label className="text-xs font-black text-gray-600 block mb-3">📂 카테고리 관리</label>
            <div className="flex flex-wrap gap-2 mb-3">
              {Object.entries(taxonomy).map(([name,{emoji,color,subs}])=>(
                <div key={name} className="w-full">
                  <div className="flex items-center gap-1 rounded-xl px-2.5 py-1.5" style={{backgroundColor:color+"15",border:`1px solid ${color}30`}}>
                    <span className="text-xs">{emoji}</span>
                    <span className="text-xs font-bold flex-1" style={{color}}>{name}</span>
                    {name!=="전체"&&(
                      <>
                        <button onClick={()=>setExpandedCat(expandedCat===name?null:name)}
                          className="text-xs text-gray-400 hover:text-gray-600 px-1">
                          {expandedCat===name?"▲":"소분류"}
                        </button>
                        <button onClick={()=>onRemoveCategory(name)} className="text-gray-400 hover:text-red-500 text-xs">✕</button>
                      </>
                    )}
                  </div>
                  {expandedCat===name&&(
                    <div className="mt-1 ml-3 p-2 bg-gray-50 rounded-xl">
                      <div className="flex flex-wrap gap-1 mb-2">
                        {(subs||[]).filter(s=>s!=="전체").map(sub=>(
                          <div key={sub} className="flex items-center gap-1 bg-white border border-gray-200 rounded-full px-2 py-0.5">
                            <span className="text-xs text-gray-700">{sub}</span>
                            <button onClick={()=>onRemoveSub(name,sub)} className="text-gray-300 hover:text-red-400 text-xs">✕</button>
                          </div>
                        ))}
                      </div>
                      <div className="flex gap-1">
                        <input value={newSub} onChange={e=>setNewSub(e.target.value)}
                          onKeyDown={e=>{if(e.key==="Enter"&&newSub.trim()){onAddSub(name,newSub.trim());setNewSub("");}}}
                          placeholder="소분류 추가..." className="flex-1 text-xs border border-gray-200 rounded-lg px-2 py-1.5 outline-none"/>
                        <button onClick={()=>{if(newSub.trim()){onAddSub(name,newSub.trim());setNewSub("");}}}
                          className="px-2 py-1.5 rounded-lg text-xs font-black text-gray-900" style={{background:"#FF6A00"}}>추가</button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-2 mb-2">
              <input value={newCatEmoji} onChange={e=>setNewCatEmoji(e.target.value)}
                className="w-12 text-center text-sm border border-gray-200 rounded-xl py-2 outline-none" placeholder="🎬"/>
              <input value={newCatName} onChange={e=>setNewCatName(e.target.value)}
                placeholder="카테고리 이름" className="flex-1 text-sm border border-gray-200 rounded-xl px-3 py-2 outline-none"/>
            </div>
            <div className="flex gap-2 items-center">
              <div className="flex flex-wrap gap-1 flex-1">
                {CAT_COLORS.slice(0,8).map(c=>(
                  <button key={c} onClick={()=>setNewCatColor(c)}
                    className="w-6 h-6 rounded-full border-2 transition-transform hover:scale-110"
                    style={{backgroundColor:c, borderColor:newCatColor===c?"#000":"transparent"}}/>
                ))}
              </div>
              <button onClick={()=>{if(newCatName.trim()){onAddCategory(newCatName.trim(),newCatEmoji,newCatColor);setNewCatName("");}}}
                className="px-3 py-2 rounded-xl text-xs font-black text-gray-900 flex-shrink-0" style={{background:"#FF6A00"}}>추가</button>
            </div>
          </div>

          {/* 태그 관리 */}
          <div className="bg-gray-50 rounded-2xl p-4 mb-3">
            <label className="text-xs font-black text-gray-600 block mb-3">🏷️ 태그 관리</label>
            <div className="flex flex-wrap gap-2 mb-3">
              {allTags.map(tag=>(
                <div key={tag} className="flex items-center gap-1 bg-white border border-gray-200 rounded-full px-2.5 py-1">
                  <span className="text-xs font-bold text-gray-700">{tag}</span>
                  <button onClick={()=>onRemoveTag(tag)} className="text-gray-400 hover:text-red-500 text-xs ml-1">✕</button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input value={newTag} onChange={e=>setNewTag(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&newTag.trim()){onAddTag(newTag.trim());setNewTag("");}}}
                placeholder="새 태그 추가..." className="flex-1 text-sm border border-gray-200 rounded-xl px-3 py-2 outline-none"/>
              <button onClick={()=>{if(newTag.trim()){onAddTag(newTag.trim());setNewTag("");}}} className="px-3 py-2 rounded-xl text-xs font-black text-gray-900" style={{background:"#FF6A00"}}>추가</button>
            </div>
          </div>

          <div className="bg-blue-50 rounded-2xl p-3 mb-3">
            <p className="text-xs font-bold text-blue-700 mb-1">🔒 보안 안내</p>
            <p className="text-xs text-blue-600">모든 API 키는 이 브라우저에만 저장돼요. 서버로 전송되지 않아요.</p>
          </div>
          <div className="bg-orange-50 rounded-2xl p-3 mb-3">
            <p className="text-xs font-bold text-orange-700 mb-1">🛠️ 데이터 관리</p>
            <div className="flex gap-2 flex-wrap">
              <button onClick={()=>{onClose();setTimeout(()=>onFixDates(),100);}} className="text-xs font-black px-3 py-1.5 rounded-xl text-white" style={{background:"#f97316"}}>
                🔧 날짜 일괄 업데이트
              </button>
              <button onClick={()=>{onClose();setTimeout(()=>onFixThumbnails(),100);}} className="text-xs font-black px-3 py-1.5 rounded-xl bg-red-500 text-white">
                🖼️ 썸네일 복구
              </button>
              <button onClick={()=>{onClose();setTimeout(()=>onRecalcMultipliers(),100);}} className="text-xs font-black px-3 py-1.5 rounded-xl bg-purple-500 text-white">
                📊 배수 재계산
              </button>
            </div>
          </div>


          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-3 rounded-2xl border border-gray-200 text-sm font-bold text-gray-500">취소</button>
            <button onClick={()=>{onSave(key);onSaveGemini(gKey);onClose();}} className="flex-1 py-3 rounded-2xl text-sm font-black text-gray-900" style={{background:"#FF6A00"}}>저장</button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────
// 채널 수집 모달
// ─────────────────────────────────────────────
const ChannelFetchModal = ({ apiKey, onAdd, onClose, onRegisterChannel, refChannels, onRemoveChannel }) => {
  const [channelUrl, setChannelUrl] = useState("");
  const [maxResults, setMaxResults] = useState(20);
  const [selectedCat, setSelectedCat] = useState(TAXONOMY["드라마/영화"]?"드라마/영화":"전체");
  const [loading, setLoading]       = useState(false);
  const [preview, setPreview]       = useState([]);
  const [error, setError]           = useState("");
  const [step, setStep]             = useState("input");
  const [resolvedId, setResolvedId] = useState("");
  const [register, setRegister]     = useState(true);
  const [showRefs, setShowRefs]     = useState(false);
  const mainCats = Object.keys(TAXONOMY).filter(c=>c!=="전체");

  useEffect(()=>{ const k=e=>{ if(e.key==="Escape") onClose(); }; window.addEventListener("keydown",k); return ()=>window.removeEventListener("keydown",k); },[onClose]);

  const fetchVideos = async () => {
    if (!channelUrl.trim()) return;
    if (!apiKey||!apiKey.startsWith("AIza")) { setError("유튜브 API 키를 먼저 설정에서 넣어주세요."); return; }
    setLoading(true); setError(""); setPreview([]);
    try {
      const channelId = await resolveChannelId(channelUrl, apiKey);
      if (!channelId) { setError("채널을 찾을 수 없어요. 주소를 다시 확인해주세요."); setLoading(false); return; }
      setResolvedId(channelId);
      let ids;
      try { ids = await fetchRecentVideoIds(channelId, maxResults, apiKey); }
      catch(err) { setError(`유튜브 오류: ${err.message}`); setLoading(false); return; }
      if (!ids.length) { setError("이 채널에 영상이 없어요."); setLoading(false); return; }
      const vidRes = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.join(",")}&key=${apiKey}`);
      const vidData = await vidRes.json();
      // 배수 = 조회수 ÷ 이번에 가져온 영상들의 중간값 (발굴 레이더와 같은 기준)
      const vs = (vidData.items||[]).map(v=>parseInt(v.statistics?.viewCount||0)).filter(Boolean).sort((x,y)=>x-y);
      const mid = vs.length ? (vs.length%2 ? vs[(vs.length-1)/2] : (vs[vs.length/2-1]+vs[vs.length/2])/2) : 1;
      const cards = (vidData.items||[]).map(v=>{
        const views = parseInt(v.statistics?.viewCount||0);
        const daysDiff = Math.floor((Date.now()-new Date(v.snippet.publishedAt))/86400000);
        const daysAgo = daysDiff===0?"오늘":daysDiff<=3?`${daysDiff}일 전`:daysDiff<=14?"1주일 전":daysDiff<=45?"1개월 전":daysDiff<=75?"2개월 전":daysDiff<=105?"3개월 전":daysDiff<=210?"6개월 전":daysDiff<=395?"1년 전":"2년 전";
        return { id:v.id, title:v.snippet.title, channel:v.snippet.channelTitle, views:fmtViews(views), _v:views, multiplier:`×${(views/(mid||1)).toFixed(1)}`, mainCat:selectedCat, subCat:"", daysAgo, url:`https://youtube.com/watch?v=${v.id}`, channelUrl:channelUrl, thumbnail:v.snippet.thumbnails?.medium?.url||"", publishedAt:v.snippet?.publishedAt||"", addedAt:new Date().toISOString(), bookmarked:false, memo:"", script:"", tags:[], myViews:"", _selected:true };
      });
      setPreview(cards); setStep("preview");
    } catch(e) { setError("가져오는 중 문제가 생겼어요. API 키나 채널 주소를 확인해주세요."); }
    setLoading(false);
  };

  const toggleSel = id => setPreview(p=>p.map(c=>c.id===id?{...c,_selected:!c._selected}:c));
  const selCount = preview.filter(c=>c._selected).length;
  const allOn = selCount===preview.length;
  const finish = () => {
    preview.filter(c=>c._selected).forEach(({_selected,_v,...c})=>onAdd({...c,id:Date.now()+Math.random()}));
    if (register && onRegisterChannel && preview.length>0) {
      const extractedId = resolvedId || channelUrl.match(/(UC[\w-]{22})/)?.[1] || "";
      onRegisterChannel({ id:extractedId, name:preview[0].channel, category:selectedCat, url:channelUrl });
    }
    onClose();
  };
  const already = refChannels?.find(r=>r.url===channelUrl.trim());
  const lbl = "text-sm font-bold text-gray-900 block mb-2";
  const pill = on => `h-9 px-3 rounded-lg text-sm font-bold border transition-colors ${on?"bg-gray-900 border-gray-900 text-white":"bg-white border-gray-200 text-gray-700 hover:border-gray-400"}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="cf-title" className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden" onClick={e=>e.stopPropagation()}>
        <div className="px-6 pt-5 pb-4 border-b border-gray-200 flex items-start justify-between gap-4">
          <div>
            <h2 id="cf-title" className="text-xl font-extrabold tracking-tight text-gray-900">채널 추가</h2>
            <p className="text-sm text-gray-500 mt-0.5">{step==="input"?"채널 주소를 넣으면 최근 영상을 가져와요.":`${preview[0]?.channel||""} · 최근 영상 ${preview.length}개`}</p>
          </div>
          <button onClick={onClose} aria-label="닫기" className="w-9 h-9 flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 text-lg">✕</button>
        </div>

        {step==="input"&&(
          <form className="px-6 py-5 space-y-5 overflow-y-auto" onSubmit={e=>{e.preventDefault();fetchVideos();}}>
            <div>
              <label htmlFor="cf-url" className={lbl}>채널 주소</label>
              <input id="cf-url" autoFocus value={channelUrl} onChange={e=>setChannelUrl(e.target.value)} placeholder="https://www.youtube.com/@채널명"
                className="w-full h-11 text-[15px] border border-gray-200 rounded-[10px] px-3.5 outline-none focus:border-gray-500"/>
              {already&&<p className="text-xs text-amber-700 mt-1.5">이미 레퍼런스 채널로 등록된 채널이에요.</p>}
            </div>
            <fieldset>
              <legend className={lbl}>카테고리</legend>
              <div className="flex flex-wrap gap-1.5">
                {mainCats.map(c=>(<button type="button" key={c} onClick={()=>setSelectedCat(c)} className={pill(selectedCat===c)} aria-pressed={selectedCat===c}>{c}</button>))}
              </div>
              <p className="text-xs text-gray-500 mt-2">{selectedCat==="드라마/영화"?"드라마/영화 채널은 발굴 레이더에도 들어가요.":"이 카테고리 채널은 홈 자산리스트에만 모여요."}</p>
            </fieldset>
            <fieldset>
              <legend className={lbl}>가져올 영상 수</legend>
              <div className="grid grid-cols-4 gap-1.5">
                {[10,20,30,50].map(n=>(<button type="button" key={n} onClick={()=>setMaxResults(n)} className={pill(maxResults===n)} aria-pressed={maxResults===n}>{n}개</button>))}
              </div>
            </fieldset>
            {error&&<p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-[10px] px-3.5 py-2.5">{error}</p>}
            <button type="submit" disabled={loading||!channelUrl.trim()}
              className="w-full h-12 rounded-[10px] text-[15px] font-extrabold disabled:opacity-40 flex items-center justify-center gap-2" style={{background:OR,color:"#111"}}>
              {loading&&<span className="w-4 h-4 rounded-full border-2 border-black/20 border-t-black animate-spin"/>}
              {loading?"가져오는 중...":"영상 가져오기"}
            </button>

            {refChannels&&refChannels.length>0&&(
              <div className="border-t border-gray-200 pt-4">
                <button type="button" onClick={()=>setShowRefs(v=>!v)} className="w-full flex items-center justify-between text-sm font-bold text-gray-700" aria-expanded={showRefs}>
                  <span>등록된 레퍼런스 채널 {refChannels.length}개</span><Chev open={showRefs}/>
                </button>
                {showRefs&&(
                  <ul className="mt-2 max-h-48 overflow-y-auto divide-y divide-gray-100">
                    {refChannels.map(ch=>(
                      <li key={ch.url} className="flex items-center gap-2 py-2">
                        <span className="text-sm font-bold text-gray-900 flex-1 truncate">{ch.name}</span>
                        <span className="text-xs text-gray-500 flex-shrink-0">{ch.category}</span>
                        <button type="button" onClick={()=>{ if(window.confirm(`"${ch.name}" 채널을 레퍼런스 목록에서 뺄까요?\n(이미 가져온 영상은 그대로 남아요)`)) onRemoveChannel(ch.url); }}
                          className="h-7 px-2 rounded-md text-xs font-bold text-gray-500 hover:bg-red-50 hover:text-red-600 flex-shrink-0">빼기</button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </form>
        )}

        {step==="preview"&&(
          <>
            <div className="px-6 py-2.5 border-b border-gray-200 flex items-center justify-between bg-gray-50">
              <label className="flex items-center gap-2.5 text-sm font-bold text-gray-900 cursor-pointer">
                <input type="checkbox" checked={allOn} onChange={()=>setPreview(p=>p.map(c=>({...c,_selected:!allOn})))} className="w-4 h-4 accent-gray-900"/>
                전체 선택 <span className="font-medium text-gray-500">{selCount}/{preview.length}</span>
              </label>
              <button onClick={()=>setStep("input")} className="text-sm font-bold text-gray-500 hover:text-gray-900">다시 입력</button>
            </div>
            <ul className="overflow-y-auto flex-1 divide-y divide-gray-100">
              {preview.map(card=>{
                const m = parseFloat(card.multiplier.slice(1))||0;
                return (
                  <li key={card.id}>
                    <label className={`flex items-center gap-3 px-6 py-2.5 cursor-pointer transition-colors ${card._selected?"":"opacity-45"} hover:bg-gray-50`}>
                      <input type="checkbox" checked={card._selected} onChange={()=>toggleSel(card.id)} className="w-4 h-4 accent-gray-900 flex-shrink-0"/>
                      <img src={card.thumbnail} alt="" className="w-[72px] h-[40px] object-cover rounded-md flex-shrink-0 bg-gray-200"/>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-bold text-gray-900 truncate">{card.title}</span>
                        <span className="block text-xs text-gray-500">{getDisplayDate(card)}</span>
                      </span>
                      <span className="w-14 text-right text-sm tabular-nums text-gray-700 flex-shrink-0">{card.views}</span>
                      <span className={`w-14 text-right text-sm font-extrabold tabular-nums flex-shrink-0 ${m>=3?"text-orange-700":"text-gray-400"}`}>{card.multiplier}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="px-6 py-4 border-t border-gray-200 space-y-3">
              {onRegisterChannel&&(
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input type="checkbox" checked={register} onChange={e=>setRegister(e.target.checked)} className="w-4 h-4 mt-0.5 accent-gray-900"/>
                  <span className="text-sm"><b className="text-gray-900">레퍼런스 채널로 등록</b><span className="text-gray-500"> · 새 영상이 올라오면 자동으로 가져와요{already?" (이미 등록됨)":""}</span></span>
                </label>
              )}
              <button onClick={finish} disabled={selCount===0}
                className="w-full h-12 rounded-[10px] text-[15px] font-extrabold disabled:opacity-40" style={{background:OR,color:"#111"}}>
                {selCount}개 가져오기
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────
// AI 분석 모달
// ─────────────────────────────────────────────
// ─────────────────────────────────────────────
// 카테고리 자동 수집 모달
// ─────────────────────────────────────────────
const CAT_KEYWORDS = {
  "영화 및 애니메이션": "드라마 영화 애니 클립 쇼츠",
  "음악": "음악 뮤직비디오 커버 쇼츠",
  "교육": "지식 역사 과학 교육 쇼츠",
  "과학기술": "과학 기술 AI 실험 쇼츠",
  "뉴스/정치": "뉴스 시사 정치 이슈 쇼츠",
  "노하우/스타일": "꿀팁 뷰티 인테리어 요리 쇼츠",
  "인물/블로그": "브이로그 일상 스토리 반응 쇼츠",
  "코미디": "웃긴 개그 코미디 밈 쇼츠",
  "스포츠": "스포츠 축구 야구 운동 쇼츠",
  "게임": "게임 클립 플레이 쇼츠",
  "반려동물/동물": "강아지 고양이 동물 쇼츠",
  "여행 및 행사": "여행 맛집 국내 해외 쇼츠",
  "자동차 및 탈것": "자동차 차량 드라이브 쇼츠",
  "엔터테인먼트": "엔터 예능 연예 인기 쇼츠",
};

// 영상 추가 모달
// ─────────────────────────────────────────────
const VideoAddModal = ({ onAdd, onClose, apiKey, cards }) => {
  const [url, setUrl]         = useState("");
  const [title, setTitle]     = useState("");
  const [channel, setChannel] = useState("");
  const [thumbnail, setThumb] = useState("");
  const [views, setViews]     = useState("");
  const [selectedCat, setCat] = useState("전체");
  const [fetching, setFetching] = useState(false);
  const [error, setError]     = useState("");
  const mainCats = Object.keys(TAXONOMY);

  const extractVideoId = (u) => {
    const m = u.match(/(?:v=|youtu\.be\/|shorts\/)([A-Za-z0-9_-]{11})/);
    return m?.[1]||null;
  };

  const fetchMeta = async () => {
    if (!url.trim()) return;
    setFetching(true); setError("");
    try {
      const vid = extractVideoId(url);
      // oEmbed로 기본 정보
      const res  = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
      const data = await res.json();
      setTitle(data.title||"");
      setChannel(data.author_name||"");
      setThumb(vid?`https://img.youtube.com/vi/${vid}/mqdefault.jpg`:"");
      // API 키 있으면 조회수도 자동으로
      if (apiKey&&apiKey.startsWith("AIza")&&vid) {
        const vRes  = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${vid}&key=${apiKey}`);
        const vData = await vRes.json();
        const v = parseInt(vData.items?.[0]?.statistics?.viewCount||0);
        if (v>0) {
          const str = v>=10000000?`${(v/10000000).toFixed(1)}천만`:v>=1000000?`${(v/1000000).toFixed(0)}백만`:v>=10000?`${Math.round(v/10000)}만`:`${v}`;
          setViews(str);
        }
      }
    } catch { setError("영상 정보를 가져올 수 없어요. URL을 확인해주세요."); }
    setFetching(false);
  };

  const handleAdd = () => {
    if (!url.trim()||!title.trim()) { setError("URL과 제목은 필수예요"); return; }
    // 같은 채널의 기존 카드 평균 조회수로 배수 계산
    const viewsNum = toViewsNum(views);
    let multiplier = "×?";
    if (viewsNum&&channel) {
      const sameChannelViews = (cards||[]).filter(c=>c.channel===channel).map(c=>toViewsNum(c.views)).filter(Boolean);
      if (sameChannelViews.length) {
        const avg = sameChannelViews.reduce((a,b)=>a+b,0)/sameChannelViews.length;
        if (avg>0) multiplier = `×${(viewsNum/avg).toFixed(1)}`;
      }
    }
    onAdd({
      id: Date.now()+Math.random(),
      title, channel, views: views||"?", multiplier,
      mainCat: selectedCat, subCat:"", daysAgo:"직접추가",
      url, thumbnail, addedAt:new Date().toISOString(), bookmarked:false, memo:"", script:"", tags:[], myViews:""
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md" onClick={e=>e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-black text-gray-900">🎬 영상 추가</h2>
            <p className="text-xs text-gray-400 mt-0.5">YouTube URL 하나로 바로 추가해요</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 text-gray-500">✕</button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="text-xs font-black text-gray-600 block mb-2">YouTube URL</label>
            <div className="flex gap-2">
              <input value={url} onChange={e=>setUrl(e.target.value)} onKeyDown={e=>e.key==="Enter"&&fetchMeta()}
                placeholder="https://youtube.com/shorts/..."
                className="flex-1 text-sm border border-gray-200 rounded-xl px-3 py-2.5 outline-none focus:border-gray-400"/>
              <button onClick={fetchMeta} disabled={fetching||!url.trim()}
                className="px-3 py-2.5 rounded-xl text-xs font-black text-gray-900 disabled:opacity-40 flex-shrink-0"
                style={{background:"#FF6A00"}}>
                {fetching?<div className="w-4 h-4 rounded-full border-2 border-gray-300 border-t-gray-700 animate-spin"/>:"자동완성"}
              </button>
            </div>
            {error&&<p className="text-xs text-red-500 mt-1">{error}</p>}
          </div>

          {thumbnail&&(
            <div className="flex gap-3 items-start bg-gray-50 rounded-2xl p-3">
              <img src={thumbnail} className="w-20 h-14 object-cover rounded-xl flex-shrink-0"/>
              <div className="min-w-0">
                <p className="text-xs font-bold text-gray-900 line-clamp-2">{title}</p>
                <p className="text-xs text-gray-500 mt-0.5">{channel}</p>
                {views&&<p className="text-xs font-bold text-blue-500 mt-0.5">👁 {views}</p>}
              </div>
            </div>
          )}

          {!thumbnail&&title&&(
            <div className="bg-gray-50 rounded-2xl p-3">
              <p className="text-xs font-bold text-gray-900">{title}</p>
              <p className="text-xs text-gray-500 mt-0.5">{channel}</p>
            </div>
          )}

          <div>
            <label className="text-xs font-black text-gray-600 block mb-2">카테고리</label>
            <select value={selectedCat} onChange={e=>setCat(e.target.value)}
              className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2.5 outline-none bg-white">
              {mainCats.map(c=><option key={c} value={c}>{TAXONOMY[c]?.emoji} {c}</option>)}
            </select>
          </div>

          <button onClick={handleAdd} disabled={!url.trim()||!title.trim()}
            className="w-full py-3 rounded-2xl text-sm font-black text-gray-900 disabled:opacity-40"
            style={{background:"#FF6A00"}}>
            ✅ 갤러리에 추가
          </button>
        </div>
      </div>
    </div>
  );
};

const CategoryAutoFetchModal = ({ apiKey, onAdd, onClose }) => {
  const [maxResults, setMaxResults] = useState(20);
  const [loading, setLoading]       = useState(false);
  const [preview, setPreview]       = useState([]);
  const [error, setError]           = useState("");
  const [step, setStep]             = useState("input");

  const fetchTrending = async () => {
    if (!apiKey||!apiKey.startsWith("AIza")) { setError("API 키를 먼저 설정에서 등록해주세요!"); return; }
    setLoading(true); setError(""); setPreview([]);
    try {
      // 한국 인기 급상승 영상 (videoCategoryId 없이 chart=mostPopular)
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&chart=mostPopular&regionCode=KR&maxResults=${maxResults}&key=${apiKey}`
      );
      const data = await res.json();
      if (data.error) { setError(`API 오류: ${data.error.message}`); setLoading(false); return; }
      if (!data.items?.length) { setError("영상을 찾을 수 없어요."); setLoading(false); return; }

      const totalViews = data.items.reduce((s,v)=>s+parseInt(v.statistics?.viewCount||0),0)||1;
      const avgViews   = totalViews/data.items.length;

      const cards = data.items.map(v=>{
        const views    = parseInt(v.statistics?.viewCount||0);
        const multi    = (views/avgViews).toFixed(1);
        const viewsStr = views>=10000000?`${(views/10000000).toFixed(1)}천만`:views>=1000000?`${(views/1000000).toFixed(0)}백만`:views>=10000?`${Math.round(views/10000)}만`:`${views}`;
        const daysDiff = Math.floor((Date.now()-new Date(v.snippet.publishedAt))/86400000);
        const daysAgo  = daysDiff===0?"오늘":daysDiff<=3?`${daysDiff}일 전`:daysDiff<=14?"1주일 전":daysDiff<=45?"1개월 전":daysDiff<=75?"2개월 전":daysDiff<=105?"3개월 전":daysDiff<=210?"6개월 전":daysDiff<=395?"1년 전":"2년 전";
        return { id:v.id, title:v.snippet.title, channel:v.snippet.channelTitle, views:viewsStr, multiplier:`×${multi}`, mainCat:"전체", subCat:"", daysAgo, url:`https://youtube.com/watch?v=${v.id}`, thumbnail:v.snippet.thumbnails?.medium?.url||"", publishedAt:v.snippet?.publishedAt||"", addedAt:new Date().toISOString(), bookmarked:false, memo:"", script:"", tags:[], myViews:"", _selected:true };
      });
      setPreview(cards); setStep("preview");
    } catch(e) { setError("수집 중 오류가 발생했어요."); }
    setLoading(false);
  };

  const toggleSel   = id => setPreview(p=>p.map(c=>c.id===id?{...c,_selected:!c._selected}:c));
  const addSelected = () => { preview.filter(c=>c._selected).forEach(({_selected,...c})=>onAdd({...c,id:Date.now()+Math.random()})); onClose(); };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col" onClick={e=>e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-black text-gray-900">🔥 한국 인기 급상승 수집</h2>
            <p className="text-xs text-gray-400 mt-0.5">지금 한국에서 가장 인기 있는 영상을 가져와요</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 text-gray-500">✕</button>
        </div>

        {step==="input"&&(
          <div className="p-5 space-y-4">
            <div className="bg-gray-50 rounded-2xl p-4">
              <p className="text-sm text-gray-600 leading-relaxed">지금 한국에서 급상승 중인 영상들을 가져와요. 수집 후 카테고리는 직접 분류할 수 있어요.</p>
            </div>
            <div>
              <label className="text-xs font-black text-gray-600 block mb-2">가져올 영상 수</label>
              <div className="flex gap-2">
                {[10,20,30,50].map(n=>(
                  <button key={n} onClick={()=>setMaxResults(n)} className="flex-1 py-2 rounded-xl text-sm font-bold transition-all"
                    style={maxResults===n?{background:"#FF6A00",color:"#111"}:{backgroundColor:"#f3f4f6",color:"#6b7280"}}>
                    {n}개
                  </button>
                ))}
              </div>
            </div>
            {error&&<p className="text-sm text-red-500 bg-red-50 rounded-xl px-4 py-3">⚠️ {error}</p>}
            {!apiKey&&<p className="text-xs text-yellow-700 bg-yellow-50 rounded-xl px-4 py-3">⚠️ API 키를 먼저 ⚙️ 설정에서 등록해주세요</p>}
            <button onClick={fetchTrending} disabled={loading||!apiKey}
              className="w-full py-3 rounded-2xl text-sm font-black text-gray-900 disabled:opacity-40"
              style={{background:"#FF6A00"}}>
              {loading?"수집 중...":"🚀 한국 인기 급상승 가져오기"}
            </button>
            {loading&&<div className="flex items-center justify-center gap-2 text-gray-400"><div className="w-4 h-4 rounded-full border-2 border-gray-200 border-t-gray-500 animate-spin"/><p className="text-xs">YouTube 급상승 데이터 가져오는 중...</p></div>}
          </div>
        )}

        {step==="preview"&&(
          <>
            <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-black">{preview.length}개 수집</span>
                <span className="text-xs text-gray-400">· {preview.filter(c=>c._selected).length}개 선택</span>
              </div>
              <div className="flex gap-3">
                <button onClick={()=>setPreview(p=>p.map(c=>({...c,_selected:true})))} className="text-xs font-bold text-gray-500">전체선택</button>
                <button onClick={()=>setPreview(p=>p.map(c=>({...c,_selected:false})))} className="text-xs font-bold text-gray-500">전체해제</button>
                <button onClick={()=>setStep("input")} className="text-xs font-bold text-blue-500">← 다시</button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {preview.map(card=>(
                <div key={card.id} onClick={()=>toggleSel(card.id)}
                  className={`flex items-center gap-3 p-3 rounded-2xl border-2 cursor-pointer transition-all ${card._selected?"border-gray-900 bg-gray-50":"border-gray-100 hover:border-gray-200"}`}>
                  <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${card._selected?"border-gray-900 bg-gray-900":"border-gray-300"}`}>
                    {card._selected&&<span className="text-white text-xs">✓</span>}
                  </div>
                  <img src={card.thumbnail} className="w-16 h-10 object-cover rounded-lg flex-shrink-0"/>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-gray-900 truncate">{card.title}</p>
                    <p className="text-xs text-gray-400">{card.channel} · {card.views} · {getDisplayDate(card)}</p>
                  </div>
                  <div className="text-xs font-black text-gray-700">{card.multiplier}</div>
                </div>
              ))}
            </div>
            <div className="p-4 border-t border-gray-100">
              <button onClick={addSelected} disabled={preview.filter(c=>c._selected).length===0}
                className="w-full py-3 rounded-2xl text-sm font-black text-gray-900 disabled:opacity-40"
                style={{background:"#FF6A00"}}>
                ✅ {preview.filter(c=>c._selected).length}개 갤러리에 추가
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────
// 내 채널 분석 탭
// ─────────────────────────────────────────────
// 채널 탭
// ─────────────────────────────────────────────
// 국밥리스트 탭
// ─────────────────────────────────────────────
const SAFETY_COLORS = { "안전": "#22c55e", "주의": "#f59e0b", "위험": "#ef4444" };
const GENRES = ["스릴러","코미디","로맨스","드라마","예능","역사","액션","공포","SF","다큐","기타"];

// ─────────────────────────────────────────────
// 다중선택 태그 필터 (접힘/펼침, 기본값 전체)
// ─────────────────────────────────────────────
const MultiChipFilter = ({ label, options, selected, setSelected }) => {
  const { open, setOpen, ref } = useDropdown();
  const allSelected = selected.length === 0;
  const toggle = (val) => setSelected(prev => prev.includes(val) ? prev.filter(v=>v!==val) : [...prev, val]);
  const cur = allSelected ? "전체" : selected.length===1 ? (options.find(o=>o.value===selected[0])?.label||selected[0]) : `${selected.length}개 선택`;
  return (
    <div className="relative" ref={ref}>
      <button onClick={()=>setOpen(o=>!o)} className={FBTN} aria-expanded={open}>
        <span className="text-gray-500 font-medium">{label}</span>{cur}<Chev open={open}/>
      </button>
      {open&&(
        <div className={MENU+" left-0 w-52"}>
          <button onClick={()=>setSelected([])} className={ITEM(allSelected)}><span>전체</span></button>
          {options.map(opt=>{
            const active = selected.includes(opt.value);
            return (
              <button key={opt.value} onClick={()=>toggle(opt.value)} className={ITEM(active)} aria-pressed={active}>
                <span>{active?"✓ ":""}{opt.label}</span>
                {opt.count!==undefined&&<span className="text-gray-400 text-xs tabular-nums">{opt.count}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const GukbapTab = ({ onSeatCheck }) => {
  const REPO = "100hoone/zeroclip";
  const FILE = "gukbap.json";
  const LS_KEY = "gukbap_list";

  // localStorage를 1차 데이터소스로 사용
  const [list, setList]           = useState(()=>{ try{ return JSON.parse(localStorage.getItem(LS_KEY)||"[]"); }catch{ return []; } });
  const [syncing, setSyncing]     = useState(true); // 처음엔 항상 동기화 중
  const [isAdmin, setIsAdmin]     = useState(false);
  const [adminPw, setAdminPw]     = useState("");
  const [adminToken, setAdminToken] = useState(()=>localStorage.getItem("gb_admin_token")||"");
  const [showLogin, setShowLogin] = useState(false);
  const [showForm, setShowForm]   = useState(false);
  const [editItem, setEditItem]   = useState(null);
  const [saving, setSaving]       = useState(false);
  const [filterGenre, setFilterGenre] = useState([]); // 빈 배열 = 전체
  const [filterSafety, setFilterSafety] = useState([]); // 빈 배열 = 전체
  const [search, setSearch] = useState("");
  const [selected, setSelected]   = useState(null);
  const [form, setForm] = useState({ title:"", genre:"스릴러", producer:"", distributor:"", safety:"안전", memo:"", thumbnail:"" });

  // localStorage에 저장
  const saveLocal = (newList) => {
    setList(newList);
    localStorage.setItem(LS_KEY, JSON.stringify(newList));
  };

  // GitHub에서 최신 데이터 가져오기 (백그라운드 동기화)
  const syncFromGitHub = async () => {
    setSyncing(true);
    const tryRaw = async () => {
      const r = await fetch(`https://raw.githubusercontent.com/${REPO}/main/${FILE}?t=${Date.now()}`);
      const d = await r.json();
      if (Array.isArray(d) && d.length > 0) { saveLocal(d); return true; }
      return false;
    };
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${FILE}`, {
        headers: { Accept: "application/vnd.github.v3+json" }, cache: "no-store"
      });
      const data = await res.json();
      if (data.content) {
        const decoded = JSON.parse(decodeURIComponent(escape(atob(data.content.replace(/\n/g,"")))));
        if (Array.isArray(decoded) && decoded.length > 0) { saveLocal(decoded); setSyncing(false); return; }
      }
      await tryRaw();
    } catch(e) {
      try { await tryRaw(); } catch(e2) { console.error("Sync failed:", e2); }
    }
    setSyncing(false);
  };

  useEffect(()=>{ syncFromGitHub(); },[]);

  // GitHub에 저장
  const saveToGitHub = async (newList) => {
    const fileRes = await fetch(`https://api.github.com/repos/${REPO}/contents/${FILE}`, {
      headers: { Authorization: `token ${adminToken}`, Accept: "application/vnd.github.v3+json", cache: "no-store" }
    });
    const fileData = await fileRes.json();
    if (!fileRes.ok) throw new Error(fileData.message||"파일 조회 실패");
    const saveRes = await fetch(`https://api.github.com/repos/${REPO}/contents/${FILE}`, {
      method: "PUT",
      headers: { Authorization: `token ${adminToken}`, Accept: "application/vnd.github.v3+json", "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "Update gukbap list",
        content: btoa(unescape(encodeURIComponent(JSON.stringify(newList, null, 2)))),
        sha: fileData.sha, branch: "main"
      })
    });
    if (!saveRes.ok) { const d = await saveRes.json(); throw new Error(d.message||"저장 실패"); }
  };

  const handleLogin = () => {
    if (adminPw !== "100stu!") { alert("비밀번호가 틀렸어요"); return; }
    if (!adminToken.trim()) { alert("GitHub 토큰을 입력해주세요"); return; }
    localStorage.setItem("gb_admin_token", adminToken);
    setIsAdmin(true); setShowLogin(false);
  };

  const adminAction = async (action, item, id) => {
    setSaving(true);
    try {
      let newList = [...list];
      if (action==="add") newList.unshift({ id:Date.now(), ...item, addedAt:new Date().toISOString() });
      else if (action==="edit") { const i=newList.findIndex(x=>x.id===id); if(i>=0) newList[i]={...newList[i],...item}; }
      else if (action==="delete") newList=newList.filter(x=>x.id!==id);

      // 1. 즉시 localStorage 저장 (화면 바로 반영)
      saveLocal(newList);
      setShowForm(false); setEditItem(null);
      setForm({title:"",genre:"스릴러",producer:"",distributor:"",platform:"",safety:"안전",memo:"",thumbnail:""});

      // 2. 백그라운드로 GitHub 저장
      await saveToGitHub(newList);
      alert("✅ 저장됐어요!");
    } catch(e) { alert("GitHub 저장 오류: "+e.message); }
    setSaving(false);
  };

  const openEdit = (item) => {
    setEditItem(item);
    setForm({title:item.title,genre:item.genre,producer:item.producer||"",distributor:item.distributor||"",safety:item.safety,memo:item.memo||"",thumbnail:item.thumbnail||""});
    setShowForm(true);
  };

  const SAFETY_ORDER = {"안전":0,"주의":1,"위험":2};
  const filtered = list.filter(i =>
    (filterGenre.length===0||filterGenre.includes(i.genre)) &&
    (filterSafety.length===0||filterSafety.includes(i.safety)) &&
    (!search.trim()||i.title?.includes(search.trim())||i.producer?.includes(search.trim()))
  ).sort((a,b)=>{
    const sDiff = (SAFETY_ORDER[a.safety]??99) - (SAFETY_ORDER[b.safety]??99);
    if (sDiff!==0) return sDiff;
    return (a.title||"").localeCompare(b.title||"","ko");
  });
  const genres = [...new Set(list.map(i=>i.genre))].filter(Boolean);
  const SAFETY_COLOR = {"안전":"#22c55e","주의":"#f59e0b","위험":"#ef4444"};

  return (
    <main className="max-w-7xl mx-auto px-4 py-7">
      {/* 헤더 */}
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <h1 className="text-[28px] font-extrabold tracking-tight text-gray-900 leading-tight">국밥리스트</h1>
          <p className="text-sm text-gray-500 mt-1">귤쌤이 고른 작품과 위험도예요. 들어가기 전에 자리 체크로 최근 한 달을 확인하세요.</p>
        </div>
        <div className="flex gap-2 items-center">
          {syncing&&<span className="text-xs text-gray-500">불러오는 중...</span>}
          {isAdmin && (
            <>
              <button onClick={()=>{setEditItem(null);setForm({title:"",genre:"스릴러",producer:"",distributor:"",platform:"",safety:"안전",memo:"",thumbnail:""});setShowForm(true);}}
                className="h-10 px-4 rounded-[10px] text-sm font-bold" style={{background:OR,color:"#111"}}>
                + 작품 추가
              </button>
              <button onClick={()=>setIsAdmin(false)} className="h-10 px-4 rounded-[10px] text-sm font-bold text-gray-600 border border-gray-200 bg-white">로그아웃</button>
            </>
          )}
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl px-4 py-3 mb-5 text-sm text-gray-700 flex flex-wrap gap-x-5 gap-y-1">
        <span><b className="text-emerald-700">양호</b> OTT 오리지널</span>
        <span><b className="text-amber-700">주의</b> 일반 배급 · 위험 배급사나 지상파와 공동 제작·배급</span>
        <span><b className="text-red-700">위험</b> KT알파 · 뉴 계열 · 지상파 · CJ 드라마</span>
      </div>

      <OpenRunStrip onSeatCheck={onSeatCheck}/>

      {/* 필터 */}
      {list.length>0&&(
        <div className="flex gap-2 mb-5 flex-wrap items-center">
          <MultiChipFilter
            label="위험도"
            options={["안전","주의","위험"].map(s=>({ value:s, label:SAFETY_LABEL[s], count:list.filter(i=>i.safety===s).length }))}
            selected={filterSafety}
            setSelected={setFilterSafety}
          />
          <MultiChipFilter
            label="장르"
            options={genres.map(g=>({ value:g, label:g, count:list.filter(i=>i.genre===g).length }))}
            selected={filterGenre}
            setSelected={setFilterGenre}
          />
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
            <label htmlFor="gb-search" className="sr-only">작품·제작사 검색</label>
            <input id="gb-search" type="text" placeholder="작품·제작사 검색" value={search} onChange={e=>setSearch(e.target.value)}
              className="h-10 w-52 pl-9 pr-8 text-sm bg-white rounded-[10px] border border-gray-200 outline-none focus:border-gray-400 placeholder-gray-400"/>
            {search&&(
              <button onClick={()=>setSearch("")} aria-label="검색어 지우기" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 text-xs">✕</button>
            )}
          </div>
          <button onClick={syncFromGitHub} disabled={syncing} className={FBTN+" disabled:opacity-40"}>새로고침</button>
          <span className="text-xs text-gray-500 tabular-nums">{filtered.length}개</span>
        </div>
      )}

      {/* 카드 그리드 */}
      {syncing && list.length === 0 ? (
        <div className="flex flex-col items-center py-24">
          <div className="w-8 h-8 rounded-full border-4 border-gray-200 border-t-orange-500 animate-spin mb-3"/>
          <p className="text-sm text-gray-500">목록 불러오는 중...</p>
        </div>
      ) : filtered.length===0 ? (
        <div className="flex flex-col items-center py-24 bg-white border border-gray-200 rounded-xl text-center">
          <p className="font-bold text-gray-900">{list.length>0?"조건에 맞는 작품이 없어요":"아직 등록된 작품이 없어요"}</p>
          {list.length>0&&<p className="text-sm text-gray-500 mt-1">검색어나 필터를 바꿔보세요</p>}
        </div>
      ) : (
        <div className="grid gap-4" style={{gridTemplateColumns:"repeat(auto-fill,minmax(180px,1fr))",alignItems:"stretch"}}>
          {filtered.map(item=>(
            <article key={item.id} className="group bg-white border border-gray-200 rounded-xl p-3 flex flex-col gap-2.5 hover:shadow-lg transition-shadow">
              <button onClick={()=>setSelected(selected?.id===item.id?null:item)} className="relative rounded-lg overflow-hidden bg-gray-800 block" style={{aspectRatio:"2/3"}} aria-label={`${item.title} 자세히`}>
                {item.thumbnail ? (
                  <img src={item.thumbnail} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display="none";}} className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105"/>
                ) : (
                  <div className="w-full h-full flex items-end p-3 bg-gradient-to-b from-gray-600 to-gray-900"><span className="text-white font-bold text-left">{item.title}</span></div>
                )}
                {isAdmin&&(
                  <span onClick={e=>{e.stopPropagation();openEdit(item);}} className="absolute top-2 right-2 text-xs font-bold px-2 py-1 rounded-md" style={{background:OR,color:"#111"}}>수정</span>
                )}
              </button>
              <div className="flex flex-col gap-1">
                <span className={`self-start text-xs font-bold px-2 py-0.5 rounded-md ${SAFETY_STYLE[item.safety]||SAFETY_STYLE["안전"]}`}>{SAFETY_LABEL[item.safety]||item.safety}</span>
                <span className="text-xs text-gray-500 truncate h-4">{item.memo&&item.memo.length<=24?item.memo:(/쇼박스/.test((item.producer||"")+(item.distributor||""))?"1분 30초 미만이면 양호":"")}</span>
              </div>
              <div>
                <p className="text-[15px] font-bold text-gray-900 leading-snug line-clamp-2" style={{minHeight:"2.6em"}}>{item.title}</p>
                <p className="text-xs text-gray-500 truncate mt-0.5">{[item.genre,item.distributor].filter(Boolean).join(" · ")}</p>
              </div>
              <button onClick={()=>onSeatCheck&&onSeatCheck(item.title)} className="mt-auto h-10 rounded-[10px] border border-gray-200 bg-white text-sm font-bold text-gray-900 hover:border-gray-400">자리 체크</button>
            </article>
          ))}
        </div>
      )}

      {/* 하단 상세 */}
      {selected&&(
        <div className="fixed inset-x-0 bottom-0 z-40 p-4 pb-6">
          <div className="max-w-2xl mx-auto bg-white rounded-2xl p-5 shadow-2xl border border-gray-200">
            <div className="flex gap-4">
              {selected.thumbnail&&<img src={selected.thumbnail} alt="" className="w-16 h-24 object-cover object-top rounded-lg flex-shrink-0"/>}
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <p className="text-base font-bold text-gray-900">{selected.title}</p>
                  <button onClick={()=>setSelected(null)} aria-label="닫기" className="text-gray-400 hover:text-gray-700 text-lg flex-shrink-0">✕</button>
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${SAFETY_STYLE[selected.safety]||SAFETY_STYLE["안전"]}`}>{SAFETY_LABEL[selected.safety]||selected.safety}</span>
                  {selected.genre&&<span className="text-xs px-2 py-0.5 rounded-md font-bold bg-gray-100 text-gray-700">{selected.genre}</span>}
                </div>
                {selected.producer&&<p className="text-sm text-gray-600">제작 {selected.producer}</p>}
                {selected.distributor&&<p className="text-sm text-gray-600">배급 {selected.distributor}</p>}
                {selected.memo&&<p className="text-sm text-gray-600 mt-2 leading-relaxed">{selected.memo}</p>}
                <button onClick={()=>onSeatCheck&&onSeatCheck(selected.title)} className="mt-3 h-10 px-4 rounded-[10px] text-sm font-bold" style={{background:OR,color:"#111"}}>이 작품 자리 체크</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 관리자 로그인 */}
      {showLogin&&(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={()=>setShowLogin(false)}>
          <div className="bg-white rounded-3xl p-6 w-80 shadow-2xl space-y-3" onClick={e=>e.stopPropagation()}>
            <h3 className="text-sm font-black text-gray-900">🔐 관리자 로그인</h3>
            <input type="password" value={adminPw} onChange={e=>setAdminPw(e.target.value)}
              placeholder="관리자 비밀번호" className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm outline-none"/>
            <input type="password" value={adminToken} onChange={e=>setAdminToken(e.target.value)}
              placeholder="GitHub 토큰 (ghp_...)" className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm outline-none font-mono"/>
            <p className="text-xs text-gray-400">토큰은 이 브라우저에만 저장돼요</p>
            <div className="flex gap-2">
              <button onClick={handleLogin} className="flex-1 py-2.5 rounded-xl text-sm font-black text-white" style={{background:"#FF6A00"}}>입장</button>
              <button onClick={()=>setShowLogin(false)} className="flex-1 py-2.5 rounded-xl text-sm font-bold text-gray-500 bg-gray-100">취소</button>
            </div>
          </div>
        </div>
      )}

      {/* 작품 폼 */}
      {showForm&&(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-3xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between">
              <h3 className="text-sm font-black text-gray-900">{editItem?"작품 수정":"작품 추가"}</h3>
              <button onClick={()=>setShowForm(false)} className="w-7 h-7 flex items-center justify-center rounded-full bg-gray-100 text-gray-500">✕</button>
            </div>
            <div className="p-5 space-y-3">
              {[
                {label:"작품명 *", key:"title", placeholder:"예: 더 글로리"},
                {label:"제작사", key:"producer", placeholder:"예: 화앤담픽처스"},
                {label:"배급사", key:"distributor", placeholder:"예: 넷플릭스"},
                {label:"썸네일 URL", key:"thumbnail", placeholder:"https://..."},
              ].map(f=>(
                <div key={f.key}>
                  <label className="text-xs font-black text-gray-600 block mb-1">{f.label}</label>
                  <input value={form[f.key]} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))}
                    placeholder={f.placeholder} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-orange-300"/>
                </div>
              ))}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-gray-600 block mb-1">장르</label>
                  <select value={form.genre} onChange={e=>setForm(p=>({...p,genre:e.target.value}))}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none bg-white">
                    {GENRES.map(g=><option key={g}>{g}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-black text-gray-600 block mb-1">위험도</label>
                  <select value={form.safety} onChange={e=>setForm(p=>({...p,safety:e.target.value}))}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none bg-white">
                    {["안전","주의","위험"].map(s=><option key={s} value={s}>{SAFETY_LABEL[s]}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-black text-gray-600 block mb-1">메모</label>
                <textarea value={form.memo} onChange={e=>setForm(p=>({...p,memo:e.target.value}))}
                  placeholder="특이사항 등" rows={3}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none resize-none focus:border-orange-300"/>
              </div>
              <div className="flex gap-2 pt-1">
                <button onClick={()=>adminAction(editItem?"edit":"add",form,editItem?.id)} disabled={!form.title.trim()||saving}
                  className="flex-1 py-2.5 rounded-xl text-sm font-black text-white disabled:opacity-40" style={{background:"#FF6A00"}}>
                  {saving?"저장 중...":editItem?"수정 완료":"추가"}
                </button>
                {editItem&&<button onClick={()=>{if(window.confirm("삭제할까요?"))adminAction("delete",null,editItem.id);}} disabled={saving}
                  className="px-4 py-2.5 rounded-xl text-sm font-bold text-red-500 bg-red-50">삭제</button>}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};

// ─────────────────────────────────────────────
// 조회수 추이 (서버가 매일 기록)
// ─────────────────────────────────────────────
const trackIds = ids => { const v=[...new Set(ids)].filter(Boolean).slice(0,300); if(!v.length) return Promise.resolve(); return fetch("/api/views",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ids:v})}).catch(()=>{}); };
// 추이는 하루 한 번만 바뀌므로 오늘 받아온 건 브라우저에 저장해 두고 다시 묻지 않음 (서버 저장소 사용량 절약)
const TREND_CACHE = "gb_trend_cache";
const useTrends = (ids, tick=0) => {
  const [state, setState] = useState({ enabled:null, series:{} });
  const key = [...new Set(ids)].filter(Boolean).slice(0,200).join(",");
  useEffect(()=>{
    if (!key) return;
    let off=false;
    const today = new Date(Date.now()+9*3600000).toISOString().slice(0,10);
    let cache = {}; try { const c = JSON.parse(localStorage.getItem(TREND_CACHE)||"{}"); if (c.date===today) cache = c.series||{}; } catch {}
    const want = key.split(",");
    const miss = want.filter(id=>!(id in cache));
    const show = (enabled) => { if(!off) setState({ enabled, series:Object.fromEntries(want.map(id=>[id,cache[id]||[]])) }); };
    if (!miss.length) { show(true); return; }
    fetch(`/api/views?ids=${miss.join(",")}`).then(r=>r.json()).then(d=>{
      if (d.enabled===false) { if(!off) setState({ enabled:false, series:{} }); return; }
      Object.assign(cache, d.series||{});
      // 기록이 아직 없는 영상은 저장하지 않아서, 오늘 첫 기록이 생기면 다음에 다시 받아옴
      const keep = Object.fromEntries(Object.entries(cache).filter(([,v])=>v&&v.length));
      try { localStorage.setItem(TREND_CACHE, JSON.stringify({ date:today, series:keep })); } catch {}
      show(true);
    }).catch(()=>{});
    return ()=>{ off=true; };
  },[key,tick]);
  return state;
};
const trendKind = pts => {
  if (!pts || pts.length<3) return { label: pts&&pts.length ? `기록 중 · ${pts.length}일째` : "기록 시작", cls:"text-gray-400", color:"#9CA3AF" };
  const v = pts.map(p=>p[1]); const steps = v.slice(1).map((x,i)=>Math.max(0,x-v[i]));
  const avg = steps.reduce((a,b)=>a+b,0)/steps.length; const last = steps[steps.length-1];
  const r = avg>0 ? last/avg : 0;
  return r>0.8 ? { label:"오르는 중", cls:"text-red-600", color:"#DC2626" } : r>0.25 ? { label:"둔화", cls:"text-amber-600", color:"#D97706" } : { label:"멈춤", cls:"text-gray-500", color:"#6B7280" };
};
const Spark = ({ pts }) => {
  const k = trendKind(pts);
  if (!pts || pts.length<2) return <span className={`text-xs font-bold whitespace-nowrap ${k.cls}`}>{k.label}</span>;
  const v = pts.map(p=>p[1]); const mn=Math.min(...v), mx=Math.max(...v), W=56, H=18;
  const d = v.map((x,i)=>`${(i/(v.length-1)*W).toFixed(1)},${(H-1-(mx===mn?0.5:(x-mn)/(mx-mn))*(H-2)).toFixed(1)}`).join(" ");
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap" title={pts.map(p=>`${p[0].slice(5)} ${fmtViews(p[1])}`).join("\n")}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><polyline points={d} fill="none" stroke={k.color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"/></svg>
      <span className={`text-xs font-bold ${k.cls}`}>{k.label}</span>
    </span>
  );
};

// ─────────────────────────────────────────────
// 오픈런: 곧 공개되는 OTT 오리지널 (TMDB, 서버에서 12시간 캐시)
// ─────────────────────────────────────────────
const OpenRunStrip = ({ onSeatCheck }) => {
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(()=>{
    fetch("/api/upcoming?v=3").then(r=>r.json()).then(d=>{ if (d.items) setItems(d.items); else setFailed(true); }).catch(()=>setFailed(true));
  },[]);
  const dday = date => { const kst=new Date(Date.now()+9*3600000).toISOString().slice(0,10); const n=Math.round((new Date(date)-new Date(kst))/86400000); return n<=0?"오늘 공개":`D-${n}`; };
  return (
    <section className="bg-white border border-gray-200 rounded-xl p-4 mb-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <h2 className="text-base font-extrabold text-gray-900">오픈런 <span className="text-sm font-medium text-gray-500">· 곧 공개되는 OTT 오리지널</span></h2>
        <span className="text-xs text-gray-500">TMDB 기준 · 하루 두 번 자동 갱신</span>
      </div>
      {failed ? <p className="text-sm text-gray-500">공개 예정 작품을 불러오지 못했어요. 잠시 후 다시 열어주세요.</p>
      : items===null ? <p className="text-sm text-gray-500">불러오는 중...</p>
      : items.length===0 ? <p className="text-sm text-gray-500">앞으로 120일 안에 공개 예정인 작품이 없어요.</p>
      : (
        <div className="flex gap-3 overflow-x-auto pb-1">
          {items.map(x=>(
            <div key={x.id} className="flex-shrink-0 w-[132px] flex flex-col gap-1.5">
              <div className="relative rounded-lg overflow-hidden bg-gradient-to-b from-gray-600 to-gray-900" style={{aspectRatio:"2/3"}}>
                {x.poster&&<img src={x.poster} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display="none";}} className="w-full h-full object-cover"/>}
                <span className="absolute top-1.5 left-1.5 text-xs font-extrabold px-1.5 py-0.5 rounded" style={{background:OR,color:"#111"}}>{dday(x.date)}</span>
              </div>
              <p className="text-sm font-bold text-gray-900 leading-snug line-clamp-2" style={{minHeight:"2.5em"}}>{x.title}</p>
              <p className="text-xs text-gray-500">{x.platform} · {x.date.slice(5).replace("-",".")}</p>
              <div className="flex items-center gap-1.5">
                <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${SAFETY_STYLE[x.safety]}`}>{SAFETY_LABEL[x.safety]}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

// ─────────────────────────────────────────────
// 발굴 레이더: 드라마/영화 레퍼런스 채널에서 평소보다 유독 튄 영상
// 배수 = 영상 조회수 ÷ 그 채널 최근 50개 영상 조회수의 중간값
// 채널 1곳당 유튜브 사용량 2 (playlistItems 1 + videos 1)
// ─────────────────────────────────────────────
const RADAR_KEY = "gb_radar";
const median = arr => { const a=[...arr].sort((x,y)=>x-y); const m=Math.floor(a.length/2); return a.length? (a.length%2?a[m]:(a[m-1]+a[m])/2) : 0; };
const norm = t => (t||"").replace(/[\s:·.,!?'"#\-~()[\]]/g,"").toLowerCase();

const RadarTab = ({ apiKey, geminiKey, refChannels, saveRefChannels, cards, onSeatCheck, onOpenSettings, onGoChannels }) => {
  // 작품 인식 결과: { 영상ID: { w:작품명|null, s:1(썸네일·메타 확인) | 3(영상 내용까지 확인) } }
  const [ident, setIdent] = useState(()=>{ try { return JSON.parse(localStorage.getItem("gb_ident8")||"{}"); } catch { return {}; } });
  const identRef = useRef(ident);
  const [idBusy, setIdBusy] = useState(false);
  const [idMsg, setIdMsg] = useState("");
  const [openG, setOpenG] = useState({}); // 작품별 보기에서 펼친 작품
  const [data, setData] = useState(()=>{ try { return JSON.parse(localStorage.getItem(RADAR_KEY)||"null"); } catch { return null; } });
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState("");
  const [err, setErr] = useState("");
  const [view, setView] = useState("work");
  const [days, setDays] = useState(30);
  const [minMult, setMinMult] = useState(3);
  const [works, setWorks] = useState(()=>{ try { return JSON.parse(localStorage.getItem("gukbap_list")||"[]"); } catch { return []; } });

  // 국밥리스트는 열 때마다 최신으로 (브라우저에 남은 예전 목록 때문에 새로 넣은 작품을 못 찾는 일 방지)
  useEffect(()=>{
    fetch(`https://raw.githubusercontent.com/100hoone/zeroclip/main/gukbap.json?t=${Date.now()}`).then(r=>r.json()).then(d=>{ if(Array.isArray(d)&&d.length){ setWorks(d); try{ localStorage.setItem("gukbap_list",JSON.stringify(d)); }catch{} } }).catch(()=>{});
  },[]);

  // 드라마/영화 채널: 등록할 때 고른 카테고리, 없으면 그 채널 카드들 중 가장 많은 카테고리
  const dramaChannels = useMemo(()=>refChannels.filter(ch=>{
    if (ch.category && ch.category!=="전체") return ch.category==="드라마/영화";
    const cnt = {}; cards.filter(c=>c.channel===ch.name).forEach(c=>{ cnt[c.mainCat]=(cnt[c.mainCat]||0)+1; });
    const top = Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0]?.[0];
    return top==="드라마/영화";
  }),[refChannels,cards]);

  const run = async () => {
    if (!apiKey||!apiKey.startsWith("AIza")) { setErr("nokey"); return; }
    setBusy(true); setErr("");
    const hits = []; let done = 0; let updated = [...refChannels]; let quota = false;
    for (const ch of dramaChannels) {
      setProg(`${++done}/${dramaChannels.length} · ${ch.name||""}`);
      try {
        let id = ch.id;
        if (!id && ch.url) { id = await resolveChannelId(ch.url, apiKey); if (id) updated = updated.map(r=>r.url===ch.url?{...r,id}:r); }
        if (!id) continue;
        const ids = await fetchRecentVideoIds(id, 50, apiKey);
        if (!ids.length) continue;
        const vr = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.join(",")}&key=${apiKey}`);
        const vd = await vr.json();
        if (vd.error) { if (vd.error.errors?.[0]?.reason==="quotaExceeded") { quota=true; break; } continue; }
        const vids = (vd.items||[]).map(v=>({
          id:v.id, title:v.snippet.title, tags:(v.snippet.tags||[]).join(" "), desc:(v.snippet.description||"").slice(0,1000), channel:v.snippet.channelTitle, chId:v.snippet.channelId,
          thumb:v.snippet.thumbnails?.medium?.url||"", views:parseInt(v.statistics?.viewCount||0),
          days:Math.max(0,Math.floor((Date.now()-new Date(v.snippet.publishedAt))/86400000)),
        }));
        const med = median(vids.map(v=>v.views).filter(Boolean));
        if (!med) continue;
        vids.forEach(v=>{ if (v.days<=30) hits.push({...v, mult:+(v.views/med).toFixed(1), med}); });
      } catch(e) { if (/quota/i.test(e.message)) { quota=true; break; } }
    }
    if (updated.some((r,i)=>r.id!==refChannels[i]?.id)) saveRefChannels(updated);
    const next = { at:new Date().toISOString(), channels:dramaChannels.length, hits };
    trackIds(hits.filter(h=>h.mult>=2).sort((a,b)=>b.mult-a.mult).map(h=>h.id));
    setData(next); try { localStorage.setItem(RADAR_KEY, JSON.stringify(next)); } catch {}
    if (quota) setErr("quota");
    setBusy(false); setProg("");
  };

  // 작품 찾기: 제목·태그에 국밥리스트 작품명이 들어 있으면 그 작품 (긴 이름 먼저)
  const workIndex = useMemo(()=>works.map(w=>({ w, key:norm(searchName(w.title)) })).filter(x=>x.key.length>=2).sort((a,b)=>b.key.length-a.key.length),[works]);
  // 설명란에 "프로그램: 젊은이의 양지", "작품명 : ○○", "드라마 《○○》" 같이 적힌 작품명
  const descWork = d => {
    const m = (d||"").match(/(?:프로그램|작품명|작품|드라마|영화|원작|출처)\s*[:：|]\s*[《<「『"']?([^\n《》<>「」『』"'#|/,]{2,30})/) || (d||"").match(/[《「『]([^》」』\n]{2,30})[》」』]/);
    return m ? m[1].trim() : null;
  };
  const matchList = name => { const k = norm(searchName(name)); return k.length>=2 ? workIndex.find(x=>x.key===k||(x.key.length>=3&&k.startsWith(x.key)&&k.length-x.key.length<=4))?.w : null; };
  // 해시태그·괄호 속 작품명 후보 (#재혼황후, 『재혼황후』). 플랫폼·장르 같은 흔한 태그는 제외
  const GENERIC = /^(드라마|영화|쇼츠|shorts|short|드라마추천|영화추천|드라마리뷰|영화리뷰|넷플릭스|netflix|디즈니플러스|디즈니|disney|쿠팡플레이|티빙|tving|웨이브|wavve|왓챠|kdrama|kmovie|드라마요약|영화요약|결말|리뷰|추천|명장면|레전드|몰아보기|ott|tvn|jtbc|sbs|kbs|mbc|ena|mbn|로맨스|스릴러|코미디|액션|범죄|공포|사극|판타지|복수|막장|웹툰원작)$/i;
  const candOf = h => {
    const txt = h.title||""; // 설명란 해시태그는 다른 인기작 이름을 도배하는 경우가 많아 제외
    const tags = [...txt.matchAll(/#([^\s#,.!?]{2,30})/g)].map(m=>m[1].replace(/_/g," ")).filter(t=>!GENERIC.test(t)&&!/^\d+$/.test(t));
    const br = [...(h.title||"").matchAll(/[《「『\[<]([^》」』\]>]{2,30})[》」』\]>]/g)].map(m=>m[1].trim());
    return [...new Set([...br, ...tags])].slice(0,6);
  };
  const findWork = v => {
    const fix = ident[v.id];
    if (fix?.locked) { if (!fix.w) return null; const hit = matchList(fix.w); return hit ? { ...hit, ai:true, how:"직접 수정" } : { title:fix.w, thumbnail:fix.poster||"", kind:fix.kind||"", year:fix.year||"", ai:true, how:"직접 수정", external:true }; }
    // 제목에 작품명이 있을 때만 바로 연결 (태그는 노출용으로 다른 인기작 이름을 넣는 경우가 많아 믿지 않음)
    const t = norm(v.title); const w = workIndex.find(x=>t.includes(x.key))?.w;
    if (w) return w;
    const ai = ident[v.id]; if (!ai?.w) return null;
    const hit = matchList(ai.w);
    return hit ? { ...hit, ai:true, how:ai.src } : { title:ai.w, thumbnail:ai.poster||"", kind:ai.kind||"", year:ai.year||"", ai:true, how:ai.src, external:true };
  };
  // 찾은 이름을 확인: 국밥리스트에 있으면 그대로, 아니면 TMDB에 실제로 있는 작품인지 확인하고 정식 제목·포스터를 붙임
  const verifyNames = async (names) => {
    const ask = [...new Set(names.filter(n=>n && !matchList(n)))];
    if (!ask.length) return {};
    try { const r = await fetch("/api/identify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:"verify",names:ask})}); const d = await r.json(); return d.verified||{}; } catch { return {}; }
  };
  const settle = (name, ver, needExact) => {
    if (!name) return null;
    if (matchList(name)) return { w:name };
    const v = ver[name];
    if (v && v.exact) return { w:v.title, poster:v.poster, kind:v.kind, year:v.year }; // TMDB 작품명과 정확히 같을 때만
    return null; // TMDB에 없는 작품이면 미확인으로 둠
  };

  const list = (data?.hits||[]).filter(h=>h.days<=days && h.mult>=minMult).map(h=>({...h, work:findWork(h)})).sort((a,b)=>b.mult-a.mult);
  const groups = useMemo(()=>{
    const m = new Map();
    list.forEach(h=>{
      const k = h.work ? "w:"+h.work.title : "v:"+h.id;
      if (!m.has(k)) m.set(k,{ key:k, work:h.work, hits:[] });
      m.get(k).hits.push(h);
    });
    return [...m.values()].map(g=>({...g, top:g.hits[0], chs:[...new Set(g.hits.map(h=>h.channel))], newest:Math.min(...g.hits.map(h=>h.days))})).sort((a,b)=>b.top.mult-a.top.mult);
  // eslint-disable-next-line
  },[data,days,minMult,works,ident]);
  const trends = useTrends(list.map(h=>h.id));
  const unknownAll = (data?.hits||[]).filter(h=>h.mult>=2).map(h=>({...h, work:findWork(h)})).filter(h=>!h.work);
  const unknown = list.filter(h=>!h.work && ((ident[h.id]?.s||0)<3 || !ident[h.id]?.p));
  const saveIdent = next => { identRef.current = next; setIdent(next); try { localStorage.setItem("gb_ident8", JSON.stringify(next)); } catch {} };
  const callId = async (mode, items) => {
    const r = await fetch("/api/identify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ key:geminiKey, mode, items:items.map(h=>({id:h.id,title:h.title,desc:h.desc||"",tags:h.tags||""})), works:works.map(w=>searchName(w.title)) })});
    const d = await r.json(); if (!r.ok) throw new Error(d.error||"실패"); return d.results||[];
  };
  // 1·2차(썸네일+제목·설명·태그) → 3차(영상 내용) 순서로, 배수 높은 영상부터
  const identify = async (pool) => {
    const targets = [...pool].sort((a,b)=>b.mult-a.mult);
    setIdBusy(true); setIdMsg("");
    let found = 0;
    try {
      // 0차: 설명란("프로그램: ○○", 《○○》)과 유튜브 "프로그램" 정보 (키 필요 없음)
      const s0 = targets.filter(h=>!identRef.current[h.id]?.p).slice(0,96);
      for (let i=0;i<s0.length;i+=12) {
        setIdMsg(`작품 찾는 중 · 설명란·유튜브 프로그램 정보 확인 ${Math.min(i+12,s0.length)}/${s0.length}`);
        const chunk = s0.slice(i,i+12);
        const res = await callId("page", chunk);
        const pg = Object.fromEntries(res.map(o=>[o.id,o.work]));
        const ver = await verifyNames(chunk.flatMap(h=>[pg[h.id], descWork(h.desc), ...candOf(h)]));
        const next = { ...identRef.current };
        chunk.forEach(h=>{
          let got = null, src = "";
          const tagHit = candOf(h).map(c=>settle(c, ver, true)).find(Boolean);
          if (tagHit) { got = tagHit; src = "해시태그·제목"; }
          else if ((got = settle(pg[h.id], ver, false))) src = "유튜브 정보";
          else if ((got = settle(descWork(h.desc), ver, false))) src = "설명란";
          const prev = next[h.id]||{};
          next[h.id] = got ? { ...got, s:3, p:true, src } : { ...prev, w:prev.w||null, s:prev.s||0, p:true };
          if (got) found++;
        });
        saveIdent(next);
      }
      if (!isValidGeminiKey(geminiKey)) {
        const left = targets.filter(h=>!identRef.current[h.id]?.w).length;
        setIdMsg(`작품 ${found}개를 찾았어요.${left?` 나머지 ${left}개는 설정에서 Gemini 키를 넣으면 썸네일·영상 내용으로 더 찾아요.`:""}`);
        setIdBusy(false); return;
      }
      const s1 = targets.filter(h=>{ const x=identRef.current[h.id]; return !x?.w && !(x?.s>=1); }).slice(0,36);
      for (let i=0;i<s1.length;i+=12) {
        setIdMsg(`작품 찾는 중 · 썸네일·제목 확인 ${Math.min(i+12,s1.length)}/${s1.length}`);
        const res = await callId("meta", s1.slice(i,i+12));
        const ver = await verifyNames(res.map(o=>o.work));
        const next = { ...identRef.current };
        res.forEach(o=>{ const got = settle(o.work, ver, false); next[o.id] = { ...next[o.id], ...(got||{w:null}), s:1, src:({logo:"썸네일 로고",text:"제목·설명",story:"설명란 줄거리"})[o.basis]||"썸네일·제목" }; if (got) found++; });
        saveIdent(next);
      }
      const s3 = targets.filter(h=>{ const x=identRef.current[h.id]; return x && !x.w && x.s<3; }).slice(0,6);
      for (let i=0;i<s3.length;i++) {
        setIdMsg(`작품 찾는 중 · 영상 내용 확인 ${i+1}/${s3.length}`);
        try {
          const [o] = await callId("video", [s3[i]]);
          const got = settle(o?.work, await verifyNames([o?.work]), false);
          saveIdent({ ...identRef.current, [s3[i].id]: { ...identRef.current[s3[i].id], ...(got||{w:null}), s:3, src:"영상 내용" } });
          if (got) found++;
        } catch(e) { if (/키|크레딧/.test(e.message)) throw e; saveIdent({ ...identRef.current, [s3[i].id]: { ...identRef.current[s3[i].id], w:null, s:3 } }); }
      }
      const left = targets.filter(h=>{ const x=identRef.current[h.id]; return !x || (!x.w && x.s<3); }).length;
      setIdMsg(`작품 ${found}개를 새로 찾았어요.${left?` 아직 확인 못 한 영상 ${left}개는 "남은 영상 작품 찾기"를 눌러주세요.`:""}`);
    } catch(e) { setIdMsg(e.message); }
    setIdBusy(false);
  };
  // "지금 업데이트"를 눌러 새로 확인했을 때만 자동으로 작품 찾기 (새로고침·화면 이동으로는 실행하지 않음)
  const lastAuto = useRef(data?.at||"");
  useEffect(()=>{
    if (!data?.at || busy || idBusy || lastAuto.current===data.at || !works.length) return;
    lastAuto.current = data.at;
    if (unknownAll.some(h=>(identRef.current[h.id]?.s||0)<3 || !identRef.current[h.id]?.p)) identify(unknownAll);
  // eslint-disable-next-line
  },[data?.at, busy, works.length]);

  // 작품 직접 고치기: 이름을 넣으면 그 작품으로 고정, 비우면 미확인으로 고정. 이후 자동 인식이 덮어쓰지 않음
  const fixWork = async (hits, cur) => {
    const name = window.prompt(`이 영상들의 작품명을 입력하세요.\n비워두고 확인을 누르면 "작품 미확인"으로 둬요.`, cur||"");
    if (name===null) return;
    const n = name.trim();
    let entry = { w:null, locked:true, s:9, p:true };
    if (n) { const ver = await verifyNames([n]); const v = ver[n]; const hit = matchList(n); entry = { w: hit ? hit.title : (v?.title||n), poster:v?.poster||"", kind:v?.kind||"", year:v?.year||"", locked:true, s:9, p:true }; }
    const next = { ...identRef.current }; hits.forEach(h=>{ next[h.id] = entry; }); saveIdent(next);
  };
  // 채널 바로가기: 등록할 때 넣은 채널 주소 → 채널 ID 순서
  const chUrl = h => { const r = refChannels.find(c=>c.name===h.channel); return r?.url || (h.chId?`https://www.youtube.com/channel/${h.chId}/shorts`:`https://www.youtube.com/results?search_query=${encodeURIComponent(h.channel)}`); };
  const ChLink = ({h, cls}) => <a href={chUrl(h)} target="_blank" rel="noopener noreferrer" className={`hover:underline hover:text-orange-700 ${cls||""}`} title={`${h.channel} 채널로 가기`}>{h.channel}</a>;
  const seg = (on) => `h-10 px-3.5 text-sm font-bold rounded-[10px] border transition-colors ${on?"bg-gray-900 border-gray-900 text-white":"bg-white border-gray-200 text-gray-700 hover:border-gray-400"}`;
  const multCls = m => m>=10?"text-red-600":m>=5?"text-orange-700":"text-gray-900";
  const Fresh = ({d}) => d<7 ? <span className="ml-1.5 text-xs font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 whitespace-nowrap">집계 중</span> : null;

  return (
    <main className="max-w-7xl mx-auto px-4 py-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-extrabold tracking-tight text-gray-900 leading-tight">발굴 레이더</h1>
          <p className="text-sm text-gray-500 mt-1">드라마/영화로 등록한 채널 {dramaChannels.length}곳에서 평소보다 유독 튄 영상만 모았어요.{data?.at?` 마지막 확인 ${calcDaysAgoText(data.at)}`:""}</p>
        </div>
        <button onClick={run} disabled={busy||dramaChannels.length===0} className="h-10 px-4 rounded-[10px] bg-gray-900 text-white text-sm font-bold hover:bg-black disabled:opacity-50 flex items-center gap-2">
          {busy&&<span className="w-3 h-3 rounded-full border-2 border-white/40 border-t-white animate-spin"/>}
          {busy?`확인 중 ${prog}`:"지금 업데이트"}
        </button>
      </div>

      {err==="nokey"&&<div className="mt-4 bg-white border border-red-200 rounded-xl p-4 text-sm">유튜브 API 키가 필요해요. <button onClick={onOpenSettings} className="font-bold text-orange-700 hover:underline">설정에서 연결하기</button></div>}
      {err==="quota"&&<div className="mt-4 bg-white border border-red-200 rounded-xl p-4 text-sm">오늘 유튜브 무료 사용량을 다 써서 일부 채널만 확인했어요. 매일 오후 4~5시(한국 시간)에 초기화돼요.</div>}

      {dramaChannels.length===0 ? (
        <div className="mt-5 bg-white border border-gray-200 rounded-xl p-8 text-center">
          <p className="font-bold text-gray-900">드라마/영화 카테고리로 등록한 레퍼런스 채널이 없어요</p>
          <p className="text-sm text-gray-500 mt-1">채널을 추가할 때 카테고리를 드라마/영화로 고르면 레이더에 들어와요.</p>
          <button onClick={onGoChannels} className="mt-4 h-10 px-4 rounded-[10px] text-sm font-bold" style={{background:OR,color:"#111"}}>레퍼런스 채널로 가기</button>
        </div>
      ) : !data ? (
        <div className="mt-5 bg-white border border-gray-200 rounded-xl p-8 text-center">
          <p className="font-bold text-gray-900">아직 확인한 적이 없어요</p>
          <p className="text-sm text-gray-500 mt-1">지금 업데이트를 누르면 채널마다 최근 50개 영상을 보고 튄 영상을 찾아요. 채널 1곳에 유튜브 사용량 2만 써요.</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 mt-5 mb-4">
            <button className={seg(view==="work")} onClick={()=>setView("work")} aria-pressed={view==="work"}>작품별로 묶기</button>
            <button className={seg(view==="video")} onClick={()=>setView("video")} aria-pressed={view==="video"}>영상별로 보기</button>
            <span aria-hidden="true" className="w-px h-6 bg-gray-200 mx-1"/>
            <label htmlFor="rd-days" className="sr-only">기간</label>
            <select id="rd-days" value={days} onChange={e=>setDays(+e.target.value)} className={FBTN+" appearance-none pr-8 bg-no-repeat"} style={{backgroundImage:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%230B1220' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E\")",backgroundPosition:"right 12px center"}}>
              <option value={7}>최근 7일</option><option value={14}>최근 14일</option><option value={30}>최근 30일</option>
            </select>
            <label htmlFor="rd-mult" className="sr-only">배수 기준</label>
            <select id="rd-mult" value={minMult} onChange={e=>setMinMult(+e.target.value)} className={FBTN+" appearance-none pr-8 bg-no-repeat"} style={{backgroundImage:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%230B1220' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E\")",backgroundPosition:"right 12px center"}}>
              <option value={2}>2배 이상</option><option value={3}>3배 이상</option><option value={5}>5배 이상</option><option value={10}>10배 이상</option>
            </select>
            <span className="text-xs text-gray-500 tabular-nums">{view==="work"?`${groups.length}개 작품`:`${list.length}개 영상`}</span>
            <div className="flex-1"/>
            {(unknown.length>0||idBusy)&&(
              <button onClick={()=>identify(unknown)} disabled={idBusy} className={FBTN+" disabled:opacity-50"} title="썸네일 하단 작품 로고·배우 얼굴로 작품을 찾아요 (Gemini)">
                {idBusy&&<span className="w-3 h-3 rounded-full border-2 border-gray-300 border-t-gray-900 animate-spin"/>}
                {idBusy?"작품 찾는 중...":"남은 영상 작품 찾기"}
              </button>
            )}
          </div>
          {idMsg&&<p className="text-sm text-gray-700 bg-white border border-gray-200 rounded-[10px] px-3.5 py-2.5 mb-3 flex items-center gap-2">{idBusy&&<span className="w-3 h-3 rounded-full border-2 border-gray-300 border-t-gray-900 animate-spin flex-shrink-0"/>}{idMsg}</p>}

          <section className="bg-white border border-gray-200 rounded-xl overflow-x-auto">
            {list.length===0 ? <p className="text-sm text-gray-500 p-8 text-center">조건에 맞는 영상이 없어요. 배수 기준을 낮춰보세요.</p>
            : view==="work" ? (
              <table className="w-full text-sm min-w-[760px]">
                <thead><tr className="text-left text-xs text-gray-500 border-b border-gray-200">
                  <th className="py-2.5 pl-4 font-bold">작품</th><th className="py-2.5 font-bold">튄 채널</th><th className="py-2.5 font-bold text-right">최고 배수</th><th className="py-2.5 font-bold text-right">최근 영상</th><th className="py-2.5 pl-6 font-bold">추이</th><th className="py-2.5 pr-4"></th>
                </tr></thead>
                <tbody>{groups.map(g=>(<React.Fragment key={g.key}>
                  <tr className={`align-middle ${openG[g.key]?"":"border-b border-gray-100"}`}>
                    <td className="py-3 pl-4 pr-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {g.work
                          ? <div className="w-10 flex-shrink-0 rounded bg-gray-700 overflow-hidden" style={{aspectRatio:"2/3"}}>{g.work.thumbnail&&<img src={g.work.thumbnail} alt="" className="w-full h-full object-cover" onError={e=>{e.currentTarget.style.display="none";}}/>}</div>
                          : <a href={`https://www.youtube.com/shorts/${g.top.id}`} target="_blank" rel="noopener noreferrer" className="w-10 flex-shrink-0 rounded bg-gray-700 overflow-hidden" style={{aspectRatio:"2/3"}}>{g.top.thumb&&<img src={g.top.thumb} alt="" className="w-full h-full object-cover" onError={e=>{e.currentTarget.style.display="none";}}/>}</a>}
                        <div className="min-w-0">
                          {g.work ? <>
                            <p className="font-bold text-gray-900">{g.work.title} <button onClick={()=>fixWork(g.hits, g.work.title)} className="ml-1 text-xs font-bold text-gray-400 hover:text-gray-900 underline">수정</button></p>
                            <p className="text-xs text-gray-500 leading-snug">{g.work.external?[g.work.year,g.work.kind].filter(Boolean).join(" ")||"작품 정보 없음":[g.work.producer&&`제작 ${g.work.producer}`, g.work.distributor&&`배급 ${g.work.distributor}`].filter(Boolean).join(" · ")}</p>
                            <span className="inline-flex gap-1 mt-1">
                              {!g.work.external&&<span className={`text-xs font-bold px-1.5 py-0.5 rounded ${SAFETY_STYLE[g.work.safety]||SAFETY_STYLE["안전"]}`}>{SAFETY_LABEL[g.work.safety]||g.work.safety}</span>}
                              {g.work.ai&&<span className={`text-xs font-bold px-1.5 py-0.5 rounded ${["영상 내용","썸네일·제목","썸네일 로고","제목·설명","설명란 줄거리"].includes(g.work.how)?"bg-amber-50 text-amber-700":"bg-violet-50 text-violet-700"}`} title={["영상 내용","썸네일·제목","썸네일 로고","제목·설명","설명란 줄거리"].includes(g.work.how)?"AI가 추정한 작품이에요. 아래 영상을 보고 확인하세요.":"작품을 찾은 근거"}>{["영상 내용","썸네일·제목","썸네일 로고","제목·설명","설명란 줄거리"].includes(g.work.how)?`AI 추정 · ${g.work.how}`:(g.work.how||"자동 인식")}</span>}
                            </span>
                            <button onClick={()=>setOpenG(o=>({...o,[g.key]:!o[g.key]}))} className="block mt-1 text-xs font-bold text-gray-500 hover:text-gray-900" aria-expanded={!!openG[g.key]}>
                              {openG[g.key]?"▲ 영상 접기":`▼ 튄 영상 ${g.hits.length}개 보기`}
                            </button>
                          </> : <>
                            <p className="font-bold text-gray-900">작품 미확인 <button onClick={()=>fixWork(g.hits, "")} className="ml-1 text-xs font-bold text-gray-400 hover:text-gray-900 underline">직접 입력</button></p>
                            <a href={`https://www.youtube.com/shorts/${g.top.id}`} target="_blank" rel="noopener noreferrer" className="text-xs text-gray-500 hover:underline line-clamp-2">{g.top.title}</a>
                          </>}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap"><ChLink h={g.top} cls="font-bold text-gray-900"/>{g.chs.length>1&&<span className="text-gray-500 cursor-help" title={g.chs.slice(1).join("\n")}> 외 {g.chs.length-1}곳</span>}</td>
                    <td className={`py-3 pr-3 text-right font-extrabold text-lg tabular-nums whitespace-nowrap ${multCls(g.top.mult)}`}>×{g.top.mult}</td>
                    <td className="py-3 pr-3 text-right whitespace-nowrap tabular-nums text-gray-700">{g.newest===0?"오늘":`${g.newest}일 전`}<Fresh d={g.newest}/></td>
                    <td className="py-3 pl-6 pr-3">{trends.enabled===false?<span className="text-xs text-gray-400">준비 중</span>:<Spark pts={trends.series[g.top.id]}/>}</td>
                    <td className="py-3 pr-4 text-right">{g.work
                      ? <button onClick={()=>onSeatCheck(g.work.title)} className="h-9 px-3 rounded-lg border border-gray-200 text-sm font-bold hover:border-gray-400 whitespace-nowrap">자리 체크</button>
                      : <a href={`https://www.youtube.com/shorts/${g.top.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center h-9 px-3 rounded-lg border border-gray-200 text-sm font-bold hover:border-gray-400 whitespace-nowrap">영상 보기</a>}</td>
                  </tr>
                  {openG[g.key]&&(
                    <tr className="border-b border-gray-100 bg-gray-50">
                      <td colSpan={6} className="px-4 py-2">
                        <ul className="divide-y divide-gray-200">
                          {g.hits.map(h=>(
                            <li key={h.id} className="flex items-center gap-3 py-2">
                              <a href={`https://www.youtube.com/shorts/${h.id}`} target="_blank" rel="noopener noreferrer" className="flex-shrink-0"><img src={h.thumb} alt="" className="w-20 h-12 object-cover rounded-md bg-gray-200"/></a>
                              <div className="min-w-0 flex-1">
                                <a href={`https://www.youtube.com/shorts/${h.id}`} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-gray-900 hover:underline line-clamp-1">{h.title}</a>
                                <ChLink h={h} cls="text-xs text-gray-500"/>
                              </div>
                              <span className={`text-sm font-extrabold tabular-nums w-16 text-right ${multCls(h.mult)}`}>×{h.mult}</span>
                              <span className="text-sm tabular-nums text-gray-700 w-14 text-right">{fmtViews(h.views)}</span>
                              <span className="text-xs text-gray-500 w-14 text-right">{h.days===0?"오늘":`${h.days}일 전`}</span>
                              <button onClick={()=>fixWork([h], g.work?.title||"")} className="text-xs font-bold text-gray-500 hover:text-gray-900 underline w-20 text-right">이 영상만 수정</button>
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  )}
                </React.Fragment>))}</tbody>
              </table>
            ) : (
              <table className="w-full text-sm min-w-[760px]">
                <thead><tr className="text-left text-xs text-gray-500 border-b border-gray-200">
                  <th className="py-2.5 pl-4 font-bold" colSpan={2}>영상</th><th className="py-2.5 font-bold">작품</th><th className="py-2.5 font-bold text-right">배수</th><th className="py-2.5 font-bold text-right">조회수</th><th className="py-2.5 pr-3 font-bold text-right">올린 지</th><th className="py-2.5 pl-6 pr-4 font-bold">추이</th>
                </tr></thead>
                <tbody>{list.map(h=>(
                  <tr key={h.id} className="border-b border-gray-100 last:border-0">
                    <td className="py-2.5 pl-4 w-24"><a href={`https://www.youtube.com/shorts/${h.id}`} target="_blank" rel="noopener noreferrer"><img src={h.thumb} alt="" className="w-20 h-12 object-cover rounded-md bg-gray-200"/></a></td>
                    <td className="py-2.5 pr-3"><a href={`https://www.youtube.com/shorts/${h.id}`} target="_blank" rel="noopener noreferrer" className="font-bold text-gray-900 hover:underline line-clamp-1">{h.title}</a><ChLink h={h} cls="text-xs text-gray-500"/></td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">{h.work?<>{h.work.title}{h.work.ai&&<span className="ml-1 text-xs font-bold text-violet-700">{h.work.how==="직접 수정"?"수정":"AI"}</span>}</>:<span className="text-gray-400">미확인</span>} <button onClick={()=>fixWork([h], h.work?.title||"")} className="ml-1 text-xs font-bold text-gray-400 hover:text-gray-900 underline">{h.work?"수정":"입력"}</button></td>
                    <td className={`py-2.5 pr-3 text-right font-extrabold tabular-nums ${multCls(h.mult)}`}>×{h.mult}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums whitespace-nowrap">{fmtViews(h.views)}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums whitespace-nowrap">{h.days===0?"오늘":`${h.days}일 전`}<Fresh d={h.days}/></td>
                    <td className="py-2.5 pl-6 pr-4">{trends.enabled===false?<span className="text-xs text-gray-400">준비 중</span>:<Spark pts={trends.series[h.id]}/>}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </section>
          <p className="text-xs text-gray-500 mt-3">배수 = 그 영상 조회수 ÷ 채널 최근 50개 영상 조회수의 중간값. 올린 지 7일이 안 된 영상은 아직 오르는 중이라 "집계 중"으로 표시해요. 작품은 ① 제목·해시태그·설명란(프로그램: ○○) ② 유튜브 작품 정보 ③ 썸네일 로고·설명란 줄거리 ④ 영상 내용 순서로 자동으로 찾고, TMDB에서 확인된 작품만 보여줘요 (③④는 Gemini 키 필요). 추이는 서버가 하루 한 번 조회수를 기록해서 3일째부터 오르는 중·둔화·멈춤을 판단해요.</p>
        </>
      )}
    </main>
  );
};

// ─────────────────────────────────────────────
// 자리 체크: 최근 30일 동안 이 작품으로 올라온 쇼츠
// (search.list는 1번에 사용량 100이라 같은 검색은 이 브라우저 세션 동안 다시 쓰지 않음)
// ─────────────────────────────────────────────
const SeatCheckTab = ({ apiKey, query, setQuery, onOpenSettings }) => {
  const [input, setInput]   = useState(query||"");
  const [state, setState]   = useState("idle"); // idle | loading | done | error
  const [rows, setRows]     = useState([]);
  const [err, setErr]       = useState("");
  const [asked, setAsked]   = useState("");

  const run = async (q) => {
    q = (q||"").trim();
    if (!q) return;
    setQuery(q); setAsked(q);
    if (!apiKey||!apiKey.startsWith("AIza")) { setState("error"); setErr("nokey"); return; }
    const cacheKey = "gb_seat_"+q;
    try { const c = JSON.parse(sessionStorage.getItem(cacheKey)||"null"); if (c) { setRows(c); setState("done"); return; } } catch {}
    setState("loading"); setErr("");
    try {
      const after = new Date(Date.now()-30*86400000).toISOString();
      const sr = await fetch(`https://www.googleapis.com/youtube/v3/search?part=id&type=video&videoDuration=short&order=viewCount&maxResults=30&regionCode=KR&relevanceLanguage=ko&publishedAfter=${encodeURIComponent(after)}&q=${encodeURIComponent(q)}&key=${apiKey}`);
      const sd = await sr.json();
      if (sd.error) throw new Error(sd.error.errors?.[0]?.reason==="quotaExceeded"?"quota":sd.error.message);
      const ids = (sd.items||[]).map(i=>i.id?.videoId).filter(Boolean);
      let list = [];
      if (ids.length) {
        const vr = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.join(",")}&key=${apiKey}`);
        const vd = await vr.json();
        if (vd.error) throw new Error(vd.error.message);
        const words = q.replace(/\s+/g,"").toLowerCase();
        list = (vd.items||[]).map(v=>{
          const views = parseInt(v.statistics?.viewCount||0);
          const days = Math.max(1, Math.round((Date.now()-new Date(v.snippet.publishedAt))/86400000));
          const text = (v.snippet.title+" "+(v.snippet.tags||[]).join(" ")+" "+(v.snippet.description||"").slice(0,300)).replace(/\s+/g,"").toLowerCase();
          return { id:v.id, title:v.snippet.title, channel:v.snippet.channelTitle, thumb:v.snippet.thumbnails?.medium?.url||"", views, days, perDay:Math.round(views/days), match:text.includes(words) };
        }).filter(r=>r.match).sort((a,b)=>b.views-a.views);
      }
      try { sessionStorage.setItem(cacheKey, JSON.stringify(list)); } catch {}
      trackIds(list.map(r=>r.id));
      setRows(list); setState("done");
    } catch(e) {
      setErr(e.message==="quota"?"quota":e.message); setState("error");
    }
  };

  useEffect(()=>{ if (query) { setInput(query); run(query); } // 국밥리스트에서 넘어오면 바로 확인
  },[]);

  const chCount = new Set(rows.map(r=>r.channel)).size;
  const trends = useTrends(state==="done"?rows.map(r=>r.id):[]);
  // 판단 기준: 올라온 개수보다 "잘 된 영상"이 몇 개인지 (10만 회 이상)
  const HIT = 100000;
  const strong = rows.filter(r=>r.views>=HIT).length;
  const topV = rows[0]?.views||0;
  const verdict = rows.length===0
    ? { t:"들어갈 만한 자리예요", d:"최근 한 달 동안 이 작품으로 올라온 쇼츠가 없어요.", c:"border-emerald-600 bg-emerald-50 text-emerald-900" }
    : strong===0
    ? { t:"들어갈 만한 자리예요", d:`${rows.length}개가 올라왔지만 10만 회를 넘은 영상이 없어요 (최고 ${fmtViews(topV)}회). 잘 만든 영상이 아직 없다는 뜻이에요.`, c:"border-emerald-600 bg-emerald-50 text-emerald-900" }
    : strong<=2
    ? { t:"해볼 만한 자리예요", d:`10만 회를 넘은 영상이 ${strong}개 있어요 (최고 ${fmtViews(topV)}회). 이 영상들과 겹치지 않는 장면을 고르세요.`, c:"border-amber-500 bg-amber-50 text-amber-900" }
    : { t:"자리가 많이 찼어요", d:`10만 회를 넘은 영상이 ${strong}개나 있어요 (최고 ${fmtViews(topV)}회). 다른 작품을 먼저 보는 걸 추천해요.`, c:"border-red-500 bg-red-50 text-red-900" };

  return (
    <main className="max-w-7xl mx-auto px-4 py-7">
      <h1 className="text-[28px] font-extrabold tracking-tight text-gray-900 leading-tight">자리 체크</h1>
      <p className="text-sm text-gray-500 mt-1">유튜브 전체에서 최근 30일 동안 이 작품으로 올라온 쇼츠를 찾아봐요.</p>

      <form className="mt-5 bg-white border border-gray-200 rounded-xl p-3 flex flex-wrap gap-2 items-center" onSubmit={e=>{e.preventDefault();run(input);}}>
        <label htmlFor="seat-q" className="text-sm font-bold text-gray-900 pl-1">작품명</label>
        <input id="seat-q" value={input} onChange={e=>setInput(e.target.value)} placeholder="예: 경성크리처"
          className="flex-1 min-w-[200px] h-11 px-3 text-base font-bold border border-gray-200 rounded-[10px] outline-none focus:border-gray-400"/>
        <button type="submit" disabled={state==="loading"||!input.trim()} className="h-11 px-5 rounded-[10px] text-sm font-extrabold disabled:opacity-50" style={{background:OR,color:"#111"}}>
          {state==="loading"?"찾는 중...":"자리 확인"}
        </button>
      </form>
      <p className="text-xs text-gray-500 mt-2">한 번 확인할 때 유튜브 무료 사용량을 100 써요 (하루 약 100번까지). 같은 작품은 다시 열어도 사용량이 들지 않아요.</p>

      {state==="error"&&(
        <div className="mt-5 bg-white border border-red-200 rounded-xl p-4 text-sm">
          {err==="nokey"
            ? <span>유튜브 API 키가 필요해요. <button onClick={onOpenSettings} className="font-bold text-orange-700 hover:underline">설정에서 연결하기</button></span>
            : err==="quota"
            ? <span>오늘 유튜브 무료 사용량을 다 썼어요. 매일 오후 4~5시(한국 시간)에 초기화돼요. 그 전에는 <a className="font-bold text-orange-700 hover:underline" href={ytMonthSearch(asked)} target="_blank" rel="noopener noreferrer">유튜브에서 직접 보기</a>를 써주세요.</span>
            : <span>확인 중에 문제가 생겼어요: {err}</span>}
        </div>
      )}

      {state==="done"&&(
        <>
          <div className="grid gap-3 mt-5" style={{gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))"}}>
            {[["최근 30일 올라온 쇼츠",rows.length,"개"],["이 작품을 올린 채널",chCount,"곳"],["30일 조회수 합계",fmtViews(rows.reduce((a,r)=>a+r.views,0)),"회"],["10만 회 넘은 영상",strong,"개"]].map(([l,v,u])=>(
              <div key={l} className="bg-white border border-gray-200 rounded-xl p-4">
                <p className="text-xs font-bold text-gray-500">{l}</p>
                <p className="text-3xl font-extrabold text-gray-900 mt-1 tabular-nums">{v}<span className="text-sm font-bold text-gray-500"> {u}</span></p>
              </div>
            ))}
          </div>
          <section className={`mt-3 border-2 rounded-xl p-4 ${verdict.c}`}>
            <p className="text-lg font-extrabold">{verdict.t}</p>
            <p className="text-sm mt-0.5">{verdict.d}</p>
          </section>
          <section className="mt-3 bg-white border border-gray-200 rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h2 className="text-base font-extrabold text-gray-900">"{asked}" 최근 30일 쇼츠</h2>
              <a href={ytMonthSearch(asked)} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-orange-700 hover:underline">유튜브에서 직접 보기</a>
            </div>
            {rows.length===0 ? <p className="text-sm text-gray-500 py-6 text-center">이 작품명이 들어간 쇼츠를 찾지 못했어요.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[800px]">
                  <thead><tr className="text-left text-xs text-gray-500 border-b border-gray-200">
                    <th className="py-2 font-bold" colSpan={2}>영상</th><th className="py-2 pl-6 font-bold text-right w-28">조회수</th><th className="py-2 pl-6 font-bold text-right w-24">올린 지</th><th className="py-2 pl-6 font-bold text-right w-28">하루 평균</th><th className="py-2 pl-8 pr-1 font-bold w-36">추이</th>
                  </tr></thead>
                  <tbody>{rows.map(r=>(
                    <tr key={r.id} className="border-b border-gray-100 last:border-0">
                      <td className="py-2 w-24"><a href={`https://www.youtube.com/shorts/${r.id}`} target="_blank" rel="noopener noreferrer"><img src={r.thumb} alt="" className="w-20 h-12 object-cover rounded-md bg-gray-200"/></a></td>
                      <td className="py-2 pr-3 min-w-0"><a href={`https://www.youtube.com/shorts/${r.id}`} target="_blank" rel="noopener noreferrer" className="font-bold text-gray-900 hover:underline line-clamp-1">{r.title}</a><span className="text-xs text-gray-500">{r.channel}</span></td>
                      <td className="py-2 pl-6 text-right whitespace-nowrap tabular-nums text-base font-extrabold text-gray-900">{fmtViews(r.views)}</td>
                      <td className="py-2 pl-6 text-right whitespace-nowrap tabular-nums text-gray-600">{r.days}일 전</td>
                      <td className="py-2 pl-6 text-right whitespace-nowrap tabular-nums text-gray-500">{fmtViews(r.perDay)}</td>
                      <td className="py-2 pl-8 pr-1">{trends.enabled===false?<span className="text-xs text-gray-400">준비 중</span>:<Spark pts={trends.series[r.id]}/>}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
      {state==="idle"&&(
        <div className="mt-5 bg-white border border-gray-200 rounded-xl p-6 text-sm text-gray-600">
          국밥리스트에서 작품의 <b>자리 체크</b>를 누르거나, 위에 작품명을 넣고 확인하세요.
        </div>
      )}
    </main>
  );
};

const ChannelsTab = ({ cards, refChannels, saveRefChannels, apiKey, onBulkCatChange, onDeleteChannel, onFilterChannel, onAddChannel, onSync, syncing, lastSynced }) => {
  const catDD = useDropdown();
  const [selectedCh, setSelectedCh]     = useState(null);
  const [editingCh, setEditingCh]       = useState(null);
  const [bulkMainCat, setBulkMainCat]   = useState("전체");
  const [bulkSubCats, setBulkSubCats]   = useState([]);
  const [chSearch, setChSearch]         = useState("");
  const [filterCat, setFilterCat]       = useState("전체");

  // 채널 바뀔 때 상태 리셋
  const selectChannel = (name) => {
    setSelectedCh(name);
    setEditingCh(null);
    setBulkMainCat("전체");
    setBulkSubCats([]);
  }; // 채널 목록 카테고리 필터

  const channels = useMemo(()=>{
    const map = {};
    cards.forEach(c=>{
      if (!c.channel) return;
      if (!map[c.channel]) map[c.channel] = { name:c.channel, count:0, cats:{}, thumbnail:"", mainCat:"전체" };
      map[c.channel].count++;
      map[c.channel].cats[c.mainCat] = (map[c.channel].cats[c.mainCat]||0)+1;
      if (!map[c.channel].thumbnail && c.thumbnail) map[c.channel].thumbnail = c.thumbnail;
      const topCat = Object.entries(map[c.channel].cats).sort((a,b)=>b[1]-a[1])[0]?.[0]||"전체";
      map[c.channel].mainCat = topCat;
    });
    return Object.values(map).sort((a,b)=>b.count-a.count);
  },[cards]);

  // 카테고리별 채널 수 집계 (미니 대시보드용)
  const catStats = useMemo(()=>{
    const map = {};
    channels.forEach(ch=>{ map[ch.mainCat]=(map[ch.mainCat]||0)+1; });
    return map;
  },[channels]);

  const toggleBulkSub = s => setBulkSubCats(p=>p.includes(s)?p.filter(x=>x!==s):[...p,s]);

  const filtered = channels
    .filter(c=>filterCat==="전체"||c.mainCat===filterCat)
    .filter(c=>!chSearch||c.name.includes(chSearch));

  const selectedCards = selectedCh ? cards.filter(c=>c.channel===selectedCh) : [];
  const mainCats = Object.keys(TAXONOMY);
  const getYtUrl = ch => {
    const card = cards.find(c=>c.channel===ch.name&&c.channelUrl);
    if (card?.channelUrl) return card.channelUrl;
    // channelUrl 없으면 YouTube 검색으로
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(ch.name)}+채널`;
  };

  // ── 채널 상세 뷰 ──
  if (selectedCh) {
    const ch = channels.find(c=>c.name===selectedCh);
    const bulkSubs = (TAXONOMY[bulkMainCat]?.subs||[]).filter(s=>s!=="전체");
    return (
      <div className="max-w-7xl mx-auto px-4 py-5">
        <div className="flex items-center gap-3 mb-5 flex-wrap">
          <button onClick={()=>{setSelectedCh(null);setEditingCh(null);setBulkMainCat("전체");setBulkSubCats([]);}} className="w-8 h-8 flex items-center justify-center rounded-xl bg-gray-100 text-gray-600 hover:bg-gray-200 text-sm">←</button>
          {ch?.thumbnail&&<img src={ch.thumbnail} className="w-10 h-10 rounded-full object-cover flex-shrink-0"/>}
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-black text-gray-900 truncate">{selectedCh}</h2>
            <p className="text-xs text-gray-400">{selectedCards.length}개 소재</p>
          </div>
          <a href={getYtUrl(ch)} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl text-white flex-shrink-0" style={{background:"#ff0000"}}>
            ▶ YouTube
          </a>
          <button onClick={()=>setEditingCh(editingCh===selectedCh?null:selectedCh)}
            className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-gray-100 text-gray-700 hover:bg-gray-200 flex-shrink-0">
            📂 카테고리 일괄 변경
          </button>
          <button onClick={()=>{
              if (window.confirm(`"${selectedCh}" 채널의 카드 ${selectedCards.length}개를 전부 삭제할까요?\n이 작업은 되돌릴 수 없어요.`)) {
                onDeleteChannel(selectedCh);
                setSelectedCh(null);
              }
            }}
            className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-red-50 text-red-500 hover:bg-red-100 flex-shrink-0">
            🗑 채널 카드 전체 삭제
          </button>
        </div>

        {/* 카테고리 일괄 변경 패널 */}
        {editingCh===selectedCh&&(
          <div className="bg-white rounded-2xl p-4 mb-4 shadow-sm space-y-3">
            <p className="text-xs font-black text-gray-700">"{selectedCh}" 채널 카드 {selectedCards.length}개 전체 카테고리 변경</p>
            <div>
              <p className="text-xs text-gray-400 mb-2">대분류 선택</p>
              <div className="flex flex-wrap gap-1.5">
                {mainCats.filter(c=>c!=="전체").map(c=>(
                  <button key={c} onClick={()=>{setBulkMainCat(c);setBulkSubCats([]);}}
                    className="px-2.5 py-1 rounded-xl text-xs font-bold transition-all"
                    style={bulkMainCat===c?{backgroundColor:TAXONOMY[c]?.color,color:"white"}:{backgroundColor:"#f3f4f6",color:"#6b7280"}}>
                    {TAXONOMY[c]?.emoji} {c}
                  </button>
                ))}
              </div>
            </div>
            {bulkSubs.length>0&&(
              <div>
                <p className="text-xs text-gray-400 mb-2">소분류 선택 <span className="text-gray-300">(여러 개 가능)</span></p>
                <div className="flex flex-wrap gap-1.5">
                  {bulkSubs.map(s=>{
                    const active = bulkSubCats.includes(s);
                    return (
                      <button key={s} onClick={()=>toggleBulkSub(s)}
                        className="px-2.5 py-1 rounded-xl text-xs font-bold transition-all border"
                        style={active?{backgroundColor:TAXONOMY[bulkMainCat]?.color,color:"white",borderColor:"transparent"}:{backgroundColor:"#f3f4f6",color:"#6b7280",borderColor:"#e5e7eb"}}>
                        {active&&"✓ "}{s}
                      </button>
                    );
                  })}
                </div>
                {bulkSubCats.length>0&&<p className="text-xs text-gray-400 mt-1">선택: {bulkSubCats.join(", ")}</p>}
              </div>
            )}
            <div className="flex gap-2">
              <button onClick={()=>{
                  if (bulkMainCat==="전체") { alert("대분류를 먼저 선택해주세요"); return; }
                  onBulkCatChange(selectedCh, bulkMainCat, bulkSubCats);
                  setEditingCh(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-black text-gray-900" style={{background:"#FF6A00"}}>
                ✅ "{selectedCh}" {selectedCards.length}개 카드에만 적용
              </button>
              <button onClick={()=>setEditingCh(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-gray-500 bg-gray-100">취소</button>
            </div>
          </div>
        )}

        <div className="grid gap-3" style={{gridTemplateColumns:"repeat(auto-fill,minmax(150px,1fr))",alignItems:"start"}}>
          {selectedCards.map(card=>{
            const color = TAXONOMY[card.mainCat]?.color||"#888";
            const subs  = Array.isArray(card.subCat)?card.subCat:(card.subCat&&card.subCat!=="전체"?[card.subCat]:[]);
            return (
              <a key={card.id} href={card.url} target="_blank" rel="noopener noreferrer"
                className="bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow cursor-pointer block">
                <div className="relative" style={{height:"130px"}}>
                  <img src={card.thumbnail} className="w-full h-full object-cover"/>
                  <div className="absolute top-1.5 left-1.5 bg-black/70 text-white text-xs font-black px-1.5 py-0.5 rounded-lg">{card.multiplier}</div>
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity bg-black/20">
                    <div className="w-9 h-9 bg-white/90 rounded-full flex items-center justify-center">
                      <svg className="w-4 h-4 text-gray-800 ml-0.5" fill="currentColor" viewBox="0 0 20 20"><path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z"/></svg>
                    </div>
                  </div>
                </div>
                <div className="p-2.5">
                  <p className="text-xs font-bold text-gray-900 line-clamp-2 mb-1.5" style={{minHeight:"2rem"}}>{card.title}</p>
                  <div className="flex flex-wrap gap-1">
                    <span className="text-xs px-1.5 py-0.5 rounded-full font-bold" style={{backgroundColor:color+"20",color}}>{TAXONOMY[card.mainCat]?.emoji} {card.mainCat}</span>
                    {subs.map(s=><span key={s} className="text-xs px-1.5 py-0.5 rounded-full" style={{backgroundColor:color+"10",color,border:`1px solid ${color}30`}}>{s}</span>)}
                  </div>
                </div>
              </a>
            );
          })}
        </div>
      </div>
    );
  }

  // ── 채널 목록 뷰 ──
  const catCount = cat => cat==="전체"?channels.length:(catStats[cat]||0);
  return (
    <main className="max-w-7xl mx-auto px-4 py-7 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-extrabold tracking-tight text-gray-900 leading-tight">레퍼런스 채널</h1>
          <p className="text-sm text-gray-500 mt-1">작품 리스트가 아니라 채널 리스트가 자산이에요. 자동 업데이트 채널 {refChannels.length}곳{lastSynced?` · 마지막 업데이트 ${calcDaysAgoText(lastSynced)}`:""}</p>
        </div>
        <div className="flex gap-2">
          {refChannels.length>0&&<button onClick={onSync} disabled={syncing} className="h-10 px-4 rounded-[10px] border border-gray-200 bg-white text-sm font-bold text-gray-900 hover:border-gray-400 disabled:opacity-50">{syncing?"업데이트 중...":"새 영상 업데이트"}</button>}
          <button onClick={onAddChannel} className="h-10 px-4 rounded-[10px] bg-gray-900 text-white text-sm font-bold hover:bg-black">채널 추가</button>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative" ref={catDD.ref}>
          <button onClick={()=>catDD.setOpen(o=>!o)} className={FBTN} aria-expanded={catDD.open} aria-label="카테고리 선택">
            {filterCat}<span className="text-gray-500 font-medium tabular-nums">{catCount(filterCat)}</span><Chev open={catDD.open}/>
          </button>
          {catDD.open&&(
            <div className={MENU+" left-0 w-56"}>
              <div className="max-h-80 overflow-y-auto">
                {["전체",...Object.keys(TAXONOMY).filter(c=>c!=="전체"),...Object.keys(catStats).filter(c=>!TAXONOMY[c])].map(cat=>(
                  <button key={cat} onClick={()=>{setFilterCat(cat);catDD.setOpen(false);}} className={ITEM(filterCat===cat)}>
                    <span>{cat}</span><span className="text-gray-400 text-xs tabular-nums">{catCount(cat)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <label htmlFor="ch-search" className="sr-only">채널 검색</label>
        <input id="ch-search" value={chSearch} onChange={e=>setChSearch(e.target.value)} placeholder="채널 검색"
          className="h-10 w-52 px-3 text-sm bg-white rounded-[10px] border border-gray-200 outline-none focus:border-gray-400 placeholder-gray-400"/>
        <span className="text-xs text-gray-500 tabular-nums">{filtered.length}개 채널</span>
      </div>

      {/* 채널 카드 목록 */}
      {filtered.length===0?(
        <div className="flex flex-col items-center justify-center py-20 text-gray-300">
          <p className="font-bold text-gray-900">채널이 없어요</p>
          <p className="text-sm text-gray-500 mt-1">채널 추가로 레퍼런스 채널을 등록해보세요</p>
        </div>
      ):(
        <div className="grid gap-4" style={{gridTemplateColumns:"repeat(auto-fill,minmax(180px,1fr))",alignItems:"start"}}>
          {filtered.map(ch=>{
            const color = TAXONOMY[ch.mainCat]?.color||"#888";
            return (
              <div key={ch.name} className="bg-white rounded-2xl shadow-sm hover:shadow-md transition-shadow cursor-pointer overflow-hidden"
                onClick={()=>selectChannel(ch.name)}>
                <div className="relative h-20 bg-gray-100 overflow-hidden">
                  {ch.thumbnail&&<img src={ch.thumbnail} className="w-full h-full object-cover opacity-50"/>}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent"/>
                  <a href={getYtUrl(ch)} target="_blank" rel="noopener noreferrer" onClick={e=>e.stopPropagation()}
                    className="absolute bottom-2 right-2 w-6 h-6 flex items-center justify-center rounded-full text-white text-xs"
                    style={{background:"#ff0000"}}>▶</a>
                </div>
                <div className="p-3">
                  <p className="text-sm font-black text-gray-900 truncate mb-1.5">{ch.name}</p>
                  <div className="flex items-center justify-between">
                    <span className="text-xs px-2 py-0.5 rounded-full font-bold" style={{backgroundColor:color+"20",color}}>
                      {TAXONOMY[ch.mainCat]?.emoji} {ch.mainCat}
                    </span>
                    <span className="text-xs text-gray-400 font-medium">{ch.count}개</span>
                  </div>
                  {Object.keys(ch.cats).length>1&&(
                    <div className="flex gap-0.5 mt-2 rounded-full overflow-hidden h-1.5">
                      {Object.entries(ch.cats).sort((a,b)=>b[1]-a[1]).map(([cat,cnt])=>(
                        <div key={cat} style={{flex:cnt,backgroundColor:TAXONOMY[cat]?.color||"#ddd"}} title={`${cat}: ${cnt}개`}/>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
};
const MyChannelTab = ({ refCards, apiKey, geminiKey }) => {
  const [myChannels, setMyChannels] = useState(()=>{
    try { return JSON.parse(localStorage.getItem("my_channels")||"[]"); } catch { return []; }
  });

  const [selectedChId, setSelectedChId] = useState("all");
  const [dateFrom, setDateFrom] = useState(()=>{ const d=new Date(); d.setMonth(d.getMonth()-1); return d.toISOString().slice(0,10); });
  const [dateTo, setDateTo]     = useState(()=>new Date().toISOString().slice(0,10));
  const [showAddForm, setShowAddForm] = useState(false);
  const [addUrl, setAddUrl]     = useState("");
  const [addCat, setAddCat]     = useState("전체");
  const [adding, setAdding]     = useState(false);
  const [addError, setAddError] = useState("");
  const [loadingId, setLoadingId] = useState(null);
  const [activeData, setActiveData] = useState(null);
  const [searchError, setSearchError] = useState("");
  const [geminiDiag, setGeminiDiag] = useState("");
  const [diagLoading, setDiagLoading] = useState(false);
  const [csvData, setCsvData] = useState(""); // YouTube Studio CSV 데이터

  const mainCats = Object.keys(TAXONOMY);
  const saveChannels = list => { setMyChannels(list); localStorage.setItem("my_channels", JSON.stringify(list)); };

  const extractChannelId = (url) => resolveChannelId(url, apiKey);

  const addChannel = async () => {
    if (!addUrl.trim()) return;
    if (!apiKey||!apiKey.startsWith("AIza")) { setAddError("API 키를 ⚙️ 설정에서 먼저 등록해주세요"); return; }
    setAdding(true); setAddError("");
    try {
      const channelId = await extractChannelId(addUrl);
      if (!channelId) { setAddError("채널을 찾을 수 없어요."); setAdding(false); return; }
      if (myChannels.find(c=>c.id===channelId)) { setAddError("이미 등록된 채널이에요."); setAdding(false); return; }
      const chRes = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${channelId}&key=${apiKey}`);
      const chData = await chRes.json();
      const chInfo = chData.items?.[0];
      if (!chInfo) { setAddError("채널 정보를 가져올 수 없어요."); setAdding(false); return; }
      saveChannels([...myChannels, { id:channelId, name:chInfo.snippet.title, thumbnail:chInfo.snippet.thumbnails?.medium?.url||"", subscribers:parseInt(chInfo.statistics?.subscriberCount||0), url:addUrl, category:addCat, addedAt:Date.now() }]);
      setAddUrl(""); setAddCat("전체"); setShowAddForm(false);
    } catch(e) { setAddError("등록 중 오류가 발생했어요."); }
    setAdding(false);
  };

  const removeChannel = id => { saveChannels(myChannels.filter(c=>c.id!==id)); if(selectedChId===id) setSelectedChId("all"); };

  const runSearch = async () => {
    if (!apiKey||!apiKey.startsWith("AIza")) { setSearchError("API 키를 ⚙️ 설정에서 먼저 등록해주세요"); return; }
    setSearchError(""); setActiveData(null); setGeminiDiag("");
    const targets = selectedChId==="all" ? myChannels : myChannels.filter(c=>c.id===selectedChId);
    if (!targets.length) { setSearchError("채널을 먼저 등록해주세요"); return; }
    const fromTs = dateFrom ? new Date(dateFrom).getTime() : 0;
    const toTs   = dateTo   ? new Date(dateTo+"T23:59:59").getTime() : Date.now();
    setLoadingId("search");
    try {
      const results = [];
      for (const ch of targets) {
        let ids = [];
        try { ids = await fetchRecentVideoIds(ch.id, 50, apiKey); } catch(err) { continue; }
        if (!ids.length) continue;
        const videoIds = ids.join(",");
        const vidRes  = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${videoIds}&key=${apiKey}`);
        const vidData = await vidRes.json();
        const videos  = (vidData.items||[]).filter(v=>{ const ts=new Date(v.snippet.publishedAt).getTime(); return ts>=fromTs&&ts<=toTs; });
        if (!videos.length) continue;
        const avgViews = videos.reduce((s,v)=>s+parseInt(v.statistics?.viewCount||0),0)/videos.length;
        const filteredRef = ch.category==="전체" ? refCards : refCards.filter(c=>c.mainCat===ch.category);
        const refAvgMulti = filteredRef.length ? filteredRef.reduce((s,c)=>s+parseFloat(c.multiplier?.replace("×","")||0),0)/filteredRef.length : 0;
        const top5 = [...videos].sort((a,b)=>parseInt(b.statistics?.viewCount||0)-parseInt(a.statistics?.viewCount||0)).slice(0,5)
          .map(v=>({ title:v.snippet.title, views:parseInt(v.statistics?.viewCount||0), thumbnail:v.snippet.thumbnails?.medium?.url||"", url:`https://youtube.com/watch?v=${v.id}`, publishedAt:v.snippet.publishedAt }));
        // 조회수 분포
        const allViews = videos.map(v=>parseInt(v.statistics?.viewCount||0)).sort((a,b)=>a-b);
        results.push({ ch, avgViews:Math.round(avgViews), videoCount:videos.length, refAvgMulti:refAvgMulti.toFixed(1), refCount:filteredRef.length, goalViews:Math.round(avgViews*20), top5, allViews, filteredRef });
      }
      setActiveData(results);
    } catch(e) { setSearchError("검색 중 오류가 발생했어요."); }
    setLoadingId(null);
  };

  const runGeminiDiag = async (result) => {
    if (!isValidGeminiKey(geminiKey)) { setGeminiDiag("⚙️ 설정에서 Gemini API 키를 먼저 등록해주세요"); return; }
    setDiagLoading(true); setGeminiDiag("");
    const myTop5Titles  = result.top5.map((v,i)=>`${i+1}. "${v.title}" (${fmtNum(v.views)}회)`).join("\n");
    const refTop5Titles = [...result.filteredRef].sort((a,b)=>parseFloat(b.multiplier?.replace("×","")||0)-parseFloat(a.multiplier?.replace("×","")||0)).slice(0,5)
      .map((v,i)=>`${i+1}. "${v.title}" (×${v.multiplier?.replace("×","")||"?"}, ${v.views}회)`).join("\n");
    const csvSection = csvData ? `\n\n【YouTube Studio 실제 데이터 (CSV)】\n${csvData.slice(0,3000)}` : "";
    const prompt = `당신은 유튜브 쇼츠 전략가입니다. 아래 데이터를 분석해서 실용적인 피드백을 주세요.

【내 채널: ${result.ch.name}】
- 기간 내 평균 조회수: ${fmtNum(result.avgViews)}
- 분석 영상 수: ${result.videoCount}개
- 인기 영상 TOP5 제목:
${myTop5Titles}${csvSection}

【레퍼런스 채널 (${result.ch.category} 카테고리) TOP5】
- 레퍼런스 평균 배수: ×${result.refAvgMulti}
- 레퍼런스 인기 영상:
${refTop5Titles}

다음 형식으로 분석해주세요:
1. 📌 핵심 차이점 (제목 패턴, 소재 선택 등)
2. ⚠️ 내 채널의 약점 2~3가지
3. ✅ 레퍼런스에서 훔쳐야 할 패턴 3가지
4. 💡 당장 써먹을 수 있는 제목 공식 3개 예시`;

    try {
      const res = await fetch("/api/gemini", { method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({ key:geminiKey, prompt }) });
      const data = await parseGeminiResponse(res);
      setGeminiDiag(data.result || data.error || "응답 없음");
    } catch(e) { setGeminiDiag("오류: "+e.message); }
    setDiagLoading(false);
  };

  const fmtNum = n => n>=10000000?`${(n/10000000).toFixed(1)}천만`:n>=1000000?`${(n/1000000).toFixed(0)}백만`:n>=10000?`${Math.round(n/10000)}만`:n>=1000?`${(n/1000).toFixed(1)}천`:`${n}`;
  const fmtDate = s => s ? new Date(s).toLocaleDateString("ko",{month:"short",day:"numeric"}) : "";

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
      {/* 검색 바 */}
      <div className="bg-white rounded-2xl shadow-sm p-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative min-w-[200px]">
            <select value={selectedChId} onChange={e=>setSelectedChId(e.target.value)}
              className="w-full appearance-none border-2 border-blue-400 rounded-2xl pl-9 pr-8 py-2.5 text-sm font-bold text-gray-800 outline-none bg-white cursor-pointer">
              <option value="all">전체 채널</option>
              {myChannels.map(ch=><option key={ch.id} value={ch.id}>{ch.name}</option>)}
            </select>
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-400" fill="currentColor" viewBox="0 0 24 24">
              <path d="M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z"/>
              <path fill="white" d="M9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
            </svg>
            <svg className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/></svg>
          </div>
          <div className="relative">
            <label className="absolute -top-2 left-3 text-xs text-gray-400 bg-white px-1">시작일</label>
            <div className="flex items-center gap-2 border border-gray-200 rounded-2xl px-3 py-2.5">
              <svg className="w-4 h-4 text-blue-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              <input type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)} className="text-sm font-medium text-gray-700 outline-none bg-transparent w-32"/>
            </div>
          </div>
          <span className="text-gray-400 font-bold">-</span>
          <div className="relative">
            <label className="absolute -top-2 left-3 text-xs text-gray-400 bg-white px-1">종료일</label>
            <div className="flex items-center gap-2 border border-gray-200 rounded-2xl px-3 py-2.5">
              <svg className="w-4 h-4 text-blue-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              <input type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)} className="text-sm font-medium text-gray-700 outline-none bg-transparent w-32"/>
            </div>
          </div>
          <button onClick={runSearch} disabled={loadingId==="search"}
            className="flex items-center gap-2 px-5 py-2.5 border-2 border-blue-400 rounded-2xl text-sm font-bold text-blue-500 hover:bg-blue-50 transition-colors disabled:opacity-40">
            {loadingId==="search"?<div className="w-4 h-4 rounded-full border-2 border-blue-200 border-t-blue-500 animate-spin"/>:<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>}
            검색
          </button>
          <button onClick={()=>setShowAddForm(s=>!s)} className="ml-auto flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-gray-900 text-white hover:bg-gray-700">+ 채널 추가</button>
        </div>
        {searchError&&<p className="text-xs text-red-500 mt-2 ml-1">⚠️ {searchError}</p>}
      </div>

      {/* 채널 추가 폼 */}
      {showAddForm&&(
        <div className="bg-white rounded-2xl shadow-sm p-4">
          <h3 className="text-sm font-black text-gray-900 mb-3">채널 등록</h3>
          <div className="flex gap-3 flex-wrap items-end">
            <div className="flex-1 min-w-[200px]">
              <label className="text-xs text-gray-400 block mb-1">채널 URL</label>
              <input value={addUrl} onChange={e=>setAddUrl(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addChannel()} placeholder="youtube.com/@채널명" className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2.5 outline-none focus:border-gray-400"/>
            </div>
            <div className="w-44">
              <label className="text-xs text-gray-400 block mb-1">비교 카테고리</label>
              <select value={addCat} onChange={e=>setAddCat(e.target.value)} className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2.5 outline-none bg-white">
                {mainCats.map(c=><option key={c} value={c}>{TAXONOMY[c]?.emoji} {c}</option>)}
              </select>
            </div>
            <button onClick={addChannel} disabled={adding||!addUrl.trim()} className="px-4 py-2.5 rounded-xl text-sm font-black text-gray-900 disabled:opacity-40" style={{background:"#FF6A00"}}>{adding?"등록 중...":"등록"}</button>
            <button onClick={()=>{setShowAddForm(false);setAddError("");}} className="px-4 py-2.5 rounded-xl text-sm font-bold text-gray-500 bg-gray-100">취소</button>
          </div>
          {addError&&<p className="text-xs text-red-500 mt-2">⚠️ {addError}</p>}
        </div>
      )}

      {/* 등록된 채널 태그 */}
      {myChannels.length>0&&(
        <div className="flex gap-2 flex-wrap">
          {myChannels.map(ch=>(
            <div key={ch.id} className="flex items-center gap-2 bg-white rounded-2xl px-3 py-2 shadow-sm border border-gray-100">
              <img src={ch.thumbnail} className="w-7 h-7 rounded-full object-cover flex-shrink-0"/>
              <div className="min-w-0">
                <p className="text-xs font-black text-gray-900 truncate max-w-[100px]">{ch.name}</p>
                {ch.category!=="전체"&&<span className="text-xs font-bold" style={{color:TAXONOMY[ch.category]?.color||"#888"}}>{ch.category}</span>}
              </div>
              <button onClick={()=>removeChannel(ch.id)} className="w-5 h-5 flex items-center justify-center rounded-full bg-gray-100 hover:bg-red-100 hover:text-red-500 text-xs flex-shrink-0">✕</button>
            </div>
          ))}
        </div>
      )}

      {/* 빈 상태 */}
      {!activeData&&loadingId!=="search"&&(
        <div className="flex flex-col items-center justify-center py-24 text-gray-300">
          <span className="text-5xl mb-4">🔍</span>
          <p className="font-bold text-lg text-gray-400">채널을 선택하고 검색해보세요</p>
          <p className="text-sm text-gray-300 mt-1">기간 설정 후 검색하면 레퍼런스와 비교해드려요</p>
        </div>
      )}

      {/* 로딩 */}
      {loadingId==="search"&&(
        <div className="flex flex-col items-center justify-center py-24 gap-3">
          <div className="w-10 h-10 rounded-full border-4 border-gray-100 border-t-gray-500 animate-spin"/>
          <p className="text-sm font-medium text-gray-400">채널 데이터 분석 중...</p>
        </div>
      )}

      {/* 분석 결과 */}
      {activeData&&activeData.map((result, ri)=>{
        const {ch, avgViews, videoCount, refAvgMulti, refCount, goalViews, top5, allViews, filteredRef} = result;
        const refTop5 = [...filteredRef].sort((a,b)=>parseFloat(b.multiplier?.replace("×","")||0)-parseFloat(a.multiplier?.replace("×","")||0)).slice(0,5);
        const maxMyViews  = Math.max(...top5.map(v=>v.views), 1);
        const maxRefViews = Math.max(...refTop5.map(v=>parseInt(v.views?.replace(/[^0-9]/g,"")||0)), 1);
        return (
          <div key={ri} className="space-y-4">
            {/* 채널 헤더 + 요약 */}
            <div className="bg-white rounded-2xl p-5 shadow-sm">
              <div className="flex items-center gap-3 mb-4">
                <img src={ch.thumbnail} className="w-12 h-12 rounded-full object-cover"/>
                <div className="flex-1">
                  <h3 className="text-base font-black text-gray-900">{ch.name}</h3>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    {ch.category!=="전체"&&<span className="text-xs px-2 py-0.5 rounded-full font-bold" style={{backgroundColor:(TAXONOMY[ch.category]?.color||"#888")+"20",color:TAXONOMY[ch.category]?.color||"#888"}}>{ch.category} 비교</span>}
                    <span className="text-xs text-gray-400">{fmtDate(dateFrom)} ~ {fmtDate(dateTo)} · {videoCount}개 영상</span>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                {[
                  {label:"기간 내 평균 조회수", value:fmtNum(avgViews), sub:`${videoCount}개 영상 기준`},
                  {label:"레퍼런스 평균 배수",  value:`×${refAvgMulti}`, sub:`${refCount}개 레퍼런스`},
                  {label:"×20 목표 조회수",     value:fmtNum(goalViews), sub:"현재 평균 기준"},
                ].map(s=>(
                  <div key={s.label} className="bg-gray-50 rounded-2xl p-3 text-center">
                    <p className="text-xs text-gray-500 font-bold mb-1">{s.label}</p>
                    <p className="text-xl font-black text-gray-900">{s.value}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{s.sub}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* 내 채널 TOP5 vs 레퍼런스 TOP5 나란히 비교 */}
            <div className="bg-white rounded-2xl p-5 shadow-sm">
              <h3 className="text-sm font-black text-gray-900 mb-4">📊 TOP5 제목 패턴 비교</h3>
              <div className="grid grid-cols-2 gap-4">
                {/* 내 채널 */}
                <div>
                  <p className="text-xs font-black text-gray-500 mb-2">🎬 내 채널 인기 TOP5</p>
                  <div className="space-y-2">
                    {top5.map((v,i)=>(
                      <a key={i} href={v.url} target="_blank" rel="noopener noreferrer" className="block group">
                        <div className="flex items-center gap-2 p-2 rounded-xl hover:bg-gray-50 transition-colors">
                          <span className={`text-xs font-black w-4 flex-shrink-0 ${i<3?"text-yellow-500":"text-gray-400"}`}>{i+1}</span>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-gray-900 line-clamp-2 group-hover:text-blue-600">{v.title}</p>
                            <div className="flex items-center gap-1 mt-1">
                              <div className="h-1.5 rounded-full bg-blue-400 transition-all" style={{width:`${(v.views/maxMyViews)*100}%`, minWidth:"8px", maxWidth:"100%"}}/>
                              <span className="text-xs text-gray-400 flex-shrink-0">{fmtNum(v.views)}</span>
                            </div>
                          </div>
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
                {/* 레퍼런스 */}
                <div>
                  <p className="text-xs font-black text-gray-500 mb-2">⭐ 레퍼런스 배수 TOP5</p>
                  <div className="space-y-2">
                    {refTop5.length>0 ? refTop5.map((v,i)=>{
                      const rv = parseInt(v.views?.replace(/[^0-9]/g,"")||0);
                      return (
                        <a key={i} href={v.url} target="_blank" rel="noopener noreferrer" className="block group">
                          <div className="flex items-center gap-2 p-2 rounded-xl hover:bg-gray-50 transition-colors">
                            <span className={`text-xs font-black w-4 flex-shrink-0 ${i<3?"text-yellow-500":"text-gray-400"}`}>{i+1}</span>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-bold text-gray-900 line-clamp-2 group-hover:text-blue-600">{v.title}</p>
                              <div className="flex items-center gap-1 mt-1">
                                <div className="h-1.5 rounded-full bg-green-400" style={{width:`${Math.min((rv/maxRefViews)*100,100)}%`, minWidth:"8px"}}/>
                                <span className="text-xs text-gray-400 flex-shrink-0">{v.multiplier} · {v.views}</span>
                              </div>
                            </div>
                          </div>
                        </a>
                      );
                    }) : <p className="text-xs text-gray-400 p-2">레퍼런스 카드를 먼저 수집해주세요</p>}
                  </div>
                </div>
              </div>
            </div>

            {/* 레퍼런스 키워드 분석 - 전체 너비 */}
            <div className="bg-white rounded-2xl p-5 shadow-sm">
              <h3 className="text-sm font-black text-gray-900 mb-3">🔑 레퍼런스 키워드 TOP15</h3>
              {(()=>{
                const stopWords = new Set(['이','그','저','것','수','등','및','또','더','때','에서','으로','에게','부터','까지','이다','있다','하다','되다','않다','없다','같다','보다','대해','대한','위해','위한','통해','관한','한다','된다','있는','없는','하는','되는','않는','같은','보는','다는','는데','에는','으로는','이런','저런','어떤','무슨','얼마','왜','어디','누가','몇','아주','매우','너무','정말','진짜','완전','계속','다시','이미','아직','가장','제일','모든','각','여러','많은','적은','큰','작은','좋은','나쁜','새로운','오래된','빠른','느린','하고','하면','하지','하는데','그리고','하지만','그래서','그런데','때문에','그것','이것','저것','했던','있던','없던','됐던','않았','시즌','season','ep','dp','part','vol','편','화','회','번','번째','the','and','in','of','is','to','a','for','이유','때문','경우','정도','모습','생각','사람','사실','오늘','어제','내일']);
                const wordCount = {};
                filteredRef.slice(0,50).forEach(v=>{
                  const words = v.title
                    .replace(/[^\uAC00-\uD7A3a-zA-Z0-9\s]/g,' ')
                    .split(/\s+/)
                    .filter(w=>{
                      if (w.length < 2) return false;
                      if (/^[a-zA-Z0-9]+$/.test(w) && w.length <= 3) return false;
                      if (stopWords.has(w.toLowerCase())) return false;
                      if (/^\d+$/.test(w)) return false;
                      return true;
                    });
                  words.forEach(w=>{ wordCount[w]=(wordCount[w]||0)+1; });
                });
                const display = Object.entries(wordCount).filter(([,cnt])=>cnt>=2).sort((a,b)=>b[1]-a[1]).slice(0,15);
                const fallback = Object.entries(wordCount).sort((a,b)=>b[1]-a[1]).slice(0,15);
                const final = display.length >= 3 ? display : fallback;
                if (final.length === 0) return <p className="text-xs text-gray-400">레퍼런스 카드를 더 수집해주세요 (최소 10개 이상 권장)</p>;
                const maxW = final[0]?.[1]||1;
                return (
                  <div className="flex flex-wrap gap-2">
                    {final.map(([word, cnt])=>{
                      const ratio = cnt/maxW;
                      const size = 11 + Math.round(ratio*6);
                      return (
                        <span key={word} className="px-3 py-1.5 rounded-full font-bold text-white cursor-default"
                          style={{backgroundColor:`rgba(99,102,241,${0.35+ratio*0.65})`, fontSize:`${size}px`}}
                          title={`${cnt}회 등장`}>
                          {word}
                          <span className="ml-1 opacity-60" style={{fontSize:'9px'}}>{cnt}</span>
                        </span>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* Gemini AI 진단 */}
            <div className="bg-white rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-black text-gray-900">✨ Gemini AI 채널 진단</h3>
                <button onClick={()=>runGeminiDiag(result)} disabled={diagLoading}
                  className="flex items-center gap-1.5 text-xs font-black px-3 py-1.5 rounded-xl disabled:opacity-40"
                  style={{background:"linear-gradient(135deg,#4285f4,#34a853)",color:"white"}}>
                  {diagLoading?<><div className="w-3 h-3 rounded-full border-2 border-white/40 border-t-white animate-spin"/><span>분석 중...</span></>:<span>🔍 진단 시작</span>}
                </button>
              </div>

              {/* CSV 업로드 */}
              <div className="bg-blue-50 rounded-2xl p-3 mb-3">
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="text-xs font-black text-blue-700">📊 YouTube Studio CSV 업로드 (선택)</span>
                  {csvData&&<span className="text-xs text-green-600 font-bold">✓ 업로드됨</span>}
                </div>
                <p className="text-xs text-blue-500 mb-2">YouTube Studio → 분석 → 콘텐츠 → 내보내기(↓) → CSV 파일 업로드하면 더 정밀한 진단이 가능해요</p>
                <div className="flex items-center gap-2">
                  <input type="file" accept=".csv" onChange={e=>{
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = ev => setCsvData(ev.target.result);
                    reader.readAsText(file, 'UTF-8');
                  }} className="text-xs text-blue-600 file:mr-2 file:px-3 file:py-1 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-100 file:text-blue-700 hover:file:bg-blue-200"/>
                  {csvData&&<button onClick={()=>setCsvData("")} className="text-xs text-red-400 hover:text-red-600">제거</button>}
                </div>
              </div>

              {!geminiDiag&&!diagLoading&&(
                <div className="bg-gray-50 rounded-2xl p-4 text-center">
                  <p className="text-xs text-gray-400">버튼을 눌러 Gemini가 내 채널과 레퍼런스를 비교 분석해드려요</p>
                  <p className="text-xs text-gray-300 mt-1">제목 패턴 · 약점 · 훔쳐야 할 패턴 · 제목 공식</p>
                </div>
              )}
              {geminiDiag&&(
                <div className="bg-gray-50 rounded-2xl p-4">
                  <pre className="text-xs text-gray-800 leading-relaxed whitespace-pre-wrap font-sans">{geminiDiag}</pre>
                </div>
              )}
            </div>
          </div>
        );
      })}

      {activeData&&activeData.length===0&&loadingId!=="search"&&(
        <div className="flex flex-col items-center justify-center py-16 text-gray-400">
          <span className="text-4xl mb-3">📭</span>
          <p className="font-bold">해당 기간에 업로드된 영상이 없어요</p>
        </div>
      )}
    </div>
  );
};

const ANALYSIS_MODES = [
  { value:"hook",   label:"🎣 훅 패턴 분석",    desc:"제목/첫 문장의 공통 훅 구조 추출" },
  { value:"script", label:"📄 대본 구조 분석",   desc:"스토리 흐름, 문장 패턴 분석" },
  { value:"topic",  label:"🔥 소재 트렌드 분석", desc:"왜 이 소재가 떡상했는지 분석" },
  { value:"custom", label:"✏️ 직접 질문",        desc:"원하는 걸 직접 물어보기" },
];
const AiAnalysisModal = ({ items, onClose, geminiKey }) => {
  const [mode, setMode]     = useState("hook");
  const [customQ, setCustomQ] = useState("");
  const [result, setResult] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const analyze = async () => {
    if (mode==="custom"&&!customQ.trim()) return;
    if (!isValidGeminiKey(geminiKey)) { setResult("⚙️ 설정에서 Gemini API 키를 먼저 등록해주세요"); return; }
    setLoading(true); setResult("");
    try {
      const cards = items.map((item,i)=>{
        const parts=[`[영상 ${i+1}]`,`제목: ${item.title}`,`채널: ${item.channel}`,`조회수: ${item.views}`,`배수: ${item.multiplier}`,`카테고리: ${item.mainCat}>${item.subCat||""}`];
        if (item.script) parts.push(`대본:\n${item.script}`);
        if (item.memo)   parts.push(`메모: ${item.memo}`);
        return parts.join("\n");
      }).join("\n\n---\n\n");
      const prompts = {
        hook:`다음 유튜브 쇼츠 영상들의 훅 패턴을 분석해주세요.\n1. 제목 구조 패턴\n2. 심리적 트리거\n3. 강력한 훅 요소 TOP3\n4. 바로 써먹을 제목 공식 3개 제안\n\n${cards}`,
        script:`다음 유튜브 쇼츠 대본들의 구조를 분석해주세요.\n1. 스토리 흐름 패턴\n2. 자주 쓰는 연결어/전환어\n3. 문장 길이와 호흡 패턴\n4. 클라이맥스 배치 위치\n5. 대본 작성 팁\n\n${cards}`,
        topic:`다음 유튜브 쇼츠 영상들이 왜 떡상했는지 소재 측면에서 분석해주세요.\n1. 공통 소재 특성\n2. 타겟 심리 분석\n3. 트렌드와의 연결고리\n4. 유사 소재 5개 제안\n\n${cards}`,
        custom:`${customQ}\n\n영상 데이터:\n\n${cards}`,
      };
      const res = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: geminiKey, prompt: prompts[mode] })
      });
      const data = await parseGeminiResponse(res);
      setResult(data.result || data.error || "응답을 받지 못했어요.");
    } catch(e) { setResult("❌ " + e.message); }
    setLoading(false);
  };

  const copy = ()=>{navigator.clipboard.writeText(result);setCopied(true);setTimeout(()=>setCopied(false),1500);};

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col" onClick={e=>e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100">
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl flex items-center justify-center" style={{background:"linear-gradient(135deg,#6366f1,#8b5cf6)"}}>
                <span className="text-white text-sm">✨</span>
              </div>
              <h2 className="text-base font-black text-gray-900">AI 소재 분석</h2>
            </div>
            <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 text-gray-500">✕</button>
          </div>
          <p className="text-xs text-gray-400 ml-9">선택된 영상 <span className="font-bold text-gray-700">{items.length}개</span></p>
          <div className="flex gap-2 mt-3 overflow-x-auto pb-1">
            {items.map(item=>(
              <div key={item.id} className="flex-shrink-0 flex items-center gap-1.5 bg-gray-50 rounded-xl px-2.5 py-1.5">
                <img src={item.thumbnail||`https://picsum.photos/seed/${item.id}/40/60`} className="w-6 h-9 object-cover rounded-lg"/>
                <div><p className="text-xs font-bold text-gray-800 max-w-[80px] truncate">{item.title}</p><p className="text-xs text-gray-400">{item.multiplier}</p></div>
                {item.script&&<span className="text-blue-400 text-xs">📄</span>}
              </div>
            ))}
          </div>
        </div>
        <div className="p-4 border-b border-gray-100">
          <div className="grid grid-cols-2 gap-2">
            {ANALYSIS_MODES.map(m=>(
              <button key={m.value} onClick={()=>setMode(m.value)}
                className={`text-left p-3 rounded-2xl border-2 transition-all ${mode===m.value?"border-indigo-400 bg-indigo-50":"border-gray-100 hover:border-gray-200 bg-gray-50"}`}>
                <p className={`text-xs font-black mb-0.5 ${mode===m.value?"text-indigo-700":"text-gray-700"}`}>{m.label}</p>
                <p className={`text-xs ${mode===m.value?"text-indigo-500":"text-gray-400"}`}>{m.desc}</p>
              </button>
            ))}
          </div>
          {mode==="custom"&&(
            <textarea value={customQ} onChange={e=>setCustomQ(e.target.value)} rows={2} placeholder="예) 이 중 제일 빠르게 만들 수 있는 소재 순서로 알려줘"
              className="mt-2 w-full text-sm border border-gray-200 rounded-2xl px-4 py-3 outline-none resize-none"/>
          )}
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {loading?(
            <div className="flex flex-col items-center justify-center h-40 gap-3">
              <div className="w-8 h-8 rounded-full border-4 border-indigo-200 border-t-indigo-500 animate-spin"/>
              <p className="text-sm text-gray-400">Gemini가 분석 중이에요...</p>
            </div>
          ):result?(
            <pre className="whitespace-pre-wrap text-sm text-gray-800 leading-relaxed font-sans bg-gray-50 rounded-2xl p-4">{result}</pre>
          ):(
            <div className="flex flex-col items-center justify-center h-40 text-gray-300 gap-2">
              <span className="text-4xl">✨</span>
              <p className="text-sm font-medium">분석 모드를 선택하고 시작해보세요</p>
            </div>
          )}
        </div>
        <div className="p-4 border-t border-gray-100 flex gap-2">
          {result&&<button onClick={copy} className={`px-4 py-2.5 rounded-2xl text-sm font-bold transition-all ${copied?"bg-green-500 text-white":"bg-gray-100 text-gray-700"}`}>{copied?"✓ 복사됨":"복사"}</button>}
          <button onClick={analyze} disabled={loading||(mode==="custom"&&!customQ.trim())}
            className="flex-1 py-2.5 rounded-2xl text-sm font-black text-white disabled:opacity-40" style={{background:"linear-gradient(135deg,#6366f1,#8b5cf6)"}}>
            {loading?"분석 중...":result?"🔄 다시 분석":"✨ 분석 시작"}
          </button>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────
// 기획안 내보내기 모달
// ─────────────────────────────────────────────
const ExportModal = ({ items, onClose }) => {
  const [copied, setCopied] = useState(false);
  const text = items.map((item,i)=>`━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[${i+1}] ${item.title}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📺 채널: ${item.channel}
👁 조회수: ${item.views}  배수: ${item.multiplier}
🗂 카테고리: ${item.mainCat} > ${item.subCat||"-"}
🕐 업로드: ${getDisplayDate(item)}
🔗 URL: ${item.url}
${item.tags?.length?`🏷 태그: ${item.tags.join(", ")}`:""}
${item.memo?`✏️ 메모: ${item.memo}`:""}
${item.myViews?`📈 내 성과: ${item.myViews}`:""}
${item.script?`\n📄 대본:\n${item.script}`:""}
`).join("\n");

  const copy = ()=>{navigator.clipboard.writeText(text);setCopied(true);setTimeout(()=>setCopied(false),2000);};
  const download = ()=>{
    const blob = new Blob([text],{type:"text/plain;charset=utf-8"});
    const a = document.createElement("a"); a.href=URL.createObjectURL(blob);
    a.download=`귤박스_기획안_${new Date().toLocaleDateString("ko")}.txt`; a.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <div><h2 className="text-base font-black text-gray-900">📋 기획안 내보내기</h2><p className="text-xs text-gray-400 mt-0.5">{items.length}개 소재</p></div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 text-gray-500">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          <pre className="whitespace-pre-wrap text-xs text-gray-700 leading-relaxed font-mono bg-gray-50 rounded-2xl p-4">{text}</pre>
        </div>
        <div className="p-4 border-t border-gray-100 flex gap-2">
          <button onClick={copy} className={`flex-1 py-2.5 rounded-2xl text-sm font-bold transition-all ${copied?"bg-green-500 text-white":"bg-gray-100 text-gray-700"}`}>{copied?"✓ 복사됨":"📋 복사"}</button>
          <button onClick={download} className="flex-1 py-2.5 rounded-2xl text-sm font-black text-gray-900" style={{background:"#FF6A00"}}>⬇️ 다운로드</button>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────
// 대시보드 탭
// ─────────────────────────────────────────────
// ─────────────────────────────────────────────
// 분석 탭
// ─────────────────────────────────────────────
const AnalysisTab = ({ cards, geminiKey, onOpenSettings }) => {
  const [selectedCards, setSelectedCards] = useState([]);
  const [customUrl, setCustomUrl]         = useState("");
  const [result, setResult]               = useState("");
  const [loading, setLoading]             = useState(false);
  const [error, setError]                 = useState("");
  const [history, setHistory]             = useState(()=>{ try{ return JSON.parse(localStorage.getItem("analysis_history")||"[]"); }catch{ return []; } });
  const [showCardPicker, setShowCardPicker] = useState(false);
  const [searchQ, setSearchQ]             = useState("");

  const deleteHistory = (i) => {
    const n = history.filter((_,idx)=>idx!==i);
    setHistory(n); localStorage.setItem("analysis_history", JSON.stringify(n));
  };

  // URL에서 비디오 ID 추출
  const extractVideoId = (url) => url?.match(/(?:v=|shorts\/)([A-Za-z0-9_-]{11})/)?.[1];

  // 자산리스트에서 URL 있는 카드만
  const urlCards = cards.filter(c=>c.url&&extractVideoId(c.url));

  const toggleCard = (card) => {
    setSelectedCards(p=>
      p.find(c=>c.id===card.id) ? p.filter(c=>c.id!==card.id) : [...p, card]
    );
  };

  const analyze = async () => {
    if (!isValidGeminiKey(geminiKey)) {
      setError("⚙️ 설정에서 Gemini API 키를 먼저 등록해주세요"); return;
    }
    const targets = customUrl.trim()
      ? [{ title: customUrl, url: customUrl }]
      : selectedCards;
    if (targets.length === 0) { setError("영상을 선택하거나 URL을 입력해주세요"); return; }

    setLoading(true); setError(""); setResult("");

    try {
      const allResults = [];
      for (const card of targets) {
        const videoUrl = card.url;
        const prompt = [
          `영상 제목: "${card.title || ""}" / 채널: "${card.channel || ""}"`,
          `위 정보를 참고해서 이 유튜브 영상을 직접 보고 아래 형식으로 분석해주세요.`,
          `절대 인사말 없이 바로 본론만 출력하세요.`,
          ``,
          `🎬 작품 정보`,
          `작품명: (드라마/영화/예능 이름)`,
          `회차: (몇 화인지, 파악 가능하면)`,
          `장르: (드라마/영화/예능 등)`,
          ``,
          `📖 줄거리`,
          `이 클립에서 어떤 일이 벌어지는지 기승전결로 5~7문장. 앞뒤 맥락까지 포함해서 쇼츠 나레이션으로 바로 쓸 수 있는 수준으로 작성.`,
          ``,
          `🎯 후킹 요소`,
          `왜 이 영상이 잘 됐는지, 시청자의 어떤 감정을 건드리는지 구체적으로.`,
          ``,
          `💬 하이라이트 대사`,
          `이 영상에서 가장 임팩트 있는 대사 2~3개를 영상에서 들은 그대로 인용.`,
          ``,
          `✏️ 추천 제목 5개`,
          `음슴체 또는 명사형으로 끝낼 것. 등장인물 이름 포함. "~요?" "~나요?" 절대 금지.`,
          `예시처럼: "문동은이 당한 충격적인 학교폭력 실화" / "연진이가 동은한테 저지른 짓 ㄷㄷ"`,
          ``,
          `🎙️ 나레이션 구성`,
          `오프닝 훅 (3초 안에 시청자 잡는 첫 문장):`,
          `본문 나레이션 (이 클립을 쇼츠로 만들 때 쓸 전체 나레이션):`,
          `클로징 (마지막 문장):`,
        ].join("\n");

        const res = await fetch("/api/gemini", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: geminiKey, videoUrl, prompt })
        });
        const data = await parseGeminiResponse(res);
        if (data.error) { setError(data.error); setLoading(false); return; }
        allResults.push(`🎬 **${card.title||videoUrl}**\n\n${data.result}`);
      }

      const finalResult = allResults.join("\n\n" + "=".repeat(40) + "\n\n");
      setResult(finalResult);

      const newHistory = [{
        title: targets.map(c=>c.title||c.url).join(", "),
        result: finalResult,
        date: new Date().toLocaleDateString("ko")
      }, ...history].slice(0, 10);
      setHistory(newHistory);
      localStorage.setItem("analysis_history", JSON.stringify(newHistory));
    } catch(e) { setError("오류: "+e.message); }
    setLoading(false);
  };

  const renderResult = (text) => text.split("\n").map((line,i)=>{
    const bold = line.replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>");
    const isSectionHeader = ["🎬","📖","🎯","💬","✏️","🎙️"].some(e=>line.startsWith(e));
    const isDivider = line.trim().startsWith("===");
    const isVideoHeader = line.startsWith("🔗");
    const isLabel = ["작품명:","회차:","장르:","오프닝 훅","본문 나레이션","클로징"].some(l=>line.startsWith(l));
    const isNum = /^[①②③④⑤]/.test(line);
    if (isDivider) return <hr key={i} className="my-6 border-gray-200"/>;
    if (isVideoHeader) return <p key={i} className="text-base font-black text-gray-900 mb-2" dangerouslySetInnerHTML={{__html:bold}}/>;
    if (isSectionHeader) return <p key={i} className="text-base font-black text-gray-900 mt-6 mb-2 pb-1 border-b-2 border-orange-200" dangerouslySetInnerHTML={{__html:bold}}/>;
    if (isLabel) return <p key={i} className="text-sm font-black text-orange-500 mt-2 mb-0.5" dangerouslySetInnerHTML={{__html:bold}}/>;
    if (isNum) return <p key={i} className="text-sm text-gray-800 bg-gray-50 rounded-xl px-3 py-2 mt-1" dangerouslySetInnerHTML={{__html:bold}}/>;
    if (line==="") return <div key={i} className="h-1"/>;
    return <p key={i} className="text-sm text-gray-700 leading-relaxed" dangerouslySetInnerHTML={{__html:bold}}/>;
  });

  const filtered = urlCards.filter(c=>
    !searchQ || c.title?.includes(searchQ) || c.channel?.includes(searchQ)
  );

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      {/* 헤더 */}
      <div className="text-center mb-6">
        <h2 className="text-2xl font-black text-gray-900 mb-1">🔍 영상 분석</h2>
        <p className="text-sm text-gray-400">Gemini가 영상을 직접 보고 클립·제목·대사를 뽑아드려요</p>
      </div>

      {!isValidGeminiKey(geminiKey)&&(
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-4 flex items-center justify-between">
          <p className="text-sm font-black text-amber-700">⚙️ Gemini API 키 등록 필요</p>
          <button onClick={onOpenSettings} className="text-xs font-black px-3 py-1.5 rounded-xl text-white" style={{background:"#FF6A00"}}>설정 열기</button>
        </div>
      )}

      <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-5 mb-4">
        {/* 자산리스트에서 선택 */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-black text-gray-600">📦 자산리스트에서 선택</label>
            <button onClick={()=>setShowCardPicker(o=>!o)}
              className="text-xs font-bold px-3 py-1.5 rounded-xl border border-gray-200 hover:bg-gray-50">
              {showCardPicker ? "접기 ▲" : `펼치기 ▼ (${urlCards.length}개)`}
            </button>
          </div>

          {/* 선택된 카드 미리보기 */}
          {selectedCards.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {selectedCards.map(c=>(
                <div key={c.id} className="flex items-center gap-1.5 bg-orange-50 border border-orange-200 rounded-xl px-2.5 py-1">
                  <img src={c.thumbnail} className="w-8 h-5 object-cover rounded"/>
                  <span className="text-xs font-bold text-orange-700 max-w-24 truncate">{c.title}</span>
                  <button onClick={()=>toggleCard(c)} className="text-orange-400 hover:text-orange-600 text-xs">✕</button>
                </div>
              ))}
            </div>
          )}

          {showCardPicker && (
            <div className="border border-gray-100 rounded-2xl overflow-hidden">
              <div className="p-2 border-b border-gray-100">
                <input value={searchQ} onChange={e=>setSearchQ(e.target.value)}
                  placeholder="제목, 채널명 검색..."
                  className="w-full text-sm px-3 py-2 rounded-xl border border-gray-200 outline-none"/>
              </div>
              <div className="max-h-60 overflow-y-auto">
                {filtered.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-6">유튜브 URL이 있는 카드가 없어요</p>
                ) : filtered.slice(0,30).map(c=>(
                  <div key={c.id} onClick={()=>toggleCard(c)}
                    className={`flex items-center gap-3 p-3 cursor-pointer hover:bg-gray-50 border-b border-gray-50 ${selectedCards.find(s=>s.id===c.id)?"bg-orange-50":""}`}>
                    <div className={`w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center ${selectedCards.find(s=>s.id===c.id)?"border-orange-400 bg-orange-400":"border-gray-300"}`}>
                      {selectedCards.find(s=>s.id===c.id)&&<span className="text-white text-xs">✓</span>}
                    </div>
                    <img src={c.thumbnail} className="w-14 h-9 object-cover rounded-lg flex-shrink-0"/>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-gray-900 truncate">{c.title}</p>
                      <p className="text-xs text-gray-400">{c.channel} · 조회수 {c.views}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 구분선 */}
        <div className="flex items-center gap-3 mb-4">
          <div className="flex-1 h-px bg-gray-100"/>
          <span className="text-xs text-gray-400 font-bold">또는</span>
          <div className="flex-1 h-px bg-gray-100"/>
        </div>

        {/* 직접 URL 입력 */}
        <div className="mb-4">
          <label className="text-xs font-black text-gray-600 block mb-2">🔗 유튜브 URL 직접 입력</label>
          <input value={customUrl} onChange={e=>setCustomUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="w-full border border-gray-200 rounded-2xl px-4 py-3 text-sm outline-none focus:border-orange-300"/>
        </div>

        {error&&<p className="text-xs text-red-500 mb-3">{error}</p>}

        <button onClick={analyze} disabled={loading||(selectedCards.length===0&&!customUrl.trim())}
          className="w-full py-3.5 rounded-2xl text-sm font-black text-white disabled:opacity-40 flex items-center justify-center gap-2"
          style={{background:"#FF6A00"}}>
          {loading
            ? <><div className="w-5 h-5 rounded-full border-2 border-white/40 border-t-white animate-spin"/><span>Gemini가 영상 분석 중...</span></>
            : <span>✨ 딸깍 분석 ({selectedCards.length > 0 ? `${selectedCards.length}개 선택` : "URL 입력"})</span>
          }
        </button>
        <p className="text-xs text-gray-400 text-center mt-2">Gemini가 영상을 직접 보고 실제 장면·대사·타임라인을 분석해요</p>
      </div>

      {/* 로딩 */}
      {loading&&(
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-8 text-center">
          <div className="w-10 h-10 rounded-full border-4 border-gray-200 border-t-orange-400 animate-spin mx-auto mb-4"/>
          <p className="text-sm font-bold text-gray-500">Gemini가 영상을 직접 보고 있어요...</p>
          <p className="text-xs text-gray-400 mt-1">실제 장면·대사·타임라인 분석 중 (30초~1분 소요)</p>
        </div>
      )}

      {/* 결과 */}
      {result&&!loading&&(
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 mb-4">
          <div className="flex items-center justify-between mb-4">
            <p className="text-base font-black text-gray-900">📋 분석 결과</p>
            <button onClick={()=>{navigator.clipboard.writeText(result);alert("복사됐어요!");}}
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-gray-100 text-gray-600">복사</button>
          </div>
          <div className="space-y-0.5">{renderResult(result)}</div>
        </div>
      )}

      {/* 히스토리 */}
      {history.length>0&&!result&&!loading&&(
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-5">
          <p className="text-xs font-black text-gray-500 mb-3">📂 최근 분석 기록</p>
          <div className="space-y-2">
            {history.map((h,i)=>(
              <div key={i} className="flex items-center gap-2">
                <button onClick={()=>setResult(h.result)} className="flex-1 text-left flex items-center gap-3 p-3 rounded-2xl hover:bg-gray-50">
                  <span className="text-lg">🎬</span>
                  <div><p className="text-sm font-bold text-gray-900 truncate">{h.title}</p><p className="text-xs text-gray-400">{h.date}</p></div>
                </button>
                <button onClick={()=>deleteHistory(i)} className="w-7 h-7 flex items-center justify-center rounded-full text-gray-300 hover:text-red-400 hover:bg-red-50 flex-shrink-0">✕</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const Dashboard = ({ cards, allTags }) => {
  if (cards.length === 0) return (
    <div className="flex flex-col items-center justify-center py-24 text-gray-300">
      <span className="text-5xl mb-4">📊</span>
      <p className="font-bold text-lg text-gray-400">필터 조건에 맞는 카드가 없어요</p>
      <p className="text-sm text-gray-300 mt-1">갤러리에서 기간/카테고리 필터를 바꿔보세요</p>
    </div>
  );
  // 카테고리별 평균 배수
  const catStats = useMemo(()=>{
    const map = {};
    cards.forEach(c=>{
      if (!c.mainCat||c.mainCat==="전체") return;
      if (!map[c.mainCat]) map[c.mainCat]={total:0,count:0,color:TAXONOMY[c.mainCat]?.color||"#888"};
      const m = parseFloat(c.multiplier?.replace("×","")||0);
      if (m>0){map[c.mainCat].total+=m;map[c.mainCat].count++;}
    });
    return Object.entries(map).map(([cat,{total,count,color}])=>({cat,avg:(total/count).toFixed(1),count,color}))
      .sort((a,b)=>parseFloat(b.avg)-parseFloat(a.avg));
  },[cards]);

  // 배수 TOP10
  const top10 = useMemo(()=>[...cards].sort((a,b)=>parseFloat(b.multiplier?.replace("×","")||0)-parseFloat(a.multiplier?.replace("×","")||0)).slice(0,10),[cards]);

  // 채널별 평균 배수
  const channelStats = useMemo(()=>{
    const map = {};
    cards.forEach(c=>{
      if (!c.channel) return;
      if (!map[c.channel]) map[c.channel]={total:0,count:0};
      const m = parseFloat(c.multiplier?.replace("×","")||0);
      if (m>0){map[c.channel].total+=m;map[c.channel].count++;}
    });
    return Object.entries(map).map(([ch,{total,count}])=>({ch,avg:(total/count).toFixed(1),count}))
      .sort((a,b)=>parseFloat(b.avg)-parseFloat(a.avg)).slice(0,8);
  },[cards]);

  // 배수 분포 히스토그램
  const distribution = useMemo(()=>{
    const buckets = [
      {label:"×5 미만",  min:0,  max:5,  color:"#94a3b8"},
      {label:"×5~10",    min:5,  max:10, color:"#60a5fa"},
      {label:"×10~20",   min:10, max:20, color:"#34d399"},
      {label:"×20~30",   min:20, max:30, color:"#f59e0b"},
      {label:"×30 이상", min:30, max:999,color:"#f43f5e"},
    ];
    return buckets.map(b=>({
      ...b,
      count: cards.filter(c=>{ const m=parseFloat(c.multiplier?.replace("×","")||0); return m>=b.min&&m<b.max; }).length
    }));
  },[cards]);

  // 태그별 현황
  const tagStats = useMemo(()=>
    allTags.map(tag=>({ tag, count:cards.filter(c=>c.tags?.includes(tag)).length })).filter(t=>t.count>0)
  ,[cards,allTags]);

  // 카테고리별 수집 수 (파이 대신 비율 바)
  const catCount = useMemo(()=>{
    const map = {};
    cards.forEach(c=>{ if(c.mainCat&&c.mainCat!=="전체") map[c.mainCat]=(map[c.mainCat]||0)+1; });
    return Object.entries(map).map(([cat,count])=>({cat,count,color:TAXONOMY[cat]?.color||"#888",emoji:TAXONOMY[cat]?.emoji||""}))
      .sort((a,b)=>b.count-a.count).slice(0,8);
  },[cards]);

  const maxAvg = Math.max(...catStats.map(s=>parseFloat(s.avg)),1);
  const maxChAvg = Math.max(...channelStats.map(s=>parseFloat(s.avg)),1);
  const maxDist = Math.max(...distribution.map(d=>d.count),1);
  const totalCatCount = catCount.reduce((s,c)=>s+c.count,0)||1;
  const maxMultiplier = parseFloat(top10[0]?.multiplier?.replace("×","")||0);

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">

      {/* 요약 카드 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label:"총 소재 수",  value:`${cards.length}개`,  icon:"🗂", bg:"#f0fdf4" },
          { label:"전체 평균 배수", value:`×${cards.length?((cards.reduce((s,c)=>s+parseFloat(c.multiplier?.replace("×","")||0),0))/cards.length).toFixed(1):"—"}`, icon:"📊", bg:"#eff6ff" },
          { label:"북마크",      value:`${cards.filter(c=>c.bookmarked).length}개`, icon:"★", bg:"#fefce8" },
          { label:"대본 보유",   value:`${cards.filter(c=>c.script).length}개`, icon:"📄", bg:"#faf5ff" },
        ].map(s=>(
          <div key={s.label} className="bg-white rounded-2xl p-4 shadow-sm border border-gray-50">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center mb-2 text-base" style={{backgroundColor:s.bg}}>{s.icon}</div>
            <p className="text-2xl font-black text-gray-900">{s.value}</p>
            <p className="text-xs text-gray-400 font-medium mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* 배수 분포 히스토그램 */}
      <div className="bg-white rounded-2xl p-5 shadow-sm">
        <h3 className="text-sm font-black text-gray-900 mb-1">📊 배수 분포</h3>
        <p className="text-xs text-gray-400 mb-4">수집된 영상들이 어느 배수 구간에 몰려있는지</p>
        <div className="flex items-end gap-2 h-28">
          {distribution.map(d=>(
            <div key={d.label} className="flex-1 flex flex-col items-center gap-1">
              <span className="text-xs font-black text-gray-700">{d.count}</span>
              <div className="w-full rounded-t-xl transition-all duration-700 min-h-[4px]"
                style={{height:`${maxDist>0?(d.count/maxDist)*80:4}px`, backgroundColor:d.color}}/>
              <span className="text-xs text-gray-500 font-medium text-center leading-tight">{d.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 카테고리별 평균 배수 + 수집 비율 나란히 */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {/* 평균 배수 */}
        <div className="bg-white rounded-2xl p-5 shadow-sm">
          <h3 className="text-sm font-black text-gray-900 mb-1">🎯 카테고리별 평균 배수</h3>
          <p className="text-xs text-gray-400 mb-4">어떤 장르가 알고리즘에 더 유리한지</p>
          {catStats.length===0 ? <p className="text-sm text-gray-400 text-center py-8">데이터 없음</p> : (
            <div className="space-y-3">
              {catStats.map(s=>(
                <div key={s.cat}>
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs">{TAXONOMY[s.cat]?.emoji}</span>
                      <span className="text-xs font-bold text-gray-700">{s.cat}</span>
                      <span className="text-xs text-gray-400">({s.count})</span>
                    </div>
                    <span className="text-xs font-black text-gray-900">×{s.avg}</span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-500"
                      style={{width:`${(parseFloat(s.avg)/maxAvg)*100}%`,backgroundColor:s.color}}/>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 수집 비율 */}
        <div className="bg-white rounded-2xl p-5 shadow-sm">
          <h3 className="text-sm font-black text-gray-900 mb-1">🗂 카테고리별 수집 비율</h3>
          <p className="text-xs text-gray-400 mb-4">어떤 장르를 얼마나 모았는지</p>
          {catCount.length===0 ? <p className="text-sm text-gray-400 text-center py-8">데이터 없음</p> : (
            <div className="space-y-3">
              {catCount.map(s=>(
                <div key={s.cat}>
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs">{s.emoji}</span>
                      <span className="text-xs font-bold text-gray-700">{s.cat}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400">{s.count}개</span>
                      <span className="text-xs font-black text-gray-900">{Math.round(s.count/totalCatCount*100)}%</span>
                    </div>
                  </div>
                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-500"
                      style={{width:`${(s.count/totalCatCount)*100}%`,backgroundColor:s.color}}/>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 채널별 평균 배수 */}
      <div className="bg-white rounded-2xl p-5 shadow-sm">
        <h3 className="text-sm font-black text-gray-900 mb-1">📺 채널별 평균 배수</h3>
        <p className="text-xs text-gray-400 mb-4">어떤 채널이 꾸준히 떡상하는지 — 벤치마킹 우선순위</p>
        {channelStats.length===0 ? <p className="text-sm text-gray-400 text-center py-8">데이터 없음</p> : (
          <div className="grid grid-cols-2 gap-2">
            {channelStats.map((s,i)=>(
              <div key={s.ch} className="flex items-center gap-2.5 p-3 bg-gray-50 rounded-2xl">
                <span className={`text-sm font-black w-5 text-center flex-shrink-0 ${i<3?"text-yellow-500":"text-gray-400"}`}>{i+1}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-gray-900 truncate">@{s.ch}</p>
                  <div className="mt-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                    <div className="h-full rounded-full" style={{width:`${(parseFloat(s.avg)/maxChAvg)*100}%`,background:"#FF6A00"}}/>
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-xs font-black text-gray-900">×{s.avg}</p>
                  <p className="text-xs text-gray-400">{s.count}개</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 배수 TOP10 */}
      <div className="bg-white rounded-2xl p-5 shadow-sm">
        <h3 className="text-sm font-black text-gray-900 mb-1">🏆 배수 TOP 10</h3>
        <p className="text-xs text-gray-400 mb-4">수집된 소재 중 가장 떡상한 영상들</p>
        <div className="space-y-2">
          {top10.map((item,i)=>{
            const color = TAXONOMY[item.mainCat]?.color||"#888";
            const pct = maxMultiplier>0?(parseFloat(item.multiplier?.replace("×","")||0)/maxMultiplier)*100:0;
            return (
              <a key={item.id} href={item.url} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-gray-50 transition-colors group cursor-pointer">
                <span className={`text-sm font-black w-6 text-center flex-shrink-0 ${i<3?"text-yellow-500":"text-gray-400"}`}>{i+1}</span>
                <img src={item.thumbnail} className="w-14 h-9 object-cover rounded-xl flex-shrink-0"/>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-gray-900 truncate group-hover:text-blue-600 transition-colors">{item.title}</p>
                  <p className="text-xs text-gray-400 mb-1">{item.channel} · {item.views}</p>
                  <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-700" style={{width:`${pct}%`,backgroundColor:color}}/>
                  </div>
                </div>
                <span className="text-xs font-black px-2 py-1 rounded-xl flex-shrink-0" style={{backgroundColor:color+"20",color}}>{item.multiplier}</span>
              </a>
            );
          })}
        </div>
      </div>

      {/* 태그별 현황 */}
      {tagStats.length>0&&(
        <div className="bg-white rounded-2xl p-5 shadow-sm">
          <h3 className="text-sm font-black text-gray-900 mb-1">🏷️ 태그별 소재 현황</h3>
          <p className="text-xs text-gray-400 mb-4">급하게 쓸 것 몇 개 남았는지 한눈에</p>
          <div className="flex flex-wrap gap-2">
            {tagStats.map(t=>(
              <div key={t.tag} className="flex items-center gap-2 bg-gray-50 rounded-2xl px-3 py-2">
                <span className="text-xs font-bold text-gray-700">{t.tag}</span>
                <span className="text-xs font-black bg-gray-900 text-white rounded-full w-5 h-5 flex items-center justify-center">{t.count}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ─────────────────────────────────────────────
// 카테고리 수정 모달
const CatEditModal = ({ item, onClose, onSave }) => {
  const [mainCat, setMainCat] = useState(item.mainCat||"전체");
  // subCat을 배열로 관리 (기존 string도 호환)
  const [subCats, setSubCats] = useState(()=>{
    if (!item.subCat||item.subCat==="전체") return [];
    return Array.isArray(item.subCat) ? item.subCat : [item.subCat];
  });
  const mainCats = Object.keys(TAXONOMY);
  const subs     = (TAXONOMY[mainCat]?.subs||[]).filter(s=>s!=="전체");

  const toggleSub = (s) => setSubCats(p=>p.includes(s)?p.filter(x=>x!==s):[...p,s]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm" onClick={e=>e.stopPropagation()}>
        <div className="p-5 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-sm font-black text-gray-900">📂 카테고리 수정</h2>
          <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-full bg-gray-100 text-gray-500 text-xs">✕</button>
        </div>
        <div className="p-5 space-y-4">
          <p className="text-xs text-gray-500 line-clamp-1 font-medium">{item.title}</p>

          {/* 대분류 */}
          <div>
            <label className="text-xs font-black text-gray-600 block mb-2">대분류 <span className="text-gray-400 font-normal">(1개 선택)</span></label>
            <div className="flex flex-wrap gap-1.5">
              {mainCats.map(c=>(
                <button key={c} onClick={()=>{setMainCat(c);setSubCats([]);}}
                  className="px-2.5 py-1 rounded-xl text-xs font-bold transition-all"
                  style={mainCat===c?{backgroundColor:TAXONOMY[c]?.color,color:"white"}:{backgroundColor:"#f3f4f6",color:"#6b7280"}}>
                  {TAXONOMY[c]?.emoji} {c}
                </button>
              ))}
            </div>
          </div>

          {/* 소분류 - 다중 선택 */}
          {subs.length>0&&(
            <div>
              <label className="text-xs font-black text-gray-600 block mb-2">소분류 <span className="text-gray-400 font-normal">(여러 개 선택 가능)</span></label>
              <div className="flex flex-wrap gap-1.5">
                {subs.map(s=>{
                  const active = subCats.includes(s);
                  return (
                    <button key={s} onClick={()=>toggleSub(s)}
                      className="px-2.5 py-1 rounded-xl text-xs font-bold transition-all border"
                      style={active?{backgroundColor:TAXONOMY[mainCat]?.color,color:"white",borderColor:"transparent"}:{backgroundColor:"#f3f4f6",color:"#6b7280",borderColor:"#e5e7eb"}}>
                      {active&&"✓ "}{s}
                    </button>
                  );
                })}
              </div>
              {subCats.length>0&&(
                <p className="text-xs text-gray-400 mt-1.5">선택됨: {subCats.join(", ")}</p>
              )}
            </div>
          )}

          <button onClick={()=>{onSave(item.id, mainCat, subCats);onClose();}}
            className="w-full py-2.5 rounded-2xl text-sm font-black text-gray-900"
            style={{background:"#FF6A00"}}>저장</button>
        </div>
      </div>
    </div>
  );
};

// 비디오 카드
// ─────────────────────────────────────────────
const VideoCard = ({ item, onSelect, isSelected, onBookmark, onMemo, onScript, onTag, onMyViews, onDelete, onCatEdit, allTags }) => {
  const subs = Array.isArray(item.subCat) ? item.subCat : (item.subCat&&item.subCat!=="전체"?[item.subCat]:[]);
  const IB = on => `h-8 flex items-center justify-center rounded-lg border text-sm transition-colors ${on?"border-orange-200 bg-orange-50 text-orange-700":"border-gray-200 bg-white text-gray-600 hover:border-gray-400"}`;
  return (
    <div
      className={`group relative bg-white rounded-xl overflow-hidden cursor-pointer transition-all border flex flex-col h-full ${isSelected?"border-orange-500 ring-2 ring-orange-500":"border-gray-200 hover:shadow-lg"}`}
      onClick={()=>onSelect(item.id)}
    >
      <div className="relative overflow-hidden bg-gray-900" style={{height:"220px"}}>
        {item.thumbnail&&<img src={item.thumbnail} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display="none";}} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"/>}
        {(()=>{ const m=parseFloat(String(item.multiplier||"").replace(/[^\d.]/g,""))||0;
          const st = m>=10?{background:"#DC2626",color:"#fff"}:m>=3?{background:OR,color:"#111"}:{background:"rgba(17,24,39,.6)",color:"#E5E7EB"};
          return <div className="absolute top-2 left-2 text-xs font-extrabold px-2 py-1 rounded-md tabular-nums" style={st} title={m>=3?"평소보다 3배 이상 튄 영상":undefined}>{item.multiplier||"—"}</div>; })()}
        <div className="absolute bottom-2 right-2 bg-black/75 text-white text-xs font-bold px-2 py-1 rounded-md tabular-nums">{item.views||"—"}</div>
        {isSelected&&<div className="absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center text-xs font-black" style={{background:OR,color:"#111"}}>✓</div>}
        <a href={item.url||"#"} target="_blank" rel="noopener noreferrer" onClick={e=>e.stopPropagation()} aria-label="유튜브에서 원본 보기"
          className="absolute inset-0 m-auto w-11 h-11 bg-white/90 rounded-full flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity">
          <svg className="w-4 h-4 text-gray-800 ml-0.5" fill="currentColor" viewBox="0 0 20 20"><path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z"/></svg>
        </a>
        <button onClick={e=>{e.stopPropagation();if(window.confirm("이 카드를 삭제할까요?"))onDelete(item.id);}} aria-label="카드 삭제"
          className="absolute bottom-2 left-2 w-7 h-7 flex items-center justify-center rounded-full bg-black/60 text-white text-xs opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-500">✕</button>
      </div>
      <div className="p-3 flex flex-col flex-1">
        <h3 className="text-sm font-bold text-gray-900 leading-snug line-clamp-2" style={{height:"2.6rem",overflow:"hidden"}}>{item.title}</h3>
        <p className="text-xs text-gray-500 mt-1 truncate">{item.channel} · {getDisplayDate(item)}</p>
        <div className="flex items-center gap-1 mt-2 overflow-hidden h-6">
          <button onClick={e=>{e.stopPropagation();onCatEdit(item);}} title="카테고리 바꾸기"
            className="text-xs font-bold px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200 flex-shrink-0">{item.mainCat||"미분류"}</button>
          {subs.slice(0,2).map(s=>(<span key={s} className="text-xs px-1.5 py-0.5 rounded-md bg-gray-50 text-gray-500 flex-shrink-0 max-w-[64px] truncate">{s}</span>))}
          {subs.length>2&&<span className="text-xs text-gray-400 flex-shrink-0">+{subs.length-2}</span>}
        </div>
        <div className="mt-auto pt-3 flex flex-col gap-1.5" onClick={e=>e.stopPropagation()}>
          <button onClick={()=>onScript(item)}
            className={`w-full h-9 rounded-lg text-sm font-extrabold transition-opacity hover:opacity-90 ${item.script?"bg-gray-900 text-white":""}`}
            style={item.script?{}:{background:OR,color:"#111"}}>{item.script?"대본 보기":"분석·대본"}</button>
          <div className="grid grid-cols-4 gap-1.5">
          <button onClick={()=>onMemo(item)} className={IB(!!item.memo)} title="메모" aria-label="메모">✎</button>
          <button onClick={()=>onTag(item)} className={IB(item.tags?.length>0)} title="태그" aria-label="태그">#</button>
          <button onClick={()=>onMyViews(item)} className={IB(!!item.myViews)} title="내 조회수" aria-label="내 조회수">↗</button>
          <button onClick={()=>onBookmark(item.id)} className={IB(item.bookmarked)} title="북마크" aria-label="북마크">{item.bookmarked?"★":"☆"}</button>
          </div>
        </div>
      </div>
    </div>
  );
};


// ─────────────────────────────────────────────
// 메인
// ─────────────────────────────────────────────
export default function ZeroClip() {
  const [loggedIn, setLoggedIn]     = useState(()=>sessionStorage.getItem("zc_auth")==="1");
  const [taxVersion, setTaxVersion] = useState(0); // taxonomy 변경 감지용
  const saveTAXONOMY = (t) => { TAXONOMY = t; localStorage.setItem("zc_taxonomy", JSON.stringify(t)); setTaxVersion(v=>v+1); };
  const addCategory    = (name, emoji, color) => { if (!name.trim()||TAXONOMY[name]) return; saveTAXONOMY({...TAXONOMY, [name]:{emoji, color, subs:["전체"]}}); };
  const removeCategory = (name) => { if (name==="전체") return; const t={...TAXONOMY}; delete t[name]; saveTAXONOMY(t); };
  const addSub    = (cat, sub) => { if (!TAXONOMY[cat]||TAXONOMY[cat].subs?.includes(sub)) return; const t={...TAXONOMY,[cat]:{...TAXONOMY[cat],subs:[...(TAXONOMY[cat].subs||["전체"]),sub]}}; saveTAXONOMY(t); };
  const removeSub = (cat, sub) => { const t={...TAXONOMY,[cat]:{...TAXONOMY[cat],subs:(TAXONOMY[cat].subs||[]).filter(s=>s!==sub)}}; saveTAXONOMY(t); };

  const [cards, setCards]           = useState(()=>{
    try { return JSON.parse(localStorage.getItem("zc_cards")||"[]"); } catch { return []; }
  });
  const [tab, setTab]               = useState("gallery");
  const [seatQ, setSeatQ]           = useState("");
  const [mainCat, setMainCat]       = useState("전체");
  const [subCat, setSubCat]         = useState("전체");
  const [search, setSearch]         = useState("");
  const [selectedIds, setSelectedIds]= useState([]);
  const [sortBy, setSortBy]         = useState("date");
  const [sortDir, setSortDir]       = useState("asc");
  const [period, setPeriod]         = useState("month");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo]     = useState("");
  const [showAdd, setShowAdd]       = useState(false);
  const [memoTarget, setMemoTarget] = useState(null);
  const [scriptTarget, setScriptTarget] = useState(null);
  const [tagTarget, setTagTarget]   = useState(null);
  const [myViewsTarget, setMyViewsTarget] = useState(null);
  const [catEditTarget, setCatEditTarget] = useState(null);
  const saveCat = (id, mainCat, subCat) => setCards(p=>{ const n=p.map(c=>c.id===id?{...c,mainCat,subCat}:c); localStorage.setItem("zc_cards",JSON.stringify(n)); return n; });
  const [aiTargets, setAiTargets]   = useState(null);
  const [showSettings, setShowSettings]         = useState(false);
  const [showChannelFetch, setShowChannelFetch]   = useState(false);
  const [showCategoryFetch, setShowCategoryFetch] = useState(false);
  const [showVideoAdd, setShowVideoAdd] = useState(false);
  const [showExport, setShowExport]               = useState(false);
  const [bookmarkOnly, setBookmarkOnly] = useState(false);
  const [activeTag, setActiveTag]   = useState("");
  const [allTags, setAllTags]       = useState(DEFAULT_TAGS);
  const [apiKey, setApiKey]         = useState(()=>localStorage.getItem("yt_api_key")||"");
  const [geminiKey, setGeminiKey]   = useState(()=>localStorage.getItem("gemini_api_key")||"");
  const [autoSyncing, setAutoSyncing] = useState(false);
  const [lastSynced, setLastSynced]   = useState(()=>localStorage.getItem("zc_last_synced")||"");

  // 등록된 레퍼런스 채널 목록 (자동 업데이트용)
  const [refChannels, setRefChannels] = useState(()=>{
    try { return JSON.parse(localStorage.getItem("zc_ref_channels")||"[]"); } catch { return []; }
  });
  const saveRefChannels = list => { setRefChannels(list); localStorage.setItem("zc_ref_channels", JSON.stringify(list)); };

  // 자동 업데이트: 마지막 동기화 후 6시간 지났으면 자동 실행
  useEffect(()=>{
    if (!apiKey||!apiKey.startsWith("AIza")) return;
    if (refChannels.length===0) return;
    const lastTs = lastSynced ? new Date(lastSynced).getTime() : 0;
    const sixHours = 6*60*60*1000;
    if (Date.now()-lastTs > sixHours) autoSync();
  }, [apiKey]);

  const autoSync = async () => {
    if (!apiKey||!apiKey.startsWith("AIza")||refChannels.length===0) return;
    setAutoSyncing(true);
    let newCount = 0;
    let updatedRefs = [...refChannels];
    try {
      for (const ch of refChannels) {
        // channelId 확보 - 없으면 URL(채널ID 또는 @핸들)로 한 번만 찾고 저장해둠
        let channelId = ch.id;
        if (!channelId && ch.url) {
          try { channelId = await resolveChannelId(ch.url, apiKey); } catch(err) { channelId = null; }
          if (channelId) updatedRefs = updatedRefs.map(r=>r.url===ch.url?{...r,id:channelId}:r);
        }
        if (!channelId) continue;

        let ids = [];
        try { ids = await fetchRecentVideoIds(channelId, 10, apiKey); } catch(err) { continue; }
        if (!ids.length) continue;
        const videoIds = ids.join(",");
        const vidRes   = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${videoIds}&key=${apiKey}`);
        const vidData  = await vidRes.json();
        const existing = JSON.parse(localStorage.getItem("zc_cards")||"[]");
        const existingUrls = new Set(existing.map(c=>c.url?.split("v=")?.[1]||c.url?.split("shorts/")?.[1]));
        // 채널별 평균 조회수 (배수 계산용) - 기존 카드 기준
        const chAvgViews = {};
        existing.forEach(c=>{
          const v = toViewsNum(c.views);
          if (!v) return;
          if (!chAvgViews[c.channel]) chAvgViews[c.channel] = [];
          chAvgViews[c.channel].push(v);
        });
        const chAvg = {};
        Object.entries(chAvgViews).forEach(([ch,list])=>{ chAvg[ch] = list.reduce((a,b)=>a+b,0)/list.length; });
        const newCards = (vidData.items||[]).filter(v=>!existingUrls.has(v.id)).map(v=>{
          const views    = parseInt(v.statistics?.viewCount||0);
          const viewsStr = views>=10000000?`${(views/10000000).toFixed(1)}천만`:views>=1000000?`${(views/1000000).toFixed(0)}백만`:views>=10000?`${Math.round(views/10000)}만`:`${views}`;
          const daysDiff = Math.floor((Date.now()-new Date(v.snippet.publishedAt))/86400000);
          const daysAgo  = daysDiff===0?"오늘":daysDiff<=3?`${daysDiff}일 전`:daysDiff<=14?"1주일 전":"1개월 전";
          // 카테고리: 등록된 카테고리 → 기존 카드에서 해당 채널 카테고리 추출 → 전체 순서로 fallback
          const chName = v.snippet.channelTitle;
          const existingCat = existing.filter(c=>c.channel===chName&&c.mainCat&&c.mainCat!=="전체")
            .reduce((acc,c)=>{ acc[c.mainCat]=(acc[c.mainCat]||0)+1; return acc; },{});
          const topCat = Object.entries(existingCat).sort((a,b)=>b[1]-a[1])[0]?.[0];
          const finalCat = (ch.category&&ch.category!=="전체") ? ch.category : (topCat||"전체");
          const avg = chAvg[chName];
          const multiplier = (views&&avg) ? `×${(views/avg).toFixed(1)}` : "×?";
          return { id:Date.now()+Math.random(), title:v.snippet.title, channel:chName, views:viewsStr, multiplier, mainCat:finalCat, subCat:"", daysAgo, url:`https://youtube.com/watch?v=${v.id}`, channelUrl:ch.url||"", thumbnail:v.snippet.thumbnails?.medium?.url||"", publishedAt:v.snippet?.publishedAt||"", bookmarked:false, memo:"", script:"", tags:[], myViews:"" };
        });
        if (newCards.length>0) {
          newCount += newCards.length;
          setCards(p=>{ const n=[...newCards,...p]; localStorage.setItem("zc_cards",JSON.stringify(n)); return n; });
        }
      }
      if (updatedRefs.some((r,i)=>r.id!==refChannels[i]?.id)) saveRefChannels(updatedRefs);
      // 동기화 후 배수 "×?" 남아있는 기존 카드 자동 복구
      setCards(p=>{
        const chAvgViews = {};
        p.forEach(c=>{
          const v = toViewsNum(c.views);
          if (!v) return;
          if (!chAvgViews[c.channel]) chAvgViews[c.channel] = [];
          chAvgViews[c.channel].push(v);
        });
        const chAvg = {};
        Object.entries(chAvgViews).forEach(([ch,list])=>{ chAvg[ch] = list.reduce((a,b)=>a+b,0)/list.length; });
        const healed = p.map(c=>{
          if (c.multiplier&&c.multiplier!=="×?") return c;
          const views = toViewsNum(c.views);
          const avg   = chAvg[c.channel];
          if (!views||!avg) return c;
          return {...c, multiplier:`×${(views/avg).toFixed(1)}`};
        });
        localStorage.setItem("zc_cards", JSON.stringify(healed));
        return healed;
      });
      const now = new Date().toISOString();
      setLastSynced(now); localStorage.setItem("zc_last_synced", now);
      if (newCount > 0) alert(`✅ ${newCount}개 새 영상을 추가했어요!`);
      else alert("새 영상이 없어요. 이미 최신 상태예요!");
    } catch(e) { console.error("autoSync error",e); alert("업데이트 중 오류가 발생했어요."); }
    setAutoSyncing(false);
  };

  const login        = () => { sessionStorage.setItem("zc_auth","1"); setLoggedIn(true); };
  const saveApiKey   = key => { setApiKey(key);    localStorage.setItem("yt_api_key", key); };

  // 기존 카드 날짜 일괄 업데이트
  const fixCardDates = async () => {
    if (!apiKey||!apiKey.startsWith("AIza")) { alert("API 키를 설정에서 먼저 등록해주세요"); return; }
    const missing = cards.filter(c=>!c.publishedAt&&c.url);
    if (missing.length===0) { alert("모든 카드에 날짜 정보가 있어요!"); return; }
    if (!window.confirm(`${missing.length}개 카드의 날짜 정보를 업데이트할게요. (시간이 걸릴 수 있어요)`)) return;

    let updated = 0;
    const CHUNK = 50;
    const allCards = [...cards];

    for (let i=0; i<missing.length; i+=CHUNK) {
      const chunk = missing.slice(i, i+CHUNK);
      const ids = chunk.map(c=>{
        const m = c.url?.match(/(?:v=|shorts\/)([A-Za-z0-9_-]{11})/);
        return m?.[1];
      }).filter(Boolean).join(",");
      if (!ids) continue;
      try {
        const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${ids}&key=${apiKey}`);
        const data = await res.json();
        data.items?.forEach(v=>{
          const idx = allCards.findIndex(c=>c.url?.includes(v.id));
          if (idx>=0 && v.snippet?.publishedAt) {
            allCards[idx] = {...allCards[idx], publishedAt: v.snippet.publishedAt};
            updated++;
          }
        });
      } catch(e) { console.error(e); }
    }
    setCards(allCards);
    localStorage.setItem("zc_cards", JSON.stringify(allCards));
    alert(`✅ ${updated}개 카드 날짜 업데이트 완료!`);
  };

  // 썸네일 복구
  const fixThumbnails = () => {
    const fixed = cards.map(c=>{
      const videoId = c.url?.match(/(?:v=|shorts\/)([A-Za-z0-9_-]{11})/)?.[1];
      if (!videoId) return c;
      return {...c, thumbnail:`https://img.youtube.com/vi/${videoId}/mqdefault.jpg`};
    });
    setCards(fixed);
    localStorage.setItem("zc_cards", JSON.stringify(fixed));
    alert(`✅ ${fixed.length}개 카드 썸네일 복구 완료!`);
  };

  // 배수 재계산 - 채널 평균 기준
  const recalcMultipliers = () => {
    if (!window.confirm("채널별 평균 조회수를 기준으로 배수를 재계산할게요.")) return;
    // 채널별 평균 조회수 계산
    const chAvg = {};
    const chCards = {};
    cards.forEach(c=>{
      const views = toViewsNum(c.views);
      if (!views) return;
      if (!chCards[c.channel]) chCards[c.channel] = [];
      chCards[c.channel].push(views);
    });
    Object.entries(chCards).forEach(([ch, viewsList])=>{
      chAvg[ch] = viewsList.reduce((a,b)=>a+b,0)/viewsList.length;
    });
    // 배수 재계산
    let updated = 0;
    const fixed = cards.map(c=>{
      const views = toViewsNum(c.views);
      const avg = chAvg[c.channel];
      if (!views || !avg || avg===0) return c;
      const newMulti = `×${(views/avg).toFixed(1)}`;
      if (newMulti !== c.multiplier) updated++;
      return {...c, multiplier: newMulti};
    });
    setCards(fixed);
    localStorage.setItem("zc_cards", JSON.stringify(fixed));
    alert(`✅ ${updated}개 카드 배수 재계산 완료!`);
  };

  const saveGeminiKey= key => { setGeminiKey(key); localStorage.setItem("gemini_api_key", key); };
  const addTag    = tag => { if (!allTags.includes(tag)) setAllTags(p=>[...p,tag]); };
  const removeTag = tag => { setAllTags(p=>p.filter(t=>t!==tag)); setCards(p=>p.map(c=>({...c,tags:c.tags?.filter(t=>t!==tag)||[]}))); };

  const subs = [];
  const color = TAXONOMY[mainCat]?.color||"#374151";

  const handleMainCat  = cat => { setMainCat(cat); setSubCat("전체"); };
  const toggleSelect   = id  => setSelectedIds(p=>p.includes(id)?p.filter(i=>i!==id):[...p,id]);
  const updateCards    = (newCards) => { setCards(newCards); localStorage.setItem("zc_cards", JSON.stringify(newCards)); };
  const toggleBookmark = id  => setCards(p=>{ const n=p.map(c=>c.id===id?{...c,bookmarked:!c.bookmarked}:c); localStorage.setItem("zc_cards",JSON.stringify(n)); return n; });
  const saveMemo       = (id,memo)   => setCards(p=>{ const n=p.map(c=>c.id===id?{...c,memo}:c);   localStorage.setItem("zc_cards",JSON.stringify(n)); return n; });
  const saveScript     = (id,script) => setCards(p=>{ const n=p.map(c=>c.id===id?{...c,script}:c); localStorage.setItem("zc_cards",JSON.stringify(n)); return n; });
  const saveTags       = (id,tags)   => setCards(p=>{ const n=p.map(c=>c.id===id?{...c,tags}:c);   localStorage.setItem("zc_cards",JSON.stringify(n)); return n; });
  const saveMyViews    = (id,myViews)=> setCards(p=>{ const n=p.map(c=>c.id===id?{...c,myViews}:c);localStorage.setItem("zc_cards",JSON.stringify(n)); return n; });
  const addCard        = card => setCards(p=>{ const n=[card,...p]; localStorage.setItem("zc_cards",JSON.stringify(n)); return n; });
  const deleteCard     = id   => setCards(p=>{ const n=p.filter(c=>c.id!==id); localStorage.setItem("zc_cards",JSON.stringify(n)); return n; });

  const filtered = cards
    .filter(item=>{
      if (bookmarkOnly&&!item.bookmarked) return false;
      if (activeTag&&!item.tags?.includes(activeTag)) return false;
      if (mainCat!=="전체"&&item.mainCat!==mainCat) return false;
      if (subCat!=="전체"&&item.subCat!==subCat)  return false;
      if (search&&!item.title.includes(search)&&!item.channel.includes(search)&&!item.subCat?.includes(search)) return false;
      if (!isInPeriod(item,period,customFrom,customTo)) return false;
      return true;
    })
    .sort((a,b)=>{
      const dir=sortDir==="desc"?-1:1;
      if (sortBy==="multiplier") return dir*(parseFloat(b.multiplier?.replace("×","")||0)-parseFloat(a.multiplier?.replace("×","")||0));
      if (sortBy==="views") return dir*(toViewsNum(b.views)-toViewsNum(a.views));
      if (sortBy==="date") return dir*(getCardDays(a)-getCardDays(b));
      if (sortBy==="added") return dir*(new Date(b.addedAt||0)-new Date(a.addedAt||0));
      return 0;
    });

  const bookmarkCount = cards.filter(c=>c.bookmarked).length;

  if (!loggedIn) return <LoginScreen onLogin={login}/>;

  const NAV = [
    {key:"gallery",  label:"홈"},
    {key:"radar",    label:"발굴 레이더"},
    {key:"gukbap",   label:"국밥리스트"},
    {key:"seat",     label:"자리 체크"},
    {key:"analysis", label:"분석·대본"},
  ];
  const navCls = on => `relative h-14 flex items-center px-3 text-sm whitespace-nowrap flex-shrink-0 transition-colors ${on?"text-gray-900 font-bold":"text-gray-500 hover:text-gray-900 font-medium"}`;
  const NavLine = () => <span className="absolute left-2 right-2 bottom-0 h-0.5 rounded-full" style={{background:OR}}/>;

  return (
    <div className="min-h-screen" style={{background:"#F5F6F8"}}>
      {/* ── 헤더 ── */}
      <header className="sticky top-0 z-30 bg-white border-b border-gray-200">
        <nav className="max-w-7xl mx-auto px-4 flex items-center gap-1 overflow-x-auto" aria-label="주 메뉴">
          <button onClick={()=>setTab("gallery")} className="flex items-center gap-2 mr-4 flex-shrink-0" aria-label="귤박스 홈">
            <Logo size={28}/><span className="text-[17px] font-extrabold tracking-tight text-gray-900">귤박스</span>
          </button>
          {NAV.map(t=>(
            <button key={t.key} onClick={()=>setTab(t.key)} className={navCls(tab===t.key)} aria-current={tab===t.key?"page":undefined}>
              {t.label}{tab===t.key&&<NavLine/>}
            </button>
          ))}
          <div className="flex-1 min-w-[16px]"/>
          <button onClick={()=>setTab("channels")} className={navCls(tab==="channels")} aria-current={tab==="channels"?"page":undefined}>
            레퍼런스 채널{tab==="channels"&&<NavLine/>}
          </button>
          <button onClick={()=>setShowSettings(true)} className={navCls(false)}>설정</button>
        </nav>
      </header>

      {/* ── 탭 콘텐츠 ── */}
      {tab==="gukbap" ? (
        <GukbapTab onSeatCheck={t=>{ setSeatQ(searchName(t)); setTab("seat"); }}/>
      ) : tab==="radar" ? (
        <RadarTab apiKey={apiKey} geminiKey={geminiKey} refChannels={refChannels} saveRefChannels={saveRefChannels} cards={cards}
          onSeatCheck={t=>{ setSeatQ(searchName(t)); setTab("seat"); }} onOpenSettings={()=>setShowSettings(true)} onGoChannels={()=>setTab("channels")}/>
      ) : tab==="seat" ? (
        <SeatCheckTab apiKey={apiKey} query={seatQ} setQuery={setSeatQ} onOpenSettings={()=>setShowSettings(true)}/>
      ) : tab==="analysis" ? (
        <AnalysisTab cards={cards} geminiKey={geminiKey} onOpenSettings={()=>setShowSettings(true)}/>
      ) : tab==="channels" ? (
        <ChannelsTab cards={cards} refChannels={refChannels} saveRefChannels={saveRefChannels} onUpdateCards={saveCat} apiKey={apiKey}
          onAddChannel={()=>setShowChannelFetch(true)} onSync={autoSync} syncing={autoSyncing} lastSynced={lastSynced}
          onBulkCatChange={(chName,mainCat,subCat)=>{
          setCards(p=>{ const n=p.map(c=>c.channel===chName?{...c,mainCat,subCat}:c); localStorage.setItem("zc_cards",JSON.stringify(n)); return n; });
        }} onDeleteChannel={chName=>{
          setCards(p=>{ const n=p.filter(c=>c.channel!==chName); localStorage.setItem("zc_cards",JSON.stringify(n)); return n; });
          const stillRef = refChannels.filter(r=>r.name===chName);
          if (stillRef.length>0) saveRefChannels(refChannels.filter(r=>r.name!==chName));
        }} onFilterChannel={ch=>{ setTab("gallery"); setMainCat("전체"); }} />
      ) : (
        <main className="max-w-7xl mx-auto px-4 py-7">
          {(!apiKey||!isValidGeminiKey(geminiKey))&&(
            <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 bg-white border border-gray-200 rounded-xl px-4 py-3 text-sm">
              <span className="font-bold text-gray-900">처음이세요?</span>
              {!apiKey&&<span className="text-gray-600">유튜브 API 키가 아직 없어요.</span>}
              {!isValidGeminiKey(geminiKey)&&<span className="text-gray-600">Gemini 키가 아직 없어요.</span>}
              <button onClick={()=>setShowSettings(true)} className="font-bold text-orange-700 hover:underline">설정에서 연결하기</button>
            </div>
          )}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-[28px] font-extrabold tracking-tight text-gray-900 leading-tight">자산리스트</h1>
                <div className="relative group">
                  <button type="button" aria-label="Gemini 키 주의사항" aria-describedby="gemini-tip"
                    className="w-6 h-6 rounded-full border-2 border-gray-300 text-gray-400 text-xs font-black flex items-center justify-center hover:border-gray-400 hover:text-gray-500 focus:outline-none focus:border-gray-500 focus:text-gray-600 mt-1">!</button>
                  <div id="gemini-tip" role="tooltip"
                    className="invisible opacity-0 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 transition-opacity absolute left-0 top-full mt-2 z-40 w-80 bg-gray-900 text-white text-sm leading-relaxed rounded-xl p-4 shadow-xl">
                    <p className="font-bold mb-1.5">Gemini 키는 무료 키로 쓰세요</p>
                    <p className="text-gray-300">구글 계정에 결제 수단을 한 번이라도 등록하면, 새로 만든 키도 유료 프로젝트로 잡혀요. 그러면 무료 사용량이 적용되지 않고, 선불 크레딧을 충전하기 전까지 분석이 막혀요.</p>
                    <p className="text-gray-300 mt-1.5">결제 수단을 등록하지 않은 구글 계정으로 키를 만들어 주세요.</p>
                  </div>
                </div>
              </div>
              <p className="text-sm text-gray-500 mt-1">레퍼런스 채널에서 모은 영상 {cards.length}개{lastSynced?` · 마지막 업데이트 ${calcDaysAgoText(lastSynced)}`:""}</p>
            </div>
            <div className="flex gap-2">
              {refChannels.length>0&&(
                <button onClick={autoSync} disabled={autoSyncing}
                  className="h-10 px-4 rounded-[10px] border border-gray-200 bg-white text-sm font-bold text-gray-900 hover:border-gray-400 disabled:opacity-50 flex items-center gap-2">
                  {autoSyncing&&<span className="w-3 h-3 rounded-full border-2 border-gray-300 border-t-gray-900 animate-spin"/>}
                  {autoSyncing?"업데이트 중...":"새 영상 업데이트"}
                </button>
              )}
              <button onClick={()=>setShowChannelFetch(true)} className="h-10 px-4 rounded-[10px] bg-gray-900 text-white text-sm font-bold hover:bg-black">채널 추가</button>
            </div>
          </div>

          <div className="flex gap-2 mt-5 mb-4 flex-wrap items-center">
            <CategoryDropdown mainCat={mainCat} onSelect={handleMainCat} cards={cards}/>
            {mainCat!=="전체"&&(TAXONOMY[mainCat]?.subs||[]).filter(s=>s!=="전체").length>0&&(
              <SubCatDropdown mainCat={mainCat} subCat={subCat} onSelect={setSubCat} cards={cards} color={TAXONOMY[mainCat]?.color}/>
            )}
            <span aria-hidden="true" className="w-px h-6 bg-gray-200 mx-1"/>
            <SortFilter sortBy={sortBy} setSortBy={setSortBy} sortDir={sortDir} setSortDir={setSortDir}/>
            <PeriodFilter period={period} setPeriod={setPeriod} customFrom={customFrom} setCustomFrom={setCustomFrom} customTo={customTo} setCustomTo={setCustomTo}/>
            <TagFilter allTags={allTags} activeTag={activeTag} setActiveTag={setActiveTag}/>
            <button onClick={()=>setBookmarkOnly(b=>!b)} aria-pressed={bookmarkOnly}
              className={FBTN+(bookmarkOnly?" !border-orange-300 !bg-orange-50 !text-orange-700":"")}>
              {bookmarkOnly?"★":"☆"} 북마크 {bookmarkCount}
            </button>
            <div className="flex-1"/>
            <div className="relative">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
              <label htmlFor="home-search" className="sr-only">제목·채널 검색</label>
              <input id="home-search" type="text" placeholder="제목·채널 검색" value={search} onChange={e=>setSearch(e.target.value)}
                className="h-10 w-52 pl-9 pr-3 text-sm bg-white rounded-[10px] border border-gray-200 outline-none focus:border-gray-400 placeholder-gray-400"/>
            </div>
            <span className="text-xs text-gray-500 tabular-nums">{filtered.length}개</span>
          </div>

          {filtered.length===0?(
            <div className="flex flex-col items-center justify-center py-24 text-center bg-white border border-gray-200 rounded-xl">
              <p className="font-bold text-gray-900">{cards.length===0?"아직 모은 영상이 없어요":"조건에 맞는 영상이 없어요"}</p>
              <p className="text-sm text-gray-500 mt-1">{cards.length===0?"레퍼런스 채널을 추가하면 영상이 자동으로 모여요.":"카테고리나 기간 필터를 바꿔보세요."}</p>
              {cards.length===0&&<button onClick={()=>setTab("channels")} className="mt-4 h-10 px-4 rounded-[10px] text-sm font-bold" style={{background:OR,color:"#111"}}>레퍼런스 채널 추가하기</button>}
            </div>
          ):(
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(200px, 1fr))",gap:"16px",alignItems:"stretch"}}>
              {filtered.map(item=>(
                <VideoCard key={item.id} item={item}
                  onSelect={toggleSelect} isSelected={selectedIds.includes(item.id)}
                  onBookmark={toggleBookmark} onMemo={setMemoTarget} onScript={setScriptTarget}
                  onTag={setTagTarget} onMyViews={setMyViewsTarget} onDelete={deleteCard} onCatEdit={setCatEditTarget} allTags={allTags}/>
              ))}
            </div>
          )}
          {filtered.length>0&&<p className="text-xs text-gray-500 mt-4">카드를 누르면 여러 개를 골라 AI 분석이나 기획안으로 묶을 수 있어요.</p>}
        </main>
      )}
      <footer className="max-w-7xl mx-auto px-4 py-8 text-xs text-gray-500 flex items-center gap-2 border-t border-gray-200 mt-10">
        <span className="font-bold text-sky-600 border border-sky-500 rounded px-1.5 py-0.5">TMDB</span>
        This product uses the TMDB API but is not endorsed or certified by TMDB.
      </footer>

      {/* ── 선택 바 ── */}
      {selectedIds.length>0&&(
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40">
          <div className="flex items-center gap-2 bg-gray-900 text-white px-4 py-3 rounded-2xl shadow-2xl">
            <span className="text-sm font-bold">{selectedIds.length}개</span>
            <button onClick={()=>setAiTargets(cards.filter(c=>selectedIds.includes(c.id)))}
              className="text-xs font-bold px-3 py-1.5 rounded-xl flex items-center gap-1"
              style={{background:"linear-gradient(135deg,#6366f1,#8b5cf6)"}}>
              ✨ AI 분석
            </button>
            <button onClick={()=>setShowExport(true)} className="text-xs bg-white text-gray-900 font-bold px-3 py-1.5 rounded-xl hover:bg-gray-100">📋 기획안</button>
            <button onClick={()=>setSelectedIds([])} className="text-xs text-gray-400 hover:text-white">취소</button>
          </div>
        </div>
      )}

      {/* ── 모달들 ── */}
      {showAdd          &&<AddCardModal      onClose={()=>setShowAdd(false)}          onAdd={addCard} allTags={allTags}/>}
      {memoTarget       &&<MemoModal         item={memoTarget}   onClose={()=>setMemoTarget(null)}    onSave={saveMemo}/>}
      {scriptTarget     &&<ScriptModal       item={scriptTarget}  onClose={()=>setScriptTarget(null)}  onSave={saveScript} geminiKey={geminiKey}/>}
      {tagTarget        &&<TagModal          item={tagTarget}     onClose={()=>setTagTarget(null)}     onSave={saveTags} allTags={allTags}/>}
      {myViewsTarget    &&<MyViewsModal      item={myViewsTarget} onClose={()=>setMyViewsTarget(null)} onSave={saveMyViews}/>}
      {catEditTarget    &&<CatEditModal      item={catEditTarget} onClose={()=>setCatEditTarget(null)} onSave={saveCat}/>}
      {aiTargets        &&<AiAnalysisModal   items={aiTargets}   onClose={()=>setAiTargets(null)} geminiKey={geminiKey}/>}
      {showExport       &&<ExportModal       items={cards.filter(c=>selectedIds.includes(c.id))} onClose={()=>setShowExport(false)}/>}
      {showSettings     &&<SettingsModal     apiKey={apiKey} onSave={saveApiKey} geminiKey={geminiKey} onSaveGemini={saveGeminiKey} onClose={()=>setShowSettings(false)} allTags={allTags} onAddTag={addTag} onRemoveTag={removeTag} taxonomy={TAXONOMY} onAddCategory={addCategory} onRemoveCategory={removeCategory} onAddSub={addSub} onRemoveSub={removeSub} onFixDates={fixCardDates} onFixThumbnails={fixThumbnails} onRecalcMultipliers={recalcMultipliers} onChangePassword={pw=>{localStorage.setItem("zc_password",pw);}}/>}
      {showVideoAdd     &&<VideoAddModal onAdd={addCard} onClose={()=>setShowVideoAdd(false)} apiKey={apiKey} cards={cards}/>}
      {showCategoryFetch&&<CategoryAutoFetchModal apiKey={apiKey} onAdd={addCard} onClose={()=>setShowCategoryFetch(false)}/>}
      {showChannelFetch &&<ChannelFetchModal apiKey={apiKey} onAdd={addCard} onClose={()=>setShowChannelFetch(false)}
        refChannels={refChannels}
        onRegisterChannel={ch=>{ if(!refChannels.find(r=>r.url===ch.url)) saveRefChannels([...refChannels,ch]); }}
        onRemoveChannel={url=>saveRefChannels(refChannels.filter(r=>r.url!==url))}/>}
    </div>
  );
}
// cache bust Thu Jun  4 02:34:35 UTC 2026
