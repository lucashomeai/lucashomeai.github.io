'use strict';
/* FAMILY_ADAPTIVE_VISION_V1 */
/* Resize and compress images locally before the existing JSON upload. */
async function prepareVisionUpload(file) {
  if (!file.size || file.size > 25 * 1024 * 1024) throw new Error('Original image must be 25 MiB or smaller.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await new Promise((resolve,reject) => { img.onload=resolve; img.onerror=()=>reject(new Error('Cannot decode image.')); if(img.complete && img.naturalWidth)resolve(); });
    const w=img.naturalWidth,h=img.naturalHeight;
    if (!w || !h || w*h > 40000000) throw new Error('Image must be 40 megapixels or smaller.');
    const scale=Math.min(1,4096/Math.max(w,h));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(w*scale)); canvas.height=Math.max(1,Math.round(h*scale));
    const ctx=canvas.getContext('2d'); if(!ctx)throw new Error('Image processing unavailable.');
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    try {
      for(const quality of [0.92,0.85,0.75,0.65,0.5,0.35]) {
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
        if(blob && blob.size<=5*1024*1024) {
          const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Cannot read compressed image.'));reader.readAsDataURL(blob);});
          return {data,name:(file.name||'clipboard').replace(/\.[^.]+$/,'')+'.jpg'};
        }
      }
      throw new Error('Image cannot fit the 5 MiB upload limit. Try a smaller image.');
    } finally {canvas.width=canvas.height=1;}
  } finally {URL.revokeObjectURL(url);}
}

/* FAMILY_MARKDOWN_PATCH_V1 */
'use strict';
const $=id=>document.getElementById(id);
let account=null, pending=null, originalPrompt='', sessionVersion=0, token=null, chatId=null, mode='instant', busy=false;
const base=window.LUCASAI_API||'';
if(base && !/^https:\/\/[a-zA-Z0-9.-]+$/.test(base))throw new Error('Configure an HTTPS API origin.');
/* Persistent remote session v2 */
const sessionKey='lucasai.session.v1:'+base;
function validSessionToken(value){return typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);}
function sessionStorageOp(name, action, value){try{const s=window[name];if(action==='read')return s.getItem(sessionKey);if(value===null)s.removeItem(sessionKey);else s.setItem(sessionKey,value);return s.getItem(sessionKey)===value;}catch{return action==='read'?null:false;}}
function sessionDB(action,value){return new Promise(resolve=>{let finished=false,db;const done=v=>{if(finished)return;finished=true;clearTimeout(timer);if(db)db.close();resolve(v);};const timer=setTimeout(()=>done(null),1800);try{const req=window.indexedDB.open('lucasai-auth-v2',1);req.onupgradeneeded=()=>req.result.createObjectStore('sessions');req.onerror=()=>done(null);req.onblocked=()=>done(null);req.onsuccess=()=>{db=req.result;if(finished){db.close();return;}try{const tx=db.transaction('sessions',action==='read'?'readonly':'readwrite');const store=tx.objectStore('sessions');const r=action==='read'?store.get(sessionKey):value===null?store.delete(sessionKey):store.put(value,sessionKey);tx.oncomplete=()=>done(action==='read'?r.result:true);tx.onerror=tx.onabort=()=>done(null);}catch{done(null);}};}catch{done(null);}});}
async function readSessionToken(){if(!base)return null;for(const name of ['localStorage','sessionStorage']){const v=sessionStorageOp(name,'read');if(validSessionToken(v))return v;}const v=await sessionDB('read');return validSessionToken(v)?v:null;}
async function rememberSessionToken(value){token=validSessionToken(value)?value:null;if(!base)return true;const local=sessionStorageOp('localStorage','write',token);const tab=sessionStorageOp('sessionStorage','write',token);const db=await sessionDB('write',token);return local||db===true||tab;}
async function finishRemoteLogin(r){if(base&&!validSessionToken(r.token))throw new Error('Server did not return a valid remote session token. Check API origin configuration.');const saved=await rememberSessionToken(r.token);showAccount(r.user);if(!saved)$('status').textContent='Browser storage is blocked. Login works in this tab, but may not survive refresh.';}
function requestOpts(method,body){const opts={method,credentials:base?'omit':'same-origin',cache:'no-store',headers:{'X-LucasAI-Request':'family'}};if(token)opts.headers.Authorization='Bearer '+token;if(body!==undefined){opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(body);}return opts;}
async function api(path,method='GET',body){
  const res=await fetch(base+path,requestOpts(method,body)); const data=await res.json();
  if(!res.ok) throw new Error(typeof data.detail==='string'?data.detail:'Request failed.');
  return data;
}
function showAccount(user){
  endVoice();
  leaveImages();$('imagesNav').hidden=!user;if($('imageViewer').open)$('imageViewer').close();$('privateWeb').checked=false;if(user){try{$('privateWeb').checked=localStorage.getItem('lucasai.privateWeb.'+user.username.toLowerCase())==='on';}catch{}}
  account=user; sessionVersion++; pending=null; chatId=null; currentMessages=[];librarySelection=[];autoWeb=true;if(user){try{autoWeb=localStorage.getItem('lucasai.autoWeb.'+user.username.toLowerCase())!=='off';}catch{}}$('autoWeb').checked=autoWeb; if(!user)token=null; $('messages').replaceChildren(); $('chats').replaceChildren(); document.body.classList.add('empty');
  document.body.classList.toggle('guest',!user);
  $('profileName').textContent=user?user.username:'Login/Signup';
  $('avatar').hidden=!user; $('avatar').textContent=user?user.username[0].toUpperCase():'';
  $('profilePlan').hidden=!user;
  $('profilePanel').hidden=true;$('profileButton').setAttribute('aria-expanded','false');
  $('hostSpecs').replaceChildren();$('memoryList').replaceChildren();$('promptEditor').value='';originalPrompt='';
  $('welcomeText').textContent=user?'Ready when you need it':"Sorry, but you'll need to sign up or login to use LucasAI 3.6";
  $('welcomeLogin').hidden=!!user;
  $('new').disabled=!user;$('chatSearch').disabled=!user;
  $('composer').inert=!user;$('composer').setAttribute('aria-disabled',String(!user));
  $('status').textContent='';$('input').value='';$('input').placeholder='Message LucasAI 3.6';closeChatMenu();chatOpenVersion++;$('contextPopup').hidden=true;$('contextToggle').setAttribute('aria-expanded','false');
  clearFiles();$('attach').disabled=!user;$('libraryButton').disabled=!user;$('webMode').disabled=!user;$('webMode').setAttribute('aria-pressed','false');webEnabled=false;usage(null);setMode('instant');
  if(user)refreshChats();
  for(const id of ['authDialog','signupDialog','settingsDialog','memoryDialog','chatAction','libraryDialog','exportDialog','editDialog','revisionDialog','sourceDialog','previewDialog','pythonDialog']) if($(id).open)$(id).close();
  $('password').value=''; $('username').value='';$('authStatus').textContent='';$('signupStatus').textContent='';window.workspaceReset?.(user);
}
function openAuth(){if(!$('authDialog').open){$('authStatus').textContent='';$('authDialog').showModal();$('username').focus();}}
$('welcomeLogin').onclick=openAuth;
$('profileButton').onclick=async()=>{
  if(!account){openAuth();return;}
  if(!$('profilePanel').hidden){$('profilePanel').hidden=true;$('profileButton').setAttribute('aria-expanded','false');return;}
  const version=sessionVersion;
  try{const specs=await api('/api/host');if(version!==sessionVersion)return;
    $('hostSpecs').replaceChildren();for(const [label,value] of [['Graphics',specs.gpu],['Processor',specs.cpu]]){const row=document.createElement('div');row.className='spec-row';const inner=document.createElement('div');const small=document.createElement('small');small.textContent=label;const strong=document.createElement('strong');strong.textContent=value;inner.append(small,strong);row.innerHTML=label==='Graphics'?GPU:CPU;row.append(inner);$('hostSpecs').append(row);}
    $('profilePanel').hidden=false;$('profileButton').setAttribute('aria-expanded','true');
  }catch(e){$('status').textContent=e.message;}
};
document.addEventListener('click',e=>{if(!$('profileWrap').contains(e.target)){$('profilePanel').hidden=true;$('profileButton').setAttribute('aria-expanded','false');}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){$('profilePanel').hidden=true;$('profileButton').setAttribute('aria-expanded','false');}});
$('sidebarToggle').onclick=()=>document.body.classList.toggle('collapsed');
$('authBack').onclick=()=>{$('authDialog').close();};
$('authDialog').addEventListener('close',()=>{if(!$('signupDialog').open){$('password').value='';pending=null;}});
$('authForm').onsubmit=async e=>{e.preventDefault();$('authStatus').textContent='';$('authSubmit').disabled=true;
  const credentials={username:$('username').value.trim(),password:$('password').value};
  try{const r=await api('/api/auth/login','POST',credentials);
    if(r.status==='unknown'){pending=credentials;$('signupStatus').textContent='';$('signupDialog').showModal();}
    else {await finishRemoteLogin(r); }
  }catch(err){$('authStatus').textContent=err.message;$('password').value='';}finally{$('authSubmit').disabled=false;}
};
function declineSignup(){pending=null;$('signupDialog').close();$('password').value='';$('authStatus').textContent='Username or Password Incorrect';$('password').focus();}
$('signupNo').onclick=declineSignup;
$('signupDialog').addEventListener('cancel',e=>{e.preventDefault();declineSignup();});
$('signupYes').onclick=async()=>{if(!pending)return;$('signupYes').disabled=true;$('signupNo').disabled=true;
  try{const r=await api('/api/auth/signup','POST',pending);await finishRemoteLogin(r);}
  catch(e){$('signupStatus').textContent=e.message;}
  finally{$('signupYes').disabled=false;$('signupNo').disabled=false;}
};
$('logoutButton').onclick=async()=>{if(busy){$('status').textContent='Stop the current response before logging out.';return;}try{await api('/api/auth/logout','POST');await rememberSessionToken(null);showAccount(null);}catch(e){$('status').textContent=e.message;}};
async function openSettings(){
  if(!account)return; $('profilePanel').hidden=true;$('profileButton').setAttribute('aria-expanded','false');
  $('promptStatus').textContent='Loading…';$('promptEditor').disabled=true;$('savePrompt').disabled=true;$('discardPrompt').disabled=true;
  if(!$('settingsDialog').open)$('settingsDialog').showModal();const version=sessionVersion;
  try{const r=await api('/api/settings/system-prompt');if(version!==sessionVersion)return;originalPrompt=r.prompt;$('promptEditor').value=r.prompt;$('promptEditor').disabled=false;$('promptStatus').textContent='';}
  catch(e){$('promptStatus').textContent=e.message;}
}
$('settingsButton').onclick=openSettings;
$('settingsBack').onclick=()=>$('settingsDialog').close();
$('promptEditor').oninput=()=>{const changed=$('promptEditor').value!==originalPrompt;$('savePrompt').disabled=!changed;$('discardPrompt').disabled=!changed;};
$('discardPrompt').onclick=()=>{$('promptEditor').value=originalPrompt;$('promptEditor').oninput();};
$('savePrompt').onclick=async()=>{const prompt=$('promptEditor').value;const version=sessionVersion;$('savePrompt').disabled=true;try{await api('/api/settings/system-prompt','PUT',{prompt});if(version!==sessionVersion)return;originalPrompt=prompt;$('promptStatus').textContent='Saved.';}catch(e){$('promptStatus').textContent=e.message;}finally{$('promptEditor').oninput();}};
function memoryRow(m){const row=document.createElement('div');row.className='memory-row';if(m.readonly){const label=document.createElement('strong');label.textContent=m.category;const note=document.createElement('p');note.textContent=m.content;const hint=document.createElement('small');hint.textContent='Shared from project settings';row.append(label,note,hint);return row;}const category=document.createElement('input');category.value=m.category||'personal';category.setAttribute('aria-label','Memory category');category.maxLength=100;const content=document.createElement('textarea');content.value=m.content||'';content.maxLength=4000;content.setAttribute('aria-label','Memory content');const save=document.createElement('button');save.textContent='Save';const remove=document.createElement('button');remove.textContent=m.id?'Delete':'Cancel';remove.className='danger';save.onclick=async()=>{try{await api(m.id?`/api/memories/${m.id}`:'/api/memories',m.id?'PUT':'POST',{category:category.value,content:content.value});await loadMemories();}catch(e){$('memoryStatus').textContent=e.message;}};remove.onclick=async()=>{if(!m.id){row.remove();return;}try{await api(`/api/memories/${m.id}`,'DELETE');await loadMemories();}catch(e){$('memoryStatus').textContent=e.message;}};row.append(category,content,save,remove);return row;}
async function loadMemories(){const version=sessionVersion;$('memoryStatus').textContent='Loading…';try{const rows=await api('/api/memories');if(version!==sessionVersion)return;$('memoryList').replaceChildren(...rows.map(memoryRow));$('memoryStatus').textContent=rows.length?'':'No saved memories.';}catch(e){$('memoryStatus').textContent=e.message;}}
$('memoryButton').onclick=()=>{$('settingsDialog').close();$('memoryDialog').showModal();loadMemories();};
$('memoryBack').onclick=()=>{$('memoryDialog').close();openSettings();};
$('addMemory').onclick=()=>{$('memoryList').prepend(memoryRow({category:'personal',content:''}));};

if(innerWidth<650)document.body.classList.add('collapsed');
const COPY='<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
function usage(n,max=32768){$('contextMax').textContent=max.toLocaleString();$('contextUsed').textContent=n==null?'—':n.toLocaleString();$('contextRemaining').textContent=n==null?'—':Math.max(0,max-n).toLocaleString();const percent=n==null?0:Math.min(100,n/max*100);$('contextPercent').textContent=n==null?'—':percent.toFixed(1)+'%';$('contextArc').setAttribute('stroke-dasharray',`${percent} 100`);$('contextFill').style.width=percent+'%';$('contextDetail').textContent=n==null?'Usage appears after a completed reply.':'Last reported model usage.';}
const GPU='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="13" rx="2"/><circle cx="10" cy="11.5" r="4"/><path d="M10 9v2.5l2 1.5M16 9h2m-2 4h2M6 18v2m4-2v2m4-2v2m4-2v2M2 8H1"/></svg>';
const CPU='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/></svg>';
const SEND='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4M5 11l7-7 7 7"/></svg>';
const STOP='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/></svg>';
const CHECK='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>';
const MORE='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
const PIN='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 3 8 0-1 6 4 4v2H5v-2l4-4-1-6ZM12 15v7"/></svg>';
const PEN='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15l-1 5Z"/></svg>';
const TRASH='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6"/></svg>';
const GLOBE='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18Z"/></svg>';
const EXTERNAL='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6m0-6-9 9M10 4H4v16h16v-6"/></svg>';
let webEnabled=false, autoWeb=true, generation=null, chatOpenVersion=0, chatListVersion=0, chatMenu=null, actionRow=null, librarySelection=[], currentMessages=[];
const MODE_NAMES={instant:'LucasAI 3.6 Helium',thinking:'LucasAI 3.6 Thinking',deep:'LucasAI 3.6 Deep Thinking'};
function setMode(value){mode=Object.hasOwn(MODE_NAMES,value)?value:'instant';$('modeLabel').textContent=window.lucasT?.(MODE_NAMES[mode])||MODE_NAMES[mode];$('mode').classList.toggle('deep-mode',mode==='deep');$('menu').querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.mode===mode)));$('menu').hidden=true;$('mode').setAttribute('aria-expanded','false');}
function scroll(force=false){const m=$('messages');if(force||m.scrollHeight-m.scrollTop-m.clientHeight<130)m.scrollTop=m.scrollHeight;}
$('messages').onscroll=()=>{const m=$('messages');$('scrollBottom').hidden=m.scrollHeight-m.scrollTop-m.clientHeight<150;};$('scrollBottom').onclick=()=>scroll(true);
function sourcesPanel(sources){const valid=(sources||[]).filter(s=>{try{const u=new URL(s.url);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}});if(!valid.length)return null;const details=document.createElement('details');details.className='sources-panel';const toggle=document.createElement('summary');toggle.className='sources-toggle';toggle.innerHTML=GLOBE;const label=document.createElement('span');label.textContent=`Sources · ${valid.length}`;toggle.append(label);details.append(toggle);const box=document.createElement('div');box.className='sources-content';const cards=document.createElement('div');cards.className='source-cards';valid.forEach((s,i)=>{const a=document.createElement('a');a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';a.className='source-card';const number=document.createElement('span');number.className='source-number';number.textContent=String(i+1).padStart(2,'0');const text=document.createElement('span');text.className='source-text';const domain=document.createElement('span');domain.className='source-domain';domain.textContent=new URL(s.url).hostname;const title=document.createElement('span');title.className='source-title';title.textContent=s.title||domain.textContent;text.append(domain,title);const icon=document.createElement('span');icon.className='source-external';icon.innerHTML=EXTERNAL;a.append(number,text,icon);cards.append(a);});box.append(cards);details.append(box);return details;}
function message(role,text,sources=[],attachments=[],record=null){const row=document.createElement('article');row.className='message '+role;const body=document.createElement('div');body.className='body';const node=document.createTextNode(text);if(attachments.some(f=>f.kind!=='download')){const gallery=document.createElement('div');gallery.className='sent-files';for(const f of attachments){if(f.kind==='download')continue;if(f.kind==='image'&&/^data:image\/(jpeg|png|webp);base64,/.test(f.data||'')){const img=document.createElement('img');img.src=f.data;img.alt=f.name;img.title=f.name;gallery.append(img);if(role==='assistant'&&f.generated){gallery.classList.add('generated-gallery');if(record)img.onclick=()=>imageViewer(f.data,record.id,attachments.indexOf(f),chatId);const download=document.createElement('a');download.className='lucas-generated-download';download.href=f.data;download.download=f.name||'lucas-flux.png';download.textContent='Download PNG';gallery.append(download);}}else{const label=document.createElement('span');label.className='sent-document';label.textContent=f.name;gallery.append(label);}}body.append(gallery);}let render=()=>{};if(role==='assistant'){const formatted=document.createElement('div');formatted.className='family-markdown';body.append(formatted);let last=0;render=(final=false)=>{const now=performance.now();if(!final&&now-last<100)return;last=now;if(window.familyMarkdown)window.familyMarkdown(formatted,node.data,final,sources,attachments.some(f=>f.kind==='download'&&f.generated_code));else formatted.textContent=node.data;};render(true);}else body.append(node);
if(role==='assistant'){const cards=document.createElement('div');cards.className='generated-downloads';for(const f of attachments){if(f.kind!=='download'||!Number.isSafeInteger(f.library_id)||f.library_id<1)continue;
  const wrap=document.createElement('div');wrap.className='file-card-wrap';const card=document.createElement('div');card.className='generated-download-card';
  const title=document.createElement('button');title.type='button';title.className='file-card-name';title.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6"/></svg>';const label=document.createElement('span');label.textContent=f.name;title.append(label);title.setAttribute('aria-label','Open '+f.name);
  const controls=document.createElement('div');controls.className='file-card-controls';const size=document.createElement('small');size.textContent=Math.max(1,Math.round((f.size||0)/1024))+' KiB';controls.append(size);
  if(f.incomplete){const status=document.createElement('small');status.textContent=window.lucasT?.('Incomplete')||'Incomplete';controls.prepend(status);}
  const iconButton=(svg,aria,action)=>{const b=document.createElement('button');b.type='button';b.className='file-card-icon';b.innerHTML=svg;b.title=aria;b.setAttribute('aria-label',aria);b.onclick=action;return b;};
  const retrieve=async(id)=>{const response=await fetch(base+`/api/library/${id}/download`,requestOpts('GET'));if(!response.ok)throw new Error('File unavailable. It may have been removed from your library.');return response;};
  const download=async()=>{const version=sessionVersion;try{const response=await retrieve(f.library_id);const blob=await response.blob();if(version===sessionVersion)downloadBlob(blob,safeFilename(f.name.split('/').pop()));}catch(e){$('status').textContent=e.message;}};
  const down=iconButton('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>', 'Download '+f.name,download);controls.append(down);
  if(Number.isSafeInteger(f.preview_id)&&f.preview_id>0){controls.append(iconButton('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 12 7-12 7z"/></svg>','Run project',async()=>{const version=sessionVersion;try{const response=await retrieve(f.preview_id);const html=await response.text();if(version===sessionVersion)window.lucasPreviewHTML?.(html);}catch(e){$('status').textContent=e.message;}}));}
  const details=document.createElement('div');details.className='file-card-source';details.hidden=true;
  const isText=f.text_file===true||/\.(?:html?|css|[mc]?js|ts|tsx|jsx|py|json|txt|md|svg|xml|ya?ml|csv|toml|sh|java|rs|go|cpp|c|h|sql)$/i.test(f.name);
  if(isText){title.title='View source';title.setAttribute('aria-expanded','false');let loaded=false,loading=false;title.onclick=async()=>{details.hidden=!details.hidden;title.setAttribute('aria-expanded',String(!details.hidden));if(details.hidden||loaded||loading)return;loading=true;const version=sessionVersion;details.textContent='Loading source…';try{const response=await retrieve(f.library_id);const blob=await response.blob();const limit=300000;const source=await blob.slice(0,limit).text();if(version!==sessionVersion)return;const tools=document.createElement('div');tools.className='md-code-controls';const copy=document.createElement('button');copy.type='button';copy.className='md-copy';copy.textContent='Copy';copy.onclick=async()=>{try{await navigator.clipboard.writeText(source);copy.textContent='Copied';}catch{copy.textContent='Unavailable';}};tools.append(copy);const pre=document.createElement('pre');pre.tabIndex=0;pre.textContent=source+(blob.size>limit?'\n… preview truncated; download the complete file.':'');details.replaceChildren(tools,pre);loaded=true;}catch(e){details.textContent=e.message;}finally{loading=false;}};}
  else {title.onclick=download;title.title='Download '+f.name;}
  card.append(title,controls);wrap.append(card,details);cards.append(wrap);
}if(cards.childElementCount)body.append(cards);}
if(role==='assistant'){const name=document.createElement('div');name.className='speaker';name.textContent='LucasAI 3.6';row.append(name);}row.append(body);const panel=sourcesPanel(sources);if(panel)row.append(panel);const actions=document.createElement('div');actions.className='message-actions';const copy=document.createElement('button');copy.className='copy';copy.type='button';copy.title='Copy message';copy.setAttribute('aria-label','Copy message');copy.innerHTML=COPY;copy.onclick=async()=>{try{await navigator.clipboard.writeText(node.data);copy.innerHTML=CHECK;setTimeout(()=>copy.innerHTML=COPY,1000);}catch{$('status').textContent='Clipboard unavailable.';}};actions.append(copy);if(record){
    const button=document.createElement('button');button.type='button';button.className='copy message-revise';button.title=role==='user'?'Edit message':'Regenerate response';button.setAttribute('aria-label',button.title);button.innerHTML=role==='user'?PEN:'<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>';button.onclick=()=>{if(busy||!account)return;if(role==='user')openEdit(record);else{const i=currentMessages.findIndex(m=>m.id===record.id);const prior=currentMessages.slice(0,i).reverse().find(m=>m.role==='user');if(prior)confirmRevision(prior,prior.content,'Regenerate this response?');}};actions.append(button);
  }row.append(actions);$('messages').append(row);document.body.classList.remove('empty');return {row,body,node,actions,render,setSources(value){sources=value||[];}};}
function closeChatMenu(){if(chatMenu)chatMenu.remove();chatMenu=null;}
function showChatMenu(anchor,row){closeChatMenu();if(busy)return;const menu=document.createElement('div');menu.className='chat-menu';menu.setAttribute('role','menu');const entries=[[row.pinned?'Unpin':'Pin',PIN,'pin'],['Rename',PEN,'rename'],['Export',COPY,'export'],['Previous versions',MORE,'revisions'],['Delete',TRASH,'delete']];for(const [label,svg,action] of entries){const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');if(action==='delete')b.className='danger';b.innerHTML=svg;const span=document.createElement('span');span.textContent=label;b.append(span);b.onclick=async()=>{closeChatMenu();if(busy||!account)return;if(action==='pin'){try{await api(`/api/chats/${row.id}/pin`,'PATCH',{pinned:!row.pinned});await refreshChats();}catch(e){$('status').textContent=e.message;}}else if(action==='export')openExport(row);else if(action==='revisions')openRevisions(row);else openChatAction(row,action);};menu.append(b);}document.body.append(menu);const rect=anchor.getBoundingClientRect();menu.style.left=Math.max(8,Math.min(innerWidth-200,rect.right-192))+'px';menu.style.top=Math.max(8,Math.min(innerHeight-menu.offsetHeight-8,rect.bottom+4))+'px';chatMenu=menu;}
function openChatAction(row,action){actionRow={row,action,version:sessionVersion};$('chatActionTitle').textContent=action==='rename'?'Rename chat':'Delete chat?';$('chatActionInput').hidden=action!=='rename';$('chatActionInput').value=row.title;$('chatActionText').textContent=action==='delete'?'This permanently deletes the selected conversation.':'';$('chatActionConfirm').textContent=action==='rename'?'Save':'Delete';$('chatActionConfirm').className=action==='rename'?'primary-confirm':'danger-confirm';$('chatActionError').textContent='';$('chatAction').showModal();if(action==='rename')$('chatActionInput').select();}
$('chatActionCancel').onclick=()=> $('chatAction').close();$('chatAction').onclose=()=>{actionRow=null;};$('chatActionForm').onsubmit=async e=>{e.preventDefault();const a=actionRow;if(!a||a.version!==sessionVersion||busy)return;$('chatActionConfirm').disabled=true;try{if(a.action==='rename'){const title=$('chatActionInput').value.trim();if(!title)throw new Error('Enter a chat title.');await api(`/api/chats/${a.row.id}`,'PATCH',{title});}else{await api(`/api/chats/${a.row.id}`,'DELETE');if(chatId===a.row.id)resetChat();}$('chatAction').close();await refreshChats();}catch(e){$('chatActionError').textContent=e.message;}finally{$('chatActionConfirm').disabled=false;}};
function makeChatRow(row){const wrap=document.createElement('div');wrap.className='chatrow'+(row.id===chatId?' active':'');if(row.pinned){const pin=document.createElement('span');pin.className='pinned-icon';pin.innerHTML=PIN;wrap.append(pin);}const button=document.createElement('button');button.className='title';button.textContent=row.title;button.title=row.title;button.onclick=()=>openChat(row.id);const more=document.createElement('button');more.className='more';more.title='Chat options';more.setAttribute('aria-label',`Options for ${row.title}`);more.innerHTML=MORE;more.onclick=e=>{e.stopPropagation();showChatMenu(more,row);};wrap.append(button,more);return wrap;}
async function refreshChats(){if(!account)return;const v=sessionVersion,seq=++chatListVersion,q=$('chatSearch').value.trim();try{const [rows,projects]=await Promise.all([api('/api/chats?q='+encodeURIComponent(q)),api('/api/projects')]);if(v!==sessionVersion||seq!==chatListVersion)return;$('chats').replaceChildren(...rows.filter(r=>r.project_id==null).map(makeChatRow));window.projectSidebar?.(projects,rows,q);}catch(e){if(v===sessionVersion&&seq===chatListVersion)$('status').textContent=e.message;}}
async function openChat(id){if(busy||!account)return;const v=sessionVersion,open=++chatOpenVersion;try{const r=await api('/api/chats/'+id);if(v!==sessionVersion||open!==chatOpenVersion||busy)return;leaveImages();chatId=id;clearFiles();$('messages').replaceChildren();currentMessages=r.messages;for(const m of currentMessages)message(m.role,m.content,m.sources,m.attachments||[],m);document.body.classList.toggle('empty',!r.messages.length);usage(r.used_tokens,r.max_tokens);$('status').textContent='';await refreshChats();window.workspaceChatChanged?.(id);scroll(true);}catch(e){if(v===sessionVersion)$('status').textContent=e.message;}}
function resetChat(){leaveImages();clearFiles();currentMessages=[];chatOpenVersion++;chatId=null;$('messages').replaceChildren();document.body.classList.add('empty');$('status').textContent='';usage(null);window.workspaceChatChanged?.(null);$('input').focus();}
$('new').onclick=()=>{if(!account||busy)return;resetChat();refreshChats();};let searchTimer;$('chatSearch').oninput=()=>{clearTimeout(searchTimer);chatListVersion++;searchTimer=setTimeout(refreshChats,200);};
$('contextToggle').onclick=()=>{$('contextPopup').hidden=!$('contextPopup').hidden;$('contextToggle').setAttribute('aria-expanded',String(!$('contextPopup').hidden));};
$('mode').onclick=()=>{if(busy)return;$('menu').hidden=!$('menu').hidden;$('mode').setAttribute('aria-expanded',String(!$('menu').hidden));};$('menu').querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{if(!busy)setMode(b.dataset.mode);});
$('webMode').onclick=()=>{if(busy||!account)return;webEnabled=!webEnabled;$('webMode').setAttribute('aria-pressed',String(webEnabled));};
document.addEventListener('click',e=>{if(chatMenu&&!chatMenu.contains(e.target)&&!e.target.closest('.more'))closeChatMenu();if(!$('modeWrap').contains(e.target)){$('menu').hidden=true;$('mode').setAttribute('aria-expanded','false');}if(!$('contextWrap').contains(e.target)){$('contextPopup').hidden=true;$('contextToggle').setAttribute('aria-expanded','false');}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeChatMenu();$('menu').hidden=true;$('mode').setAttribute('aria-expanded','false');$('contextPopup').hidden=true;$('contextToggle').setAttribute('aria-expanded','false');}});

const MICROPHONE='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-4 0h8"/></svg>';
const voiceDialog=$('voiceDialog');
let voiceSession=null;
const VOICE_IDLE_MS=120000;
const VOICE_STOP_COMMAND=/^(?:(?:hey )?lucas\s*ai\s+)?(?:end voice chat|stop voice chat|termina el chat de voz|结束语音聊天)$/iu;
$('voiceOrb').innerHTML=MICROPHONE;
$('voiceEnd').onclick=()=>endVoice();
voiceDialog.addEventListener('cancel',event=>{event.preventDefault();endVoice();});
window.addEventListener('pagehide',()=>endVoice());
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&voiceSession)endVoice();
});

function hasDraft(){
  return Boolean($('input').value.trim()||selectedFiles.length||librarySelection.length);
}
function updateSendButton(){
  const button=$('send');
  const mic=!busy&&!hasDraft();
  button.dataset.action=busy?'stop':mic?'voice':'send';
  button.innerHTML=busy?STOP:mic?MICROPHONE:SEND;
  button.title=busy?'Stop generating':mic?'Start voice chat':'Send message';
  button.setAttribute('aria-label',button.title);
  button.disabled=!account||(busy&&Boolean(generation?.stop));
}

function setVoiceState(state, status){
  const orb=$('voiceOrb');
  voiceDialog.dataset.state=state;
  $('voiceStatus').textContent=status;
  orb.disabled=['starting','waiting','thinking','unavailable'].includes(state);
  orb.setAttribute('aria-label',state==='listening'?'Finish speaking':state==='speaking'?'Interrupt reply':'Start listening');
}

const voiceLanguages={en:'en-US',es:'es-ES',zh:'zh-CN'};
const fixedVoiceLanguages=Object.keys(voiceLanguages);
function initialVoiceLanguage(){
  if(fixedVoiceLanguages.includes(window.lucasLanguage))return window.lucasLanguage;
  const device=(navigator.language||'en').split('-')[0].toLowerCase();
  return fixedVoiceLanguages.includes(device)?device:'en';
}

async function startVoice(){
  if(!account||busy||loadingFiles||voiceSession)return;
  voiceSession={capture:null, speaking:null, pending:false, audioRequest:null, transcriptRequest:null,
    retryTimer:null, idleTimer:null, wakeLock:null,
    cloudVoice:account.role==='admin'&&account.username.toLowerCase()==='lucas'&&!$('privateWeb').checked,
    language:voiceLanguages[initialVoiceLanguage()],
    localOnly:$('privateWeb').checked};
  $('voiceTranscript').textContent='';
  $('voiceProvider').textContent='';
  $('voicePrivacy').textContent=voiceSession.cloudVoice
    ?'When configured, OpenAI receives audio for transcription and ElevenLabs receives reply text for playback.'
    :'LucasAI transcribes audio on your server. The transcript is saved in this chat.';
  voiceDialog.showModal();
  window.speechSynthesis?.getVoices();
  const session=voiceSession;
  setVoiceState('starting','Opening microphone…');
  try{
    const capture=await window.lucasOpenMicrophone(
      pcm=>void transcribeVoiceTurn(session,pcm),
      ()=>{if(session===voiceSession)setVoiceState('listening','Listening to your turn…');},
      ()=>{
        if(session!==voiceSession)return;
        endVoice();
        $('status').textContent='Microphone disconnected.';
      }
    );
    if(session!==voiceSession){capture.close();return;}
    session.capture=capture;
    listen(session);
    if(navigator.wakeLock){
      navigator.wakeLock.request('screen').then(lock=>{
        if(session===voiceSession)session.wakeLock=lock;
        else void lock.release();
      }).catch(()=>{});
    }
  }catch(error){
    if(session!==voiceSession)return;
    const message=error.name==='NotAllowedError'?'Microphone access was denied. Check your site permissions.'
      :error.name==='NotFoundError'?'No microphone is available.'
      :'Could not start the microphone. Use a supported browser on HTTPS or localhost.';
    setVoiceState('unavailable',message);
  }
}

function endVoice(){
  const session=voiceSession;
  if(!session)return;
  voiceSession=null;
  clearTimeout(session.retryTimer);
  clearTimeout(session.idleTimer);
  if(session.wakeLock)void session.wakeLock.release();
  session.transcriptRequest?.abort();
  session.capture?.close();
  session.audioRequest?.abort();
  session.speaking?.cancel();
  if(session.pending)void stopReply();
  if(voiceDialog.open)voiceDialog.close();
  $('voiceTranscript').textContent='';
}

$('voiceOrb').onclick=()=>{
  const session=voiceSession;
  if(!session)return;
  if(voiceDialog.dataset.state==='listening'){
    session.capture?.finish();
    return;
  }
  if(session.speaking){
    const playback=session.speaking;
    session.speaking=null;
    playback.cancel();
  }
  clearTimeout(session.retryTimer);
  session.retryTimer=null;
  listen(session);
};

function stopVoiceIdleTimer(session){
  clearTimeout(session.idleTimer);
  session.idleTimer=null;
}

function listen(session,status='Listening…'){
  if(session!==voiceSession||!session.capture||session.pending||session.speaking||session.transcriptRequest)return;
  if(session.idleTimer===null){
    session.idleTimer=setTimeout(()=>{
      if(session===voiceSession){
        endVoice();
        $('status').textContent='Voice chat ended after silence.';
      }
    },VOICE_IDLE_MS);
  }
  $('voiceTranscript').textContent='';
  setVoiceState('listening',status);
  session.capture.begin();
}

async function transcribeVoiceTurn(session,pcm){
  if(session!==voiceSession||session.transcriptRequest||session.speaking||session.pending)return;
  stopVoiceIdleTimer(session);
  session.capture.pause();
  const controller=new AbortController();
  session.transcriptRequest=controller;
  setVoiceState('waiting','Transcribing on LucasAI…');
  let transcript;
  try{
    const opts=requestOpts('POST');
    opts.headers['Content-Type']='application/octet-stream';
    const language=$('voiceLanguage').value;
    session.language=voiceLanguages[language]||voiceLanguages[initialVoiceLanguage()];
    const url=base+'/api/voice/transcribe?language='+language+(session.cloudVoice?'&cloud=true':'');
    const response=await fetch(url,{...opts,body:pcm,signal:controller.signal});
    const result=await response.json();
    if(!response.ok)throw new Error(result.detail||'Transcription failed.');
    const fallbackLabel={
      quota:'OpenAI credits or billing access exhausted',
      rate_limit:'OpenAI rate limit',
      authentication:'OpenAI key rejected',
      unconfigured:'OpenAI key not configured',
      unavailable:'OpenAI unavailable'
    }[result.fallback];
    $('voiceProvider').textContent=result.provider==='openai'?'OpenAI GPT-Live-Transcribe'
      :result.provider==='local'?'Local Whisper'+(fallbackLabel?' · '+fallbackLabel:'')
      :'';
    transcript=typeof result.text==='string'?result.text.trim():'';
  }catch(error){
    if(session===voiceSession)setVoiceState('idle',error.message||'Local transcription failed.');
    return;
  }finally{
    if(session.transcriptRequest===controller)session.transcriptRequest=null;
  }
  if(session!==voiceSession)return;
  if(!transcript){listen(session,'Didn’t catch clear speech. Listening…');return;}
  $('voiceTranscript').textContent=transcript;
  if(VOICE_STOP_COMMAND.test(transcript.replace(/[,!.?。！？]+/g,' ').replace(/\s+/g,' ').trim())){
    endVoice();
    $('status').textContent='Voice chat ended.';
    return;
  }
  await replyByVoice(session,transcript);
}

async function replyByVoice(session, transcript){
  session.pending=true;
  setVoiceState('thinking','Thinking…');
  let reply;
  try{reply=await sendTurn(transcript,[],null,[],true);
  }catch{
    reply=null;}
  finally{session.pending=false;}
  if(session!==voiceSession)return;
  if(!reply){
    setVoiceState('waiting','No reply received. Listening again shortly…');
    session.retryTimer=setTimeout(()=>{session.retryTimer=null;listen(session);},1200);
    return;
  }
  if(session.cloudVoice&&!session.cloudBlocked&&reply.messageId){
    if(await playElevenLabs(session,reply))return;
    if(session!==voiceSession)return;
  }
  const spoken=speechText(reply.text);
  if(!spoken){listen(session);return;}
  const speech=window.speechSynthesis;
  if(!speech||!window.SpeechSynthesisUtterance){
    setVoiceState('idle','Spoken replies are unavailable. The response is in the chat.');
    return;
  }
  const utterance=new SpeechSynthesisUtterance(spoken);
  utterance.lang=session.language;
  utterance.rate=0.97;
  const language=session.language.toLowerCase().split('-')[0];
  const voices=speech.getVoices().filter(v=>v.lang.toLowerCase().split('-')[0]===language&&(!session.localOnly||v.localService));
  const voice=voices.find(v=>/natural|neural|premium|enhanced/i.test(v.name))
    ||voices.find(v=>v.lang.toLowerCase()===session.language.toLowerCase())
    ||voices[0];
  if(voice)utterance.voice=voice;
  else if(session.localOnly){
    setVoiceState('idle','No on-device voice for this language. The reply is in the chat.');
    return;
  }
  const playback={cancel:()=>speech.cancel()};
  session.speaking=playback;
  setVoiceState('speaking',session.cloudVoice?'Speaking with browser voice…':'Speaking…');
  const finished=error=>{
    if(session!==voiceSession||session.speaking!==playback)return;
    session.speaking=null;
    if(error)setVoiceState('idle','Could not play the reply. Tap to speak again.');
    else listen(session);
  };
  utterance.onend=()=>finished(false);
  utterance.onerror=()=>finished(true);
  try{speech.speak(utterance);}
  catch{finished(true);}
}

function speechText(text){
  return text
    .replace(/^[ \t]*(?:\x60{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*(?:\x60{3,}|~{3,})[ \t]*$|(?![\s\S]))/gm,' ')
    .replace(/!?\[([^\]]*)\]\([^)]+\)/g,'$1')
    .replace(/https?:\/\/\S+/g,' ')
    .replace(/[#*0-9]\uFE0F?\u20E3|[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}][\uFE0E\uFE0F\u{E0020}-\u{E007F}]*(?:\u200D(?=[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}]))?/gu,' ')
    .replace(/[*#\x60]/g,'')
    .replace(/\s+/g,' ').replace(/ +([,.;!?…，。！？])/g,'$1').trim().slice(0,1800);
}

async function playElevenLabs(session,reply){
  const request=new AbortController();
  session.audioRequest=request;
  setVoiceState('waiting','Preparing ElevenLabs voice…');
  let playback;
  try{
    const url=base+'/api/chats/'+reply.chatId+'/messages/'+reply.messageId+'/speech';
    const response=await fetch(url,{...requestOpts('POST'),signal:request.signal});
    if(response.status===402){
      session.cloudBlocked=true;
      $('voicePrivacy').textContent='The ElevenLabs plan does not allow the selected voice. Using browser playback.';
    }
    if(!response.ok||!response.headers.get('content-type')?.startsWith('audio/mpeg'))return false;
    const bytes=await response.arrayBuffer();
    if(session!==voiceSession)return true;
    let player;
    playback={cancel(){player?.cancel();}};
    session.speaking=playback;
    player=await session.capture.play(bytes,()=>{
      if(session.speaking!==playback)return;
      session.speaking=null;
      if(session===voiceSession)listen(session);
    });
    if(session!==voiceSession||session.speaking!==playback)player.cancel();
    else setVoiceState('speaking','Speaking with ElevenLabs…');
    return true;
  }catch{
    if(playback&&session.speaking===playback){
      session.speaking=null;
      playback.cancel();
    }
    return session!==voiceSession;
  }finally{
    if(session.audioRequest===request)session.audioRequest=null;
  }
}

function setBusy(on){busy=on;updateSendButton();$('mode').disabled=on;$('attach').disabled=on||!account;$('libraryButton').disabled=on||!account;renderFiles();$('webMode').disabled=on||!account;$('new').disabled=on||!account;$('logoutButton').disabled=on;$('chatSearch').disabled=on||!account;$('menu').hidden=true;$('mode').setAttribute('aria-expanded','false');closeChatMenu();window.workspaceBusy?.(on);}
async function stopReply(){const g=generation;if(!g||g.stop)return;g.stop=true;$('send').disabled=true;$('status').textContent='Stopping…';if(g.id){try{await api(`/api/chats/${g.id}/stop`,'POST');}catch(e){$('status').textContent=e.message;$('send').disabled=false;g.stop=false;}}}
$('send').onclick=e=>{
  if(busy){e.preventDefault();stopReply();}
  else if(!hasDraft()){e.preventDefault();startVoice();}
};
$('input').addEventListener('input',updateSendButton);

function writer(target,thinking){let pending='',pendingReason='',raf=null,reason=null,dot=document.createElement('span');dot.className='stream-dot';target.body.append(dot);target.actions.hidden=true;
  function reasonPanel(){if(reason)return reason;const details=document.createElement('details');details.className='reasoning active';details.open=true;const summary=document.createElement('summary');summary.textContent='Thinking…';const progress=document.createElement('div');progress.className='reason-progress';const pre=document.createElement('pre');const node=document.createTextNode('');pre.append(node);details.append(summary,progress,pre);target.row.insertBefore(details,target.body);reason={details,summary,progress,pre,node};return reason;}
  if(thinking){reasonPanel();}
  function step(){raf=null;const stick=$('messages').scrollHeight-$('messages').scrollTop-$('messages').clientHeight<150;if(pendingReason){const r=reasonPanel();const n=Math.min(pendingReason.length,Math.max(2,Math.ceil(pendingReason.length/8)));r.node.appendData(pendingReason.slice(0,n));pendingReason=pendingReason.slice(n);if(r.details.open)r.pre.scrollTop=r.pre.scrollHeight;}
    if(pending){if(reason){reason.details.classList.remove('active');reason.summary.textContent='Thinking process';}const n=Math.min(pending.length,Math.max(2,Math.ceil(pending.length/8)));target.node.appendData(pending.slice(0,n));target.render();pending=pending.slice(n);}
    if(stick)scroll(true);if(pending||pendingReason)raf=requestAnimationFrame(step);}
  function schedule(){if(raf===null)raf=requestAnimationFrame(step);}
  return {status(text){const r=reasonPanel();r.progress.textContent=text;},add(text){pending+=text;schedule();},think(text){pendingReason+=text;schedule();},finish(stopped,sources){if(raf!==null)cancelAnimationFrame(raf);raf=null;target.node.appendData(pending);target.setSources(sources);target.render(true);if(pendingReason)reasonPanel().node.appendData(pendingReason);pending='';pendingReason='';dot.remove();if(reason){reason.details.classList.remove('active');reason.summary.textContent=stopped?'Thinking stopped':'Thinking process';if(!reason.node.data&&!reason.progress.textContent)reason.details.remove();else reason.details.open=false;}const panel=sourcesPanel(sources);if(panel)target.row.insertBefore(panel,target.actions);target.actions.hidden=!target.node.data;scroll();}};
}
async function sendTurn(text,files,revision=null,chosenLibrary=[],voice=false){
  if(!account||busy||loadingFiles)return;
  if(!text&&!files.length&&!chosenLibrary.length&&revision===null)return;
  if(revision!==null&&!chatId)return;
  const v=sessionVersion,g={id:chatId,stop:false};generation=g;
  const selectedMode=mode,selectedWeb=webEnabled,selectedAuto=autoWeb,selectedResearch=window.workspaceResearch?.()||false;const savedDraft=revision===null?null:{files:selectedFiles.slice(),library:librarySelection.slice()};
  setBusy(true);$('status').textContent=revision===null?'Preparing response…':'Preparing same-chat revision…';
  let complete=false,out=null,stopped=false,sources=[],view=null,errText='';
  try{
    if(!chatId){const r=await api('/api/chats','POST');if(v!==sessionVersion)return;chatId=r.id;g.id=chatId;}
    if(g.stop){stopped=true;return;}
    if(revision===null){message('user',text,[],[...files.map(f=>({name:f.name,kind:f.kind,data:f.preview})),...chosenLibrary.map(f=>({name:f.name,kind:'document'}))]);clearFiles();$('input').value='';}
    out=message('assistant','');view=writer(out,selectedMode!=='instant');scroll(true);
    const payload={text,language:window.lucasLanguage||"auto",mode:selectedMode,web:selectedWeb,auto_web:selectedAuto,research:selectedResearch,attachments:files.map(f=>({name:f.name,data:f.data})),library_ids:chosenLibrary.map(f=>f.id)};
    if(voice)payload.voice=true;
    if(revision!==null)payload.replace_from=revision;
    if(revision===null&&imagePoint){payload.image_point=imagePoint;imagePoint=null;}
    payload.private_web=$("privateWeb").checked||!(selectedAuto||selectedWeb);
    const response=await fetch(base+'/api/chats/'+g.id+'/reply',requestOpts('POST',payload));
    if(!response.ok){let err;try{err=(await response.json()).detail;}catch{}throw new Error(typeof err==='string'?err:`Request failed (${response.status})`);}
    if(g.stop)await api(`/api/chats/${g.id}/stop`,'POST');
    const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
    try{while(true){const {value,done}=await reader.read();if(v!==sessionVersion){await reader.cancel();return;}
      buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});const lines=buffer.split('\n');buffer=lines.pop();
      for(const line of lines){if(!line)continue;const data=JSON.parse(line);if(data.error)throw new Error(data.error);if(data.image_preview)liveImage(out,data.image_preview);if(data.status&&!g.stop){if(selectedMode==='deep'){view.status(data.status);$('status').textContent='';}else $('status').textContent=data.status;}
        if(data.reasoning&&!g.stop){view.think(data.reasoning);if(selectedMode!=='deep')$('status').textContent='Thinking…';}
        if(data.delta){view.add(data.delta);if(!g.stop)$('status').textContent='';}
        if(data.done){window.workspaceLastUsage?.(data);complete=true;stopped=!!data.stopped;sources=data.sources||[];if(!stopped&&data.used_tokens!=null)usage(data.used_tokens,data.max_tokens);}
      }if(done)break;}
    }finally{reader.releaseLock();}
    if(!complete)throw new Error('Response interrupted.');
  }catch(err){errText=err.message;}
  finally{
    if(view)view.finish(stopped||g.stop,sources);
    if(generation===g){generation=null;setBusy(false);}
    if(v===sessionVersion&&account&&g.id===chatId){
      // Refresh persisted IDs and authoritative history, including a revision that changed its suffix.
      await openChat(g.id);
      if(v!==sessionVersion||chatId!==g.id)return;
      if(savedDraft){selectedFiles=savedDraft.files;librarySelection=savedDraft.library;renderFiles();renderLibrarySelection();}
      if(errText){$('status').textContent=errText;if(revision===null&&!complete){$('input').value=text;selectedFiles=files;librarySelection=chosenLibrary;renderFiles();renderLibrarySelection();}}
      else if(stopped||g.stop)$('status').textContent=revision===null?'Response stopped.':'Revision cancelled; original conversation preserved.';
    }
  }
  if(complete&&!stopped&&!g.stop&&!errText&&v===sessionVersion&&g.id===chatId&&out?.node.data){
    const text=out.node.data;
    const last=currentMessages.at(-1);
    const messageId=last?.role==='assistant'&&last.content===text?last.id:null;
    return {text,chatId:g.id,messageId};
  }
}
$('composer').onsubmit=e=>{e.preventDefault();if(!account||busy||loadingFiles||!hasDraft())return;sendTurn($('input').value.trim(),selectedFiles.slice(),null,librarySelection.slice());};
$('input').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!busy)$('composer').requestSubmit();}});
let selectedFiles=[],loadingFiles=false;
const fileExt=/\.(png|jpe?g|webp|txt|md|csv|json|py|js|ts|html|css|xml|yaml|yml|toml|ini|log|sh|c|cpp|h|java|rs|sql|pdf|docx|xlsx|pptx|zip)$/i;
function renderFiles(){updateSendButton();const box=$('files');box.replaceChildren();for(const f of selectedFiles){const chip=document.createElement('div');chip.className='attachment-chip';if(f.kind==='image'){const img=document.createElement('img');img.src=f.preview;img.alt=f.name;chip.append(img);}const title=document.createElement('span');title.textContent=f.name;chip.append(title);const b=document.createElement('button');b.type='button';b.disabled=busy;b.title='Remove attachment';b.setAttribute('aria-label','Remove '+f.name);b.innerHTML='<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>';b.onclick=()=>{selectedFiles=selectedFiles.filter(x=>x!==f);renderFiles();};chip.append(b);box.append(chip);}}
function clearFiles(){selectedFiles=[];librarySelection=[];if($('picker'))$('picker').value='';renderFiles();renderLibrarySelection();}
async function addFiles(items){if(!account||busy||loadingFiles)return;const version=sessionVersion;loadingFiles=true;try{for(const file of items){if(version!==sessionVersion||busy)break;if(selectedFiles.length+librarySelection.length>=3)throw new Error('Maximum 3 files per message.');if(!file.size)throw new Error('Empty attachment.');let name=file.name||({ 'image/png':'clipboard.png','image/jpeg':'clipboard.jpg','image/webp':'clipboard.webp' }[file.type]||'attachment');if(!fileExt.test(name))throw new Error('Unsupported attachment: '+name);const kind=/\.(png|jpe?g|webp)$/i.test(name)?'image':'document';if(kind==='image'&&selectedFiles.filter(f=>f.kind==='image').length>=2)throw new Error('Maximum 2 images per message.');let data;if(kind==='image'){const processed=await prepareVisionUpload(file);data=processed.data;name=processed.name;}else{if(file.size>5*1024*1024)throw new Error('Each document must be 5 MiB or smaller.');data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('Cannot read '+name));r.readAsDataURL(file);});}if(version!==sessionVersion||busy)break;const encoded=data.split(',')[1];const mime=/\.png$/i.test(name)?'image/png':/\.webp$/i.test(name)?'image/webp':'image/jpeg';selectedFiles.push({name,kind,data:encoded,preview:kind==='image'?'data:'+mime+';base64,'+encoded:null});renderFiles();}}catch(e){$('status').textContent=e.message;}finally{loadingFiles=false;$('picker').value='';}}
$('attach').onclick=()=>{if(account&&!busy)$('picker').click();};$('picker').onchange=()=>addFiles(Array.from($('picker').files));
$('input').addEventListener('paste',e=>{const files=Array.from(e.clipboardData?.files||[]);if(files.length&&account&&!busy){e.preventDefault();addFiles(files);}});
$('composer').addEventListener('dragover',e=>{if(account&&!busy&&Array.from(e.dataTransfer.types).includes('Files')){e.preventDefault();$('composer').classList.add('file-drag');}});
$('composer').addEventListener('dragleave',()=> $('composer').classList.remove('file-drag'));
$('composer').addEventListener('drop',e=>{if(account&&!busy){e.preventDefault();$('composer').classList.remove('file-drag');addFiles(Array.from(e.dataTransfer.files));}});
$('autoWeb').onchange=()=>{autoWeb=$('autoWeb').checked;try{if(account)localStorage.setItem('lucasai.autoWeb.'+account.username.toLowerCase(),autoWeb?'on':'off');}catch{}};
$('webMode').title='Prioritize web research; automatic search can still occur when off unless disabled in Settings.';
let editing=null;
function openEdit(record){editing={record,cid:chatId,version:sessionVersion};$('editText').value=record.content;$('editError').textContent='';$('editDialog').showModal();$('editText').focus();}
$('editCancel').onclick=()=>$('editDialog').close();
$('editDialog').onclose=()=>{editing=null;};
$('editForm').onsubmit=e=>{e.preventDefault();const item=editing;if(!item||item.cid!==chatId||item.version!==sessionVersion||busy)return;const text=$('editText').value.trim();if(!text&&!(item.record.attachments||[]).length){$('editError').textContent='Enter a message.';return;}$('editDialog').close();confirmRevision(item.record,text,'Save edit and regenerate?');};
async function confirmRevision(record,text,question){if(!chatId||busy)return;const c=chatId,v=sessionVersion;if(!await window.workspaceConfirm(question,'Later turns will be archived. If generation fails, the original stays unchanged.'))return;if(c===chatId&&v===sessionVersion&&!busy)sendTurn(text,[],record.id,[]);}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function safeFilename(name){return String(name||'conversation').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100)||'conversation';}
let exportTarget=null;
function openExport(row){exportTarget={...row,version:sessionVersion};$('exportDialog').showModal();$('exportStatus').textContent='';}
$('exportClose').onclick=()=>$('exportDialog').close();
for(const button of $('exportDialog').querySelectorAll('[data-export]'))button.onclick=async()=>{const target=exportTarget;if(!target||target.version!==sessionVersion)return;button.disabled=true;try{
  const r=await api('/api/chats/'+target.id);if(target.version!==sessionVersion)return;const format=button.dataset.export;let content;
  if(format==='json')content=JSON.stringify({title:target.title,chat_id:target.id,...r},null,2);
  else content=(format==='md'?'# ':'')+target.title+'\n\n'+r.messages.map(m=>(format==='md'?'## ':'')+(m.role==='assistant'?'LucasAI 3.6':'User')+'\n\n'+m.content+(m.attachments?.length?'\n\nAttachments: '+m.attachments.map(f=>f.name).join(', '):'')+(m.sources?.length?'\n\nSources:\n'+m.sources.map((x,i)=>`[${i+1}] ${x.title} — ${x.url}`).join('\n'):'')).join('\n\n');
  downloadBlob(new Blob([content],{type:format==='json'?'application/json':'text/plain;charset=utf-8'}),safeFilename(target.title)+'.'+format);$('exportStatus').textContent='Exported.';
}catch(e){$('exportStatus').textContent=e.message;}finally{button.disabled=false;}};
async function openRevisions(row){const version=sessionVersion;$('revisionList').replaceChildren();$('revisionStatus').textContent='Loading…';$('revisionDialog').showModal();try{const revisions=await api(`/api/chats/${row.id}/revisions`);if(version!==sessionVersion)return;$('revisionStatus').textContent=revisions.length?'Archived replaced turns. Download a previous version to inspect it.':'No archived revisions.';for(const r of revisions){const b=document.createElement('button');b.type='button';b.textContent=`Revision ${r.id} · ${r.created_at}`;b.onclick=async()=>{try{const data=await api(`/api/chats/${row.id}/revisions/${r.id}`);if(version===sessionVersion)downloadBlob(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),safeFilename(row.title)+'-revision-'+r.id+'.json');}catch(e){$('revisionStatus').textContent=e.message;}};$('revisionList').append(b);}}catch(e){$('revisionStatus').textContent=e.message;}}
$('revisionClose').onclick=()=>$('revisionDialog').close();
function renderLibrarySelection(){updateSendButton();const box=$('librarySelection');if(!box)return;box.replaceChildren();for(const f of librarySelection){const chip=document.createElement('span');chip.className='sent-document';chip.textContent=f.name+' · library ';const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Remove '+f.name);remove.onclick=()=>{if(busy)return;librarySelection=librarySelection.filter(x=>x.id!==f.id);renderLibrarySelection();};chip.append(remove);box.append(chip);}}
let libraryRows=[];
function attachLibrary(f){if(busy)return false;if(librarySelection.some(x=>x.id===f.id))return true;if(selectedFiles.length+librarySelection.length>=3){$('libraryStatus').textContent='Maximum three attachments per message.';return false;}librarySelection.push(f);renderLibrarySelection();return true;}
async function loadLibrary(attachName=null){const version=sessionVersion;$('libraryStatus').textContent='Loading…';try{const rows=await api('/api/library');if(version!==sessionVersion)return;libraryRows=rows;$('libraryRows').replaceChildren();for(const f of rows){const row=document.createElement('div');row.className='library-row';const pick=document.createElement('button');pick.type='button';pick.className='library-file';const name=document.createElement('span');name.textContent=f.name;const size=document.createElement('small');size.textContent=Math.max(1,Math.round(f.size/1024))+' KiB';pick.append(name,size);pick.title='Attach '+f.name;pick.onclick=()=>{if(attachLibrary(f))$('libraryDialog').close();};const get=document.createElement('button');get.type='button';get.className='library-icon';get.title='Download';get.setAttribute('aria-label','Download '+f.name);get.innerHTML='<svg viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>';get.onclick=async()=>{try{const response=await fetch(base+`/api/library/${f.id}/download`,requestOpts('GET'));if(!response.ok)throw new Error('Download failed.');const blob=await response.blob();if(version===sessionVersion)downloadBlob(blob,safeFilename(f.name));}catch(e){$('libraryStatus').textContent=e.message;}};const del=document.createElement('button');del.type='button';del.className='library-icon library-delete';del.title='Delete';del.setAttribute('aria-label','Delete '+f.name);del.innerHTML='<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>';del.onclick=async()=>{if(!del.dataset.confirm){del.dataset.confirm='1';$('libraryStatus').textContent='Click the X again to delete '+f.name+'.';setTimeout(()=>{delete del.dataset.confirm;},4000);return;}try{await api(`/api/library/${f.id}`,'DELETE');if(version!==sessionVersion)return;librarySelection=librarySelection.filter(x=>x.id!==f.id);renderLibrarySelection();await loadLibrary();}catch(e){$('libraryStatus').textContent=e.message;}};row.append(pick,get,del);$('libraryRows').append(row);}$('libraryStatus').textContent=rows.length?'Click a file to attach it.':'Your file library is empty.';if(attachName!==null){const f=rows.find(x=>x.id===attachName);if(f&&attachLibrary(f))$('libraryDialog').close();}}catch(e){$('libraryStatus').textContent=e.message;}}
$('libraryButton').onclick=()=>{if(account&&!busy){$('libraryDialog').showModal();loadLibrary();}};
$('libraryClose').onclick=()=>$('libraryDialog').close();
$('libraryPick').onclick=()=>{if(!$('libraryUpload').disabled)$('libraryUpload').click();};
$('libraryUpload').onchange=async()=>{const file=$('libraryUpload').files[0];if(!file||busy||!account)return;const version=sessionVersion;$('libraryUpload').disabled=true;$('libraryPick').disabled=true;try{if(!fileExt.test(file.name)||!file.size||file.size>15*1024*1024)throw new Error('Choose a supported file of at most 15 MiB.');$('libraryStatus').textContent='Uploading and indexing locally…';const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(new Error('File read failed.'));r.readAsDataURL(file);});if(version!==sessionVersion)return;const uploaded=await api('/api/library','POST',{name:file.name,data});if(version===sessionVersion)await loadLibrary(uploaded.id??null);}catch(e){$('libraryStatus').textContent=e.message;}finally{$('libraryUpload').value='';$('libraryUpload').disabled=false;$('libraryPick').disabled=false;}};
window.lucasRunPython=async function(code){if(!account||busy)return;const version=sessionVersion;$('pythonDialog').showModal();$('pythonOutput').textContent='Checking isolated environment…';try{const state=await api('/api/python/status');if(version!==sessionVersion)return;if(!state.enabled){$('pythonOutput').textContent=state.message;return;}if(!await window.workspaceConfirm('Run Python?','Run this code in the local isolated Python environment. No networking or GUI access.')){$('pythonOutput').textContent='Cancelled.';return;}if(version!==sessionVersion)return;$('pythonOutput').textContent='Running…';const result=await api('/api/python/run','POST',{code});if(version===sessionVersion)$('pythonOutput').textContent=(result.output||'(No output)')+'\n\nExit: '+result.exit_code+(result.timed_out?' · timed out':'')+(result.truncated?' · output truncated':'');}catch(e){$('pythonOutput').textContent=e.message;}};
$('pythonClose').onclick=()=>$('pythonDialog').close();
usage(null);setMode('instant');
/* Session restoration v2: restore before sending the first authenticated request. */
(async()=>{
  const v=sessionVersion;
  const saved=await readSessionToken();
  if(sessionVersion!==v||token!==null)return;
  token=saved;
  try{
    const r=await api('/api/auth/me');
    if(sessionVersion!==v||token!==saved)return;
    if(!r.user&&saved){await rememberSessionToken(null);if(sessionVersion!==v||token!==null)return;}
    showAccount(r.user);
  }catch(e){if(sessionVersion===v&&token===saved)$('status').textContent='Cannot restore session while the Family server is unreachable. Refresh after reconnecting.';}
})();


/* Unified image UI v1 */
/* Native image gallery and point selector. */
let imagePage=false, imagePageVersion=0, imagePoint=null;
const downloadIcon='<svg viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>';
function leaveImages(){imagePage=false;imagePageVersion++;document.body.classList.remove('images-page');$('imagesNav').classList.remove('active');imagePoint=null;}
function imageViewer(src,mid,index,cid){if(busy)return;const d=$('imageViewer'),img=$('viewerImage');img.src=src;d.showModal();img.onclick=async e=>{const r=img.getBoundingClientRect();const x=Math.max(0,Math.min(.999999,(e.clientX-r.left)/r.width)),y=Math.max(0,Math.min(.999999,(e.clientY-r.top)/r.height));const w=img.naturalWidth,h=img.naturalHeight;d.close();if(imagePage||chatId!==cid)await openChat(cid);if(chatId!==cid||!account)return;imagePoint={message_id:mid,index,x,y};$('input').value=`[Selected image point: ${Math.floor(x*w)}, ${Math.floor(y*h)}] `;$('input').focus();};}
$('viewerClose').onclick=()=>$('imageViewer').close();
$('imageViewer').addEventListener('close',()=>{$('viewerImage').removeAttribute('src');});
async function showImages(){if(!account||busy)return;resetChat();imagePage=true;const v=++imagePageVersion,sv=sessionVersion;document.body.classList.remove('empty');document.body.classList.add('images-page');$('imagesNav').classList.add('active');const root=$('messages');root.replaceChildren();const page=document.createElement('section');page.className='image-page-content';const h=document.createElement('h1');h.textContent='Images';const grid=document.createElement('div');grid.className='image-grid';const more=document.createElement('button');more.textContent='Load more';page.append(h,grid,more);root.append(page);let before=null;async function load(){more.disabled=true;try{const rows=await api('/api/images'+(before===null?'':'?before='+before));if(v!==imagePageVersion||sv!==sessionVersion)return;for(const f of rows){const tile=document.createElement('article'),img=document.createElement('img'),b=document.createElement('button');tile.className='image-tile';img.alt=f.title;img.loading='lazy';b.innerHTML=downloadIcon;b.title='Download PNG';b.setAttribute('aria-label','Download PNG');tile.append(img,b);grid.append(tile);const response=await fetch(base+`/api/images/${f.id}/${f.index}`,requestOpts('GET'));if(!response.ok||v!==imagePageVersion||sv!==sessionVersion)continue;const data=await response.json();img.src=data.data;img.onclick=()=>imageViewer(data.data,f.id,f.index,f.chat_id);b.onclick=()=>{const a=document.createElement('a');a.href=data.data;a.download=f.name;a.click();};}if(rows.length)before=Math.min(...rows.map(f=>f.id));more.hidden=rows.length===0;if(!grid.children.length){const p=document.createElement('p');p.textContent='No generated images yet.';grid.append(p);}}catch(e){$('status').textContent=e.message;}finally{more.disabled=false;}}more.onclick=load;await load();}
$('imagesNav').onclick=showImages;
function liveImage(target,data){let canvas=target.body.querySelector('.live-image');if(!canvas){canvas=document.createElement('canvas');canvas.className='live-image';target.body.prepend(canvas);}if(data.width&&data.height){canvas.width=data.width;canvas.height=data.height;}if(data.data){const img=new Image();img.onload=()=>{if(canvas.isConnected)canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);};img.src=data.data;}}
$('privateWeb').onchange=()=>{if(account){try{localStorage.setItem('lucasai.privateWeb.'+account.username.toLowerCase(),$('privateWeb').checked?'on':'off');}catch{}}};
