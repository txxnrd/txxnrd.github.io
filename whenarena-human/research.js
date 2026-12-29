'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const state={key:sessionStorage.getItem('whenarena-research-key')||'',data:null,rows:[],index:0,busy:false};
function error(text=''){$('error').hidden=!text;$('error').textContent=text;}
function guarded(fn){return async e=>{e?.preventDefault();try{error();await fn();}catch(e){error(e.message);}};}
async function request(path,data){return StudyTransport.request('research/'+path,data,{researchKey:state.key,raw:true});}
const pct=x=>x===null?'—':(100*x).toFixed(1)+'%';
const avg=x=>x===null?'—':x.toFixed(2);
function selectRows(anchor){
 const filter=$('filter').value;
 state.rows=state.data.results.filter(r=>r.submitted_at&&r.status==='answered'&&(filter==='all'||filter==='pending'&&r.answer_score===null||filter==='graded'&&r.answer_score!==null));
 // Fixed candidate-blind order avoids collecting all answers from a single participant together.
 state.rows.sort((a,b)=>blind(a).localeCompare(blind(b)));
 const idx=anchor?state.rows.findIndex(r=>r.participant_id===anchor.participant_id&&r.position===anchor.position):-1;
 state.index=idx>=0?idx:Math.min(state.index,Math.max(0,state.rows.length-1));renderGrade();
}
function blind(r){let h=2166136261;for(const ch of r.record_id+r.participant_id)h=Math.imul(h^ch.charCodeAt(0),16777619);return (h>>>0).toString(16).padStart(8,'0');}
function renderGrade(){
 const row=state.rows[state.index];$('gradePane').hidden=!row;$('empty').hidden=!!row;
 $('queueCount').textContent=`${state.rows.length}개`;$('position').textContent=row?`${state.index+1} / ${state.rows.length}`:'0 / 0';$('prev').disabled=state.index===0;$('next').disabled=state.index>=state.rows.length-1;
 $('gradeStatus').textContent='';if(!row)return;
 $('query').textContent=row.query;$('reference').textContent=row.reference;$('answer').textContent=row.answer;
 $('blindId').textContent=`독립 답변 코드 ${blind(row)} · 참가자명·trigger timing 비공개`;
 $('score').value=row.answer_score??'';$('reason').value=row.grading_reason||'';$('annotationIssue').checked=row.annotation_issue;
}
async function load(anchor){
 state.data=await(await request('data')).json();sessionStorage.setItem('whenarena-research-key',state.key);
 $('keyForm').hidden=true;$('console').hidden=false;$('updated').textContent='갱신 '+new Date().toLocaleTimeString('ko-KR');
 const summary=state.data.summary,total=summary.reduce((a,p)=>a+p.completed,0),pending=summary.reduce((a,p)=>a+p.answer_pending,0);
 $('metrics').innerHTML=[[summary.length,'참가자'],[total,'제출 문항'],[pending,'답변 채점 대기'],[summary.filter(p=>p.study_complete).length,'100문항 완료 참가자']].map(([v,k])=>`<div class="panel metric"><strong>${v}</strong><p>${k}</p></div>`).join('');
 $('participants').innerHTML=summary.map(p=>`<tr><td>${esc(p.label)}</td><td>${esc(p.id.slice(0,8))}</td><td>${p.completed} / 100</td><td>${pct(p.timing_accuracy_submitted)}</td><td>${pct(p.timing_accuracy_all100)}</td><td>${p.answer_scored} / ${p.completed}</td><td>${avg(p.answer_mean_scored)}</td><td>${avg(p.answer_mean_all100)}</td><td>${p.interrupted_trials}</td></tr>`).join('')||'<tr><td colspan="9">아직 참가자가 없습니다.</td></tr>';
 $('gradingNotes').textContent=state.data.answer_grading;
 $('rubric').innerHTML=state.data.rubric.map(([score,text])=>`<tr><th>${esc(score)}</th><td>${esc(text)}</td></tr>`).join('');
 selectRows(anchor);
}
for(let n=10;n>=1;n--){const o=document.createElement('option');o.value=n;o.textContent=n+'점';$('score').appendChild(o);}
$('keyForm').onsubmit=guarded(async()=>{state.key=$('key').value.trim();await load();$('key').value='';});
$('refresh').onclick=guarded(()=>load(state.rows[state.index]));
$('filter').onchange=()=>{state.index=0;selectRows();};$('prev').onclick=()=>{if(state.index>0){state.index--;renderGrade();}};$('next').onclick=()=>{if(state.index<state.rows.length-1){state.index++;renderGrade();}};
$('gradeForm').onsubmit=guarded(async()=>{
 if(state.busy)return;const row=state.rows[state.index];if(!row)return;
 state.busy=true;$('saveGrade').disabled=true;
 try{
  await request('grade',{participant_id:row.participant_id,position:row.position,score:Number($('score').value),reason:$('reason').value,annotation_issue:$('annotationIssue').checked});
  const next=state.rows[state.index+1];await load($('filter').value==='pending'?next:row);$('gradeStatus').textContent='채점 저장됨';
 }finally{state.busy=false;$('saveGrade').disabled=false;}
});
for(const [id,type]of [['exportJson','json'],['exportCsv','csv']])$(id).onclick=guarded(async()=>{const res=await request('export.'+type);const blob=await res.blob();const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='human-performance100.'+type;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);});
$('logout').onclick=()=>{sessionStorage.removeItem('whenarena-research-key');state.key='';location.reload();};
const fragment=new URLSearchParams(location.hash.slice(1));if(fragment.has('key')){state.key=fragment.get('key');history.replaceState(null,'',location.pathname);}
if(state.key)guarded(()=>load())();
