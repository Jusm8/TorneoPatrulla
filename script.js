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
async function play(){
  stopPlayback();const token=cancelToken;playing=true;
  $('replay').disabled=true;
  currentScores=blankScores();render(currentScores);
  setStatus(`Presentación: 0 de ${movements.length} movimientos`);
  setEvent('Todos los equipos comienzan con 0 puntos');
  await sleep(1100);
  for(let i=0;i<movements.length;i++){
    if(token!==cancelToken)return;
    const m=movements[i];const previousRank=rankTeams(currentScores).findIndex(t=>t.name===m.team)+1;
    currentScores[m.team]+=m.delta;
    const newRank=rankTeams(currentScores).findIndex(t=>t.name===m.team)+1;
    render(currentScores,m.team,m.delta);
    const sign=m.delta>0?'+':'';
    const change=newRank<previousRank?` · ¡sube al ${newRank}º puesto!`:newRank>previousRank?` · baja al ${newRank}º puesto`:'';
    setEvent(`${m.team}: ${sign}${m.delta} puntos${m.reason?' · '+m.reason:''}${change}`);
    setStatus(`Presentación: ${i+1} de ${movements.length} movimientos`);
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
  if(id<0||team<0||points<0)throw Error('Historial Web necesita columnas ID, Equipo y Puntos');
  const output=rows.slice(1).filter(r=>r.some(c=>c.trim())).map((r,i)=>({id:numberOf(r[id]),team:normalizeName(r[team]),delta:numberOf(r[points]),reason:reason>=0?String(r[reason]??'').trim():'' ,line:i+2}));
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
    movements=[{id:1,team:'Mapache',delta:3,reason:'Victoria'},{id:2,team:'Cobra',delta:1,reason:'Prueba'},{id:3,team:'Halcones',delta:-2,reason:'Penalización'},{id:4,team:'Hurones',delta:4,reason:'Victoria'},{id:5,team:'Cobra',delta:7,reason:'Victoria'}];
    lastPublishedScores=null;setStatus('Modo demostración · pega tus enlaces CSV en script.js');
    await play();return;
  }
  try{
    const history=await fetchCSV(HISTORIAL_URL);
    movements=parseHistory(history);
    lastPublishedScores=null;
    if(CSV_URL.startsWith('https://')){
      try{lastPublishedScores=parsePublished(await fetchCSV(CSV_URL))}catch(error){console.warn('No se pudo contrastar la clasificación:',error)}
    }
    await play();
  }catch(error){$('replay').disabled=false;setStatus('No se pudo cargar el historial: '+error.message);setEvent('Revisa el enlace CSV y los encabezados de Historial Web');console.error(error)}
}
$('replay').addEventListener('click',play);
$('skip').addEventListener('click',skip);
$('refresh').addEventListener('click',load);
createTowers();render(blankScores());load();

//Evitar la recarga durante la animacion.
setInterval(()=>{if(!playing)load()},5*60*1000);