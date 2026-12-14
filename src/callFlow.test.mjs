import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stepsFor, answerCall } from './callFlow.js';
import { selectRouting } from './protocols.js';
const read = file => JSON.parse(readFileSync(new URL('../public/data/' + file, import.meta.url), 'utf8'));
const q = read('questions.json');
const routing = read('routing.json');
const blank = { current:'flow', answers:{} };
const ids = call => stepsFor(call, q).map(s => s.id);
assert.equal(ids(blank)[0], 'flow');
assert.deepEqual(q.entry.options.map(o => o.value), ['Срочно','Планово','Повторно','Анализы','Вакцинация']);
assert.deepEqual(ids(blank).filter(x => x === 'triage'), []);
for (const flow of q.entry.options.map(o => o.value)) {
  const call = answerCall(blank, 'flow', flow, q);
  assert.equal(ids(call)[1], flow === 'Срочно' ? 'triage' : flow === 'Анализы' ? 'result' : flow === 'Вакцинация' ? 'detail_vaccination_request' : 'species');
  assert.equal(ids(call).includes('triage'), flow === 'Срочно');
  if (flow === 'Вакцинация' || flow === 'Анализы') {
    assert.ok(!ids(call).includes('complaints'));
    assert.ok(!ids(call).includes('visitType'));
    const complaint = flow === 'Вакцинация' ? 'vaccination' : 'tests';
    assert.deepEqual(call.answers.complaints, [complaint]);
    if (flow === 'Анализы') {
      assert.deepEqual(ids(call), ['flow','result']);
      assert.equal(call.current, 'result');
      const route = selectRouting(call, routing);
      assert.equal(route.route.informational, true);
      assert.match(route.route.reason, /живой очереди/);
      assert.match(route.route.reason, /Предварительной записи нет/);
      assert.match(route.route.reason, /Л10: пн–пт 10:00–20:00, сб–вс 08:00–20:00/);
      assert.match(route.route.reason, /Г23: ежедневно 10:00–20:00/);
      assert.match(route.route.reason, /12:00–12:30 и 17:00–17:30/);
    } else assert.ok(ids(call).some(id => id.startsWith('detail_' + complaint + '_')));
    assert.ok(!ids(call).some(id => id.startsWith('detail_' + (complaint === 'tests' ? 'vaccination' : 'tests') + '_')));
  }
  if (flow === 'Повторно') {
    assert.equal(call.answers.visitType, undefined);
    for (const id of ['repeatDoctor','repeatDate','repeatReason']) assert.ok(ids(call).includes(id));
  }
}
const previous = {current:'result', answers:{flow:'Срочно',triage:q.triage.options[0].value,species:'Кошка',petName:'Тест',owner:'Тест',age:{mode:'exact',value:'3'},complaints:['breathing'],detail_breathing_onset:'сегодня',repeatDoctor:'Старый врач'}};
const changed = answerCall(previous, 'flow', 'Вакцинация', q);
assert.equal(changed.answers.petName, 'Тест');
assert.equal(changed.answers.owner, 'Тест');
assert.equal(changed.answers.age.value, '3');
assert.equal(changed.answers.triage, undefined);
assert.equal(changed.answers.detail_breathing_onset, undefined);
assert.equal(changed.answers.repeatDoctor, undefined);
assert.equal(selectRouting(changed,routing).emergency, undefined);
const same = answerCall({...changed,answers:{...changed.answers,detail_vaccination_request:'Записаться на вакцинацию'}},'flow','Вакцинация',q);
assert.equal(same.answers.detail_vaccination_request,'Записаться на вакцинацию');
const old = {current:'detail_vaccination_request',answers:{complaints:['vaccination'],species:'Кошка'}};
assert.ok(ids(old).includes(old.current));
assert.ok(ids({current:'triage',answers:{}}).includes('triage'));
const reaction = answerCall(answerCall(blank,'flow','Вакцинация',q),'detail_vaccination_request','Вопрос после вакцинации',q);
assert.deepEqual(ids(reaction).slice(0,3),['flow','detail_vaccination_request','detail_vaccination_reaction']);
assert.equal(new Set(ids(reaction)).size,ids(reaction).length);
const newProblem = answerCall({answers:{flow:'Повторно',visitType:'Повторный'}},'repeatReason','Новая проблема',q);
assert.equal(newProblem.answers.visitType,'Первичный');
assert.ok(ids({answers:{flow:'Повторно',repeatReason:'Ухудшение состояния'}}).includes('triage'));
const male = answerCall({answers:{flow:'Вакцинация',species:'Кошка',complaints:['vaccination'],detail_vaccination_request:'Записаться на вакцинацию',detail_vaccination_sex:'Девочка',detail_vaccination_reproductive:'Течка сейчас'}},'detail_vaccination_sex','Мальчик',q);
assert.equal(male.answers.detail_vaccination_reproductive,undefined);
const otherSpecies = answerCall({...male,answers:{...male.answers,detail_vaccination_birthDate:'2026-01-01'}},'species','Другое',q);
assert.equal(otherSpecies.answers.detail_vaccination_birthDate,undefined);
assert.ok(!ids(otherSpecies).includes('detail_vaccination_sex'));
const procedure = {current:'detail_procedures_kind',answers:{flow:'Планово',species:'Кошка',complaints:['procedures']}};
const nestedBlood = answerCall(procedure,'detail_procedures_kind','Взятие крови',q);
assert.equal(nestedBlood.answers.flow,'Анализы');
assert.equal(nestedBlood.current,'result');
assert.deepEqual(ids(nestedBlood),['flow','result']);
const nestedVaccine = answerCall(procedure,'detail_procedures_kind','Вакцинация',q);
assert.equal(nestedVaccine.answers.flow,'Вакцинация');
assert.deepEqual(nestedVaccine.answers.complaints,['vaccination']);
console.log('Call flow checks passed: five branches, automatic topics, repeat questions, branch changes, legacy drafts.');
