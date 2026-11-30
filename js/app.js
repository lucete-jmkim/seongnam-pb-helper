/* 화면 동작: 입력 폼 + 챗봇. 평가 계산은 engine.js 가 하고, 이 파일은 보여주기만 합니다. */
(function () {
  'use strict';
  var E = window.PBEngine;
  var PROJECTS = window.PB_PROJECTS || [];
  var $ = function (s) { return document.querySelector(s); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function won(n) { return Math.round(n).toLocaleString('ko-KR') + '만원'; }

  var DONGS = Array.from(new Set(PROJECTS.filter(function (p) { return p.scope === '동'; }).map(function (p) { return p.dept; }))).sort(function (a, b) { return a.localeCompare(b, 'ko'); });

  var SAMPLE = {
    name: '응달 오르막 구간 결빙 방지 열선 설치',
    dong: '은행2동',
    detail: '○○로 응달 오르막 구간',
    content: '겨울 아침마다 응달진 오르막길이 얼어서 어르신과 학생들이 자주 미끄러지고, 차량도 서행하다 정체됩니다. 이 오르막 100m 구간에 도로 열선을 설치해 눈이 오거나 기온이 내려가도 얼지 않게 하고 싶습니다. 설치하면 겨울철 낙상 사고가 줄어들 것으로 기대합니다.',
    budget: 3000,
    kw: '결빙, 열선, 오르막, 낙상'
  };

  /* ---------- 사업위치 행 ---------- */
  var locBox = $('#loc-rows');
  function addRow(dong, detail) {
    var row = document.createElement('div');
    row.className = 'loc-row';
    row.innerHTML = '<input type="checkbox" aria-label="행 선택"><select aria-label="동">' +
      '<option value="">동 선택</option>' + DONGS.map(function (d) { return '<option>' + esc(d) + '</option>'; }).join('') + '</select>' +
      '<input type="text" placeholder="사업위치 입력" aria-label="사업위치 상세" autocomplete="off">';
    locBox.appendChild(row);
    if (dong) row.querySelector('select').value = dong;
    if (detail) row.querySelector('input[type=text]').value = detail;
  }
  addRow();
  $('#loc-add').addEventListener('click', function () { addRow(); });
  $('#loc-del').addEventListener('click', function () {
    var rows = locBox.querySelectorAll('.loc-row');
    Array.prototype.forEach.call(rows, function (r) { if (r.querySelector('input[type=checkbox]').checked && locBox.children.length > 1) r.remove(); });
    scheduleAuto();
  });

  function readForm() {
    var rows = Array.prototype.slice.call(locBox.querySelectorAll('.loc-row'));
    var dong = '', details = [];
    rows.forEach(function (r) {
      var d = r.querySelector('select').value, t = r.querySelector('input[type=text]').value.trim();
      if (d && !dong) dong = d;
      if (t) details.push(t);
    });
    return {
      name: $('#f-name').value, content: $('#f-content').value, keywords: $('#f-kw').value, budget: $('#f-budget').value,
      scope: (document.querySelector('input[name=scope]:checked') || {}).value || '동', dong: dong, detail: details.join(' ')
    };
  }

  /* ---------- 챗봇 말풍선 만들기 ---------- */
  var log = $('#log');
  function scrollBottom() { log.scrollTop = log.scrollHeight; }
  function addMe(text) { var d = document.createElement('div'); d.className = 'msg me'; d.textContent = text; log.appendChild(d); scrollBottom(); }
  function addBot(html) { var d = document.createElement('div'); d.className = 'msg bot'; d.innerHTML = html; log.appendChild(d); scrollBottom(); return d; }

  var last = null;      // 마지막 평가 결과
  var liveMsg = null;   // 계속 갱신되는 평가 말풍선

  function headline(r) {
    var c = r.counts, cls = c.bad ? 'bad' : c.warn ? 'warn' : 'ok';
    var text = c.bad ? '이대로는 제안하기 어려운 점이 ' + c.bad + '개 있어요' + (c.warn ? ' (확인할 점 ' + c.warn + '개 더)' : '') :
      c.warn ? '확인해 볼 점이 ' + c.warn + '개 있어요' : '큰 걸림돌은 보이지 않아요';
    var extra = r.policies.length ? ' 시 정책과 비슷한 사업이 ' + r.policies.length + '건 보여요.' : ' 시 주요업무계획과 겹치는 사업은 보이지 않았어요.';
    return '<div class="headline"><span class="dot ' + cls + '"></span><span>' + text + '.' + esc(extra) + '</span></div>';
  }

  function secChecks(r) {
    var bad = r.checks.filter(function (c) { return c.level !== 'ok'; }), ok = r.checks.filter(function (c) { return c.level === 'ok'; });
    var h = '<div class="sec"><h3>1. 제안할 수 있는 사업인지</h3>';
    if (!bad.length) h += '<p>운영계획의 제안 불가기준에 걸리는 표현은 찾지 못했어요.</p>';
    else h += '<ul class="list">' + bad.map(function (c) {
      return '<li><span class="pill ' + c.level + '">' + (c.level === 'bad' ? '불가 가능성' : '확인 필요') + '</span><b>' + esc(c.label) + '</b>' +
        (c.found ? ' <span class="muted">(“' + esc(c.found) + '”)</span>' : '') +
        '<span class="sub">' + esc(c.basis) + (c.hint ? ' ' + esc(c.hint) : '') + '</span></li>';
    }).join('') + '</ul>';
    h += '<details class="more"><summary>문제 없어 보이는 항목 ' + ok.length + '개 보기</summary><ul class="list">' + ok.map(function (c) { return '<li><span class="pill ok">통과</span>' + esc(c.label) + '<span class="sub">' + esc(c.basis) + '</span></li>'; }).join('') + '</ul></details>';
    return h + '</div>';
  }

  function secPolicies(r) {
    var h = '<div class="sec"><h3>2. 성남시가 이미 하고 있는 일과 겹치나요?</h3>';
    if (!r.policies.length) {
      h += '<p>2026 주요업무계획의 사업명 중에 비슷한 것은 찾지 못했어요. 다만 사업명만 비교한 결과라서, 제출 전에 담당 부서에 한 번 물어보면 더 안전해요.</p>';
    } else {
      h += '<ul class="list">' + r.policies.map(function (m) {
        var p = m.item, strong = m.s >= 0.55;
        return '<li><span class="pill ' + (strong ? 'bad' : 'warn') + '">' + (strong ? '매우 비슷' : '관련 있음') + '</span><b>' + esc(p.t) + '</b>' +
          '<span class="sub">' + esc(p.d) + ' · 2026 주요업무계획 PDF ' + p.p + '쪽</span>' + (p.note ? '<span class="sub">' + esc(p.note) + '</span>' : '') + '</li>';
      }).join('') + '</ul>' +
      '<p class="muted" style="margin-top:8px">사업 목록 안내문에 “시사업과 중복으로 편성 시, 주민참여예산사업 반영에서 제외”라고 적혀 있어요. 시가 이미 하는 일이라면, 시가 하지 않는 장소·대상·방식으로 범위를 좁혀서 적는 것이 좋아요.</p>';
    }
    if (r.dupDong.length) {
      h += '<p style="margin-top:8px"><b>같은 동의 최근 사업</b></p><ul class="list">' + r.dupDong.slice(0, 2).map(function (m) {
        return '<li>' + esc(m.item.dept) + ' · ' + esc(m.item.name) + ' <span class="muted">(' + won(m.item.amt / 10) + ', 2025년 목록)</span></li>';
      }).join('') + '</ul><p class="muted">최근 3년 안에 같은 대상지 사업은 제안할 수 없어서, 위치가 같은지 꼭 확인해 보세요.</p>';
    }
    return h + '</div>';
  }

  function secCases(r) {
    var S = r.stats, f = r.nameFlags, h = '<div class="sec"><h3>3. 선정된 사업과 견주어 보면</h3>';
    if (r.cases.length) {
      h += '<p>비슷한 선정 사례예요.</p><ul class="list">' + r.cases.map(function (m) {
        var p = m.item;
        return '<li><b>' + esc(p.name) + '</b><span class="sub">' + esc(p.scope === '동' ? p.dept : '시 사업 · ' + p.dept) + ' · ' + won(p.amt / 10) + (p.base ? ' · 본예산 편성' : '') + '</span></li>';
      }).join('') + '</ul>';
    } else {
      h += '<p>사업명이 비슷한 선정 사례는 찾지 못했어요. 새로운 유형일 수 있지만, 그만큼 필요성과 규모를 더 구체적으로 설명해야 해요.</p>';
    }
    h += '<p style="margin-top:10px"><b>사업명</b></p><ul class="list">';
    var tips = [];
    if (f.short) tips.push('이름이 짧아요. 선정된 ' + S.n + '건의 이름은 보통 ' + S.p25 + '~' + S.p75 + '자예요.');
    if (f.long) tips.push('이름이 길어요. 한눈에 들어오게 줄여 보세요.');
    if (f.noAction) tips.push('이름에 “설치·정비·조성”처럼 무엇을 하는지가 없어요. 선정 ' + S.n + '건 중 ' + S.action + '건(' + Math.round(S.action / S.n * 100) + '%)은 이런 말이 들어 있어요.');
    if (f.noPlace) tips.push('이름에 장소가 없어요. 선정 ' + S.n + '건 중 ' + S.place + '건(' + Math.round(S.place / S.n * 100) + '%)은 동이나 장소 이름이 들어 있어요.');
    if (!tips.length) tips.push('길이와 형식이 선정 사례와 비슷해요.');
    h += tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
    h += '<p class="tmpl" style="margin-top:8px">사업명 틀: <b>[장소] + [대상] + [무엇을 하는지]</b>' +
      (r.cases.length ? '<br><span class="muted">예) ' + esc(r.cases[0].item.name) + '</span>' : '') + '</p>';
    h += '<p style="margin-top:10px"><b>사업내용에서 더 적어주면 좋은 것</b></p>';
    if (!r.missing.length) h += '<p>필요성·위치·규모·효과·근거가 모두 들어 있어요.</p>';
    else h += '<ul class="list">' + r.missing.map(function (m) { return '<li class="q"><b>' + esc(m.label) + '</b><br>' + esc(m.ask) + '</li>'; }).join('') + '</ul><p class="muted" style="margin-top:6px">직접 내용을 채워 넣는 일은 제안하시는 분 몫이고, 도우미는 빠진 항목만 짚어드려요.</p>';
    return h + '</div>';
  }

  function secBudget(r) {
    var b = r.budget, h = '<div class="sec"><h3>4. 예산은 얼마가 적당할까요?</h3>';
    h += '<div class="kv"><div><small>추천 범위</small><b>' + won(b.low) + ' ~ ' + won(b.high) + '</b></div><div><small>중간값</small><b>' + won(b.mid) + '</b></div>' + (b.cap ? '<div><small>동 사업 상한</small><b>' + won(b.cap) + '</b></div>' : '') + '</div>';
    if (b.cap) {
      var pos = function (v) { return Math.max(0, Math.min(100, v / b.cap * 100)); };
      h += '<div class="bar" role="img" aria-label="0원부터 상한 3,000만원까지의 추천 범위"><i style="left:' + pos(b.low) + '%;width:' + Math.max(2, pos(b.high) - pos(b.low)) + '%"></i><b style="left:' + pos(b.mid) + '%"></b>' + (b.user ? '<b class="u" style="left:' + pos(b.user) + '%"></b>' : '') + '</div><div class="barlab"><span>0</span><span>' + (b.user ? '빨간 막대: 입력한 금액' : '진한 막대: 중간값') + '</span><span>3,000만원</span></div>';
    }
    h += '<p>' + (b.basis === 'similar' ? '비슷한 선정 ' + (r.cases.filter(function (c) { return c.item.scope === b.scope; }).length) + '건의 금액을 바탕으로 했어요.' :
      '비슷한 사례가 적어서, 선정된 ' + b.scope + ' 사업 ' + b.n + '건 전체의 분포(가운데 절반이 이 범위)를 바탕으로 했어요. 가장 작은 사업은 ' + won(b.min) + ', 가장 큰 사업은 ' + won(b.max) + '이에요.') + '</p>';
    if (b.user) {
      var v = b.verdict === 'high' ? '추천 범위보다 커요. 규모를 줄이거나 단계로 나누는 것을 생각해 보세요.' : b.verdict === 'low' ? '추천 범위보다 작아요. 빠진 비용이 없는지 살펴보세요.' : '추천 범위 안이에요.';
      h += '<p>입력하신 ' + won(b.user) + '은 선정된 ' + b.scope + ' 사업 중 ' + b.userPct + '%가 이 금액 이하예요. ' + v + '</p>';
    }
    h += '<p class="muted">선정 목록에는 금액만 있고 산출 내역이 없어요. 실제 금액은 “수량 × 단가”와 견적서로 근거를 적어야 해요.</p>';
    if (r.consult.recommend) {
      h += '<div class="q" style="margin-top:8px"><b>예산위원회 상담을 추천해요</b><ul class="list">' + r.consult.reasons.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul><p style="margin-top:8px"><button type="button" class="btn sm" data-consult>원격 상담 신청하기</button></p></div>';
    } else {
      h += '<p class="muted" style="margin-top:6px">금액이 막히면 <button type="button" class="linkbtn" data-consult>예산위원회 상담 신청(시연)</button>을 해볼 수 있어요.</p>';
    }
    return h + '</div>';
  }

  function fullEval(r) {
    return headline(r) + secChecks(r) + secPolicies(r) + secCases(r) + secBudget(r);
  }

  /* ---------- 평가 실행 ---------- */
  function enough(f) { return f.name.trim().length >= 2 && f.content.trim().length >= 20; }

  function runEval(manual) {
    var f = readForm();
    if (!enough(f)) {
      if (manual) addBot('<p>사업명과 사업내용을 조금만 더 적어주세요. 사업명은 두 글자 이상, 사업내용은 스무 글자 이상이면 평가할 수 있어요.</p>');
      return;
    }
    last = E.evaluate(f);
    var html = fullEval(last);
    if (liveMsg && liveMsg.isConnected) liveMsg.innerHTML = html;
    else liveMsg = addBot(html);
    if (manual) liveMsg.scrollIntoView({ block: 'start', behavior: 'smooth' });
    renderChips();
  }

  var timer = null;
  function scheduleAuto() {
    $('#cnt').textContent = $('#f-content').value.length.toLocaleString('ko-KR');
    if (!$('#auto').checked) return;
    clearTimeout(timer);
    timer = setTimeout(function () { runEval(false); }, 1400);
  }
  ['#f-name', '#f-content', '#f-kw', '#f-budget'].forEach(function (s) { $(s).addEventListener('input', scheduleAuto); });
  document.addEventListener('change', function (e) {
    if (e.target.name === 'scope' || (e.target.closest && e.target.closest('.loc-row'))) scheduleAuto();
  });
  locBox.addEventListener('input', scheduleAuto);
  $('#btn-eval').addEventListener('click', function () { clearTimeout(timer); runEval(true); });

  $('#btn-sample').addEventListener('click', function () {
    $('#f-name').value = SAMPLE.name; $('#f-content').value = SAMPLE.content; $('#f-budget').value = SAMPLE.budget; $('#f-kw').value = SAMPLE.kw;
    locBox.innerHTML = ''; addRow(SAMPLE.dong, SAMPLE.detail);
    document.querySelector('input[name=scope][value="동"]').checked = true;
    $('#cnt').textContent = SAMPLE.content.length;
    clearTimeout(timer); runEval(true);
  });
  $('#btn-reset').addEventListener('click', function () {
    ['#f-name', '#f-content', '#f-kw', '#f-budget'].forEach(function (s) { $(s).value = ''; });
    locBox.innerHTML = ''; addRow(); $('#cnt').textContent = '0';
    log.innerHTML = ''; liveMsg = null; last = null; greet(); renderChips();
  });

  /* ---------- 질문 답하기 ---------- */
  var CHIPS = [
    ['예산은 얼마가 적당해요?', 'budget'], ['시 정책과 겹쳐요?', 'policy'], ['사업명은 어떻게 고쳐요?', 'name'],
    ['제안이 안 되는 이유가 있나요?', 'rules'], ['내용에 뭘 더 적어요?', 'content'], ['예산위원회 상담 신청', 'consult']
  ];
  function renderChips() {
    $('#chips').innerHTML = CHIPS.map(function (c) { return '<button type="button" class="chip" data-k="' + c[1] + '">' + esc(c[0]) + '</button>'; }).join('');
  }
  function intent(q) {
    if (/상담|위원회|위원|원격|전문가|화상/.test(q)) return 'consult';
    if (/예산|금액|얼마|돈|비용|가격/.test(q)) return 'budget';
    if (/겹|중복|정책|이미|시에서|업무계획/.test(q)) return 'policy';
    if (/이름|사업명|제목/.test(q)) return 'name';
    if (/불가|안\s?되|못\s?하|기준|제안할 수|자격|규정/.test(q)) return 'rules';
    if (/내용|보완|빠진|더 적|뭘 적|무엇을 적|양식|작성/.test(q)) return 'content';
    if (/사례|선정|채택|우수|예시/.test(q)) return 'cases';
    return '';
  }
  function answer(k) {
    if (!last) {
      var f = readForm();
      if (enough(f)) { last = E.evaluate(f); } else { addBot('<p>먼저 왼쪽에 사업명과 사업내용을 적어주세요. 적어주시면 그 내용으로 바로 답해드릴게요.</p>'); return; }
    }
    var map = { budget: secBudget, policy: secPolicies, name: secCases, content: secCases, cases: secCases, rules: secChecks };
    addBot(map[k](last));
  }
  function ask(q, key) {
    addMe(q);
    var k = key || intent(q);
    if (k === 'consult') { addBot(consultCard()); return; }
    if (k) { answer(k); return; }
    var url = (window.PB_CONFIG || {}).llmEndpoint;
    if (url && last) {
      var wait = addBot('<span class="typing">생각하는 중…</span>');
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, evaluation: { input: last.input, counts: last.counts, policies: last.policies.map(function (p) { return p.item.t; }), cases: last.cases.map(function (c) { return c.item.name; }), budget: last.budget } }) })
        .then(function (res) { return res.json(); })
        .then(function (d) { wait.textContent = d.answer || '답을 받지 못했어요.'; scrollBottom(); })
        .catch(function () { wait.textContent = '서버에 연결하지 못했어요. 아래 버튼으로 물어봐 주세요.'; });
      return;
    }
    addBot('<p>그 질문은 아직 잘 이해하지 못해요. 예산, 시 정책과 겹침, 사업명, 제안 불가 이유, 내용에 더 적을 것 중에서 물어봐 주세요.</p>');
  }
  $('#chips').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (b) ask(b.textContent, b.dataset.k); });
  $('#chat-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var q = $('#chat-q').value.trim(); if (!q) return;
    $('#chat-q').value = ''; ask(q);
  });

  function greet() {
    addBot('<p>안녕하세요. 주민참여예산 제안을 준비하는 걸 도와드릴게요.</p><p>왼쪽에 <b>사업명</b>과 <b>사업내용</b>을 편하게 적어주세요. 적는 동안 제가 아래 네 가지를 살펴봐요.</p>' +
      '<ul class="list"><li>1. 제안할 수 있는 사업인지(불가기준)</li><li>2. 성남시가 이미 하고 있는 일과 겹치는지</li><li>3. 선정된 사업과 비교해 어떻게 고치면 좋은지</li><li>4. 예산을 얼마로 잡으면 좋은지</li></ul>' +
      '<p class="muted">처음이라면 “예시 불러오기”를 눌러 보세요.</p>');
  }
  /* ---------- 예산위원회 상담 신청(시연: 어디에도 전송하지 않음) ---------- */
  var dlg = $('#consult');
  var SLOTS = ['10:00', '10:30', '11:00', '11:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'];
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function nextWeekday() { var d = new Date(); d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return d; }

  function consultCard() {
    var why = last && last.consult.reasons.length ? '<ul class="list">' + last.consult.reasons.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '';
    return '<h3>예산위원회 원격 상담 (시연)</h3><p>예산 금액이나 산출 근거가 막힐 때는 주민참여예산위원회 위원과 화상이나 전화로 이야기해 볼 수 있어요.</p>' + why +
      '<p style="margin-top:8px"><button type="button" class="btn sm" data-consult>상담 신청하기</button></p>' +
      '<p class="muted">시연용 화면이라 실제로 신청이 전달되지는 않아요. 상담을 도운 위원은 그 제안의 심의에서 빠지는 방식으로 기획했어요.</p>';
  }

  function memoText() {
    var f = readForm(), r = last || (enough(f) ? E.evaluate(f) : null), lines = [];
    lines.push('[사업명] ' + (f.name.trim() || '(미입력)'));
    lines.push('[위치] ' + ((f.dong + ' ' + f.detail).trim() || '(미입력)') + ' / ' + f.scope + ' 사업');
    lines.push('[입력한 예산] ' + (Number(f.budget) > 0 ? won(Number(f.budget)) : '아직 정하지 못함'));
    if (r) {
      lines.push('[챗봇 추천 범위] ' + won(r.budget.low) + ' ~ ' + won(r.budget.high) + ' (중간값 ' + won(r.budget.mid) + ')');
      if (r.consult.reasons.length) lines.push('[상담 이유] ' + r.consult.reasons.join(' '));
    }
    lines.push('[궁금한 점] ');
    return lines.join('\n');
  }

  function openConsult() {
    $('#c-form-wrap').hidden = false; $('#c-done').hidden = true; $('#c-err').hidden = true;
    var d = ymd(nextWeekday());
    $('#c-date').min = d; $('#c-date').value = d;
    $('#c-time').innerHTML = SLOTS.map(function (t) { return '<option>' + t + '</option>'; }).join('');
    $('#c-memo').value = memoText();
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    $('#c-date').focus();
  }
  function closeConsult() { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); }

  log.addEventListener('click', function (e) { if (e.target.closest('[data-consult]')) openConsult(); });
  $('#c-cancel').addEventListener('click', closeConsult);
  $('#c-close').addEventListener('click', closeConsult);
  dlg.addEventListener('click', function (e) { if (e.target === dlg) closeConsult(); });

  var receiptText = '';
  $('#c-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var date = $('#c-date').value, err = $('#c-err'), dt = date ? new Date(date + 'T00:00:00') : null;
    if (!dt || isNaN(dt.getTime())) { err.textContent = '희망 날짜를 골라주세요.'; err.hidden = false; return; }
    if (dt.getDay() === 0 || dt.getDay() === 6) { err.textContent = '상담은 평일에만 신청할 수 있어요(시연 기준).'; err.hidden = false; return; }
    if (date < $('#c-date').min) { err.textContent = '내일 이후 날짜를 골라주세요.'; err.hidden = false; return; }
    var mode = (document.querySelector('input[name=c-mode]:checked') || {}).value || '화상';
    var no = 'DEMO-' + (1000 + Math.floor(Math.random() * 9000));
    var days = ['일', '월', '화', '수', '목', '금', '토'];
    receiptText = '접수번호 ' + no + ' (시연)\n상담 방식 ' + mode + '\n희망 일시 ' + date + '(' + days[dt.getDay()] + ') ' + $('#c-time').value + '\n\n' + $('#c-memo').value.trim();
    $('#c-receipt').textContent = receiptText;
    $('#c-copymsg').textContent = '';
    $('#c-form-wrap').hidden = true; $('#c-done').hidden = false;
    addBot('<p>예산위원회 상담 신청서를 만들었어요. <b>' + esc(date) + ' ' + esc($('#c-time').value) + '</b>, ' + esc(mode) + ' 상담이에요.</p><p class="muted">시연용이라 실제로 전달되지는 않았어요. 접수번호 ' + esc(no) + '</p>');
  });
  $('#c-copy').addEventListener('click', function () {
    var msg = $('#c-copymsg');
    function fallback() { var r = document.createRange(); r.selectNodeContents($('#c-receipt')); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); msg.textContent = '복사하지 못했어요. 선택된 글을 직접 복사하세요.'; }
    try { navigator.clipboard.writeText(receiptText).then(function () { msg.textContent = '복사했어요.'; }, fallback); } catch (err) { fallback(); }
  });

  greet(); renderChips();
  $('#cnt').textContent = '0';
})();
