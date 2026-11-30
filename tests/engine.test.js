// 실행: node tests/engine.test.js  (외부 패키지 없음)
const assert = require('assert');
require('../js/data-projects.js'); require('../js/data-policies.js');
const E = require('../js/engine.js');

const P = globalThis.PB_PROJECTS;
assert.strictEqual(P.length, 108, '사업 108건');
assert.strictEqual(P.reduce((a, p) => a + p.amt, 0), 1565916, '합계 1,565,916천원');
assert.strictEqual(P.filter(p => p.scope === '동').reduce((a, p) => a + p.amt, 0), 1212416, '동 소계');
assert.strictEqual(P.filter(p => p.scope === '시').reduce((a, p) => a + p.amt, 0), 353500, '시 소계');

// 1) 불가기준 표현을 잡는다
let r = E.evaluate({ name: '어르신 손난로 나눠주기 행사', content: '겨울철 어르신께 손난로를 배부하는 행사를 매년 진행합니다', dong: '신흥1동', scope: '동' });
const lv = id => r.checks.find(c => c.id === id).level;
assert.strictEqual(lv('event'), 'bad'); assert.strictEqual(lv('goods'), 'warn'); assert.strictEqual(lv('continue'), 'warn');

// 2) 같은 동의 비슷한 선정 사업을 최근 3년 동일 대상지로 경고한다
r = E.evaluate({ name: '한전사거리 오르막 미끄럼방지 포장', content: '한전사거리 오르막이 겨울에 얼어 위험합니다.', dong: '태평3동', scope: '동' });
assert.strictEqual(lv('recent'), 'bad');
assert.ok(r.cases[0].item.name.includes('한전사거리'));

// '한전사거리'는 타 기관(한국전력) 소관으로 오인하지 않는다
assert.strictEqual(lv('other'), 'ok');

// 3) 겨울철 결빙은 주요업무계획의 겨울철 자연재난 대책과 연결된다
r = E.evaluate({ name: '응달 오르막 결빙 구간 열선 설치', content: '겨울 아침마다 오르막길이 얼어 어르신들이 넘어집니다. 100m 구간에 열선을 설치해 주세요.', dong: '은행2동', scope: '동' });
assert.ok(r.policies.some(m => m.item.t.includes('겨울철 자연재난')));

// 4) 동 사업 상한 3,000만원
r = E.evaluate({ name: '반려견 놀이터 조성', content: '동네에 강아지 놀이터가 없어서 새로 만들고 싶습니다.', dong: '서현1동', scope: '동', budget: 5000 });
assert.strictEqual(lv('cap'), 'bad'); assert.strictEqual(r.budget.verdict, 'high');
assert.ok(r.policies.some(m => m.item.t.includes('반려견 놀이터')));

// 5) 위치가 없으면 필수요건 미충족
r = E.evaluate({ name: '벤치 설치', content: '쉴 곳이 없어서 벤치를 설치하고 싶습니다. 어르신들이 힘들어하십니다.', scope: '동' });
assert.strictEqual(lv('place'), 'bad');

// 6) 예산 추천은 항상 상한 이내
r = E.evaluate({ name: '관내 화단 정비', content: '화단이 낡아서 정비가 필요합니다.', dong: '신흥1동', scope: '동' });
assert.ok(r.budget.high <= 3000 && r.budget.low <= r.budget.mid && r.budget.mid <= r.budget.high);
// 7) 예산이 막힐 만한 경우에만 상담을 권한다
r = E.evaluate({ name: '반려견 놀이터 조성', content: '동네에 강아지 놀이터가 없어서 새로 만들고 싶습니다.', dong: '서현1동', scope: '동', budget: 5000 });
assert.ok(r.consult.recommend && r.consult.reasons.length >= 1, '상한 초과는 상담 권유');
r = E.evaluate({ name: '한전사거리 오르막 미끄럼방지 포장', content: '한전사거리 오르막이 겨울에 얼어 위험합니다.', dong: '태평3동', scope: '동', budget: 800 });
assert.strictEqual(r.consult.recommend, false, '추천 범위 안이면 상담을 권하지 않음');
console.log('모든 테스트 통과');
