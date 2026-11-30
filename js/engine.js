/*
 * 평가 엔진 (규칙 기반, 서버·API 키 없음)
 * - 입력: 사업명, 사업내용, 위치(동), 사업 단위(동/시), 희망 예산(만원)
 * - 출력: 불가기준 점검, 주요업무계획과의 겹침, 선정 사례 대비 수정 방향, 예산 추천
 * 모든 근거는 js/data-*.js 에 들어 있는 성남시 공개 자료이며, 결과는 참고용입니다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(globalThis);
  else root.PBEngine = factory(root);
})(typeof window !== 'undefined' ? window : globalThis, function (G) {
  'use strict';

  var PROJECTS = G.PB_PROJECTS || [];
  var POLICIES = G.PB_POLICIES || [];
  var DONG_CAP = 3000; // 만원, 동별 공모 규모(운영계획)

  /* ---------- 텍스트 처리 ---------- */
  // 사용자가 쓴 말을 자료 속 표현으로 넓혀서 비교하기 위한 동의어 묶음
  var SYN = [
    ['결빙 빙판 얼음 눈길 폭설 대설 한파 서리', '제설 결빙 한파 대설 겨울철 미끄럼방지'],
    ['미끄럼 미끄러 낙상 넘어', '낙상 미끄럼방지 핸드레일 안전'],
    ['어둡 야간 컴컴 범죄 방범 무섭', '조명 가로등 CCTV 안전 솔라표지병'],
    ['횡단보도 건널목 신호', '횡단보도 보행 안전 솔라표지병'],
    ['보도 인도 보행 걷기', '보행 보도 보행환경'],
    ['아이 어린이 통학 등굣길 스쿨존', '어린이 통학 안전 펜스'],
    ['어르신 노인 경로 고령', '어르신 노인 경로'],
    ['더위 폭염 그늘 무더위 햇볕', '폭염 그늘막 쿨링포그 그늘'],
    ['강아지 반려견 애견 반려동물', '반려견 놀이터 동물'],
    ['쓰레기 무단투기 청소 분리배출', '쓰레기 무단투기 자원순환 화단'],
    ['꽃 화단 조경 가로화분 식재', '화단 화분 식재 꽃길'],
    ['운동 체육 헬스 배드민턴 건강', '운동 체육 건강 운동기구'],
    ['벽화 도색 미관 담장 칠', '벽화 도색 담장 환경개선'],
    ['도서 책 독서 도서관', '도서관 독서 책'],
    ['주차 불법주정차', '주차 공영주차장'],
    ['벤치 쉼터 휴게', '벤치 쉼터 그늘막']
  ];
  var JOSA = /(으로|에서|에게|까지|부터|하고|이나|라는|이라|처럼|보다|에는|에도|으로서|입니다|합니다|하는|하여|해서|하기|위한|위해|통한|대한|및|과|와|을|를|이|가|은|는|에|의|로|도|만)$/;
  var STOP = ['사업', '설치', '조성', '지원', '운영', '개선', '정비', '추진', '관내', '일대', '주민', '시민', '구간', '있습니다', '합니다', '필요', '위해', '통해'];

  function normalize(s) { return String(s || '').toLowerCase().replace(/[^가-힣a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function words(s) {
    return normalize(s).split(' ').map(function (w) { return w.length > 2 ? w.replace(JOSA, '') : w; }).filter(function (w) { return w.length >= 2; });
  }
  function bigrams(wordsList) {
    var out = {};
    wordsList.forEach(function (w) { for (var i = 0; i < w.length - 1; i++) out[w.slice(i, i + 2)] = 1; });
    return out;
  }
  function expand(text) {
    var extra = [];
    SYN.forEach(function (g) {
      if (g[0].split(' ').some(function (k) { return text.indexOf(k) >= 0; })) extra.push(g[1]);
    });
    return text + ' ' + extra.join(' ');
  }

  /* ---------- IDF: 두 자료를 한 묶음으로 계산 ---------- */
  var docs = [];
  PROJECTS.forEach(function (p, i) { docs.push({ kind: 'project', i: i, grams: bigrams(words(p.name)) }); });
  POLICIES.forEach(function (p, i) { docs.push({ kind: 'policy', i: i, grams: bigrams(words(p.t)) }); });
  var df = {};
  docs.forEach(function (d) { Object.keys(d.grams).forEach(function (g) { df[g] = (df[g] || 0) + 1; }); });
  function idf(g) { return Math.log((docs.length + 1) / ((df[g] || 0) + 1)) + 0.2; }
  var GENERIC_GRAMS = {};
  STOP.forEach(function (w) { Object.keys(bigrams([w])).forEach(function (g) { GENERIC_GRAMS[g] = 1; }); });

  // 자료 쪽 제목이 질문에서 얼마나 설명되는지(가중 겹침) + 겹친 글자쌍 수
  function score(queryGrams, docGrams) {
    var tot = 0, hit = 0, n = 0, specific = 0;
    Object.keys(docGrams).forEach(function (g) {
      var w = idf(g) * (GENERIC_GRAMS[g] ? 0.35 : 1);
      tot += w;
      if (queryGrams[g]) { hit += w; n++; if (!GENERIC_GRAMS[g]) specific++; }
    });
    return { s: tot ? hit / tot : 0, n: n, specific: specific };
  }

  function queryOf(input) {
    var nameT = expand(normalize(input.name)), bodyT = expand(normalize((input.content || '') + ' ' + (input.keywords || '') + ' ' + (input.detail || '')));
    var nameW = words(nameT), bodyW = words(bodyT);
    return { name: bigrams(nameW), all: bigrams(nameW.concat(bodyW)), nameWords: nameW, text: normalize([input.name, input.content, input.keywords, input.detail].join(' ')) };
  }

  function findSimilar(q, list, getGrams, opt) {
    var res = [];
    list.forEach(function (item, i) {
      var g = getGrams(item, i);
      var a = score(q.name, g), b = score(q.all, g);
      var s = Math.max(a.s * 1.15, b.s * 0.9);
      var specific = Math.max(a.specific, b.specific);
      if (specific >= (opt.minSpecific || 1) && s >= (opt.min || 0.2)) res.push({ item: item, i: i, s: Math.min(1, s), spec: specific });
    });
    res.sort(function (x, y) { return y.s - x.s; });
    return res.slice(0, opt.top || 3);
  }

  /* ---------- 불가기준 점검 ---------- */
  var RULES = [
    { id: 'labor', label: '인건비·경상경비', basis: '인건비·법적경비·경상경비가 드는 사업은 제안할 수 없습니다.', re: /인건비|채용|고용|급여|수당|사례비|강사료|운영\s?요원|관리원|인력\s?(배치|운영|채용)/, level: 'bad', hint: '사람을 고용하거나 매달 드는 비용 대신, 한 번에 끝나는 시설·물품 설치로 쓸 수 있는지 살펴보세요.' },
    { id: 'event', label: '일회성 행사', basis: '일회성 행사·축제성 사업은 제안할 수 없습니다.', re: /행사|축제|캠페인|공연|대회|이벤트|페스티벌|발대식|체험\s?교실/, level: 'bad', hint: '행사 자체가 아니라 남는 시설이나 설비가 사업의 중심인지 확인하세요.' },
    { id: 'goods', label: '물품 배부(선거법 검토)', basis: '기기·물품을 나눠주는 사업은 선거법 저촉 여부를 사전에 검토합니다.', re: /배부|나눠|나누어|증정|무상\s?(제공|보급)|꾸러미|쿠폰|상품권|손난로|지급/, level: 'warn', hint: '주민 개인에게 나눠주는 방식이면 선거법 검토 대상이 될 수 있습니다. 공용 시설로 바꿀 수 있는지 확인하세요.' },
    { id: 'asset', label: '자산성 물품 구입', basis: '자산성 물품 구입은 제안할 수 없습니다.', re: /구입|구매|노트북|컴퓨터|태블릿|차량\s?구입|장비\s?구입|기기\s?구입/, level: 'warn', hint: '물품을 사는 것이 아니라 시설을 설치·정비하는 사업인지 확인하세요.' },
    { id: 'private', label: '사유지', basis: '개인 사유지에 예산을 쓰는 사업은 제안할 수 없습니다.', re: /사유지|개인\s?(소유|토지|주택)|사설|상가\s?내부|아파트\s?(단지\s?내|내부)|건물\s?내부/, level: 'warn', hint: '대상지가 시·구·동이 관리하는 공공 부지인지 확인하세요.' },
    { id: 'other', label: '타 기관 소관', basis: '타 기관(교육청, 경찰서, 철도공사, 한국전력공사 등) 소관 사업은 제안할 수 없습니다.', re: /교육청|교내|학교\s?(건물|운동장|시설|내부)|경찰서|한국전력|한전(?!\s?(사거리|삼거리|네거리|앞|인근|근처))|코레일|철도공사|한국도로공사|고속도로|국도|군부대/, level: 'warn', hint: '대상 시설을 관리하는 기관이 성남시인지 확인하세요.' },
    { id: 'civil', label: '단순 민원', basis: '지속적으로 제기되는 단순 민원사업은 제안할 수 없습니다.', re: /단속|민원|신고|불법\s?주정차|제설\s?요청|항의|철거\s?요구/, level: 'warn', hint: '요청이나 단속이 아니라 시설 설치·정비 사업으로 쓸 수 있는지 확인하세요.' },
    { id: 'continue', label: '계속사업', basis: '계속사업은 제안할 수 없고, 일회성 사업이어야 합니다.', re: /매년|매월|매달|상시\s?운영|지속적으로\s?운영|정기적으로\s?운영|운영\s?(비|지원)|유지\s?보수\s?비|계속\s?(지원|사업)/, level: 'warn', hint: '한 번 설치하면 끝나는 일회성 사업으로 설명할 수 있는지 확인하세요.' }
  ];

  function checkRules(input, q, dupDong) {
    var out = [], text = [input.name, input.content, input.keywords].join(' ');
    RULES.forEach(function (r) {
      var m = text.match(r.re);
      out.push(m ? { id: r.id, label: r.label, level: r.level, basis: r.basis, found: m[0], hint: r.hint } : { id: r.id, label: r.label, level: 'ok', basis: r.basis });
    });
    // 필수요건
    var hasPlace = !!(input.dong || (input.detail || '').trim());
    out.push({ id: 'place', label: '사업 위치(필수요건)', level: hasPlace ? 'ok' : 'bad', basis: '사업 위치와 소요예산은 필수요건입니다.', found: input.dong ? input.dong + (input.detail ? ' ' + input.detail : '') : '', hint: hasPlace ? '' : '동이나 도로명 등 위치를 적어주세요.' });
    if (input.scope === '동' && input.budget > DONG_CAP) {
      out.push({ id: 'cap', label: '동 단위 예산 상한', level: 'bad', basis: '동별 공모 규모는 3,000만원입니다.', found: input.budget + '만원', hint: '규모를 줄이거나 시 단위 사업으로 바꿔 보세요.' });
    } else if (input.scope === '동') {
      out.push({ id: 'cap', label: '동 단위 예산 상한', level: 'ok', basis: '동별 공모 규모는 3,000만원입니다.', found: input.budget ? input.budget + '만원' : '' });
    }
    if (dupDong.length) {
      var strong = dupDong[0].s >= 0.55;
      out.push({ id: 'recent', label: '최근 3년 동일 대상지', level: strong ? 'bad' : 'warn', basis: '최근 3년 안에 같은 대상지에서 한 주민참여예산 사업은 제안할 수 없습니다.', found: dupDong[0].item.dept + ' · ' + dupDong[0].item.name, hint: '이 사업과 대상지가 같은지 확인하세요. 목록은 2025년(2026년도 반영)분만 비교합니다.' });
    }
    return out;
  }

  /* ---------- 선정 사례 분석(자료에서 계산) ---------- */
  var ACTION = ['설치', '조성', '정비', '보수', '개선', '식재', '교체', '확충', '보완', '제작', '철거', '도색', '구축', '건립', '복원', '포장', '확장', '신설', '마련'];
  function caseStats() {
    var names = PROJECTS.map(function (p) { return p.name; });
    var endsAction = names.filter(function (n) { return ACTION.some(function (a) { return n.replace(/\s|\(.*?\)/g, '').indexOf(a) >= 0; }); }).length;
    var withPlace = names.filter(function (n) { return /동|관내|일대|공원|거리|길|천|역|광장|마을|사거리|골목|단지|광장/.test(n); }).length;
    var lens = names.map(function (n) { return n.length; }).sort(function (a, b) { return a - b; });
    return { n: names.length, action: endsAction, place: withPlace, medLen: lens[Math.floor(lens.length / 2)], p25: lens[Math.floor(lens.length * 0.25)], p75: lens[Math.floor(lens.length * 0.75)] };
  }
  var STATS = caseStats();

  // 사업내용에서 빠진 항목을 되묻는다. 내용을 대신 써 주지는 않는다.
  var CONTENT_ITEMS = [
    { id: 'need', label: '필요성(어떤 문제가 있는지)', re: /문제|불편|위험|사고|민원|우려|불안|어려움|낙후|노후|부족|넘어|미끄|파손|어둡|더럽|악취|소음/, ask: '지금 어떤 불편이나 위험이 있는지, 언제 얼마나 자주 생기는지 적어주세요.' },
    { id: 'where', label: '구체적 위치·대상', re: /\d+\s?(번지|번길|길|로|호)|사거리|삼거리|입구|앞|옆|근처|인근|구간|공원|골목|단지|학교|역|시장|아파트|주민센터/, ask: '도로명·주변 건물·구간 등 직접 가서 찾을 수 있는 위치를 적어주세요.' },
    { id: 'scale', label: '규모·수량', re: /\d+\s?(m|미터|㎡|개소|개|대|곳|구간|기|세트|그루|면|명|km|평)/, ask: '몇 m, 몇 곳, 몇 개처럼 숫자로 규모를 적어주세요.' },
    { id: 'effect', label: '기대효과', re: /효과|기대|감소|줄|예방|향상|개선|이용|혜택|편의|안전해/, ask: '사업을 하면 누가 어떻게 좋아지는지 적어주세요.' },
    { id: 'basis', label: '예산 산출 근거', re: /견적|단가|산출|원|만원|천원|×|x\s?\d/, ask: '수량×단가나 견적 출처가 있으면 금액과 함께 적어주세요.' },
    { id: 'user', label: '이용 대상', re: /주민|어르신|노인|어린이|아이|학생|보행자|운전자|청소년|장애인|임산부|반려|이용객|시민/, ask: '누가 이 시설을 이용하는지 적어주세요.' }
  ];

  /* ---------- 예산 추천 ---------- */
  function pct(sorted, p) { if (!sorted.length) return 0; var k = (sorted.length - 1) * p, f = Math.floor(k), c = Math.ceil(k); return sorted[f] + (sorted[c] - sorted[f]) * (k - f); }
  var DONG_AMTS = PROJECTS.filter(function (p) { return p.scope === '동'; }).map(function (p) { return p.amt / 10; }).sort(function (a, b) { return a - b; });
  function round10(v) { return Math.round(v / 10) * 10; }

  function recommendBudget(input, similarCases) {
    var scopeList = PROJECTS.filter(function (p) { return p.scope === input.scope; });
    var base = similarCases.filter(function (c) { return c.item.scope === input.scope; });
    var amts, basis;
    if (base.length >= 3) { amts = base.map(function (c) { return c.item.amt / 10; }).sort(function (a, b) { return a - b; }); basis = 'similar'; }
    else { amts = scopeList.map(function (p) { return p.amt / 10; }).sort(function (a, b) { return a - b; }); basis = 'all'; }
    var res = { basis: basis, n: amts.length, low: round10(pct(amts, 0.25)), mid: round10(pct(amts, 0.5)), high: round10(pct(amts, 0.75)), min: amts[0], max: amts[amts.length - 1], scope: input.scope, cap: input.scope === '동' ? DONG_CAP : null };
    if (res.cap) { res.high = Math.min(res.high, res.cap); res.mid = Math.min(res.mid, res.cap); }
    if (input.budget > 0) {
      var all = scopeList.map(function (p) { return p.amt / 10; }), le = all.filter(function (v) { return v <= input.budget; }).length;
      res.user = input.budget; res.userPct = Math.round(le / all.length * 100);
      res.verdict = input.budget > res.high ? 'high' : input.budget < res.low ? 'low' : 'fit';
    }
    return res;
  }

  // 예산 판단이 막힐 만한 경우에 위원회 상담을 권한다
  function consultAdvice(input, budget) {
    var reasons = [];
    var over = input.scope === '동' && input.budget > DONG_CAP;
    if (over) reasons.push('입력한 금액이 동 사업 상한(3,000만원)을 넘어요.');
    else if (budget.verdict === 'high') reasons.push('입력한 금액이 추천 범위보다 커요.');
    else if (budget.verdict === 'low') reasons.push('입력한 금액이 추천 범위보다 작아서 빠진 비용이 있을 수 있어요.');
    if (budget.basis === 'all' && (!input.budget || budget.verdict !== 'fit')) reasons.push('비슷한 선정 사례가 적어서 추천 범위가 넓고 금액 근거가 약해요.');
    return { recommend: reasons.length > 0, reasons: reasons };
  }

  /* ---------- 종합 ---------- */
  function evaluate(raw) {
    var input = {
      name: (raw.name || '').trim(), content: (raw.content || '').trim(), keywords: (raw.keywords || '').trim(),
      dong: raw.dong || '', detail: (raw.detail || '').trim(), scope: raw.scope === '시' ? '시' : '동', budget: Number(raw.budget) > 0 ? Number(raw.budget) : 0
    };
    var q = queryOf(input);
    var policies = findSimilar(q, POLICIES, function (p) { return bigrams(words(p.t)); }, { top: 3, min: 0.28, minSpecific: 2 });
    var cases = findSimilar(q, PROJECTS, function (p) { return bigrams(words(p.name)); }, { top: 4, min: 0.28, minSpecific: 2 });
    var dupDong = input.dong ? cases.filter(function (c) { return c.item.scope === '동' && c.item.dept === input.dong; }) : [];
    if (input.dong) {
      // 같은 동에서는 기준을 낮춰 한 번 더 찾는다(대상지 겹침은 놓치지 않는 쪽이 낫다)
      var inDong = findSimilar(q, PROJECTS.filter(function (p) { return p.dept === input.dong; }), function (p) { return bigrams(words(p.name)); }, { top: 2, min: 0.22, minSpecific: 1 });
      inDong.forEach(function (c) { if (!dupDong.some(function (d) { return d.item.id === c.item.id; })) dupDong.push(c); });
      dupDong.sort(function (a, b) { return b.s - a.s; });
    }
    var checks = checkRules(input, q, dupDong);

    var name = input.name.replace(/\s/g, '');
    var nameFlags = {
      short: input.name.length > 0 && input.name.length < 8,
      long: input.name.length > 45,
      noAction: input.name.length > 0 && !ACTION.some(function (a) { return name.indexOf(a) >= 0; }),
      noPlace: input.name.length > 0 && !/동|관내|일대|공원|거리|길|천|역|광장|마을|사거리|골목|단지|로\b/.test(input.name) && !input.dong
    };
    var missing = CONTENT_ITEMS.filter(function (c) { return !c.re.test(input.content + ' ' + input.detail + ' ' + (input.budget ? '만원' : '')); });
    var budget = recommendBudget(input, cases);
    var consult = consultAdvice(input, budget);

    return { input: input, checks: checks, policies: policies, cases: cases, dupDong: dupDong, nameFlags: nameFlags, missing: missing, budget: budget, consult: consult, stats: STATS,
      counts: { bad: checks.filter(function (c) { return c.level === 'bad'; }).length, warn: checks.filter(function (c) { return c.level === 'warn'; }).length } };
  }

  return { evaluate: evaluate, STATS: STATS, DONG_CAP: DONG_CAP, RULES: RULES, CONTENT_ITEMS: CONTENT_ITEMS, DONG_AMTS: DONG_AMTS, words: words };
});
