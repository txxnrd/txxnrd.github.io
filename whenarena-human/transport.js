'use strict';
// GitHub Pages serves only this client; study state and annotations stay on the API.
(() => {
 const assetRoot=new URL('.',document.currentScript.src);
 let config={api_origin:''};
 const tokenKey='whenarena-human-session-v1';
 const ready=fetch(new URL('config.json',assetRoot),{cache:'no-store'}).then(async res=>{
  if(!res.ok)throw Error('평가 서버 설정을 불러오지 못했습니다.');config=await res.json();
  if(config.api_origin&&!/^https:\/\//.test(config.api_origin))throw Error('평가 서버는 HTTPS 주소여야 합니다.');
 });
 async function request(path,data,{raw=false,researchKey=null}={}){
  await ready;
  const headers={};const token=localStorage.getItem(tokenKey);
  if(researchKey)headers['X-Research-Key']=researchKey;
  else if(token)headers.Authorization='Bearer '+token;
  if(data!==undefined){headers['Content-Type']='application/json';headers['X-Human-Client']='v1';}
  let res;
  try{res=await fetch((config.api_origin||'')+'/api/'+path,{method:data===undefined?'GET':'POST',headers,
   credentials:config.api_origin?'omit':'same-origin',cache:'no-store',...(data===undefined?{}:{body:JSON.stringify(data)})});}
  catch{throw Error('평가 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');}
  if(!res.ok){let v;try{v=await res.json();}catch{v={};}const e=Error(v.error||`평가 서버 요청 실패 (${res.status})`);e.status=res.status;throw e;}
  if(raw)return res;
  const value=await res.json();
  if(value.session_token)localStorage.setItem(tokenKey,value.session_token);
  if(path==='logout')localStorage.removeItem(tokenKey);
  return value;
 }
 window.StudyTransport={request,clear:()=>localStorage.removeItem(tokenKey),assetRoot};
})();
