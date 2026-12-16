//Enlace a las hojas de calculo de Sheets
const CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vRABIiUQ66mpJ0gDQQS5KCZGCjlo05KqvaofdWCcMUayHH0E-Pxzju-nM8VjAYhc1HXG6bxIWeAmWie/pub?gid=1480579501&single=true&output=csv"
const HISTORIAL_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vRABIiUQ66mpJ0gDQQS5KCZGCjlo05KqvaofdWCcMUayHH0E-Pxzju-nM8VjAYhc1HXG6bxIWeAmWie/pub?gid=1587714390&single=true&output=csv"

//Tiempo de espera entre movimientos milisegundos
const STEP_PAUSE = 2500; //2,5 segundos

const TEAMS = [
  {name:"Cobra", logo:"logos/cobra.png", emoji:"🐍"},
  {name:"Mapache", logo:"logos/mapache.png", emoji:"🦝"},
  {name:"Hurones", logo:"logos/hurones.png", emoji:"🦦"},
  {name:"Halcones", logo:"logos/halcones.png", emoji:"🦅"}
];
const POSITIONS = [24, 1, 49, 75]; // Ranuras visuales: 1.º, 2.º, 3.º, 4.º
const HEIGHTS = ["88%", "77%", "67%", "58%"];
const TRANSITION_MS = 1250;
const $ = id => document.getElementById(id);
let movements = [], currentScores = {}, playing = false, cancelToken = 0;
let lastPublishedScores = null;
let diaryFilter = 'Todos', diaryDay = 'todos', hasDates = false;

function parseCSV(text) {
  const rows=[]; let row=[],field="",quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='"') {if(quoted&&text[i+1]==='"'){field+='"';i++}else quoted=!quoted}
    else if(ch===','&&!quoted){row.push(field);field=""}
    else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(c=>c.trim()))rows.push(row);row=[];field=""}
    else field+=ch;
  }
  row.push(field);if(row.some(c=>c.trim()))rows.push(row);
  return rows;
}
function numberOf(s){const n=Number(String(s??"").trim().replace(',','.'));return Number.isFinite(n)?n:NaN}
function normalizeName(s){return TEAMS.find(t=>t.name.toLocaleLowerCase('es')===String(s??'').trim().toLocaleLowerCase('es'))?.name}
function blankScores(){return Object.fromEntries(TEAMS.map(t=>[t.name,0]))}
function rankTeams(scores){return TEAMS.map((t,index)=>({...t,points:scores[t.name],initialIndex:index})).sort((a,b)=>b.points-a.points||a.initialIndex-b.initialIndex)}
function createTowers(){
  const root=$('podium');root.replaceChildren();
  for(const team of TEAMS){
    const node=document.createElement('article');node.className='team';node.dataset.team=team.name;
    node.innerHTML=`<div class="tower"><div class="rank"></div><div class="logo"><img alt="" loading="eager"/><span class="fallback" hidden></span></div><div class="name"></div><div class="score"><span class="points"></span><span class="pts-label">puntos</span></div><span class="delta" aria-hidden="true"></span></div>`;
    node.querySelector('.name').textContent=team.name;
    const img=node.querySelector('img');img.src=team.logo;
    img.onerror=()=>{img.hidden=true;const fb=node.querySelector('.fallback');fb.textContent=team.emoji;fb.hidden=false};
    root.append(node);
  }
}
function render(scores,highlight=null,delta=0){
  const sorted=rankTeams(scores);
  sorted.forEach((team,i)=>{
    const node=[...document.querySelectorAll('.team')].find(n=>n.dataset.team===team.name);
    node.dataset.rank=String(i+1);
    node.style.setProperty('--slot-left',POSITIONS[i]+'%');
    node.style.setProperty('--tower-height',HEIGHTS[i]);
    node.querySelector('.rank').textContent=(i+1)+'º';
    node.querySelector('.points').textContent=String(team.points);
    if(highlight===team.name){const d=node.querySelector('.delta');d.textContent=(delta>0?'+':'')+delta;d.classList.toggle('neg',delta<0);node.classList.remove('changed');void node.offsetWidth;node.classList.add('changed')}
  });
}
function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms))}
function setEvent(text){$('event').textContent=text}
function setStatus(text){$('status').textContent=text}
function stopPlayback(){cancelToken++;playing=false}
//Semanas que se animan: las últimas con cambios de puntos (las semanas sin cambios no cuentan)
const WEEKS_TO_ANIMATE = 2;
function weekStart(time){const d=new Date(time);d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return d.getTime()} //lunes
function splitForAnimation(){
  //Cada movimiento recibe su semana; si no tiene fecha, hereda la del movimiento anterior
  let lastWeek=null;
  const weeks=movements.map(m=>{const t=parseDay(m.day).time;if(t!==null)lastWeek=weekStart(t);return lastWeek});
  const withChanges=[...new Set(weeks.filter(w=>w!==null))].sort((a,b)=>a-b);
  if(!withChanges.length)return {base:[],animated:movements,from:null}; //sin fechas: se anima todo
  const from=withChanges.slice(-WEEKS_TO_ANIMATE)[0];
  const base=[],animated=[];
  movements.forEach((m,i)=>(weeks[i]!==null&&weeks[i]>=from?animated:base).push(m));
  return {base,animated,from};
}
async function play(){
  stopPlayback();const token=cancelToken;playing=true;
  $('replay').disabled=true;
  const {base,animated,from}=splitForAnimation();
  currentScores=blankScores();for(const m of base)currentScores[m.team]+=m.delta;render(currentScores);
  setStatus(`Presentación: 0 de ${animated.length} movimientos`);
  setEvent(base.length?`Puntos acumulados antes del ${new Date(from).toLocaleDateString('es-ES',{day:'numeric',month:'long'})} · ahora, los cambios de las últimas semanas`:'Todos los equipos comienzan con 0 puntos');
  await sleep(base.length?2200:1100);
  const movements_=animated;
  for(let i=0;i<movements_.length;i++){
    if(token!==cancelToken)return;
    const m=movements_[i];const previousRank=rankTeams(currentScores).findIndex(t=>t.name===m.team)+1;
    currentScores[m.team]+=m.delta;
    const newRank=rankTeams(currentScores).findIndex(t=>t.name===m.team)+1;
    render(currentScores,m.team,m.delta);
    const sign=m.delta>0?'+':'';
    const change=newRank<previousRank?` · ¡sube al ${newRank}º puesto!`:newRank>previousRank?` · baja al ${newRank}º puesto`:'';
    setEvent(`${m.team}: ${sign}${m.delta} puntos${m.reason?' · '+m.reason:''}${change}`);
    setStatus(`Presentación: ${i+1} de ${movements_.length} movimientos`);
    await sleep(STEP_PAUSE+TRANSITION_MS);
  }
  if(token!==cancelToken)return;
  playing=false;$('replay').disabled=false;
  setEvent('🏆 ¡Clasificación actualizada!');setStatus(`Clasificación final · ${movements.length} movimientos`);
  checkConsistency();
}
function skip(){stopPlayback();$('replay').disabled=false;currentScores=blankScores();for(const m of movements)currentScores[m.team]+=m.delta;render(currentScores);setEvent('🏆 Clasificación actual');setStatus(`Resultado final · ${movements.length} movimientos`);checkConsistency()}
function checkConsistency(){
  if(!lastPublishedScores)return;
  const mismatches=TEAMS.filter(t=>lastPublishedScores[t.name]!==undefined&&lastPublishedScores[t.name]!==currentScores[t.name]);
  if(mismatches.length)setStatus('Aviso: el historial y la clasificación publicada no coinciden todavía. Comprueba las hojas o espera a que Google actualice el CSV.');
}
async function fetchCSV(url){const u=new URL(url);u.searchParams.set('_',String(Date.now()));const response=await fetch(u,{cache:'no-store'});if(!response.ok)throw Error(`HTTP ${response.status}`);return parseCSV(await response.text())}
function parseHistory(rows){
  if(!rows.length)throw Error('El historial está vacío');
  const headers=rows[0].map(s=>s.trim().toLowerCase());
  const index=name=>headers.indexOf(name);
  const id=index('id'), team=index('equipo'), points=index('puntos'), reason=index('motivo');
  const dateCol=['fecha','día','dia'].map(index).find(i=>i>=0)??-1;hasDates=dateCol>=0;
  if(id<0||team<0||points<0)throw Error('Historial Web necesita columnas ID, Equipo y Puntos');
  const output=rows.slice(1).filter(r=>r.some(c=>c.trim())).map((r,i)=>({id:numberOf(r[id]),team:normalizeName(r[team]),delta:numberOf(r[points]),reason:reason>=0?String(r[reason]??'').trim():'' ,day:dateCol>=0?String(r[dateCol]??'').trim():'',line:i+2}));
  for(const m of output)if(!Number.isFinite(m.id)||!m.team||!Number.isFinite(m.delta))throw Error(`Movimiento inválido en la fila ${m.line} de Historial Web`);
  output.sort((a,b)=>a.id-b.id);
  if(new Set(output.map(m=>m.id)).size!==output.length)throw Error('Hay ID duplicados en Historial Web');
  return output;
}
function parsePublished(rows){
  const headers=(rows[0]||[]).map(s=>s.trim().toLowerCase());const team=headers.indexOf('equipo'),points=headers.indexOf('puntos');
  if(team<0||points<0)return null;
  const scores={};for(const row of rows.slice(1)){const name=normalizeName(row[team]);const value=numberOf(row[points]);if(name&&Number.isFinite(value))scores[name]=value}return scores;
}
async function load(){
  stopPlayback();$('replay').disabled=true;setStatus('Cargando datos de Google Sheets…');
  const configured=HISTORIAL_URL.startsWith('https://');
  if(!configured){
    movements=[{id:1,team:'Mapache',delta:3,reason:'Victoria',day:'10/11/2026'},{id:2,team:'Cobra',delta:1,reason:'Prueba',day:'10/11/2026'},{id:3,team:'Halcones',delta:-2,reason:'Penalización',day:'11/11/2026'},{id:4,team:'Hurones',delta:4,reason:'Victoria',day:'11/11/2026'},{id:5,team:'Cobra',delta:7,reason:'Victoria',day:'12/11/2026'}];hasDates=true;renderDiary();
    lastPublishedScores=null;setStatus('Modo demostración · pega tus enlaces CSV en script.js');
    await play();return;
  }
  try{
    const history=await fetchCSV(HISTORIAL_URL);
    movements=parseHistory(history);
    renderDiary();
    lastPublishedScores=null;
    if(CSV_URL.startsWith('https://')){
      try{lastPublishedScores=parsePublished(await fetchCSV(CSV_URL))}catch(error){console.warn('No se pudo contrastar la clasificación:',error)}
    }
    await play();
  }catch(error){$('replay').disabled=false;if(!movements.length)$('diary-pages').innerHTML='<p class="diary-empty">No se pudo leer el diario. Pulsa «Actualizar datos» para intentarlo otra vez.</p>';setStatus('No se pudo cargar el historial: '+error.message);setEvent('Revisa el enlace CSV y los encabezados de Historial Web');console.error(error)}
}
/*Diario del peregrino*/
function teamMark(name){
  const team=TEAMS.find(t=>t.name===name);
  const span=document.createElement('span');span.className='mark';
  const img=document.createElement('img');img.alt='';img.src=team.logo;
  img.onerror=()=>{img.remove();span.textContent=team.emoji};
  span.append(img);return span;
}
function signed(n){return (n>0?'+':n<0?'−':'')+Math.abs(n)}
function parseDay(raw){
  const s=String(raw??'').trim();
  if(!s)return {key:'sin-fecha',label:'Sin fecha',time:null};
  let m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/),d=null;
  if(m){let y=+m[3];if(y<100)y+=2000;d=new Date(y,+m[2]-1,+m[1])}
  else if((m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)))d=new Date(+m[1],+m[2]-1,+m[3]);
  else if(/^\d{4,6}([.,]\d+)?$/.test(s)){
    //Número de serie de Sheets: días desde el 30/12/1899 (46333 = 7/11/2026)
    const u=new Date(Date.UTC(1899,11,30)+Math.floor(Number(s.replace(',','.')))*86400000);
    d=new Date(u.getUTCFullYear(),u.getUTCMonth(),u.getUTCDate());
  }
  if(d&&!isNaN(d)){
    const opts={weekday:'long',day:'numeric',month:'long'};if(d.getFullYear()!==new Date().getFullYear())opts.year='numeric';
    const label=d.toLocaleDateString('es-ES',opts);
    return {key:`${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`,label:label[0].toUpperCase()+label.slice(1),time:d.getTime()};
  }
  return {key:'txt:'+s.toLocaleLowerCase('es'),label:s,time:null};
}
function createDiaryFilter(){
  const box=$('diary-filter');box.replaceChildren();
  for(const name of ['Todos',...TEAMS.map(t=>t.name)]){
    const b=document.createElement('button');b.type='button';b.dataset.team=name;
    if(name!=='Todos')b.append(teamMark(name));
    b.append(document.createTextNode(name));
    b.addEventListener('click',()=>{diaryFilter=name;renderDiary();$('diary-pages').scrollTop=0});
    box.append(b);
  }
  $('diary-day').addEventListener('change',e=>{diaryDay=e.target.value;renderDiary();$('diary-pages').scrollTop=0});
}
function byRecent(a,b){return a.time!==null&&b.time!==null?b.time-a.time:b.firstId-a.firstId}
function renderDiary(){
  for(const b of $('diary-filter').children)b.setAttribute('aria-pressed',String(b.dataset.team===diaryFilter));
  const pages=$('diary-pages');pages.replaceChildren();
  //Selector de día: todos los días con anotaciones, el más reciente primero
  const allDays=new Map();
  for(const m of movements){const d=parseDay(m.day);if(!allDays.has(d.key))allDays.set(d.key,{...d,firstId:m.id})}
  const dayList=[...allDays.values()].sort(byRecent);
  if(!allDays.has(diaryDay))diaryDay='todos';
  const sel=$('diary-day');sel.replaceChildren(new Option('Todos los días','todos'));
  for(const d of dayList)sel.append(new Option(d.label,d.key));
  sel.value=diaryDay;$('diary-day-wrap').hidden=dayList.length<2;
  const byTeam=diaryFilter==='Todos'?movements:movements.filter(m=>m.team===diaryFilter);
  const list=diaryDay==='todos'?byTeam:byTeam.filter(m=>parseDay(m.day).key===diaryDay);
  const summary=$('diary-summary');
  const dayText=diaryDay==='todos'?'':` el ${allDays.get(diaryDay).label.toLocaleLowerCase('es')}`;
  if(diaryFilter==='Todos')summary.textContent=`${list.length} ${list.length===1?'anotación':'anotaciones'}${dayText||' en el diario'}`;
  else{const total=list.reduce((a,m)=>a+m.delta,0);summary.textContent=`${diaryFilter} ${diaryDay==='todos'?'lleva':'sumó'} ${total} ${Math.abs(total)===1?'punto':'puntos'}${dayText||' en total'}`}
  if(!hasDates&&movements.length){
    const note=document.createElement('p');note.className='diary-note';
    note.textContent='Añade una columna «Fecha» en Historial Web para separar las anotaciones por días.';
    pages.append(note);
  }
  if(!list.length){
    const p=document.createElement('p');p.className='diary-empty';
    p.textContent=diaryDay!=='todos'?(diaryFilter==='Todos'?'Ese día no hay anotaciones.':`${diaryFilter} no tiene anotaciones ese día.`):diaryFilter==='Todos'?'Todavía no hay nada escrito en el diario.':`${diaryFilter} aún no tiene anotaciones.`;
    pages.append(p);return;
  }
  //Agrupar por día manteniendo el orden de los ID
  const groups=new Map();
  for(const m of list){
    const day=parseDay(m.day);
    if(!groups.has(day.key))groups.set(day.key,{...day,firstId:m.id,items:[]});
    groups.get(day.key).items.push(m);
  }
  //Los días más recientes primero
  const ordered=[...groups.values()].sort(byRecent);
  for(const g of ordered){
    const sec=document.createElement('section');sec.className='day';
    const h=document.createElement('h3');h.className='day-title';h.textContent=g.label;sec.append(h);
    const ul=document.createElement('ul');ul.className='entries';
    for(const m of g.items){
      const li=document.createElement('li');li.className='entry';
      const text=document.createElement('div');text.className='entry-text';
      const strong=document.createElement('strong');strong.textContent=m.team;text.append(strong);
      if(m.reason){const r=document.createElement('span');r.className='entry-reason';r.textContent=m.reason;text.append(r)}
      const pts=document.createElement('span');pts.className='entry-pts '+(m.delta<0?'neg':'pos');pts.textContent=signed(m.delta);
      li.append(teamMark(m.team),text,pts);ul.append(li);
    }
    sec.append(ul);
    //Total del día por equipo
    const totals=TEAMS.map(t=>[t.name,g.items.filter(m=>m.team===t.name).reduce((a,m)=>a+m.delta,0),g.items.some(m=>m.team===t.name)]).filter(t=>t[2]);
    const foot=document.createElement('div');foot.className='day-total';
    const lbl=document.createElement('span');lbl.className='day-total-label';lbl.textContent='Total del día';foot.append(lbl);
    for(const [name,total] of totals){
      const chip=document.createElement('span');chip.className='chip '+(total<0?'neg':'pos');chip.title=name;
      chip.append(teamMark(name),document.createTextNode(signed(total)));foot.append(chip);
    }
    sec.append(foot);pages.append(sec);
  }
}
$('replay').addEventListener('click',play);
$('skip').addEventListener('click',skip);
$('refresh').addEventListener('click',load);
createTowers();createDiaryFilter();render(blankScores());load();

//Evitar la recarga durante la animacion.
setInterval(()=>{if(!playing)load()},5*60*1000);