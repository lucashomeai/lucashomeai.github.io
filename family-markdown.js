/* Render untrusted model Markdown using a local parser and a strict DOM allowlist. */
(() => {
  'use strict';
  const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const allowed = new Set('P BR HR H1 H2 H3 H4 H5 H6 STRONG B EM I DEL S BLOCKQUOTE UL OL LI PRE CODE TABLE THEAD TBODY TR TH TD A'.split(' '));
  const dropped = new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','FORM','TEMPLATE']);
  // The bundled Marked version uses the string-based renderer API.
  if (window.marked) window.marked.use({gfm:true,breaks:true,renderer:{
    html: text => escape(text),
    image: (_href,_title,text) => escape(text || '[Image]')
  }});
  function safeFragment(raw) {
    const result = document.createDocumentFragment();
    if (!window.marked) { result.append(document.createTextNode(raw)); return result; }
    const template = document.createElement('template');
    template.innerHTML = window.marked.parse(raw);
    function visit(source,parent) {
      if (source.nodeType === Node.TEXT_NODE) {parent.append(document.createTextNode(source.data));return;}
      if (source.nodeType !== Node.ELEMENT_NODE || dropped.has(source.tagName)) return;
      if (!allowed.has(source.tagName)) {for (const child of source.childNodes) visit(child,parent);return;}
      const node = document.createElement(source.tagName.toLowerCase());
      if (source.tagName === 'A') {
        const href = source.getAttribute('href') || '';
        try {const url = new URL(href);if (/^https?:\/\//i.test(href) && ['https:','http:'].includes(url.protocol) && !url.username && !url.password) {node.href=url.href;node.target='_blank';node.rel='noopener noreferrer';}}catch{}
      }
      if (source.tagName === 'OL' && /^\d{1,6}$/.test(source.getAttribute('start') || '')) node.start=Number(source.getAttribute('start'));
      if (source.tagName === 'CODE' && /^language-[\w+-]+$/.test(source.className)) node.className=source.className;
      for (const child of source.childNodes) visit(child,node);
      parent.append(node);
    }
    for (const child of template.content.childNodes) visit(child,result);
    return result;
  }
  function decorateCode(root) {
    for (const pre of root.querySelectorAll('pre')) {
      const code=pre.querySelector('code'); if (!code) continue;
      const box=document.createElement('div');box.className='md-code-box';
      const bar=document.createElement('div');bar.className='md-code-bar';
      const language=document.createElement('span');language.textContent=code.className.replace(/^language-/,'') || 'text';
      const copy=document.createElement('button');copy.type='button';copy.className='md-copy';copy.title='Copy code';copy.setAttribute('aria-label','Copy code');
      // Fixed, trusted SVG markup; no model text is interpolated.
      const icon='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
      copy.innerHTML=icon+'<span>Copy</span>';
      copy.onclick=async()=>{try{await navigator.clipboard.writeText(code.textContent);copy.querySelector('span').textContent='Copied';setTimeout(()=>{copy.querySelector('span').textContent='Copy';},1000);}catch{copy.querySelector('span').textContent='Unavailable';}};
      bar.append(language,copy);pre.replaceWith(box);box.append(bar,pre);
    }
  }
  // Keep the source text separate from the rendered DOM. The existing copy-message
  // button and streaming logic continue to use the unmodified text node.
  window.familyMarkdown = function(target,raw,final=false) {
    try {target.replaceChildren(safeFragment(raw)); if(final) decorateCode(target);}
    catch {target.textContent=raw;}
  };
})();
