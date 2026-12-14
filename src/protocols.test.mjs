import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectRouting, guidanceFor } from './protocols.js';
const read = name => JSON.parse(readFileSync(new URL('../public/data/' + name, import.meta.url), 'utf8').replace(/^\uFEFF/, ''));
const routing = read('routing.json');
const guidance = read('guidance.json');
const questions = read('questions.json');
const call = (complaints = [], answers = {}) => ({ answers: { species:'Кошка', complaints, ...answers } });
const select = c => selectRouting(c, routing);
assert.ok(select(call([], { triage: questions.triage.options[0].value })).emergency);
assert.match(select(call([], { triage: 'Ухудшение после наркоза / операции / выписки' })).emergency.instruction, /даже если приём закрыт/);
assert.ok(select(call(['breathing'])).emergency);
assert.ok(select(call(['diarrhea'], { detail_diarrhea_associated: 'Да' })).emergency);
assert.ok(select(call(['urination'], { detail_urination_difficulty: 'Да' })).emergency);
assert.ok(select(call(['cough'], { detail_cough_breathingDanger: 'Да' })).emergency);
assert.equal(select(call(['cough'], { detail_cough_danger: 'Нет', detail_cough_breathingDanger: 'Не знаю' })).configured, false);
assert.equal(select(call(['vomiting'], { detail_vomiting_danger: 'Нет' })).configured, false);
assert.equal(select(call(['cough'], { species: 'Кошка', detail_cough_danger: 'Нет', detail_cough_breathingDanger: 'Нет' })).route.direction, 'Пульмонолог / терапевт');
const multiple = select(call(['cough', 'diarrhea'], { species:'Собака', detail_cough_danger:'Нет', detail_cough_breathingDanger:'Нет', detail_diarrhea_danger:'Нет', detail_diarrhea_associated:'Нет', detail_diarrhea_blood:'Нет' }));
assert.equal(multiple.routes.length, 2);
assert.equal(new Set(multiple.routes.map(r => r.when.complaint)).size, 2);
assert.ok(select(call(['vomiting', 'breathing'], { detail_vomiting_danger:'Нет', detail_vomiting_blood:'Нет' })).emergency);
assert.equal(select(call(['postop'], { detail_postop_condition:'Нужен плановый контроль',detail_postop_instructions:'Контрольный осмотр и снятие швов' })).route.direction, 'Повторный приём хирурга');
assert.equal(select(call(['postop'], { detail_postop_condition:'Не удалось уточнить',detail_postop_instructions:'Контрольный осмотр и снятие швов' })).configured, false);
assert.equal(select(call(['anesthesia'], {detail_anesthesia_reason:'Подготовка к процедуре',detail_anesthesia_condition:'Не удалось уточнить'})).configured,false);
assert.equal(select(call(['diagnostics'], {detail_diagnostics_kind:'МРТ',detail_diagnostics_referral:'Да',detail_diagnostics_danger:'Нет',detail_diagnostics_studies:'Нет'})).configured,false);
const exotic = select(call(['breathing'],{species:'Другое'}));
assert.match(exotic.emergency.instruction,/экзотологом/);
assert.match(exotic.emergency.instruction,/стороннюю клинику/);
const alerts = answers => guidanceFor(call(['anesthesia'], answers), guidance).flatMap(t => t.alerts.map(a => a.text));
assert.ok(alerts({detail_anesthesia_group:'Кошка / собака обычной породы',detail_anesthesia_ageGroup:'Старше 6 месяцев',detail_anesthesia_lowSugar:'Нет'}).some(t => t.includes('голод 8 часов')));
assert.ok(!alerts({detail_anesthesia_group:'Кошка / собака обычной породы',detail_anesthesia_ageGroup:'Старше 6 месяцев',detail_anesthesia_lowSugar:'Да'}).some(t => t.includes('голод 8 часов')));
assert.ok(alerts({detail_anesthesia_group:'Кролик / грызун'}).some(t => t.includes('голодать нельзя')));
assert.ok(alerts({detail_anesthesia_group:'Французский / английский бульдог / мопс',detail_anesthesia_ageGroup:'Старше 6 месяцев',detail_anesthesia_lowSugar:'Нет'}).some(t => t.includes('10–12 часов')));
assert.ok(!alerts({detail_anesthesia_group:'Французский / английский бульдог / мопс',detail_anesthesia_ageGroup:'До 2 месяцев'}).some(t => t.includes('голод 6–8 часов')));
for (const rule of [...routing.rules, ...routing.emergencyRules]) {
  assert.ok(rule.source.startsWith('https://notes.duocor.ru/'), rule.id);
  for (const [field, expected] of Object.entries(rule.when.answers || {})) {
    let question;
    if (field === 'triage') question = questions.triage;
    else if(field === 'flow') question = questions.entry;
    else if(questions.repeat.some(q=>q.field===field)) question = questions.repeat.find(q=>q.field===field);
    else {
      const owner = questions.complaints.find(c => field.startsWith('detail_' + c.id + '_'));
      question = owner?.questions.find(q => field === 'detail_' + owner.id + '_' + q.id);
    }
    assert.ok(question, `Unknown field: ${field}`);
    const options = question.options?.map(o => typeof o === 'string' ? o : o.value);
    if (options) for (const value of Array.isArray(expected) ? expected : [expected]) assert.ok(options.includes(value), `Invalid option ${value} for ${field}`);
  }
}
console.log(`Protocol checks passed: ${routing.rules.length} routes, ${routing.emergencyRules.length} emergency rules, ${guidance.length} guidance topics.`);
