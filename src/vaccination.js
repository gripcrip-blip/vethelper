export const VACCINATION_SOURCE = 'https://notes.duocor.ru/books/terapiia/page/vakcinaciia';
export const AFTER_VACCINATION_SOURCE = 'https://notes.duocor.ru/books/terapiia/page/pamiatka-posle-vakcinacii';

export function questionVisible(question, answers, complaint) {
  return Object.entries(question.showWhen || {}).every(([id, expected]) => {
    const value = answers[`detail_${complaint}_${id}`];
    return Array.isArray(expected) ? expected.includes(value) : value === expected;
  });
}

function parseDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

export function vaccinationAdvice(call, questions, today = new Date()) {
  const a = call.answers || {};
  if (!(a.complaints || []).includes('vaccination')) return [];
  const answer = id => a[`detail_vaccination_${id}`];
  const advice = [];
  if (!answer('request')) return advice;
  const add = (text, warning = false, source = VACCINATION_SOURCE) => advice.push({ text, warning, source });
  if (answer('request') === 'Вопрос после вакцинации') {
    const reaction = answer('reaction');
    if (reaction === 'Отёк, одышка или нарушение дыхания') {
      add('По памятке клиники: немедленно обратиться в ближайшую ветеринарную клинику. Не задерживайте помощь анкетой; не рекомендуйте самостоятельные препараты.', true, AFTER_VACCINATION_SOURCE);
    } else if (reaction === 'Многократная рвота, диарея, чрезмерная вялость') {
      add('По памятке клиники: незамедлительно обратиться к ветеринарному врачу. Сначала организуйте помощь, затем уточняйте детали.', true, AFTER_VACCINATION_SOURCE);
    } else {
      add('Уточните время прививки и симптомы; сверьтесь с памяткой после вакцинации. Нарушение дыхания или отёк требуют немедленной помощи.', false, AFTER_VACCINATION_SOURCE);
    }
    return advice;
  }
  if (!['Кошка', 'Собака'].includes(a.species)) {
    add('Схемы этого раздела относятся к кошкам и собакам. По регламенту клиники хорьков и кроликов не вакцинируем; не записывайте их на эту услугу.', true, 'https://notes.duocor.ru/books/uzkie-specialisty/page/ekzotolog');
    return advice;
  }
  if (answer('sex') === 'Девочка') {
    if (['Течка сейчас', 'Беременность', 'Кормит потомство'].includes(answer('reproductive'))) {
      add('Сейчас вакцинацию не подтверждать: по протоколу клиники во время течки, беременности или кормления её не проводят. На выбранную дату процедуру не оформлять.', true);
    }
    add('Запишите начало и окончание последней течки. Проверьте состояние на дату прививки: текущая течка, беременность и кормление исключают вакцинацию.');
    if (answer('mating') === 'Да') add('Сверьте дату вязки: по памятке прививку проводят не позже чем за 2 месяца до неё.');
  }
  const birth = parseDate(answer('birthDate'));
  const planned = answer('plannedDate') ? parseDate(answer('plannedDate')) : new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  if (!birth || !planned || birth > planned) {
    add('Возраст не проверен: нужны корректные дата рождения и дата прививки. Примерная категория возраста не подтверждает допуск.', true);
  } else {
    const days = Math.round((planned - birth) / 86400000);
    // Calendar months, not 90 days; clamp month ends such as November 30.
    const monthStart = new Date(Date.UTC(birth.getUTCFullYear(), birth.getUTCMonth() + 3, 1));
    const monthEnd = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0)).getUTCDate();
    const threeMonths = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth(), Math.min(birth.getUTCDate(), monthEnd)));
    if (days < 56) add('На дату прививки меньше 8 недель: общий возрастной порог памятки клиники ещё не достигнут. Не оформляйте прививку до достижения возрастного порога.', true);
    else add(`На дату прививки: ${Math.floor(days / 7)} полных недель. Общий порог 8 недель достигнут. Далее проверьте порог конкретного препарата и ограничения по состоянию.`);
    if (answer('vaccineType') === 'Иностранная с бешенством' && planned < threeMonths) {
      add('Для иностранной вакцины от бешенства ещё нет 3 календарных месяцев. Такую вакцинацию на указанную дату не подтверждать.', true);
    } else if (answer('vaccineType') === 'Иностранная с бешенством') {
      add('Для иностранной вакцины от бешенства порог 3 календарных месяцев достигнут.');
    }
  }
  if (!answer('vaccineType') || answer('vaccineType') === 'Не знаю') add('Уточните название препарата и компонент бешенства: возраст и интервалы отличаются у разных вакцин.');
  if (answer('stage') === 'Ранее не прививали') add('Независимо от возраста это первичная вакцинация; схему и паспорт оформляют в клинике.');
  if (answer('stage') === 'Вторая после первичной') add('Сверьте название и дату первой прививки: по памятке первая и вторая выполняются той же вакциной. Интервал зависит от препарата.');
  if (answer('health') === 'Есть жалобы или принимает препараты') add('Перед подтверждением вакцинации передайте врачу жалобы и список препаратов.', true);
  if (answer('deworming') === 'Не обрабатывали регулярно') add('По памятке при отсутствии регулярных обработок дегельминтизацию проводят за 7–14 дней до вакцинации.');
  if (answer('surgery') === 'Да') add('После операции до вакцинации нужен интервал 2–3 недели по протоколу клиники. Сверьте дату операции и дату прививки; при интервале меньше 2 недель процедуру не оформлять.', true);
  if (answer('previousReaction') === 'Да') add('Обязательно предупредите врача о предыдущей реакции. Памятка рекомендует 15–20 минут наблюдения в клинике после следующей вакцинации.');
  return advice;
}
