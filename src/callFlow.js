import { questionVisible } from './vaccination.js';

export function stepsFor(call, questions) {
  if (!questions) return [];
  const a = call.answers || {};
  const branch = questions.entry.options.find(option => option.value === a.flow);
  const automatic = Boolean(branch?.complaints?.length);
  const steps = [questions.entry];
  const result = { id:'result', title:'Сводка звонка', prompt:'Проверьте ответы и дальнейший шаг', type:'result' };
  if (branch?.directResult) return [...steps, { ...result, title:'Анализы — без записи', prompt:'Сообщите владельцу филиалы, часы работы и порядок очереди.' }];
  // Keep the triage answer editable in drafts saved before the branch selector existed.
  if (a.flow === 'Срочно' || (!a.flow && (a.triage || call.current === 'triage'))) steps.push(questions.triage);
  steps.push({ id:'species', title:'Кто к нам едет?', prompt:'Уточним вид животного', type:'choice', field:'species', options:questions.species });
  if (a.species === 'Другое') steps.push({ id:'speciesOther', title:'Какое это животное?', type:'text', field:'speciesOther' });
  steps.push(
    { id:'petName', title:'Как зовут пациента?', prompt:'Кличка поможет найти карту и сохранить контекст звонка', type:'text', field:'petName' },
    { id:'history', title:'Были ли у нас раньше?', type:'choice', field:'history', options:questions.history },
    { id:'owner', title:'Кто звонит?', prompt:'Имя владельца или собеседника', type:'text', field:'owner' }
  );
  if (!automatic) {
    steps.push({ id:'visitType', title:a.flow === 'Повторно' ? 'Уточним вид повторного обращения' : 'Какой нужен приём?', type:'choice', field:'visitType', options:questions.visitType });
    if (a.visitType === 'Другое') steps.push({ id:'visitTypeOther', title:'Уточните тип обращения', type:'text', field:'visitTypeOther' });
  }
  if (a.flow === 'Повторно') steps.push(...questions.repeat);
  steps.push(
    { id:'age', title:'Сколько лет пациенту?', prompt:'Точный возраст или примерная категория', type:'age' },
    { id:'weight', title:'Какой вес пациента?', prompt:'Точный вес, категория или «Не знаю»', type:'weight' }
  );
  if (!automatic) steps.push({ id:'complaints', title:'С чем обращается владелец?', prompt:'Можно выбрать несколько пунктов', type:'complaints', options:questions.complaints.filter(c => !a.flow || !['vaccination','tests'].includes(c.id)) });
  for (const id of a.complaints || []) {
    for (const question of questions.complaints.find(c => c.id === id)?.questions || []) {
      if (!questionVisible(question, a, id)) continue;
      steps.push({ ...question, id:`detail_${id}_${question.id}`, field:`detail_${id}_${question.id}`,
        type:question.type === 'choice' ? 'choice' : 'text', inputType:question.type === 'date' ? 'date' : 'text',
        options:(question.options || []).map(value => typeof value === 'string' ? { value } : value)
      });
    }
  }
  steps.push(result);
  return steps;
}

export function answerCall(call, field, value, questions) {
  const answers = { ...call.answers, [field]:value };
  if (field === 'flow' && value !== call.answers.flow) {
    const branch = questions.entry.options.find(option => option.value === value);
    answers.complaints = [...(branch?.complaints || [])];
    delete answers.triage;
    delete answers.visitType;
    delete answers.visitTypeOther;
    for (const question of questions.repeat) delete answers[question.field];
    if (value === 'Повторно') answers.visitType = 'Повторный';
  }
  // Changing branches must not keep warnings or hidden follow-up answers from the old branch.
  for (const complaint of questions.complaints) {
    for (const question of complaint.questions || []) {
      if (!(answers.complaints || []).includes(complaint.id) || !questionVisible(question, answers, complaint.id)) {
        delete answers[`detail_${complaint.id}_${question.id}`];
      }
    }
  }
  return { ...call, answers, current:questions.entry.options.find(option => option.value === answers.flow)?.directResult ? 'result' : call.current, updatedAt:new Date().toISOString() };
}
