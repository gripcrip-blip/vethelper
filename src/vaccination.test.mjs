import assert from 'node:assert/strict';
import { vaccinationAdvice, questionVisible } from './vaccination.js';

const call = (details = {}, species = 'Кошка') => ({ answers: {
  species, complaints: ['vaccination'],
  ...Object.fromEntries(Object.entries({request:'Записаться на вакцинацию', ...details}).map(([key,value]) => ['detail_vaccination_' + key, value]))
}});
const warnings = details => vaccinationAdvice(call(details)).filter(x => x.warning).map(x => x.text).join('\n');
assert.match(warnings({birthDate:'2026-01-01',plannedDate:'2026-02-25'}), /меньше 8 недель/);
assert.doesNotMatch(warnings({birthDate:'2026-01-01',plannedDate:'2026-02-26'}), /меньше 8 недель/);
assert.match(warnings({birthDate:'2026-01-01',plannedDate:'2026-03-31',vaccineType:'Иностранная с бешенством'}), /ещё нет 3 календарных месяцев/);
assert.doesNotMatch(warnings({birthDate:'2026-01-01',plannedDate:'2026-04-01',vaccineType:'Иностранная с бешенством'}), /ещё нет 3 календарных месяцев/);
assert.doesNotMatch(warnings({birthDate:'2025-11-30',plannedDate:'2026-02-28',vaccineType:'Иностранная с бешенством'}), /ещё нет 3 календарных месяцев/);
assert.match(warnings({birthDate:'2026-02-30',plannedDate:'2026-04-01'}), /Возраст не проверен/);
assert.match(warnings({birthDate:'2026-04-02',plannedDate:'2026-04-01'}), /Возраст не проверен/);
for (const reproductive of ['Течка сейчас', 'Беременность', 'Кормит потомство']) {
  assert.match(warnings({sex:'Девочка',reproductive}), /Сейчас вакцинацию не подтверждать/);
  assert.doesNotMatch(warnings({sex:'Мальчик',reproductive}), /Сейчас вакцинацию не подтверждать/);
}
assert.equal(questionVisible({showWhen:{sex:'Девочка'}},call({sex:'Мальчик'}).answers,'vaccination'),false);
assert.equal(questionVisible({showWhen:{sex:'Девочка'}},call({sex:'Девочка'}).answers,'vaccination'),true);
assert.match(warnings({request:'Вопрос после вакцинации',reaction:'Отёк, одышка или нарушение дыхания'}), /немедленно обратиться/);
assert.match(vaccinationAdvice(call({},'Другое'))[0].text, /хорьков и кроликов не вакцинируем/);
assert.deepEqual(vaccinationAdvice({answers:{complaints:['cough']}}),[]);
console.log('Vaccination checks passed: age boundaries, calendar months, female conditions, conditional questions, reactions, species.');
