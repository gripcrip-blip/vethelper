import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ruleMatches, selectRouting, guidanceFor} from './protocols.js';
import {stepsFor, answerCall} from './callFlow.js';
const read = f=>JSON.parse(readFileSync(new URL('../public/data/'+f,import.meta.url),'utf8'));
const q=read('questions.json'),g=read('guidance.json'),r=read('routing.json');
const fields=new Map([[q.entry.field,q.entry],[q.triage.field,q.triage],...q.repeat.map(x=>[x.field,x])]);
const complaints=new Map(q.complaints.map(c=>[c.id,c]));
const validSource=s=>assert.match(s,/^https:\/\/notes\.duocor\.ru\/books\/[^/]+\/page\/[^/]+$/);
const unique=(items,label)=>assert.equal(new Set(items).size,items.length,`Duplicate ${label}`);
const values=question=>question.options?.map(o=>typeof o==='string'?o:o.value);
unique(q.complaints.map(c=>c.id),'complaint');
unique(g.map(t=>t.id),'topic');
unique([...r.rules,...r.emergencyRules].map(t=>t.id),'rule');
let questionCount=0,ruleCount=0;
for(const c of q.complaints) {
  validSource(c.source);
  unique(c.questions.map(x=>x.id),c.id+' question');
  for(const item of c.questions) {
    questionCount++;
    validSource(item.source);
    fields.set(`detail_${c.id}_${item.id}`,item);
    if(item.type==='choice') { assert.ok(item.options.length>1); unique(values(item),`${c.id}.${item.id} option`); }
    for(const [parent,expected] of Object.entries(item.showWhen||{})) {
      const preceding=c.questions.findIndex(t=>t.id===parent);
      assert.ok(preceding>=0 && preceding<c.questions.indexOf(item),`Missing or cyclic parent ${c.id}.${item.id}: ${parent}`);
      for(const value of Array.isArray(expected)?expected:[expected]) assert.ok(values(c.questions[preceding])?.includes(value),`Unknown conditional option ${value}`);
    }
  }
  assert.ok(c.id==='vaccination'||g.some(t=>t.complaints.includes(c.id)),`No guidance for ${c.id}`);
}
fields.set('species',{options:q.species});fields.set('visitType',{options:q.visitType});
function validate(rule) {
  ruleCount++;
  const when=rule.when||{};
  for(const key of Object.keys(when)) assert.ok(['complaint','species','visitType','answers'].includes(key),`Unknown condition ${key}`);
  if(when.complaint) assert.ok(complaints.has(when.complaint));
  const answers={complaints:when.complaint?[when.complaint]:[]};
  for(const [field,expected] of Object.entries({...when.answers,...(when.species?{species:when.species}:{}),...(when.visitType?{visitType:when.visitType}:{})})) {
    const definition=fields.get(field);assert.ok(definition,`Missing question ${field}`);
    const options=values(definition);
    for(const value of Array.isArray(expected)?expected:[expected]) if(options) assert.ok(options.includes(value),`Invalid rule answer ${field}: ${value}`);
    answers[field]=Array.isArray(expected)?expected[0]:expected;
  }
  assert.ok(ruleMatches(rule,answers),`Unmatchable rule ${rule.id||rule.text}`);
}
for(const rule of [...r.rules,...r.emergencyRules]) {validSource(rule.source);validate(rule);}
for(const topic of g) {
  validSource(topic.source);
  for(const src of topic.sources||[]) validSource(src);
  for(const id of topic.complaints) assert.ok(complaints.has(id));
  if(topic.when) validate(topic);
  for(const rule of topic.rules||[]) {validSource(rule.source||topic.source);validate(rule);}
}
for(const c of q.complaints) {
  const danger=c.questions.find(t=>t.id==='danger');
  if(!danger)continue;
  const call={answers:{species:'Кошка',complaints:[c.id],[`detail_${c.id}_danger`]:'Да'}};
  assert.ok(selectRouting(call,r).emergency,`Danger ignored: ${c.id}`);
  assert.equal(selectRouting({...call,answers:{...call.answers,[`detail_${c.id}_danger`]:'Не удалось уточнить'}},r).route,undefined,`Unknown treated as safe: ${c.id}`);
}
for(const option of q.triage.options.filter(o=>!['Ничего из перечисленного не сообщили','Не удалось уточнить'].includes(o.value))) {
  assert.ok(selectRouting({answers:{triage:option.value}},r).emergency,`Triage option ignored: ${option.value}`);
}
const vaccination={answers:{flow:'Вакцинация',species:'Кошка',complaints:['vaccination'],detail_vaccination_request:'Вопрос после вакцинации'}};
assert.equal(stepsFor(vaccination,q)[2].id,'detail_vaccination_reaction');
const immediate=answerCall(vaccination,'detail_vaccination_reaction','Отёк, одышка или нарушение дыхания',q);
assert.ok(selectRouting(immediate,r).emergency);
for(const material of ['Кровь','Моча','Кал','Мазок / соскоб']) {
  const lab=answerCall({answers:{},current:'flow'},'flow','Анализы',q);
  assert.deepEqual(stepsFor(lab,q).map(s=>s.id),['flow','result']);
  assert.match(selectRouting({...lab,answers:{...lab.answers,detail_tests_material:material}},r).route.reason,/Предварительной записи нет/);
}
for(const topic of g) for(const rule of topic.rules||[]) {
  if(!/голод [\d]|голодной диеты/.test(rule.text)||rule.warning)continue;
  const answers={complaints:topic.complaints,species:'Другое',...Object.fromEntries(Object.entries(rule.when.answers||{}).map(([field,value])=>[field,Array.isArray(value)?value[0]:value]))};
  // Species-specific schedules must remain excluded when the patient is an exotic.
  if(rule.when.species) assert.ok(!guidanceFor({answers},g).find(t=>t.id===topic.id)?.alerts.some(a=>a===rule),`Wrong species diet: ${topic.id}`);
}
console.log(`Documentation checks passed: ${q.entry.options.length} branches, ${q.complaints.length} topics, ${questionCount} clinical questions, ${ruleCount} conditions; sources, references, triage, unknown answers and walk-in labs.`);
