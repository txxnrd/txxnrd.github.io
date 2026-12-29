'use strict';
const $ = id => document.getElementById(id);
const state = {session:null, timer:null, loading:false, displayed:-1, nextFrame:0, recovery:null, draftTimer:null, draftJob:Promise.resolve(), busy:false, generation:0, live:false, frameURL:null};
const localKey = p => `whenarena-human-draft-v1:${state.session.participant_id}:${p}`;
function error(message='') { $('error').hidden=!message; $('error').textContent=message; }
async function api(path, data) {
 return StudyTransport.request(path,data);
}
function stop() {clearTimeout(state.timer);state.timer=null;}
function log(kind) {const t=state.session?.trial; if(t?.started_at) api('interruption',{position:t.position,kind}).catch(()=>{});}
function clock(t) {return `${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')} · ${t}초`;}
function guarded(fn) {return async e=>{e?.preventDefault();try {await fn(e);}catch(e){error(e.message);}};}
function disableButtons(value) {for(const b of document.querySelectorAll('button')) b.disabled=value;}
function showSession(data, {resumed=false}={}) {
 stop();state.generation++;state.loading=false;state.session=data;state.displayed=-1;state.live=false;
 $('welcome').hidden=true;$('identity').textContent=data.label;$('logout').hidden=false;
 $('study').hidden=!data.trial;$('done').hidden=!!data.trial;
 $('progressLabel').textContent=`${data.completed} / ${data.total}문항 완료`;$('progress').value=data.completed;
 if(!data.trial)return;
 const t=data.trial;state.nextFrame=Math.max(0,t.frame);$('query').textContent=t.query;
 $('frame').hidden=true;$('framePlaceholder').hidden=!!t.started_at;$('frameClock').hidden=true;$('loading').hidden=true;$('mediaError').hidden=true;
 $('trigger').hidden=t.trigger_frame!==null;$('trigger').disabled=true;
 $('answerForm').hidden=t.trigger_frame===null;$('noResponsePanel').hidden=true;$('answer').value=t.draft;
 $('abstained').checked=false;$('answer').disabled=false;$('submit').disabled=false;$('saveStatus').textContent=t.draft?'저장된 초안':'';
 $('responseTitle').textContent=t.trigger_frame!==null?`${t.trigger_frame}초에 응답 시점 고정`:'조건이 충족되면 응답';
 $('responseHint').textContent=t.trigger_frame!==null?'이 시점까지 본 정보만 사용해 답하세요. 이후 프레임은 표시되지 않습니다.':'요청의 답을 알고 있어도 trigger 조건이 보일 때까지 기다리세요.';
 $('captureNote').hidden=t.trigger_frame!==null;$('streamState').textContent=t.started_at?'진행 상태 복구 중…':'시작 전';
 const draft=localStorage.getItem(localKey(t.position));
 if(draft!==null&&t.trigger_frame!==null&&draft!==t.draft){$('answer').value=draft;$('saveStatus').textContent='브라우저에 보관된 미저장 초안 복구됨';scheduleDraft();}
 if(t.started_at){if(resumed)log('reload');loadFrame(Math.max(0,t.frame));}
}
async function loadFrame(frame) {
 if(state.loading||!state.session?.trial)return;
 const t=state.session.trial, position=t.position, generation=state.generation;
 if(t.trigger_frame!==null&&frame!==t.trigger_frame)return;
 state.loading=true;state.nextFrame=frame;state.live=false;$('trigger').disabled=true;$('loading').hidden=false;$('mediaError').hidden=true;
 const img=new Image();
 try{
  const response=await StudyTransport.request(`frame?position=${position}&t=${frame}`,undefined,{raw:true});
  const frameURL=URL.createObjectURL(await response.blob());
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>{URL.revokeObjectURL(frameURL);reject(Error('프레임 연결에 실패했습니다. 재시도해 주세요.'));};img.src=frameURL;});
  if(generation!==state.generation){URL.revokeObjectURL(frameURL);return;}
  // Paint the image, then acknowledge the actual displayed frame before accepting a trigger.
  const previousURL=state.frameURL;state.frameURL=frameURL;
  $('frame').src=frameURL;if(previousURL)URL.revokeObjectURL(previousURL);$('frame').hidden=false;$('frameClock').hidden=false;$('frameClock').textContent=clock(frame);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const data=await api('seen',{position,frame});
  if(generation!==state.generation)return;
  state.session=data;state.displayed=frame;state.loading=false;state.live=true;$('loading').hidden=true;
  if(data.trial?.trigger_frame!==null){$('streamState').textContent='응답 시점 고정 · 재생 종료';return;}
  $('trigger').disabled=false;$('streamState').textContent=frame===179?'마지막 프레임':'순서대로 관찰 중';
  $('noResponsePanel').hidden=frame!==179;
  if(document.hidden){state.live=false;$('trigger').disabled=true;$('streamState').textContent='브라우저가 가려져 재생 중단';}
  else if(frame<179)state.timer=setTimeout(()=>loadFrame(frame+1),1000);
 }catch(e){
  if(generation!==state.generation)return;
  stop();state.loading=false;state.live=false;$('loading').hidden=true;$('trigger').disabled=true;$('mediaError').hidden=false;$('streamState').textContent='연결 대기 · 시점 유지';log('media_error');
 }
}
async function start() {
 if(state.busy)return;state.busy=true;$('start').disabled=true;error();
 try{const data=await api('start',{position:state.session.trial.position});showSession(data);}finally{state.busy=false;$('start').disabled=false;}
}
async function trigger() {
 if(state.busy||state.loading||!state.live||state.session?.trial?.trigger_frame!==null||state.displayed<0)return;
 stop();state.busy=true;$('trigger').disabled=true;error();
 try{
  const data=await api('trigger',{position:state.session.trial.position,frame:state.displayed});
  state.session=data;state.live=false;$('trigger').hidden=true;$('answerForm').hidden=false;$('noResponsePanel').hidden=true;
  $('captureNote').hidden=true;$('responseTitle').textContent=`${data.trial.trigger_frame}초에 응답 시점 고정`;
  $('responseHint').textContent='이 시점까지 본 정보만 사용해 답하세요. 이후 프레임은 표시되지 않습니다.';
  $('streamState').textContent='응답 시점 고정 · 재생 종료';$('answer').focus();
 }catch(e){error(e.message);const data=await api('session');showSession(data,{resumed:true});}finally{state.busy=false;}
}
function draftValue(){return $('abstained').checked?'':$('answer').value;}
function scheduleDraft() {
 const t=state.session.trial;if(t?.trigger_frame===null)return;
 localStorage.setItem(localKey(t.position),draftValue());$('saveStatus').textContent='초안 저장 대기 중…';clearTimeout(state.draftTimer);
 state.draftTimer=setTimeout(()=>saveDraft().catch(()=>{}),500);
}
function saveDraft() {
 clearTimeout(state.draftTimer);
 const t=state.session.trial;if(!t||t.trigger_frame===null)return Promise.resolve();
 const position=t.position, answer=draftValue();
 const job=state.draftJob.catch(()=>{}).then(async()=>{
  await api('draft',{position,answer});
  if(state.session?.trial?.position===position){$('saveStatus').textContent=answer===draftValue()?'초안 저장됨':'추가 변경 저장 대기 중…';if(answer===draftValue())localStorage.removeItem(localKey(position));}
 });
 state.draftJob=job.catch(e=>{$('saveStatus').textContent='서버 저장 실패 · 브라우저 초안 보관됨';throw e;});
 return state.draftJob;
}
async function submit(noResponse=false) {
 if(state.busy)return;
 const t=state.session.trial;if(!noResponse&&!$('abstained').checked&&!$('answer').value.trim())throw Error('답변을 입력하거나 ‘답을 모르겠음’을 선택하세요.');
 state.busy=true;stop();$('submit').disabled=true;$('noResponse').disabled=true;$('trigger').disabled=true;error();
 try{
  if(!noResponse)await saveDraft();
  const data=await api('submit',{position:t.position,answer:draftValue(),abstained:$('abstained').checked,no_response:noResponse});
  localStorage.removeItem(localKey(t.position));showSession(data);window.scrollTo({top:0,behavior:'smooth'});
 }finally{state.busy=false;$('submit').disabled=false;$('noResponse').disabled=false;}
}
$('joinForm').onsubmit=guarded(async()=>{error();const data=await api('join',{label:$('label').value.trim(),consent:$('consent').checked});state.recovery=data.recovery_code;$('recoveryPanel').hidden=false;$('instructions').hidden=true;showSession(data);});
$('resumeForm').onsubmit=guarded(async()=>{error();const data=await api('resume',{recovery_code:$('recovery').value.trim()});$('recovery').value='';$('instructions').hidden=true;showSession(data,{resumed:true});});
$('downloadRecovery').onclick=()=>{const content=`WhenArena human study\nParticipant: ${state.session.label}\nRecovery code: ${state.recovery}\n이 코드를 가진 사람은 참여 기록에 접근할 수 있습니다. 다른 참가자와 공유하지 마세요.\n`;const url=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`whenarena-${state.session.label}-recovery.txt`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('dismissRecovery').onclick=()=>{$('recoveryPanel').hidden=true;};
$('instructionsToggle').onclick=()=>{$('instructions').hidden=!$('instructions').hidden;};
$('reconnect').onclick=()=>location.reload();
$('start').onclick=guarded(start);$('trigger').onclick=guarded(trigger);$('retry').onclick=()=>{log('retry');loadFrame(state.nextFrame);};
$('answer').oninput=scheduleDraft;$('abstained').onchange=()=>{$('answer').disabled=$('abstained').checked;scheduleDraft();};
$('answerForm').onsubmit=guarded(()=>submit(false));$('noResponse').onclick=guarded(()=>submit(true));
$('logout').onclick=guarded(async()=>{stop();if(state.session?.trial?.trigger_frame!==null&&state.session?.trial)await saveDraft();await api('logout',{});location.reload();});
document.addEventListener('keydown',e=>{if(e.code==='Space'&&!/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName)&&!e.repeat){e.preventDefault();trigger().catch(e=>error(e.message));}});
document.addEventListener('visibilitychange',()=>{if(state.session?.trial?.started_at){log(document.hidden?'hidden':'visible');if(document.hidden){stop();state.live=false;$('trigger').disabled=true;$('streamState').textContent='브라우저가 가려져 재생 중단';}else if(!state.loading&&state.session.trial.trigger_frame===null){loadFrame(Math.max(0,state.displayed));}}});
window.addEventListener('beforeunload',e=>{const t=state.session?.trial;if(t?.trigger_frame!==null&&t&&localStorage.getItem(localKey(t.position))!==null){e.preventDefault();e.returnValue='';}});
(async()=>{try{
 const data=await api('instructions');for(const text of data.instructions){const li=document.createElement('li');li.textContent=text;$('instructionList').appendChild(li);}
 try{showSession(await api('session'),{resumed:true});}catch(e){if(e.status!==401)throw e;StudyTransport.clear();$('welcome').hidden=false;$('instructions').hidden=false;}
}catch(e){error(e.message);$('welcome').hidden=false;$('reconnect').hidden=false;$('joinForm').querySelector('button').disabled=true;$('resumeForm').querySelector('button').disabled=true;}})();
