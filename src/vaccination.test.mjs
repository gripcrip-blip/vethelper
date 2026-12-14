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
assert.match(warnings({birthDate:'2026-01-01',plannedDate:'2026-03-01',vaccineName:'Астерион DHPPi+LR'}),/с 9 недель/);
assert.match(warnings({birthDate:'2026-01-01',plannedDate:'2026-02-28',vaccineName:'Дипентовак'}),/с 60 дней/);
assert.match(warnings({surgery:'Да',surgeryDate:'2026-03-01',birthDate:'2020-01-01',plannedDate:'2026-03-10'}),/Меньше 2 недель/);
assert.doesNotMatch(warnings({surgery:'Да',surgeryDate:'2026-03-01',birthDate:'2020-01-01',plannedDate:'2026-04-01'}),/После операции/);
assert.match(warnings({sex:'Девочка',mating:'Да',matingDate:'2026-04-30',birthDate:'2020-01-01',plannedDate:'2026-03-01'}),/меньше 2 календарных месяцев/);
assert.doesNotMatch(warnings({sex:'Девочка',mating:'Да',matingDate:'2026-05-01',birthDate:'2020-01-01',plannedDate:'2026-03-01'}),/меньше 2 календарных месяцев/);
assert.match(warnings({request:'Вопрос после вакцинации',reaction:'Место укола горячее, болезненное или растёт после 4 недель'}),/хирурга/);
assert.match(warnings({request:'Вопрос после вакцинации',reaction:'Затяжные несвойственные изменения поведения'}),/незамедлительно/);
const moscowDate = vaccinationAdvice(call({birthDate:'2026-01-01'}),undefined,new Date('2026-02-25T22:30:00Z'));
assert.ok(!moscowDate.some(t=>t.text.includes('меньше 8 недель')));
console.log('Vaccination checks passed: age boundaries, calendar months, female conditions, conditional questions, reactions, species.');
