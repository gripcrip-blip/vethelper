import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { questionVisible, vaccinationAdvice } from "./vaccination.js";

const ACTIVE = "vetcall.activeDraft";
let db;
function database() {
  if (!db) db = new Promise((resolve,reject) => {
    const req=indexedDB.open("vetcall-assistant",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("calls",{keyPath:"id"});
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  });
  return db;
}
function transaction(mode,action) {
  return database().then(d=>new Promise((resolve,reject)=>{
    const tx=d.transaction("calls",mode), store=tx.objectStore("calls"), req=action(store);
    tx.oncomplete=()=>resolve(req?.result); tx.onerror=()=>reject(tx.error);
  }));
}
const put=call=>transaction("readwrite",s=>s.put(call));
const getAll=()=>transaction("readonly",s=>s.getAll());
const remove=id=>transaction("readwrite",s=>s.delete(id));
const clear=()=>transaction("readwrite",s=>s.clear());
const readActive=()=>{try{const x=JSON.parse(localStorage.getItem(ACTIVE));return x?.status==="draft"?x:null}catch{return null}};
const newCall=()=>{const now=new Date().toISOString();return{id:crypto.randomUUID(),status:"draft",createdAt:now,updatedAt:now,current:"species",answers:{}}};
const load=name=>fetch(import.meta.env.BASE_URL+"data/"+name).then(r=>{if(!r.ok)throw Error(name);return r.json()});
const names={species:"Вид",speciesOther:"Вид животного",petName:"Кличка",history:"История посещений",owner:"Кто звонит",visitType:"Тип приёма",visitTypeOther:"Тип обращения",age:"Возраст",weight:"Вес",complaints:"Жалобы"};
const age=a=>a?.mode==="category"?a.value:a?.value?a.value+" "+(a.unit||"лет"):"";
const weight=w=>w?.mode==="category"?w.value:w?.value?w.value+" кг":"";
function stepsFor(call,q) {
 if(!q)return[]; const a=call.answers||{};
 const s=[
  {id:"species",title:"Кто к нам едет?",prompt:"Сначала уточним вид животного",type:"choice",field:"species",options:q.species},
  ...(a.species==="Другое"?[{id:"speciesOther",title:"Какое это животное?",prompt:"Запишите со слов владельца",type:"text",field:"speciesOther"}]:[]),
  {id:"petName",title:"Как зовут пациента?",prompt:"Кличка поможет сохранить контекст звонка",type:"text",field:"petName"},
  {id:"history",title:"Были ли у нас раньше?",prompt:"Если владелец не уверен, выберите «Не помню»",type:"choice",field:"history",options:q.history},
  {id:"owner",title:"Кто звонит?",prompt:"Уточним имя владельца или собеседника",type:"text",field:"owner"},
  {id:"visitType",title:"Какой нужен приём?",prompt:"Уточните тип обращения",type:"choice",field:"visitType",options:q.visitType},
  ...(a.visitType==="Другое"?[{id:"visitTypeOther",title:"Уточните тип обращения",prompt:"Запишите запрос владельца",type:"text",field:"visitTypeOther"}]:[]),
  {id:"age",title:"Сколько лет пациенту?",prompt:"Точный возраст или примерная категория",type:"age"},
  {id:"weight",title:"Какой вес пациента?",prompt:"Точный вес, категория или «Не знаю»",type:"weight"},
  {id:"complaints",title:"С чем обращается владелец?",prompt:"Можно выбрать несколько пунктов",type:"complaints",options:q.complaints}
 ];
 for(const id of a.complaints||[]) for(const x of q.complaints.find(c=>c.id===id)?.questions||[]) {if(questionVisible(x,a,id))s.push({...x,id:"detail_"+id+"_"+x.id,field:"detail_"+id+"_"+x.id,type:x.type==="choice"?"choice":"text",inputType:x.type==="date"?"date":"text",options:(x.options||[]).map(value=>typeof value==="string"?{value}:value)});}
 return [...s,{id:"result",title:"Сводка звонка",prompt:"Проверьте ответы и дальнейший шаг",type:"result"}];
}
function rowsFor(call,q) {
 const a=call?.answers||{}, val={species:a.species==="Другое"?a.speciesOther:a.species,petName:a.petName,history:a.history,owner:a.owner,visitType:a.visitType==="Другое"?a.visitTypeOther:a.visitType,age:age(a.age),weight:weight(a.weight),complaints:(a.complaints||[]).map(id=>q?.complaints?.find(c=>c.id===id)?.label||id).join(", ")};
 const rows=Object.entries(val).filter(([,v])=>v).map(([id,value])=>({id,label:names[id],value}));
 for(const id of a.complaints||[]) for(const x of q?.complaints?.find(c=>c.id===id)?.questions||[]) {const k="detail_"+id+"_"+x.id;if(a[k]&&questionVisible(x,a,id))rows.push({id:k,label:x.title,value:a[k]})}
 return rows;
}
function match(rule,a) {const w=rule.when||{};return(!w.complaint||(a.complaints||[]).includes(w.complaint))&&(!w.visitType||a.visitType===w.visitType)&&Object.entries(w.answers||{}).every(([k,v])=>Array.isArray(v)?v.includes(a[k]):v===a[k])}
function routingFor(call,r) {const a=call.answers||{},emergency=(r?.emergencyRules||[]).find(x=>match(x,a)),route=(r?.rules||[]).find(x=>match(x,a));return{emergency,route,configured:!!(emergency||route)}}
function stamp(t){try{return new Intl.DateTimeFormat("ru-RU",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(t))}catch{return"—"}}
function initials(s){return(s||"V").split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()}
function copyText(call,data,route){return["VetCall Assistant — итог звонка",...rowsFor(call,data.questions).map(r=>r.label+": "+r.value),...vaccinationAdvice(call,data.questions).map(x=>"Вакцинация: "+x.text+" Источник: "+x.source),route.emergency?"Экстренно: "+route.emergency.instruction:route.route?"Направление: "+route.route.direction:"Маршрутизация не настроена — сверить с протоколом клиники."].join("\n")}
function findArticles(all,q){const s=(q||"").trim().toLocaleLowerCase("ru");return s?all.filter(x=>(x.title+" "+x.summary+" "+x.category+" "+(x.tags||[]).join(" ")).toLocaleLowerCase("ru").includes(s)):all}

function App(){
 const[data,setData]=useState(null),[err,setErr]=useState(""),[page,setPage]=useState("home"),[calls,setCalls]=useState([]),[draft,setDraft]=useState(readActive),[saving,setSaving]=useState("ok"),[search,setSearch]=useState(""),[historyQuery,setHistoryQuery]=useState(""),[kbQuery,setKbQuery]=useState(""),[category,setCategory]=useState("all"),[detail,setDetail]=useState(null),[toast,setToast]=useState("");
 const flash=s=>{setToast(s);setTimeout(()=>setToast(""),2400)};
 useEffect(()=>{Promise.all(["questions.json","routing.json","knowledge.json","specialties.json","services.json","doctors.json"].map(load)).then(([questions,routing,knowledge,specialties,services,doctors])=>setData({questions,routing,knowledge,specialties,services,doctors})).catch(()=>setErr("Не удалось загрузить данные. Проверьте запуск из корневой папки."));getAll().then(x=>setCalls(x.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)))).catch(()=>setSaving("error"))},[]);
 useEffect(()=>{if(!draft||draft.status!=="draft")return;try{localStorage.setItem(ACTIVE,JSON.stringify(draft))}catch{setSaving("error");return}setSaving("saving");const timer=setTimeout(()=>put(draft).then(()=>{setSaving("ok");setCalls(old=>[draft,...old.filter(x=>x.id!==draft.id)].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)))}).catch(()=>setSaving("error")),250);return()=>clearTimeout(timer)},[draft]);
 const articles=useMemo(()=>{if(!data)return[];const docs=data.knowledge.flatMap(c=>c.articles.map(a=>({...a,category:c.name,categoryId:c.id,color:c.color})));const services=data.services.map(s=>({title:s.name,summary:"Услуга из справочника клиники. Проверьте условия и порядок записи во внутреннем материале.",href:s.href,category:"Услуги",categoryId:"services",color:"slate",tags:[s.category,"услуга"]})).filter(s=>!docs.some(d=>d.title.toLocaleLowerCase("ru")===s.title.toLocaleLowerCase("ru")));const aliases={orit:["реаниматолог","интенсивная терапия"],therapy:["терапевт"],surgery:["хирург"],imaging:["диагностика","узи","рентген","мрт","кт"],dermatology:["дерматолог"],cardiology:["кардиолог"],neurology:["невролог"],dentistry:["стоматолог"],reproduction:["репродуктолог"]};const specialists=data.specialties.map(s=>({title:s.name,summary:s.description+". Уточните доступность и порядок записи по внутреннему справочнику.",href:"https://notes.duocor.ru/books",category:"Направления",categoryId:"specialties",color:"sage",tags:["специалист",s.id,...(aliases[s.id]||[])]}));const doctors=data.doctors.map(d=>({title:d.name,summary:d.positions.join(" · "),href:d.href,category:"Врачи",categoryId:"doctors",color:"sage",tags:["врач","специалист",...d.positions]}));return[...docs,...services,...specialists,...doctors]},[data]);
 const results=findArticles(articles,search).slice(0,5);
 const start=()=>{const d=newCall();setDraft(d);setPage("call")};
 const resume=c=>{setDraft(c);localStorage.setItem(ACTIVE,JSON.stringify(c));setPage("call")};
 const open=c=>c.status==="draft"?resume(c):setDetail(c);
 const deleteOne=async c=>{if(!confirm("Удалить запись о звонке? Это действие нельзя отменить."))return;try{await remove(c.id);setCalls(x=>x.filter(y=>y.id!==c.id));if(draft?.id===c.id){localStorage.removeItem(ACTIVE);setDraft(null);setPage("home")}setDetail(null);flash("Запись удалена")}catch{flash("Не удалось удалить запись")}};
 const erase=async()=>{if(!confirm("Удалить все черновики и завершённые звонки с этого устройства?"))return;try{await clear();localStorage.removeItem(ACTIVE);setCalls([]);setDraft(null);setPage("home");setDetail(null)}catch{flash("Не удалось очистить данные")}};
 const finish=async()=>{const c={...draft,status:"completed",completedAt:new Date().toISOString(),updatedAt:new Date().toISOString()};try{await put(c);localStorage.removeItem(ACTIVE);setCalls(x=>[c,...x.filter(y=>y.id!==c.id)]);setDraft(null);setDetail(c);flash("Звонок сохранён в истории")}catch{setSaving("error");flash("Не удалось сохранить звонок")}};
 const copy=async c=>{const route=routingFor(c,data.routing);try{await navigator.clipboard.writeText(copyText(c,data,route));flash("Итог скопирован")}catch{flash("Не удалось скопировать итог")}};
 const nav=p=>{setPage(p);setSearch("")},toKB=q=>{setKbQuery(q||"");nav("knowledge")};
 if(err)return <div className="loading"><h1>VetCall</h1><p>{err}</p></div>;if(!data)return <div className="loading"><b className="logo">V</b><p>Готовим рабочее пространство…</p></div>;
 const filtered=calls.filter(c=>[c.answers?.petName,c.answers?.owner,c.answers?.species,c.answers?.speciesOther,(c.answers?.complaints||[]).join(" ")].join(" ").toLocaleLowerCase("ru").includes(historyQuery.toLocaleLowerCase("ru")));
 return <div className="shell"><aside className="sidebar"><div className="brand"><b className="logo">V</b><span><strong>VetCall</strong><small>ASSISTANT</small></span></div><div className="side-label">КОЛ-ЦЕНТР　<i/></div><nav>{[["home","⌂","Рабочий стол"],["call","＋","Новый звонок"],["history","◷","История звонков"],["knowledge","▤","База знаний"]].map(([id,ic,title])=><button key={id} className={page===id?"nav active":"nav"} onClick={()=>id==="call"?(draft?nav("call"):start()):nav(id)}><i>{ic}</i>{title}{id==="history"&&<small>{calls.length}</small>}</button>)}</nav><div className="sidebar-bottom"><div className="protocol"><b>!</b><span><strong>Правила маршрутизации</strong><small>Требуют протоколов клиники</small></span></div><div className="operator"><i>ОП</i><span><b>Оператор</b><small>Локальный режим</small></span></div></div></aside>
 <main><header className="topbar"><div><small>РАБОЧЕЕ ПРОСТРАНСТВО</small><h1>{{home:"Рабочий стол",call:"Новый звонок",history:"История звонков",knowledge:"База знаний"}[page]}</h1></div><div className="tools"><label className="search">⌕ <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Найти симптом или услугу…"/>{search&&<div className="search-pop">{results.map(a=><button key={a.categoryId+a.title} onClick={()=>toKB(search)}><b>{a.title}</b><small>{a.category} · {a.summary}</small></button>)}<button onClick={()=>toKB(search)}>Все результаты →</button></div>}</label>{page==="call"?<span className={"saving "+saving}><i/>{saving==="saving"?"Сохранение…":saving==="error"?"Ошибка сохранения":"Сохранено"}</span>:<button className="primary" onClick={start}>＋ Новый звонок</button>}</div></header>
 {page==="home"&&<Home calls={calls} draft={draft} articles={articles} start={start} resume={resume} nav={nav} open={open} toKB={toKB}/>}
 {page==="call"&&(draft?<Wizard call={draft} setCall={setDraft} data={data} saving={saving} finish={finish} copy={()=>copy(draft)} toKB={()=>toKB("ТРИАЖ")}/>:<div className="empty"><b>Готовы принять звонок?</b><button className="primary" onClick={start}>Начать звонок →</button></div>)}
 {page==="history"&&<History calls={filtered} query={historyQuery} setQuery={setHistoryQuery} open={open} remove={deleteOne} erase={erase}/>}
 {page==="knowledge"&&<Knowledge data={data} articles={articles} query={kbQuery} setQuery={setKbQuery} category={category} setCategory={setCategory} start={start}/>}
 </main>{detail&&<Details call={detail} data={data} close={()=>setDetail(null)} copy={()=>copy(detail)} remove={()=>deleteOne(detail)}/>}
 {toast&&<div className="toast">✓　{toast}</div>}</div>
}
function Home({calls,draft,articles,start,resume,nav,open,toKB}){
 const recent=calls.slice(0,4),featured=articles.filter(a=>["ОРИТ","Телефония","Визуальная диагностика"].includes(a.category)).slice(0,3);
 return <div className="page"><section className="hero"><div><small>●　РАБОЧЕЕ ПРОСТРАНСТВО ОПЕРАТОРА</small><h2>Ведите разговор.<br/><em>Мы соберём детали.</em></h2><p>Пошаговая анкета поможет сохранить важное и свериться с материалами клиники.</p><button className="light" onClick={draft?()=>resume(draft):start}>{draft?"↗ Продолжить черновик":"＋ Начать новый звонок"}　→</button>　<button className="ghost" onClick={()=>nav("knowledge")}>База знаний</button></div><div className="hero-art"><b>✳</b><span>✓　Ответы сохраняются<br/>　　 автоматически</span></div></section>
 <div className="stats"><Stat title="ЗАВЕРШЁННЫЕ ЗВОНКИ" value={calls.filter(c=>c.status==="completed").length} note="на этом устройстве"/><Stat title="ЧЕРНОВИКИ" value={calls.filter(c=>c.status==="draft").length} note="можно продолжить"/><Stat title="МАТЕРИАЛЫ" value={articles.length} note="из базы клиники"/></div>
 <div className="columns"><section className="panel"><div className="panel-head"><div><small>ПОСЛЕДНЯЯ АКТИВНОСТЬ</small><h3>Звонки и черновики</h3></div><button onClick={()=>nav("history")}>Вся история →</button></div>{recent.length?recent.map(c=><CallRow key={c.id} call={c} open={()=>open(c)}/>):<Empty title="Здесь появятся звонки" text="Начните анкету — черновик сохранится автоматически."/>}</section><section className="panel"><div className="panel-head"><div><small>БЫСТРЫЙ ДОСТУП</small><h3>Материалы клиники</h3></div><button onClick={()=>nav("knowledge")}>Все →</button></div>{featured.map((a,i)=><button className="quick" key={a.categoryId+a.title} onClick={()=>toKB(a.title)}><i>{["✚","☎","⌕"][i]}</i><span><b>{a.title}</b><small>{a.category}</small></span>↗</button>)}<div className="notice"><b>ⓘ　Маршрутизация не настроена</b><small>Загрузите утверждённые правила клиники до выдачи рекомендаций.</small></div></section></div><footer>Данные хранятся только в этом браузере　·　VetCall Assistant</footer></div>
}
function Stat({title,value,note}){return <div className="stat"><small>{title}</small><b>{value}</b><span>{note}</span></div>}
function Empty({title,text}){return <div className="empty"><b>{title}</b><small>{text}</small></div>}
function CallRow({call,open,remove}){
 const a=call.answers||{},draft=call.status==="draft";
 return <div className="call-row"><button onClick={open} className="call-open"><i className={draft?"draft-avatar":"pet-avatar"}>{initials(a.petName||a.species)}</i><span><b>{a.petName||"Новый пациент"}　<small className={draft?"badge draft":"badge"}>{draft?"Черновик":"Завершён"}</small></b><small>{a.species||"Вид не указан"}{a.owner?" · "+a.owner:""}</small></span><time>{stamp(call.updatedAt)}</time><i>→</i></button>{remove&&<button className="remove" onClick={remove}>×</button>}</div>
}
function Wizard({call,setCall,data,saving,finish,copy,toKB}){
 const [summaryOpen,setSummaryOpen]=useState(false);
 const steps=stepsFor(call,data.questions),idx=Math.max(0,steps.findIndex(s=>s.id===call.current)),step=steps[idx],rows=rowsFor(call,data.questions),route=routingFor(call,data.routing);
 const update=(field,value,auto=false)=>{const updated={...call,answers:{...call.answers,[field]:value},updatedAt:new Date().toISOString()};for(const c of data.questions.complaints)for(const q of c.questions||[])if(!(updated.answers.complaints||[]).includes(c.id)||!questionVisible(q,updated.answers,c.id))delete updated.answers["detail_"+c.id+"_"+q.id];if(auto){const list=stepsFor(updated,data.questions),i=list.findIndex(s=>s.id===updated.current);updated.current=list[Math.min(i+1,list.length-1)].id}setCall(updated);try{localStorage.setItem(ACTIVE,JSON.stringify(updated))}catch{}};
 const go=id=>{const updated={...call,current:id,updatedAt:new Date().toISOString()};setCall(updated);try{localStorage.setItem(ACTIVE,JSON.stringify(updated))}catch{}};
 const advance=()=>go(steps[Math.min(idx+1,steps.length-1)].id),back=()=>idx&&go(steps[idx-1].id);
 const percent=Math.round(idx/Math.max(1,steps.length-1)*100);
 return <div className="call-layout"><section className="wizard"><div className="crumb"><button onClick={back} disabled={!idx}>← Назад</button><span> / Звонок</span><button className="my-answers" onClick={()=>setSummaryOpen(true)}>Мои ответы　{rows.length}</button><small className={"saving "+saving}>{saving==="error"?"Ошибка сохранения":saving==="saving"?"Сохранение…":"Сохранено"}</small></div><div className="progress-info"><small>АНКЕТА ЗВОНКА</small><b>{String(idx+1).padStart(2,"0")} <i>/ {steps.length}</i></b></div><div className="progress"><span style={{width:percent+"%"}}/></div>
 <div className="urgent"><b>!　Возможна экстренная ситуация?</b><span>Остановите анкету и подключите дежурного врача по протоколу ОРИТ.</span><button onClick={toKB}>Открыть ТРИАЖ ↗</button></div>
 <section className="question"><small>{step.id==="result"?"ИТОГ":"ВОПРОС"}　·　{idx+1}</small><h2>{step.title}</h2><p>{step.prompt}</p>{step.hint&&<div className="field-hint">{step.hint}</div>}{step.id.startsWith("detail_vaccination_")&&<VaccinationAdvice call={call} data={data}/>}
 {step.type==="choice"&&<div className="choices">{step.options.map((o,i)=><button className="choice" key={o.value} onClick={()=>update(step.field,o.value,true)}><small>{i+1}</small><b>{o.value}</b><i>↗</i></button>)}</div>}
 {step.type==="text"&&<div className="input-step"><input type={step.inputType||"text"} value={call.answers[step.field]||""} placeholder={step.placeholder||"Введите ответ…"} onChange={e=>update(step.field,e.target.value)} onKeyDown={e=>e.key==="Enter"&&advance()}/><div className="actions"><button className="primary" onClick={advance}>Продолжить →</button><button className="link" onClick={advance}>Пропустить</button></div></div>}
 {step.type==="age"&&<div className="input-step"><label>Точный возраст<input placeholder="Например, 4" inputMode="decimal" value={call.answers.age?.mode==="exact"?call.answers.age.value:""} onChange={e=>update("age",{mode:"exact",value:e.target.value,unit:call.answers.age?.unit||"лет"})}/></label><div className="pills">{["Щенок / котёнок","Взрослое животное","Пожилое животное","Не знаю"].map(x=><button className={call.answers.age?.value===x?"selected":""} key={x} onClick={()=>update("age",{mode:"category",value:x})}>{x}</button>)}</div><div className="actions"><button className="primary" onClick={advance}>Продолжить →</button><button className="link" onClick={advance}>Пропустить</button></div></div>}
 {step.type==="weight"&&<div className="input-step"><label>Точный вес, кг<input type="number" min="0" step="0.1" placeholder="Например, 8,5" value={call.answers.weight?.mode==="exact"?call.answers.weight.value:""} onChange={e=>update("weight",{mode:"exact",value:e.target.value})}/></label><div className="pills">{["Маленькое","Среднее","Крупное","Не знаю"].map(x=><button className={call.answers.weight?.value===x?"selected":""} key={x} onClick={()=>update("weight",{mode:"category",value:x})}>{x}</button>)}</div><div className="actions"><button className="primary" onClick={advance}>Продолжить →</button><button className="link" onClick={advance}>Пропустить</button></div></div>}
 {step.type==="complaints"&&<div className="complaints">{step.options.map(c=>{const active=(call.answers.complaints||[]).includes(c.id);return <button key={c.id} className={active?"selected":""} onClick={()=>{const v=call.answers.complaints||[];update("complaints",active?v.filter(x=>x!==c.id):[...v,c.id])}}><i>{c.icon}</i>{c.label}<b>{active?"✓":"＋"}</b></button>})}<div className="actions"><button className="primary" onClick={advance}>Продолжить →</button><small>Выбрано: {(call.answers.complaints||[]).length}</small></div></div>}
 {step.type==="result"&&<Result call={call} data={data} rows={rows} route={route} copy={copy} finish={finish}/>}
 {step.type==="choice"&&<small className="question-foot">Выберите ответ, чтобы перейти дальше · автосохранение</small>}</section></section>
 <Summary call={call} data={data} rows={rows} route={route} go={go} copy={copy}/>{summaryOpen&&<div className="summary-overlay" onClick={()=>setSummaryOpen(false)}><div onClick={e=>e.stopPropagation()}><button className="sheet-close" onClick={()=>setSummaryOpen(false)}>×</button><Summary call={call} data={data} rows={rows} route={route} go={id=>{go(id);setSummaryOpen(false)}} copy={copy}/></div></div>}</div>
}
function Summary({call,data,rows,route,go,copy}){
 const map=new Map(rows.map(x=>[x.id,x]));
 return <aside className="summary panel"><small>СОБРАННАЯ ИНФОРМАЦИЯ</small><h3>Уже выбрано <i>{rows.length}</i></h3><div className="patient-head"><b>{call.answers.petName||"Новый пациент"}</b><small>{call.answers.species||"Вид не указан"}　● LIVE</small></div>
 {["species","petName","history","owner","visitType","age","weight","complaints"].map(id=>{let r=map.get(id),key=id;if(id==="species"&&call.answers.species==="Другое"){r={label:names.species,value:call.answers.speciesOther||"Другое"};key="speciesOther"}if(id==="visitType"&&call.answers.visitType==="Другое"){r={label:names.visitType,value:call.answers.visitTypeOther||"Другое"};key="visitTypeOther"}return r?<button className="summary-row" key={id} onClick={()=>go(key)}>✓　{r.label}<b>{r.value}</b>↗</button>:<div className="summary-row pending" key={id}>·　{names[id]}<small>Ожидает</small></div>})}
 {(call.answers.complaints||[]).map(id=>{const s=stepsFor(call,data.questions).find(x=>x.id.startsWith("detail_"+id+"_"));if(!s)return null;return <button className="summary-row" key={id} onClick={()=>go(s.id)}>↳　{s.title}<b>Уточнить ↗</b></button>})}
 <div className="route-mini"><b>{route.emergency?"!":"ⓘ"}</b><span><small>{route.emergency?"ЭКСТРЕННО":"МАРШРУТИЗАЦИЯ"}</small><strong>{route.emergency?.direction||route.route?.direction||"Правила не загружены"}</strong></span></div><button className="outline full" disabled={!rows.length} onClick={copy}>Скопировать сводку　⧉</button><small className="saved-note">● Сохраняется автоматически</small></aside>
}
function Result({call,data,rows,route,copy,finish}){
 return <div className="result-content"><div className="result-alert"><b>{route.emergency?"!":"ⓘ"}　{route.emergency?"Проверьте экстренный сценарий":route.route?"Рекомендация маршрутизации":"Маршрутизация пока не настроена"}</b><p>{route.emergency?.instruction||route.route?.reason||data.routing.notice}</p>{!route.configured&&<a href="https://notes.duocor.ru/books/orit/page/triaz" target="_blank" rel="noreferrer">Открыть внутренний ТРИАЖ ↗</a>}</div>{route.configured&&[["Направление",route.emergency?.direction||route.route?.direction],["Специалист",route.emergency?.specialist||route.route?.specialist],["Тип приёма",route.route?.visitType||call.answers.visitType],["Срочность",route.emergency?.urgency||route.route?.urgency]].map(([k,v])=><div className="route-line" key={k}><span>{k}</span><b>{v||"—"}</b></div>)}<VaccinationAdvice call={call} data={data}/><div className="result-list">{rows.map(x=><div key={x.id}><span>{x.label}</span><b>{x.value}</b></div>)}</div><div className="actions"><button className="primary" onClick={finish}>Завершить звонок ✓</button><button className="outline" onClick={copy}>Скопировать итог ⧉</button></div></div>
}
function VaccinationAdvice({call,data}){
 const items=vaccinationAdvice(call,data.questions);
 if(!items.length)return null;
 const tip=item=><div key={item.text} className={item.warning?"vaccine-tip warning":"vaccine-tip"}><p>{item.text}</p><a href={item.source} target="_blank" rel="noreferrer">Протокол клиники ↗</a></div>;
 return <section className="vaccination-advice" aria-label="Подсказки по вакцинации"><b>Вакцинация: проверить до записи</b>{items.filter(item=>item.warning).map(tip)}<details><summary>Возраст, подготовка и памятка оператору</summary>{items.filter(item=>!item.warning).map(tip)}</details></section>;
}
function History({calls,query,setQuery,open,remove,erase}){return <div className="page"><div className="page-heading"><div><small>ЛОКАЛЬНЫЙ АРХИВ</small><h2>История звонков</h2><p>Черновики и завершённые анкеты хранятся в этом браузере.</p></div><button className="outline" onClick={erase}>Очистить локальные данные　⌫</button></div><section className="panel"><label className="history-search">⌕　<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Поиск по кличке, владельцу, виду…"/></label>{calls.length?calls.map(c=><CallRow key={c.id} call={c} open={()=>open(c)} remove={()=>remove(c)}/>):<Empty title={query?"Совпадений нет":"История пока пуста"} text={query?"Попробуйте изменить запрос.":"Сохранённые звонки появятся здесь."}/>}</section><div className="privacy"><b>ⓘ Локальное хранилище</b><span>Не используйте для реальных персональных данных до согласования защиты и доступа.</span></div></div>}
function Knowledge({data,articles,query,setQuery,category,setCategory,start}){
 const items=findArticles(articles,query).filter(a=>category==="all"||a.categoryId===category);
 const queryText=query.trim().toLocaleLowerCase("ru"), byPosition=new Map();
 for(const doctor of data.doctors) for(const position of doctor.positions){if(!byPosition.has(position))byPosition.set(position,[]);byPosition.get(position).push(doctor)}
 const groups=[...byPosition.entries()].map(([position,doctors])=>{const matchesPosition=position.toLocaleLowerCase("ru").includes(queryText);const matches=doctors.filter(d=>!queryText||matchesPosition||(d.name+" "+d.positions.join(" ")).toLocaleLowerCase("ru").includes(queryText));return{position,doctors:matches}}).filter(g=>g.doctors.length);
 return <div className="page"><section className="kb-hero"><small>СПРАВОЧНЫЕ МАТЕРИАЛЫ</small><h2>База знаний</h2><p>Поиск по внутренней документации клиники.</p><label>⌕　<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Симптом, услуга, специалист…"/></label></section><div className="chips"><button className={category==="all"?"selected":""} onClick={()=>setCategory("all")}>Все материалы</button>{data.knowledge.map(c=><button className={category===c.id?"selected":""} key={c.id} onClick={()=>setCategory(c.id)}>{c.name}</button>)}<button className={category==="services"?"selected":""} onClick={()=>setCategory("services")}>Услуги</button><button className={category==="specialties"?"selected":""} onClick={()=>setCategory("specialties")}>Направления</button><button className={category==="doctors"?"selected":""} onClick={()=>setCategory("doctors")}>Врачи</button></div>
 {category==="doctors"?<><div className="kb-heading"><div><small>СПИСОК СПЕЦИАЛИСТОВ</small><h3>Врачи по должностям</h3></div><span>{groups.reduce((n,g)=>n+g.doctors.length,0)} позиций</span></div><div className="doctor-groups">{groups.map(group=><details className="doctor-group" key={group.position} open={!!queryText}><summary><b>{group.position}</b><span>{group.doctors.length}</span><i>⌄</i></summary><div className="doctor-list">{group.doctors.map(doctor=>doctor.href?<a key={doctor.name} href={doctor.href} target="_blank" rel="noreferrer">{doctor.name}<i>↗</i></a>:<span key={doctor.name}>{doctor.name}<small>ссылка на карточку не найдена в исходном файле</small></span>)}</div></details>)}</div>{!groups.length&&<Empty title="Специалисты не найдены" text="Попробуйте изменить поисковый запрос."/>}</>:<><div className="kb-heading"><div><small>РАЗДЕЛЫ КЛИНИКИ</small><h3>{query?"Результаты поиска":"Материалы для оператора"}</h3></div><span>{items.length} материалов</span></div><div className="kb-grid">{items.map(a=>{const content=<><small>{a.category}　↗</small><h3>{a.title}</h3><p>{a.summary}</p>{a.tips&&<ul className="article-tips">{a.tips.map(t=><li key={t}>{t}</li>)}</ul>}<span>{(a.tags||[]).slice(0,2).join(" · ")}</span></>;return a.href?<a className="kb-card" href={a.href} target="_blank" rel="noreferrer" key={a.categoryId+a.title}>{content}</a>:<article className="kb-card" key={a.categoryId+a.title}>{content}</article>})}</div>{!items.length&&<Empty title="Материалы не найдены" text="Попробуйте другое слово или раздел."/>}</>}
 <div className="privacy"><b>Маршрутизация не настроена</b><span>Правила выбора специалиста добавляются только после согласования протоколов клиники.</span><button className="primary" onClick={start}>Начать звонок →</button></div></div>
}function Details({call,data,close,copy,remove}){
 const rows=rowsFor(call,data.questions);return <div className="backdrop" onClick={close}><section className="modal" onClick={e=>e.stopPropagation()}><button className="close" onClick={close}>×</button><small>{call.status==="draft"?"ЧЕРНОВИК":"ЗАВЕРШЁННЫЙ ЗВОНОК"}</small><h2>{call.answers.petName||"Новый пациент"} · {call.answers.species||"Пациент"}</h2><p>Обновлено {stamp(call.updatedAt)}</p><VaccinationAdvice call={call} data={data}/>{rows.map(r=><div className="result-line" key={r.id}><span>{r.label}</span><b>{r.value}</b></div>)}<div className="actions"><button className="outline" onClick={copy}>Скопировать итог</button><button className="link danger" onClick={remove}>Удалить запись</button></div></section></div>
}
createRoot(document.getElementById("root")).render(<App/>);










