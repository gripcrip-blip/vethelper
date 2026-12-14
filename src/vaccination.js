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

function addMonths(date, months) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), Math.min(date.getUTCDate(), last)));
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
    } else if (reaction === 'Затяжные несвойственные изменения поведения') {
      add('Затяжные несвойственные изменения поведения после прививки — незамедлительно обратиться к ветеринарному врачу.', true, AFTER_VACCINATION_SOURCE);
    } else if (reaction === 'Место укола горячее, болезненное или растёт после 4 недель') {
      add('Горячее, болезненное, беспокоящее место укола или увеличение после 4 недель — приём ветеринарного хирурга для исключения постинъекционных осложнений.', true, AFTER_VACCINATION_SOURCE);
    } else if (reaction === 'Небольшое уплотнение без боли') {
      add('По памятке уплотнение обычно разрешается за 3–4 недели, полностью может исчезать до 3 месяцев. Если становится горячим, болезненным или растёт после 4 недель — приём хирурга.', false, AFTER_VACCINATION_SOURCE);
    } else if (reaction === 'Небольшая вялость / сонливость / однократная рвота в первые 12–24 часа') {
      add('Небольшая вялость, снижение аппетита, сонливость и однократная рвота описаны в памятке в первые 12–24 часа. Многократная рвота, диарея, чрезмерная вялость или затяжные изменения — незамедлительно к ветеринарному врачу.', false, AFTER_VACCINATION_SOURCE);
    } else {
      add('Уточните время прививки и симптомы; сверьтесь с памяткой после вакцинации. Нарушение дыхания или отёк требуют немедленной помощи.', false, AFTER_VACCINATION_SOURCE);
    }
    return advice;
  }
  if (!a.species) return advice;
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
  const planned = parseDate(answer('plannedDate') || new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(today));
  if (!birth || !planned || birth > planned) {
    add('Возраст не проверен: нужны корректные дата рождения и дата прививки. Примерная категория возраста не подтверждает допуск.', true);
  } else {
    const days = Math.round((planned - birth) / 86400000);
    // Calendar months, not 90 days; clamp month ends such as November 30.
    const threeMonths = addMonths(birth, 3);
    if (days < 56) add('На дату прививки меньше 8 недель: общий возрастной порог памятки клиники ещё не достигнут. Не оформляйте прививку до достижения возрастного порога.', true);
    else add(`На дату прививки: ${Math.floor(days / 7)} полных недель. Общий порог 8 недель достигнут. Далее проверьте порог конкретного препарата и ограничения по состоянию.`);
    if (answer('vaccineType') === 'Иностранная с бешенством' && planned < threeMonths) {
      add('Для иностранной вакцины от бешенства ещё нет 3 календарных месяцев. Такую вакцинацию на указанную дату не подтверждать.', true);
    } else if (answer('vaccineType') === 'Иностранная с бешенством') {
      add('Для иностранной вакцины от бешенства порог 3 календарных месяцев достигнут.');
    }
    const name = (answer('vaccineName') || '').toLocaleLowerCase('ru').replace(/\s/g,'');
    if (name.includes('астерион') && /lr|лр/.test(name) && days < 63) add('Для Астериона DHPPi+LR в регламенте указан старт с 9 недель. На выбранную дату возраст меньше — вакцинацию этим препаратом не подтверждать.', true);
    if (name.includes('дипентовак')) {
      if (days < 60) add('Дипентовак: по регламенту старт с 60 дней; этот возраст ещё не достигнут.', true);
      add('Дипентовак нельзя применять в период смены зубов. В таблице и описании препарата интервалы отличаются: 14–21 день и 21 день; использовать назначение / инструкцию конкретного препарата, не общий интервал.', true);
    }
  }
  if (!answer('vaccineType') || answer('vaccineType') === 'Не знаю') add('Уточните название препарата и компонент бешенства: возраст и интервалы отличаются у разных вакцин.');
  if (answer('stage') === 'Ранее не прививали') add('Независимо от возраста это первичная вакцинация; схему и паспорт оформляют в клинике.');
  if (answer('stage') === 'Вторая после первичной') add('Обычно вторую вакцинацию проводят через 21–28 дней тем же препаратом. Для Мультифела + Рабифела в таблице указан 21 день; для Дипентовака и отдельных российских схем сверить инструкцию и назначение. Записать название и дату первой прививки.');
  if (answer('stage') === 'Ежегодная') add('Ежегодная комплексная вакцинация — через год после последней; по памятке можно раньше и можно другой вакциной. Исключения по конкретному препарату и первичной схеме сохраняются.');
  if (answer('health') === 'Есть жалобы или принимает препараты') add('Перед подтверждением вакцинации передайте врачу жалобы и список препаратов.', true);
  if (answer('deworming') === 'Не обрабатывали регулярно') add('По памятке при отсутствии регулярных обработок дегельминтизацию проводят за 7–14 дней до вакцинации.');
  if (answer('surgery') === 'Да') {
    const surgery = parseDate(answer('surgeryDate'));
    if (!surgery || !planned || surgery > planned) add('Нужны корректные дата операции и дата прививки: по протоколу между вмешательством и вакцинацией должно быть 2–3 недели. Интервал пока не проверен.', true);
    else {
      const gap = Math.round((planned - surgery) / 86400000);
      add(`После операции до вакцинации: ${gap} дней. По протоколу требуется интервал 2–3 недели.` + (gap < 14 ? ' Меньше 2 недель — на эту дату процедуру не оформлять.' : gap < 21 ? ' Ещё не прошло 3 недели; сверить срок с назначением.' : ' Интервал 3 недели выдержан.'), gap < 21);
    }
  }
  if (answer('sex') === 'Девочка' && answer('mating') === 'Да') {
    const mating = parseDate(answer('matingDate'));
    if (!mating || !planned) add('Для проверки интервала до вязки нужны корректные даты прививки и вязки.', true);
    else if (mating < addMonths(planned, 2)) add('До вязки меньше 2 календарных месяцев: срок из памятки не соблюдён, вакцинацию на указанную дату не подтверждать.', true);
    else add('До вязки не меньше 2 календарных месяцев: интервал из памятки выдержан.');
  }
  if (answer('previousReaction') === 'Да') add('Обязательно предупредите врача о предыдущей реакции. Памятка рекомендует 15–20 минут наблюдения в клинике после следующей вакцинации.');
  return advice;
}
