/* Local untrusted Markdown renderer. Raw HTML and remote image loads are disabled. */
window.MathJax = {
  startup:{typeset:false},
  tex:{packages:['base','ams'],maxBuffer:4096,maxMacros:500},
  svg:{fontCache:'local'},options:{enableMenu:false}
};
(() => {
  'use strict';
  const escape=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const allowed=new Set('P BR HR H1 H2 H3 H4 H5 H6 STRONG B EM I DEL S BLOCKQUOTE UL OL LI PRE CODE TABLE THEAD TBODY TR TH TD A SPAN'.split(' '));
  const dropped=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','FORM','TEMPLATE']);
  const latex={name:'latex',level:'inline',start(src){const i=src.search(/\$|\\\(|\\\[/);return i<0?undefined:i;},tokenizer(src){const m=/^(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([^\n]+?)\\\)|\$(?!\s|\$)((?:\\.|[^$\n])+?)\$(?!\d))/.exec(src);if(!m)return;return {type:'latex',raw:m[0],tex:m[1]??m[2]??m[3]??m[4],display:m[1]!==undefined||m[2]!==undefined};},renderer(t){return `<span class="${t.display?'math-display':'math-inline'}">${escape(t.tex)}</span>`;}};
  if(window.marked)window.marked.use({gfm:true,breaks:true,extensions:[latex],renderer:{html:text=>escape(text),image:(_href,_title,text)=>escape(text||'[Image]')}});
  function validURL(href){try{const u=new URL(href);return /^https?:\/\//i.test(href)&&['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u:null;}catch{return null;}}
  function safeFragment(raw){
    const result=document.createDocumentFragment();if(!window.marked){result.append(document.createTextNode(raw));return result;}
    const template=document.createElement('template');template.innerHTML=window.marked.parse(raw);
    function visit(source,parent){
      if(source.nodeType===Node.TEXT_NODE){parent.append(document.createTextNode(source.data));return;}
      if(source.nodeType!==Node.ELEMENT_NODE||dropped.has(source.tagName))return;
      if(!allowed.has(source.tagName)){for(const child of source.childNodes)visit(child,parent);return;}
      const node=document.createElement(source.tagName.toLowerCase());
      if(source.tagName==='A'){const u=validURL(source.getAttribute('href')||'');if(u){node.href=u.href;node.target='_blank';node.rel='noopener noreferrer';}}
      if(source.tagName==='OL'&&/^\d{1,6}$/.test(source.getAttribute('start')||''))node.start=Number(source.getAttribute('start'));
      if(source.tagName==='CODE'&&/^language-[\w+-]+$/.test(source.className))node.className=source.className;
      if(source.tagName==='SPAN'&&['math-inline','math-display'].includes(source.className))node.className=source.className;
      for(const child of source.childNodes)visit(child,node);parent.append(node);
    }
    for(const child of template.content.childNodes)visit(child,result);return result;
  }
  const versions=new WeakMap();
  function typeset(target,version){const ready=window.MathJax?.startup?.promise;if(!ready)return;
    ready.then(async()=>{for(const el of [...target.querySelectorAll('.math-inline,.math-display')].slice(0,24)){
      if(versions.get(target)!==version||!el.isConnected)return;const tex=el.textContent;
      // Limit expansion and disallow HTML/link/resource-loading extensions.
      if(tex.length>2048||/\\(?:href|url|class|style|cssId|require|includegraphics|html|unicode|def|gdef|let|newcommand|renewcommand|catcode)\b/i.test(tex))continue;
      try{const svg=await MathJax.tex2svgPromise(tex,{display:el.classList.contains('math-display')});if(versions.get(target)===version&&el.isConnected)el.replaceChildren(svg);}catch{}
    }}).catch(()=>{});
  }
  const exts={python:'py',py:'py',javascript:'js',js:'js',typescript:'ts',ts:'ts',html:'html',xml:'xml',css:'css',json:'json',csv:'csv',markdown:'md',md:'md',yaml:'yaml',yml:'yml',toml:'toml',bash:'sh',sh:'sh',shell:'sh',sql:'sql',cpp:'cpp','c++':'cpp',c:'c',java:'java',rust:'rs',go:'go',text:'txt',plaintext:'txt',svg:'svg'};
  function downloadCode(source,lang,name){const ext=exts[lang]||'txt';const url=URL.createObjectURL(new Blob([source],{type:'application/octet-stream'}));const a=document.createElement('a');a.href=url;a.download=(name||'lucasai-generated.'+ext).split('/').pop().replace(/[\\:*?"<>|]/g,'_');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  // Static preview only: never put untrusted HTML directly in the parent page.
  const previewTags=new Set('DIV SPAN P BR HR H1 H2 H3 H4 H5 H6 STRONG B EM I U S SMALL SUB SUP BLOCKQUOTE UL OL LI PRE CODE TABLE THEAD TBODY TFOOT TR TH TD CAPTION HEADER FOOTER MAIN SECTION ARTICLE ASIDE NAV FIGURE FIGCAPTION IMG STYLE A BUTTON INPUT LABEL SELECT OPTION TEXTAREA FORM DETAILS SUMMARY'.split(' '));
  function preview(source,lang){
    const input=document.createElement('template');input.innerHTML=lang==='css'?'<style>'+source.replace(/<\/style/gi,'')+'</style><main><h1>CSS preview</h1><p>Sample paragraph</p><button>Button</button><div class="card">Sample card</div></main>':source;
    const output=document.createElement('div');
    function visit(n,parent){if(n.nodeType===Node.TEXT_NODE){parent.append(document.createTextNode(n.data));return;}if(n.nodeType!==Node.ELEMENT_NODE)return;
      if(['SCRIPT','IFRAME','OBJECT','EMBED','LINK','META','BASE','SVG','MATH','TEMPLATE'].includes(n.tagName))return;
      if(!previewTags.has(n.tagName)){for(const child of n.childNodes)visit(child,parent);return;}
      const el=document.createElement(n.tagName.toLowerCase());
      for(const a of n.attributes){if(['class','id','title','alt','style','width','height','type','value','placeholder','colspan','rowspan','checked','open','disabled'].includes(a.name))el.setAttribute(a.name,a.value);}
      if(n.tagName==='IMG'){const src=n.getAttribute('src')||'';if(/^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(src))el.src=src;}
      // No links, form actions, event handlers, remote resource URLs or srcset.
      if(n.tagName==='STYLE'){el.textContent=n.textContent.replace(/<\/style/gi,'');}else for(const child of n.childNodes)visit(child,el);
      parent.append(el);
    }
    for(const child of input.content.childNodes)visit(child,output);
    const frame=document.getElementById('previewFrame');const dialog=document.getElementById('previewDialog');if(!frame||!dialog)return;
    previewToken=null;clearTimeout(previewTimer);previewStatus('Static preview — scripts are disabled.');
    frame.onload=null;frame.setAttribute('sandbox','');frame.removeAttribute('src');
    frame.srcdoc='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src data:; base-uri \'none\'; form-action \'none\'; script-src \'none\'"><style>body{font-family:system-ui,sans-serif;margin:16px;overflow-wrap:anywhere}img{max-width:100%}</style>'+output.innerHTML;
    dialog.showModal();
  }
  let previewToken=null, previewTimer=null;
  function previewStatus(text){const el=document.getElementById('previewCheck');if(el)el.textContent=text;}
  window.addEventListener('message',e=>{
    const frame=document.getElementById('previewFrame'),dialog=document.getElementById('previewDialog');
    if(!previewToken||!dialog?.open||e.source!==frame?.contentWindow||e.origin!=='null'||e.data?.type!=='lucas-preview-check'||e.data.token!==previewToken||!Array.isArray(e.data.issues))return;
    clearTimeout(previewTimer);
    const issues=e.data.issues.slice(0,12).filter(x=>typeof x==='string').map(x=>x.slice(0,220));
    previewStatus(issues.length?'Preview diagnostics (advisory): '+issues.join(' · '):'Preview diagnostics (advisory): no startup errors reported. Interactions are not automatically tested.');
  });
  function interactivePreview(html){
    if(typeof html!=='string'||html.length>10*1024*1024){alert('Preview exceeds the 10 MiB display limit. Download the project instead.');return;}
    if(!confirm('Run generated JavaScript in an isolated frame? Only run code you trust. Do not enter private information.'))return;
    const frame=document.getElementById('previewFrame'),dialog=document.getElementById('previewDialog');
    frame.setAttribute('sandbox','allow-scripts');frame.removeAttribute('srcdoc');
    previewToken=globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random().toString(36).slice(2);
    previewStatus('Running isolated browser startup diagnostics…');
    clearTimeout(previewTimer);previewTimer=setTimeout(()=>previewStatus('No startup report received. The project may be stalled or the browser may have blocked a resource.'),12000);
    frame.onload=()=>{frame.onload=null;frame.contentWindow.postMessage({type:'lucas-preview',html,checkToken:previewToken},'*');};
    frame.src='./preview-runner.html';if(!dialog.open)dialog.showModal();
  }
  function projectHTML(blocks){
    const html=blocks.filter(b=>b.lang==='html').map(b=>b.raw).join('\n');
    const css=blocks.filter(b=>b.lang==='css').map(b=>b.raw).join('\n');
    const js=blocks.filter(b=>['js','javascript'].includes(b.lang)).map(b=>b.raw).join('\n');
    if(!html)return '';
    return html.replace(/<link\b[^>]*rel=["']?stylesheet["']?[^>]*>/gi,'').replace(/<script\b[^>]*src=[^>]*>\s*<\/script>/gi,'')+'<style>'+css.replace(/<\/style/gi,'')+'</style><script>'+js.replace(/<\/script/gi,'<\\/script')+'</script>';
  }
  function button(label,action){const b=document.createElement('button');b.type='button';b.className='md-copy';b.textContent=window.lucasT?.(label)||label;b.onclick=action;return b;}
  const FILE_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6"/></svg>';
  const DOWN_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>';
  const OPEN_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
  function sourceNames(raw){
    const names=[];const rx=/^ {0,3}(`{3,}|~{3,})([^\n\r]*)\r?\n/gm;let m,prev=0;
    while((m=rx.exec(raw))){const info=m[2].trim();const lang=info.split(/\s|:/)[0].toLowerCase();const ext=exts[lang]||'txt';
      const named=/(?:^|\s)(?:filename|path|file)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s]+))/i.exec(info);
      const prior=raw.slice(prev,m.index).trimEnd().split('\n').pop()||'';
      const heading=/^(?:#{1,6}\s*)?(?:\*\*|`)?(?:\d+[.)]\s*)?(?:File\s*:\s*)?`?([\w./ -]+\.[\w+-]{1,12})`?(?:\*\*)?:?$/i.exec(prior.trim());
      const explicit=info.split(/\s/)[0];const colon=/^[\w+-]+:([^\s]+\.[\w+-]+)$/.exec(info);
      const name=(named&&(named[1]||named[2]||named[3]))||(colon&&colon[1])||(/^[\w./-]+\.[\w+-]+$/.test(explicit)?explicit:null)||(heading&&heading[1])||({html:'index.html',css:'style.css',js:'script.js',python:'main.py',py:'main.py',javascript:'script.js',svg:'image.svg'}[lang]||'code.'+ext);
      names.push({name,lang});const close=new RegExp('^ {0,3}'+m[1][0]+'{'+m[1].length+',}[ \\t]*\\r?(?:\\n|$)','gm');close.lastIndex=rx.lastIndex;const ending=close.exec(raw);if(!ending)break;rx.lastIndex=close.lastIndex;prev=rx.lastIndex;
    }return names;
  }
  function svgButton(icon,label,action){const b=button(label,action);b.classList.add('file-card-icon');b.innerHTML=icon;b.title=label;b.setAttribute('aria-label',label);return b;}
  function decorateCode(root,raw,final,packaged){
    const blocks=[...root.querySelectorAll('pre')];if(!blocks.length)return;
    const names=sourceNames(raw),cards=document.createElement('div');cards.className='generated-downloads inline-file-cards';
    if(!final){for(const pre of blocks)pre.remove();const pending=document.createElement('div');pending.className='file-generating';pending.textContent=(window.lucasT?.('Generating files…')||'Generating files…')+' ('+blocks.length+')';cards.append(pending);root.append(cards);return;}
    // Persisted server files replace the raw model code: the card downloads the actual localized bytes.
    if(packaged){for(const pre of blocks)pre.remove();return;}
    blocks.forEach((pre,i)=>{
      const code=pre.querySelector('code');if(!code)return;const source=code.textContent;
      const lang=names[i]?.lang||code.className.replace(/^language-/,'').toLowerCase()||'text';
      const name=names[i]?.name||'code.'+(exts[lang]||'txt');
      const box=document.createElement('div');box.className='file-card-wrap';const bar=document.createElement('div');bar.className='generated-download-card';
      const open=document.createElement('button');open.type='button';open.className='file-card-name';open.innerHTML=FILE_ICON;const title=document.createElement('span');title.textContent=name;open.append(title);open.title='View source';open.setAttribute('aria-expanded','false');
      const controls=document.createElement('div');controls.className='file-card-controls';controls.append(svgButton(DOWN_ICON,'Download '+name,()=>downloadCode(source,lang,name)));
      const details=document.createElement('div');details.className='file-card-source';details.hidden=true;
      open.onclick=()=>{details.hidden=!details.hidden;open.setAttribute('aria-expanded',String(!details.hidden));};
      const tools=document.createElement('div');tools.className='md-code-controls';const copy=button('Copy',async()=>{try{await navigator.clipboard.writeText(source);copy.textContent='Copied';setTimeout(()=>copy.textContent='Copy',1000);}catch{copy.textContent='Unavailable';}});tools.append(copy);
      if(['html','css'].includes(lang))tools.append(button('Preview',()=>preview(source,lang)));
      if(lang==='html')tools.append(button('Run project',()=>interactivePreview(source)));
      if(['python','py'].includes(lang))tools.append(button('Run Python',()=>window.lucasRunPython?.(source)));
      pre.tabIndex=0;pre.setAttribute('aria-label','Scrollable source');pre.remove();details.append(tools,pre);bar.append(open,controls);box.append(bar,details);cards.append(box);
      try{if(source.length<40000&&window.hljs){if(lang==='text'||lang==='plaintext'||!hljs.getLanguage(lang)){code.className='language-plaintext';}else {code.className='language-'+lang;hljs.highlightElement(code);}}}catch{}
    });root.append(cards);
  }
  function openSource(source,number){const url=validURL(source.url);if(!url)return;
    const dlg=document.getElementById('sourceDialog');if(!dlg)return;document.getElementById('sourceTitle').textContent=number+' · '+(source.title||url.hostname);
    document.getElementById('sourceSnippet').textContent=source.snippet||url.hostname;const link=document.getElementById('sourceLink');link.href=url.href;link.textContent='Open '+url.hostname;dlg.showModal();
  }
  function decorateCitations(root,sources){if(!Array.isArray(sources)||!sources.length)return;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
    for(const n of nodes){if(n.parentElement?.closest('pre,code,a,button,.math-inline,.math-display'))continue;const raw=n.data;if(!/\[\d{1,2}\]/.test(raw))continue;
      let offset=0,changed=false;const frag=document.createDocumentFragment();for(const m of raw.matchAll(/\[(\d{1,2})\]/g)){
        const i=Number(m[1]),source=sources[i-1];if(!source||!validURL(source.url))continue;
        frag.append(document.createTextNode(raw.slice(offset,m.index)));const b=document.createElement('button');b.type='button';b.className='citation-chip';b.textContent=String(i);b.title=source.title||source.url;b.setAttribute('aria-label','Source '+i+': '+(source.title||source.url));b.onclick=()=>openSource(source,i);frag.append(b);offset=m.index+m[0].length;changed=true;
      }if(changed){frag.append(document.createTextNode(raw.slice(offset)));n.replaceWith(frag);}
    }
  }
  window.lucasPreviewArtifact=preview;
  window.lucasPreviewHTML=interactivePreview;
  window.familyMarkdown=function(target,raw,final=false,sources=[],packaged=false){const version=(versions.get(target)||0)+1;versions.set(target,version);try{target.replaceChildren(safeFragment(raw));decorateCode(target,raw,final,packaged);if(final){decorateCitations(target,sources);typeset(target,version);}}catch{target.textContent=raw;}};
  // Deferred scripts execute after the DOM is parsed.
  document.getElementById('sourceClose')?.addEventListener('click',()=>document.getElementById('sourceDialog').close());
  document.getElementById('previewClose')?.addEventListener('click',()=>document.getElementById('previewDialog').close());
  document.getElementById('previewDialog')?.addEventListener('close',()=>{previewToken=null;clearTimeout(previewTimer);previewStatus('');const f=document.getElementById('previewFrame');f.onload=null;f.setAttribute('sandbox','');f.removeAttribute('src');f.srcdoc='';});
})();
