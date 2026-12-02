// ==UserScript==
// @name         Teams Plus — مدير الحصص الذكي
// @namespace    M0HM3D85
// @version      0.1.0
// @description  حصص اليوم وخيارات الحصة من تقويم Teams
// @match        https://outlook.office.com/hosted/calendar/*
// @match        https://teams.microsoft.com/meetingOptions/*
// @grant        GM_openInTab
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @run-at       document-idle
// ==/UserScript==
(() => {
  'use strict';
  const fields = {
    AutoAdmittedUsers:'تجاوز ساحة الانتظار', UsersCanAdmitFromLobby:'قبول المنتظرين',
    PresenterOption:'من يستطيع التقديم', AllowMeetingChat:'دردشة الاجتماع',
    AttendeeRestrictions_DisableAudio:'مايك الطلاب', AttendeeRestrictions_DisableVideo:'كاميرات الطلاب',
    AttendanceReportEnabled:'تقرير الحضور', AllowPstnUsersToBypassLobby:'تجاوز المتصلين هاتفيًا'
  };
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const visible = el => !!el?.getClientRects().length;
  const name = el => (el.getAttribute('aria-label') || el.title || el.textContent || '').trim();
  const enabled = el => !!el && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
  const sleepUntil = async (fn, ms=6500) => {
    const end=Date.now()+ms;
    do { const value=fn(); if(value) return value; await pause(120); } while(Date.now()<end);
    throw Error('تعذرت قراءة العنصر من Teams.');
  };
  const norm = s => s.normalize('NFKC').replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632))
    .replace(/[\u0610-\u061a\u064b-\u065f\u200e\u200f]/g,'').replace(/[,،\s]+/g,' ').trim().toLowerCase();
  function eventInfo(label, date) {
    const m=label.match(/^(.*?)[،,]\s*(\d{1,2}[:：]\d{2})\s*([^،,]*?)\s+(?:إلى|to|–|-)\s+(\d{1,2}[:：]\d{2})\s*([^،,]*?)[،,]\s*(.*)$/iu);
    if(!m) return null;
    const tail=norm(m[6]);
    const hit=['ar','en-US'].some(lang=>{
      const month=norm(new Intl.DateTimeFormat(lang,{month:'long',calendar:'gregory'}).format(date));
      const day=String(date.getDate()).padStart(2,'0'), yr=date.getFullYear();
      return new RegExp('(?:^| )('+month+' 0?'+Number(day)+'|0?'+Number(day)+' '+month+') '+yr+'(?: |$)').test(tail);
    });
    if(!hit) return null;
    const minutes=(v,p)=>{const [h,min]=v.split(/[:：]/).map(Number);return (p.trim()?h%12+(/مساء|م$|pm/i.test(norm(p))?12:0):h)*60+min;};
    return {title:m[1], time:m[2]+' '+m[3]+' – '+m[4]+' '+m[5],start:minutes(m[2],m[3]),end:minutes(m[4],m[5]),series:/متكرر|recurr/i.test(label)};
  }
  const slot=(id,k)=>'tp01:'+id+':'+k;
  const get=(id,k)=>GM_getValue(slot(id,k),null);
  const put=(id,k,v)=>GM_setValue(slot(id,k),v);
  function clear(id) {for(const k of ['request','reply','target','verify']) GM_deleteValue(slot(id,k));}
  const optionURL=u=>u.origin==='https://teams.microsoft.com' && /^\/meetingOptions\/?$/i.test(u.pathname);
  const canonical=u=>u.origin+u.pathname+u.search;
  const widget=id=>document.querySelector('[data-tid="'+id+'"]');
  function readFields() {
    const result={};
    for(const id of Object.keys(fields)){
      const el=widget(id); if(!el) continue;
      const toggle=el.getAttribute('role')==='switch'||el.type==='checkbox';
      result[id]={toggle,value:toggle?(el.getAttribute('aria-checked')??String(el.checked))==='true':el.textContent.trim(),enabled:enabled(el)};
    }
    return result;
  }
  function runWorker(id) {
    const target=()=>get(id,'target')===canonical(new URL(location.href));
    const checked=()=>{if(!target()) throw Error('انتهت جلسة الخيارات.');};
    let busy=false, last=0;
    const timer=setInterval(async()=>{
      if(busy)return;
      if(!target()){clearInterval(timer);return;}
      const req=get(id,'request'); if(!req||req.n<=last)return;
      busy=true;last=req.n;
      try{
        await sleepUntil(()=>widget('AutoAdmittedUsers')||widget('AllowMeetingChat'),12000);checked();
        let choices;
        if(req.op==='choices'||req.op==='set'){
          if(!Object.hasOwn(fields,req.field))throw Error('خيار غير معروف.');
          const el=widget(req.field);if(!enabled(el))throw Error('هذا الخيار غير متاح للتعديل.');
          if(el.getAttribute('role')==='combobox'){
            if(el.getAttribute('aria-expanded')!=='true')el.click();
            const opts=await sleepUntil(()=>{const all=Array.from(document.querySelectorAll('[role=option]')).filter(visible);return all.length&&all;});
            choices=opts.filter(enabled).map(x=>x.textContent.trim());
            checked();
            if(req.op==='choices'){if(el.getAttribute('aria-expanded')==='true')el.click();}
            else {const o=opts.find(x=>x.textContent.trim()===req.value&&enabled(x));if(!o)throw Error('تغيرت الخيارات.');o.click();}
          }else if(req.op==='set'&&typeof req.value==='boolean'&&readFields()[req.field].value!==req.value)el.click();
          if(req.op==='set')await sleepUntil(()=>readFields()[req.field]?.value===req.value);
        }
        if(req.op==='save'){
          const wait=get(id,'verify');
          if(wait?.n===req.n){
            const actual=readFields();if(!Object.entries(wait.values).every(([k,v])=>actual[k]?.value===v))throw Error('لم تتطابق القيم بعد إعادة التحميل.');
            GM_deleteValue(slot(id,'verify'));
          }else{
            const save=Array.from(document.querySelectorAll('button')).find(b=>/^(حفظ|save)$/i.test(name(b))&&visible(b));
            if(!enabled(save))throw Error('زر الحفظ غير متاح. راجع الخيارات.');
            checked();save.click();
            await sleepUntil(()=>!enabled(save)||!save.isConnected,10000);
            checked();put(id,'verify',{n:req.n,values:req.values});location.reload();return;
          }
        }
        checked();put(id,'reply',{n:req.n,data:readFields(),choices});
      }catch(e){if(target())put(id,'reply',{n:req.n,error:e.message});}
      finally{busy=false;}
    },180);
  }
  if(optionURL(new URL(location.href))){
    const id=location.hash.match(/^#tp01=([a-f0-9-]{36})$/)?.[1];
    if(id)runWorker(id);return;
  }
  const host=document.createElement('div'); document.body.append(host);
  const root=host.attachShadow({mode:'open'});
  root.innerHTML='<style>:host{all:initial;position:fixed;z-index:2147483645;bottom:14px;right:14px;direction:rtl;font:14px system-ui;color:#202038}section{background:white;border:1px solid #ccc;border-radius:12px;padding:12px;box-shadow:0 3px 16px #0002;width:min(350px,85vw);max-height:65vh;overflow:auto}button{font:inherit;color:#343474;background:#f2f2fc;border:1px solid #ccccdf;border-radius:6px;padding:5px 9px;margin:3px;cursor:pointer}button:disabled{opacity:.5}p{margin:6px 0}header{font-weight:bold}fieldset{border:0;padding:0;margin:0}button:focus-visible{outline:2px solid #514cab}</style><button id="open">حصص اليوم</button><section><header>Teams Plus · حصص اليوم</header><p role="status"></p><fieldset></fieldset></section>';
  const pane=root.querySelector('section'), status=root.querySelector('p'), body=root.querySelector('fieldset');
  root.querySelector('#open').onclick=()=>{pane.hidden=!pane.hidden;if(!pane.hidden&&mode==='list')list();};
  let mode='list', session=null, tab=null, n=0, dirty={}, base={}, info=null;
  function end(){if(session)clear(session);tab?.close();tab=null;session=null;dirty={};}
  window.addEventListener('pagehide',end);
  function btn(label,fn,disabled=false){
    const b=document.createElement('button');b.textContent=label;b.disabled=disabled;
    b.onclick=async()=>{body.disabled=true;try{await fn();}catch(e){status.textContent=e.message;}finally{body.disabled=false;}};body.append(b);return b;
  }
  const controls=()=>Array.from(document.querySelectorAll('button,[role=button]')).filter(visible);
  function list(){
    mode='list';body.replaceChildren();const now=new Date(), minute=now.getHours()*60+now.getMinutes();
    const rows=controls().map(el=>({el,item:eventInfo(name(el).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)),now)})).filter(x=>x.item).sort((a,b)=>a.item.start-b.item.start);
    status.textContent=rows.length?'مواعيد اليوم الظاهرة في التقويم':'لا تظهر مواعيد اليوم في العرض الحالي.';
    for(const {el,item} of rows)btn(item.time+' · '+item.title+' · '+(minute<item.start?'قادمة':minute<item.end?'في وقت الحصة':'انتهى الوقت المجدول'),()=>{if(!el.isConnected)throw Error('تغيّر عرض التقويم. حدّث القائمة.');el.click();info=item;detail();});
    btn('انتقل إلى اليوم',async()=>{const today=controls().find(e=>/^(الانتقال إلى اليوم|go to today)/i.test(name(e)));if(!today)throw Error('افتح تقويم Teams أولًا.');today.click();await pause(450);list();});
    btn('تحديث',list);
  }
  function detail(){mode='detail';body.replaceChildren();status.textContent=info.title;
    btn('عرض خيارات الحصة',async()=>{
      const view=await sleepUntil(()=>controls().find(e=>/^(عرض الحدث|view event)$/i.test(name(e))));
      view.click();
      const a=await sleepUntil(()=>Array.from(document.querySelectorAll('a[href]')).find(e=>{try{return visible(e)&&optionURL(new URL(e.href));}catch{return false;}}));
      const url=new URL(a.href);session=crypto.randomUUID();put(session,'target',canonical(url));url.hash='tp01='+session;
      tab=GM_openInTab(url.href,{active:false,insert:true,setParent:true});
      mode='options';status.textContent='جارٍ قراءة إعدادات Teams…';body.replaceChildren();btn('العودة إلى القائمة',()=>{end();list();});
      const r=await rpc('read');base=r.data;draw(r.data);
    });
    btn('عودة إلى القائمة',list);
  }
  async function rpc(op,extra={}){
    const id=session,seq=++n;put(id,'request',{op,n:seq,...extra});
    const r=await sleepUntil(()=>{const reply=get(id,'reply');return reply?.n===seq&&reply;},30000);
    if(r.error)throw Error(r.error);return r;
  }
  function draw(data){
    body.replaceChildren();status.textContent=info.title+(info.series?' · موعد متكرر':'')+(Object.keys(dirty).length?' · تغييرات بانتظار الحفظ':'');
    for(const [field,label] of Object.entries(fields)){
      const f=data[field];btn(label+' · '+(!f?'غير متاح':f.toggle?(f.value?'مسموح':'متوقف'):f.value),async()=>{
        if(f.toggle){await stage(field,!f.value);return;}
        const r=await rpc('choices',{field});body.replaceChildren();status.textContent=label;
        for(const choice of r.choices)btn(choice,()=>stage(field,choice));
        btn('رجوع',()=>draw(data));
      },!f?.enabled);
    }
    btn(info.series?'حفظ خيارات السلسلة':'حفظ خيارات الاجتماع',async()=>{
      if(!confirm('حفظ خيارات '+info.title+'؟ قد تشمل الإعدادات كل مواعيد السلسلة المشتركة.'))return;
      const r=await rpc('save',{values:{...dirty}});dirty={};base=r.data;draw(r.data);status.textContent='تأكد الحفظ بعد إعادة قراءة الخيارات.';
    },!Object.keys(dirty).length);
    btn('إغلاق الخيارات',()=>{end();list();});
  }
  async function stage(field,value){const r=await rpc('set',{field,value});if(base[field].value===value)delete dirty[field];else dirty[field]=value;draw(r.data);}
  list();
  let key='';
  setInterval(()=>{if(mode!=='list'||pane.hidden||body.disabled)return;const next=controls().map(name).filter(s=>/\d[:：]\d|[٠-٩]:[٠-٩]/.test(s)).join('|')+Math.floor(Date.now()/60000);if(key!==next){key=next;list();}},2500);
})();
