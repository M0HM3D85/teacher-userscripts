// ==UserScript==
// @name         Teams Plus — مدير الحصص الذكي
// @namespace    M0HM3D85
// @version      0.5.3
// @author       Mohammed Almalki (M0HM3D85)
// @copyright    2026, Mohammed Almalki (M0HM3D85)
// @license      All Rights Reserved
// @homepageURL  https://greasyfork.org/en/users/1636459-m0hm3d85
// @supportURL   https://github.com/M0HM3D85/teacher-userscripts/issues
// @description  التقويم وإدارة الفصل والمشاركة وسجل الحضور والتقارير
// @match        https://outlook.office.com/hosted/calendar/*
// @match        https://teams.microsoft.com/meetingOptions/*
// @match        https://teams.microsoft.com/*
// @match        https://teams.cloud.microsoft/*
// @grant        GM_listValues
// @grant        GM_notification
// @grant        GM_openInTab
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_xmlhttpRequest
// @connect      raw.githubusercontent.com
// @updateURL    https://raw.githubusercontent.com/M0HM3D85/teacher-userscripts/feature/teams-plus-calendar-v010/scripts/teams-plus/teams-plus.user.js
// @downloadURL  https://raw.githubusercontent.com/M0HM3D85/teacher-userscripts/feature/teams-plus-calendar-v010/scripts/teams-plus/teams-plus.user.js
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
  function clear(id) {for(const k of ['request','reply','target','verify','opened','worker']) GM_deleteValue(slot(id,k));}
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
            // Observed 2026-12-03: Teams may keep the save button enabled after a successful save, so a
            // timeout here is not a failure; the re-read after the reload is the real confirmation.
            await sleepUntil(()=>!enabled(save)||!save.isConnected||/تم الحفظ|تم حفظ|saved/i.test(document.body.innerText),10000).catch(()=>{});
            checked();put(id,'verify',{n:req.n,values:req.values});location.reload();return;
          }
        }
        checked();put(id,'reply',{n:req.n,data:readFields(),choices});
      }catch(e){if(target())put(id,'reply',{n:req.n,error:e.message});}
      finally{busy=false;}
    },180);
  }
  // The options page now routes on the URL hash, so a #tp01= marker breaks it ("something went
  // wrong"). The calendar records the target URL in storage; this tab claims the newest session
  // for its own URL and keeps the claim in sessionStorage across the reload after saving.
  if(optionURL(new URL(location.href))){
    const legacy=location.hash.match(/^#\/?tp01=([a-f0-9-]{36})$/)?.[1];
    const here=canonical(new URL(location.href)),kept=sessionStorage.getItem('tp01');
    if(legacy){runWorker(legacy);return;}
    if(kept&&get(kept,'target')===here){runWorker(kept);return;}
    (async()=>{
      const me=crypto.randomUUID();
      for(let i=0;i<60;i++){
        const ids=GM_listValues().map(k=>k.match(/^tp01:([a-f0-9-]{36}):target$/)?.[1]).filter(id=>id&&get(id,'target')===here&&!get(id,'worker')&&Date.now()-(get(id,'opened')||0)<120000);
        if(ids.length){
          const id=ids.sort((a,b)=>(get(b,'opened')||0)-(get(a,'opened')||0))[0];put(id,'worker',me);await pause(350);
          if(get(id,'worker')===me){sessionStorage.setItem('tp01',id);runWorker(id);return;}
        }
        await pause(250);
      }
    })();
    return;
  }
// Offline workbook helpers: read Excel cells by column and write an OOXML workbook with text cells.
const enc = new TextEncoder();
const dec = new TextDecoder();
const esc = value => String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function colName(n){let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}
function zip(files){
  const pieces=[],directory=[];let offset=0;
  const block=(size,signature)=>{const buf=new Uint8Array(size);const v=new DataView(buf.buffer);v.setUint32(0,signature,true);return {buf,u16:(i,n)=>v.setUint16(i,n,true),u32:(i,n)=>v.setUint32(i,n,true)};};
  for(const [path,xml] of Object.entries(files)){
    const data=enc.encode(xml),nm=enc.encode(path);let crc=-1;
    for(const byte of data){crc^=byte;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
    crc=(crc^-1)>>>0;
    const h=block(30,0x04034b50);h.u16(4,20);h.u32(14,crc);h.u32(18,data.length);h.u32(22,data.length);h.u16(26,nm.length);
    pieces.push(h.buf,nm,data);
    const c=block(46,0x02014b50);c.u16(4,20);c.u16(6,20);c.u32(16,crc);c.u32(20,data.length);c.u32(24,data.length);c.u16(28,nm.length);c.u32(42,offset);
    directory.push(c.buf,nm);offset+=30+nm.length+data.length;
  }
  const tail=block(22,0x06054b50),n=Object.keys(files).length;
  tail.u16(8,n);tail.u16(10,n);tail.u32(12,directory.reduce((a,x)=>a+x.length,0));tail.u32(16,offset);
  return new Blob([...pieces,...directory,tail.buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function workbook(sheets){
  const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkg='http://schemas.openxmlformats.org/package/2006/relationships';
  const entries=Object.entries(sheets), files={};
  files['[Content_Types].xml']='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+entries.map((_,i)=>'<Override PartName="/xl/worksheets/s'+i+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>';
  files['_rels/.rels']='<Relationships xmlns="'+pkg+'"><Relationship Id="r0" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  files['xl/workbook.xml']='<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+entries.map(([name],i)=>'<sheet name="'+esc(name)+'" sheetId="'+(i+1)+'" r:id="r'+i+'"/>').join('')+'</sheets></workbook>';
  files['xl/_rels/workbook.xml.rels']='<Relationships xmlns="'+pkg+'">'+entries.map((_,i)=>'<Relationship Id="r'+i+'" Type="'+rel+'/worksheet" Target="worksheets/s'+i+'.xml"/>').join('')+'</Relationships>';
  entries.forEach(([,rows],i)=>{files['xl/worksheets/s'+i+'.xml']='<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews><sheetData>'+rows.map((row,r)=>'<row r="'+(r+1)+'">'+row.map((v,c)=>'<c r="'+colName(c)+(r+1)+'" t="inlineStr"><is><t xml:space="preserve">'+esc(v)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>';});
  return zip(files);
}
/* sax-js 1.6.1 — https://github.com/isaacs/sax-js
# Blue Oak Model License

Version 1.0.0

## Purpose

This license gives everyone as much permission to work with
this software as possible, while protecting contributors
from liability.

## Acceptance

In order to receive this license, you must agree to its
rules.  The rules of this license are both obligations
under that agreement and conditions to your license.
You must not do anything with this software that triggers
a rule that you cannot or will not follow.

## Copyright

Each contributor licenses you to do everything with this
software that would otherwise infringe that contributor's
copyright in it.

## Notices

You must ensure that everyone who gets a copy of
any part of this software from you, with or without
changes, also gets the text of this license or a link to
<https://blueoakcouncil.org/license/1.0.0>.

## Excuse

If anyone notifies you in writing that you have not
complied with [Notices](#notices), you can keep your
license by taking all practical steps to comply within 30
days after the notice.  If you do not do so, your license
ends immediately.

## Patent

Each contributor licenses you to do everything with this
software that would otherwise infringe any patent claims
they can license or become able to license.

## Reliability

No contributor can revoke this license.

## No Liability

***As far as the law allows, this software comes as is,
without any warranty or condition, and no contributor
will be liable to anyone for any damages related to this
software or this license, under any kind of legal claim.***

*/
const workbookSax = {};
;(function (sax) {
  // wrapper for non-node envs
  sax.parser = function (strict, opt) {
    return new SAXParser(strict, opt)
  }
  sax.SAXParser = SAXParser
  sax.SAXStream = SAXStream
  sax.createStream = createStream

  // When we pass the MAX_BUFFER_LENGTH position, start checking for buffer overruns.
  // When we check, schedule the next check for MAX_BUFFER_LENGTH - (max(buffer lengths)),
  // since that's the earliest that a buffer overrun could occur.  This way, checks are
  // as rare as required, but as often as necessary to ensure never crossing this bound.
  // Furthermore, buffers are only tested at most once per write(), so passing a very
  // large string into write() might have undesirable effects, but this is manageable by
  // the caller, so it is assumed to be safe.  Thus, a call to write() may, in the extreme
  // edge case, result in creating at most one complete copy of the string passed in.
  // Set to Infinity to have unlimited buffers.
  sax.MAX_BUFFER_LENGTH = 64 * 1024

  var buffers = [
    'comment',
    'sgmlDecl',
    'textNode',
    'tagName',
    'doctype',
    'procInstName',
    'procInstBody',
    'entity',
    'attribName',
    'attribValue',
    'cdata',
    'script',
  ]

  sax.EVENTS = [
    'text',
    'processinginstruction',
    'sgmldeclaration',
    'doctype',
    'comment',
    'opentagstart',
    'attribute',
    'opentag',
    'closetag',
    'opencdata',
    'cdata',
    'closecdata',
    'error',
    'end',
    'ready',
    'script',
    'opennamespace',
    'closenamespace',
  ]

  function SAXParser(strict, opt) {
    if (!(this instanceof SAXParser)) {
      return new SAXParser(strict, opt)
    }

    var parser = this
    clearBuffers(parser)
    parser.q = parser.c = ''
    parser.bufferCheckPosition = sax.MAX_BUFFER_LENGTH
    parser.encoding = null;
    parser.opt = opt || {}
    parser.opt.lowercase = parser.opt.lowercase || parser.opt.lowercasetags
    parser.looseCase = parser.opt.lowercase ? 'toLowerCase' : 'toUpperCase'
    parser.opt.maxEntityCount = parser.opt.maxEntityCount || 512
    parser.opt.maxEntityDepth = parser.opt.maxEntityDepth || 4
    parser.entityCount = parser.entityDepth = 0
    parser.tags = []
    parser.closed = parser.closedRoot = parser.sawRoot = false
    parser.tag = parser.error = null
    parser.strict = !!strict
    parser.noscript = !!(strict || parser.opt.noscript)
    parser.state = S.BEGIN
    parser.strictEntities = parser.opt.strictEntities
    parser.ENTITIES =
      parser.strictEntities ?
        Object.create(sax.XML_ENTITIES)
      : Object.create(sax.ENTITIES)
    parser.attribList = []

    // namespaces form a prototype chain.
    // it always points at the current tag,
    // which protos to its parent tag.
    if (parser.opt.xmlns) {
      parser.ns = Object.create(rootNS)
    }

    // disallow unquoted attribute values if not otherwise configured
    // and strict mode is true
    if (parser.opt.unquotedAttributeValues === undefined) {
      parser.opt.unquotedAttributeValues = !strict
    }

    // mostly just for error reporting
    parser.trackPosition = parser.opt.position !== false
    if (parser.trackPosition) {
      parser.position = parser.line = parser.column = 0
    }
    emit(parser, 'onready')
  }

  if (!Object.create) {
    Object.create = function (o) {
      function F() {}
      F.prototype = o
      var newf = new F()
      return newf
    }
  }

  if (!Object.keys) {
    Object.keys = function (o) {
      var a = []
      for (var i in o) if (o.hasOwnProperty(i)) a.push(i)
      return a
    }
  }

  function checkBufferLength(parser) {
    var maxAllowed = Math.max(sax.MAX_BUFFER_LENGTH, 10)
    var maxActual = 0
    for (var i = 0, l = buffers.length; i < l; i++) {
      var len = parser[buffers[i]].length
      if (len > maxAllowed) {
        // Text/cdata nodes can get big, and since they're buffered,
        // we can get here under normal conditions.
        // Avoid issues by emitting the text node now,
        // so at least it won't get any bigger.
        switch (buffers[i]) {
          case 'textNode':
            closeText(parser)
            break

          case 'cdata':
            emitNode(parser, 'oncdata', parser.cdata)
            parser.cdata = ''
            break

          case 'script':
            emitNode(parser, 'onscript', parser.script)
            parser.script = ''
            break

          default:
            error(parser, 'Max buffer length exceeded: ' + buffers[i])
        }
      }
      maxActual = Math.max(maxActual, len)
    }
    // schedule the next check for the earliest possible buffer overrun.
    var m = sax.MAX_BUFFER_LENGTH - maxActual
    parser.bufferCheckPosition = m + parser.position
  }

  function clearBuffers(parser) {
    for (var i = 0, l = buffers.length; i < l; i++) {
      parser[buffers[i]] = ''
    }
  }

  function flushBuffers(parser) {
    closeText(parser)
    if (parser.cdata !== '') {
      emitNode(parser, 'oncdata', parser.cdata)
      parser.cdata = ''
    }
    if (parser.script !== '') {
      emitNode(parser, 'onscript', parser.script)
      parser.script = ''
    }
  }

  SAXParser.prototype = {
    end: function () {
      end(this)
    },
    write: write,
    resume: function () {
      this.error = null
      return this
    },
    close: function () {
      return this.write(null)
    },
    flush: function () {
      flushBuffers(this)
    },
  }

  var Stream
  try {
    Stream = require('stream').Stream
  } catch (ex) {
    Stream = function () {}
  }
  if (!Stream) Stream = function () {}

  var streamWraps = sax.EVENTS.filter(function (ev) {
    return ev !== 'error' && ev !== 'end'
  })

  function createStream(strict, opt) {
    return new SAXStream(strict, opt)
  }

  function determineBufferEncoding(data, isEnd) {
    // BOM-based detection is the most reliable signal when present.
    if (data.length >= 2) {
      if (data[0] === 0xff && data[1] === 0xfe) {
        return 'utf-16le'
      }

      if (data[0] === 0xfe && data[1] === 0xff) {
        return 'utf-16be'
      }
    }

    if (data.length >= 3 && data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) {
      return 'utf8'
    }

    if (data.length >= 4) {
      // XML documents without a BOM still start with "<?xml", which is enough
      // to distinguish UTF-16LE/BE from UTF-8 by looking at the zero bytes.
      if (data[0] === 0x3c && data[1] === 0x00 && data[2] === 0x3f && data[3] === 0x00) {
        return 'utf-16le'
      }

      if (data[0] === 0x00 && data[1] === 0x3c && data[2] === 0x00 && data[3] === 0x3f) {
        return 'utf-16be'
      }

      return 'utf8'
    }

    return isEnd ? 'utf8' : null
  }

  function SAXStream(strict, opt) {
    if (!(this instanceof SAXStream)) {
      return new SAXStream(strict, opt)
    }

    Stream.apply(this)

    this._parser = new SAXParser(strict, opt)
    this.writable = true
    this.readable = true

    var me = this

    this._parser.onend = function () {
      me.emit('end')
    }

    this._parser.onerror = function (er) {
      me.emit('error', er)

      // if didn't throw, then means error was handled.
      // go ahead and clear error, so we can write again.
      me._parser.error = null
    }

    this._decoder = null
    this._decoderBuffer = null
    streamWraps.forEach(function (ev) {
      Object.defineProperty(me, 'on' + ev, {
        get: function () {
          return me._parser['on' + ev]
        },
        set: function (h) {
          if (!h) {
            me.removeAllListeners(ev)
            me._parser['on' + ev] = h
            return h
          }
          me.on(ev, h)
        },
        enumerable: true,
        configurable: false,
      })
    })
  }

  SAXStream.prototype = Object.create(Stream.prototype, {
    constructor: {
      value: SAXStream,
    },
  })

  SAXStream.prototype._decodeBuffer = function (data, isEnd) {
    if (this._decoderBuffer) {
      // Keep incomplete leading bytes until we have enough data to infer the
      // stream encoding, then decode the buffered prefix together with the next chunk.
      data = Buffer.concat([this._decoderBuffer, data])
      this._decoderBuffer = null
    }

    if (!this._decoder) {
      var encoding = determineBufferEncoding(data, isEnd)
      if (!encoding) {
        // A very short first chunk may not contain enough bytes to detect the
        // encoding yet, so defer decoding until the next write/end call.
        this._decoderBuffer = data
        return ''
      }

      // Store the detected transport encoding so strict mode can compare it
      // with the optional encoding declared in the XML prolog later on.
      this._parser.encoding = encoding
      this._decoder = new TextDecoder(encoding)
    }

    return this._decoder.decode(data, { stream: !isEnd })
  }

  SAXStream.prototype.write = function (data) {
    if (
      typeof Buffer === 'function' &&
      typeof Buffer.isBuffer === 'function' &&
      Buffer.isBuffer(data)
    ) {
      data = this._decodeBuffer(data, false)
    } else if (this._decoderBuffer) {
      // Flush any buffered binary prefix before handling a string chunk.
      // This only matters if the caller mixes Buffer and string writes (used in test).
      var remaining = this._decodeBuffer(Buffer.alloc(0), true)
      if (remaining) {
        this._parser.write(remaining)
        this.emit('data', remaining)
      }
    }

    this._parser.write(data.toString())
    this.emit('data', data)
    return true
  }

  SAXStream.prototype.end = function (chunk) {
    if (chunk && chunk.length) {
      this.write(chunk)
    }
    // Flush any remaining decoded data from the TextDecoder
    if (this._decoderBuffer) {
      var finalChunk = this._decodeBuffer(Buffer.alloc(0), true)
      if (finalChunk) {
        this._parser.write(finalChunk)
        this.emit('data', finalChunk)
      }
    } else if (this._decoder) {
      var remaining = this._decoder.decode()
      if (remaining) {
        this._parser.write(remaining)
        this.emit('data', remaining)
      }
    }
    this._parser.end()
    return true
  }

  SAXStream.prototype.on = function (ev, handler) {
    var me = this
    if (!me._parser['on' + ev] && streamWraps.indexOf(ev) !== -1) {
      me._parser['on' + ev] = function () {
        var args =
          arguments.length === 1 ?
            [arguments[0]]
          : Array.apply(null, arguments)
        args.splice(0, 0, ev)
        me.emit.apply(me, args)
      }
    }

    return Stream.prototype.on.call(me, ev, handler)
  }

  // this really needs to be replaced with character classes.
  // XML allows all manner of ridiculous numbers and digits.
  var CDATAre = /^\[CDATA\[$/i
  var DOCTYPEre = /^DOCTYPE$/i
  var XML_NAMESPACE = 'http://www.w3.org/XML/1998/namespace'
  var XMLNS_NAMESPACE = 'http://www.w3.org/2000/xmlns/'
  var rootNS = { xml: XML_NAMESPACE, xmlns: XMLNS_NAMESPACE }

  // http://www.w3.org/TR/REC-xml/#NT-NameStartChar
  // This implementation works on strings, a single character at a time
  // as such, it cannot ever support astral-plane characters (10000-EFFFF)
  // without a significant breaking change to either this  parser, or the
  // JavaScript language.  Implementation of an emoji-capable xml parser
  // is left as an exercise for the reader.
  var nameStart =
    /[:_A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD]/

  var nameBody =
    /[:_A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u00B7\u0300-\u036F\u203F-\u2040.\d-]/

  var entityStart =
    /[#:_A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD]/
  var entityBody =
    /[#:_A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u00B7\u0300-\u036F\u203F-\u2040.\d-]/

  function isWhitespace(c) {
    return c === ' ' || c === '\n' || c === '\r' || c === '\t'
  }

  function isQuote(c) {
    return c === '"' || c === "'"
  }

  function isAttribEnd(c) {
    return c === '>' || isWhitespace(c)
  }

  function isMatch(regex, c) {
    return regex.test(c)
  }

  function notMatch(regex, c) {
    return !isMatch(regex, c)
  }

  var S = 0
  sax.STATE = {
    BEGIN: S++, // leading byte order mark or whitespace
    BEGIN_WHITESPACE: S++, // leading whitespace
    TEXT: S++, // general stuff
    TEXT_ENTITY: S++, // &amp and such.
    OPEN_WAKA: S++, // <
    SGML_DECL: S++, // <!BLARG
    SGML_DECL_QUOTED: S++, // <!BLARG foo "bar
    DOCTYPE: S++, // <!DOCTYPE
    DOCTYPE_QUOTED: S++, // <!DOCTYPE "//blah
    DOCTYPE_DTD: S++, // <!DOCTYPE "//blah" [ ...
    DOCTYPE_DTD_QUOTED: S++, // <!DOCTYPE "//blah" [ "foo
    COMMENT_STARTING: S++, // <!-
    COMMENT: S++, // <!--
    COMMENT_ENDING: S++, // <!-- blah -
    COMMENT_ENDED: S++, // <!-- blah --
    CDATA: S++, // <![CDATA[ something
    CDATA_ENDING: S++, // ]
    CDATA_ENDING_2: S++, // ]]
    PROC_INST: S++, // <?hi
    PROC_INST_BODY: S++, // <?hi there
    PROC_INST_ENDING: S++, // <?hi "there" ?
    OPEN_TAG: S++, // <strong
    OPEN_TAG_SLASH: S++, // <strong /
    ATTRIB: S++, // <a
    ATTRIB_NAME: S++, // <a foo
    ATTRIB_NAME_SAW_WHITE: S++, // <a foo _
    ATTRIB_VALUE: S++, // <a foo=
    ATTRIB_VALUE_QUOTED: S++, // <a foo="bar
    ATTRIB_VALUE_CLOSED: S++, // <a foo="bar"
    ATTRIB_VALUE_UNQUOTED: S++, // <a foo=bar
    ATTRIB_VALUE_ENTITY_Q: S++, // <foo bar="&quot;"
    ATTRIB_VALUE_ENTITY_U: S++, // <foo bar=&quot
    CLOSE_TAG: S++, // </a
    CLOSE_TAG_SAW_WHITE: S++, // </a   >
    SCRIPT: S++, // <script> ...
    SCRIPT_ENDING: S++, // <script> ... <
  }

  sax.XML_ENTITIES = Object.assign(Object.create(null), {
    amp: '&',
    gt: '>',
    lt: '<',
    quot: '"',
    apos: "'",
  })

  sax.ENTITIES = Object.assign(Object.create(null), {
    amp: '&',
    gt: '>',
    lt: '<',
    quot: '"',
    apos: "'",
    AElig: 198,
    Aacute: 193,
    Acirc: 194,
    Agrave: 192,
    Aring: 197,
    Atilde: 195,
    Auml: 196,
    Ccedil: 199,
    ETH: 208,
    Eacute: 201,
    Ecirc: 202,
    Egrave: 200,
    Euml: 203,
    Iacute: 205,
    Icirc: 206,
    Igrave: 204,
    Iuml: 207,
    Ntilde: 209,
    Oacute: 211,
    Ocirc: 212,
    Ograve: 210,
    Oslash: 216,
    Otilde: 213,
    Ouml: 214,
    THORN: 222,
    Uacute: 218,
    Ucirc: 219,
    Ugrave: 217,
    Uuml: 220,
    Yacute: 221,
    aacute: 225,
    acirc: 226,
    aelig: 230,
    agrave: 224,
    aring: 229,
    atilde: 227,
    auml: 228,
    ccedil: 231,
    eacute: 233,
    ecirc: 234,
    egrave: 232,
    eth: 240,
    euml: 235,
    iacute: 237,
    icirc: 238,
    igrave: 236,
    iuml: 239,
    ntilde: 241,
    oacute: 243,
    ocirc: 244,
    ograve: 242,
    oslash: 248,
    otilde: 245,
    ouml: 246,
    szlig: 223,
    thorn: 254,
    uacute: 250,
    ucirc: 251,
    ugrave: 249,
    uuml: 252,
    yacute: 253,
    yuml: 255,
    copy: 169,
    reg: 174,
    nbsp: 160,
    iexcl: 161,
    cent: 162,
    pound: 163,
    curren: 164,
    yen: 165,
    brvbar: 166,
    sect: 167,
    uml: 168,
    ordf: 170,
    laquo: 171,
    not: 172,
    shy: 173,
    macr: 175,
    deg: 176,
    plusmn: 177,
    sup1: 185,
    sup2: 178,
    sup3: 179,
    acute: 180,
    micro: 181,
    para: 182,
    middot: 183,
    cedil: 184,
    ordm: 186,
    raquo: 187,
    frac14: 188,
    frac12: 189,
    frac34: 190,
    iquest: 191,
    times: 215,
    divide: 247,
    OElig: 338,
    oelig: 339,
    Scaron: 352,
    scaron: 353,
    Yuml: 376,
    fnof: 402,
    circ: 710,
    tilde: 732,
    Alpha: 913,
    Beta: 914,
    Gamma: 915,
    Delta: 916,
    Epsilon: 917,
    Zeta: 918,
    Eta: 919,
    Theta: 920,
    Iota: 921,
    Kappa: 922,
    Lambda: 923,
    Mu: 924,
    Nu: 925,
    Xi: 926,
    Omicron: 927,
    Pi: 928,
    Rho: 929,
    Sigma: 931,
    Tau: 932,
    Upsilon: 933,
    Phi: 934,
    Chi: 935,
    Psi: 936,
    Omega: 937,
    alpha: 945,
    beta: 946,
    gamma: 947,
    delta: 948,
    epsilon: 949,
    zeta: 950,
    eta: 951,
    theta: 952,
    iota: 953,
    kappa: 954,
    lambda: 955,
    mu: 956,
    nu: 957,
    xi: 958,
    omicron: 959,
    pi: 960,
    rho: 961,
    sigmaf: 962,
    sigma: 963,
    tau: 964,
    upsilon: 965,
    phi: 966,
    chi: 967,
    psi: 968,
    omega: 969,
    thetasym: 977,
    upsih: 978,
    piv: 982,
    ensp: 8194,
    emsp: 8195,
    thinsp: 8201,
    zwnj: 8204,
    zwj: 8205,
    lrm: 8206,
    rlm: 8207,
    ndash: 8211,
    mdash: 8212,
    lsquo: 8216,
    rsquo: 8217,
    sbquo: 8218,
    ldquo: 8220,
    rdquo: 8221,
    bdquo: 8222,
    dagger: 8224,
    Dagger: 8225,
    bull: 8226,
    hellip: 8230,
    permil: 8240,
    prime: 8242,
    Prime: 8243,
    lsaquo: 8249,
    rsaquo: 8250,
    oline: 8254,
    frasl: 8260,
    euro: 8364,
    image: 8465,
    weierp: 8472,
    real: 8476,
    trade: 8482,
    alefsym: 8501,
    larr: 8592,
    uarr: 8593,
    rarr: 8594,
    darr: 8595,
    harr: 8596,
    crarr: 8629,
    lArr: 8656,
    uArr: 8657,
    rArr: 8658,
    dArr: 8659,
    hArr: 8660,
    forall: 8704,
    part: 8706,
    exist: 8707,
    empty: 8709,
    nabla: 8711,
    isin: 8712,
    notin: 8713,
    ni: 8715,
    prod: 8719,
    sum: 8721,
    minus: 8722,
    lowast: 8727,
    radic: 8730,
    prop: 8733,
    infin: 8734,
    ang: 8736,
    and: 8743,
    or: 8744,
    cap: 8745,
    cup: 8746,
    int: 8747,
    there4: 8756,
    sim: 8764,
    cong: 8773,
    asymp: 8776,
    ne: 8800,
    equiv: 8801,
    le: 8804,
    ge: 8805,
    sub: 8834,
    sup: 8835,
    nsub: 8836,
    sube: 8838,
    supe: 8839,
    oplus: 8853,
    otimes: 8855,
    perp: 8869,
    sdot: 8901,
    lceil: 8968,
    rceil: 8969,
    lfloor: 8970,
    rfloor: 8971,
    lang: 9001,
    rang: 9002,
    loz: 9674,
    spades: 9824,
    clubs: 9827,
    hearts: 9829,
    diams: 9830,
  })

  Object.keys(sax.ENTITIES).forEach(function (key) {
    var e = sax.ENTITIES[key]
    var s = typeof e === 'number' ? String.fromCharCode(e) : e
    sax.ENTITIES[key] = s
  })

  for (var s in sax.STATE) {
    sax.STATE[sax.STATE[s]] = s
  }

  // shorthand
  S = sax.STATE

  function emit(parser, event, data) {
    parser[event] && parser[event](data)
  }

  function getDeclaredEncoding(body) {
    var match = body && body.match(/(?:^|\s)encoding\s*=\s*(['"])([^'"]+)\1/i)
    return match ? match[2] : null
  }

  function normalizeEncodingName(encoding) {
    if (!encoding) {
      return null
    }

    return encoding.toLowerCase().replace(/[^a-z0-9]/g, '')
  }

  function encodingsMatch(detectedEncoding, declaredEncoding) {
    const detected = normalizeEncodingName(detectedEncoding)
    const declared = normalizeEncodingName(declaredEncoding)

    if (!detected || !declared) {
      return true
    }

    if (declared === 'utf16') {
      return detected === 'utf16le' || detected === 'utf16be'
    }

    return detected === declared
  }

  function validateXmlDeclarationEncoding(parser, data) {
    if (
      !parser.strict ||
      !parser.encoding ||
      !data ||
      data.name !== 'xml'
    ) {
      return
    }

    var declaredEncoding = getDeclaredEncoding(data.body)
    if (
      declaredEncoding &&
      !encodingsMatch(parser.encoding, declaredEncoding)
    ) {
      strictFail(
        parser,
        'XML declaration encoding ' +
          declaredEncoding +
          ' does not match detected stream encoding ' +
          parser.encoding.toUpperCase()
      )
    }
  }

  function emitNode(parser, nodeType, data) {
    if (parser.textNode) closeText(parser)
    emit(parser, nodeType, data)
  }

  function closeText(parser) {
    parser.textNode = textopts(parser.opt, parser.textNode)
    if (parser.textNode) emit(parser, 'ontext', parser.textNode)
    parser.textNode = ''
  }

  function textopts(opt, text) {
    if (opt.trim) text = text.trim()
    if (opt.normalize) text = text.replace(/\s+/g, ' ')
    return text
  }

  function error(parser, er) {
    closeText(parser)
    if (parser.trackPosition) {
      er +=
        '\nLine: ' +
        parser.line +
        '\nColumn: ' +
        parser.column +
        '\nChar: ' +
        parser.c
    }
    er = new Error(er)
    parser.error = er
    emit(parser, 'onerror', er)
    return parser
  }

  function end(parser) {
    if (parser.sawRoot && !parser.closedRoot)
      strictFail(parser, 'Unclosed root tag')
    if (
      parser.state !== S.BEGIN &&
      parser.state !== S.BEGIN_WHITESPACE &&
      parser.state !== S.TEXT
    ) {
      error(parser, 'Unexpected end')
    }
    closeText(parser)
    parser.c = ''
    parser.closed = true
    emit(parser, 'onend')
    SAXParser.call(parser, parser.strict, parser.opt)
    return parser
  }

  function strictFail(parser, message) {
    if (typeof parser !== 'object' || !(parser instanceof SAXParser)) {
      throw new Error('bad call to strictFail')
    }
    if (parser.strict) {
      error(parser, message)
    }
  }

  function newTag(parser) {
    if (!parser.strict) parser.tagName = parser.tagName[parser.looseCase]()
    var parent = parser.tags[parser.tags.length - 1] || parser
    var tag = (parser.tag = { name: parser.tagName, attributes: {} })

    // will be overridden if tag contails an xmlns="foo" or xmlns:foo="bar"
    if (parser.opt.xmlns) {
      tag.ns = parent.ns
    }
    parser.attribList.length = 0
    emitNode(parser, 'onopentagstart', tag)
  }

  function qname(name, attribute) {
    var i = name.indexOf(':')
    var qualName = i < 0 ? ['', name] : name.split(':')
    var prefix = qualName[0]
    var local = qualName[1]

    // <x "xmlns"="http://foo">
    if (attribute && name === 'xmlns') {
      prefix = 'xmlns'
      local = ''
    }

    return { prefix: prefix, local: local }
  }

  function attrib(parser) {
    if (!parser.strict) {
      parser.attribName = parser.attribName[parser.looseCase]()
    }

    if (
      parser.attribList.indexOf(parser.attribName) !== -1 ||
      parser.tag.attributes.hasOwnProperty(parser.attribName)
    ) {
      parser.attribName = parser.attribValue = ''
      return
    }

    if (parser.opt.xmlns) {
      var qn = qname(parser.attribName, true)
      var prefix = qn.prefix
      var local = qn.local

      if (prefix === 'xmlns') {
        // namespace binding attribute. push the binding into scope
        if (local === 'xml' && parser.attribValue !== XML_NAMESPACE) {
          strictFail(
            parser,
            'xml: prefix must be bound to ' +
              XML_NAMESPACE +
              '\n' +
              'Actual: ' +
              parser.attribValue
          )
        } else if (
          local === 'xmlns' &&
          parser.attribValue !== XMLNS_NAMESPACE
        ) {
          strictFail(
            parser,
            'xmlns: prefix must be bound to ' +
              XMLNS_NAMESPACE +
              '\n' +
              'Actual: ' +
              parser.attribValue
          )
        } else {
          var tag = parser.tag
          var parent = parser.tags[parser.tags.length - 1] || parser
          if (tag.ns === parent.ns) {
            tag.ns = Object.create(parent.ns)
          }
          tag.ns[local] = parser.attribValue
        }
      }

      // defer onattribute events until all attributes have been seen
      // so any new bindings can take effect. preserve attribute order
      // so deferred events can be emitted in document order
      parser.attribList.push([parser.attribName, parser.attribValue])
    } else {
      // in non-xmlns mode, we can emit the event right away
      parser.tag.attributes[parser.attribName] = parser.attribValue
      emitNode(parser, 'onattribute', {
        name: parser.attribName,
        value: parser.attribValue,
      })
    }

    parser.attribName = parser.attribValue = ''
  }

  function openTag(parser, selfClosing) {
    if (parser.opt.xmlns) {
      // emit namespace binding events
      var tag = parser.tag

      // add namespace info to tag
      var qn = qname(parser.tagName)
      tag.prefix = qn.prefix
      tag.local = qn.local
      tag.uri = tag.ns[qn.prefix] || ''

      if (tag.prefix && !tag.uri) {
        strictFail(
          parser,
          'Unbound namespace prefix: ' + JSON.stringify(parser.tagName)
        )
        tag.uri = qn.prefix
      }

      var parent = parser.tags[parser.tags.length - 1] || parser
      if (tag.ns && parent.ns !== tag.ns) {
        Object.keys(tag.ns).forEach(function (p) {
          emitNode(parser, 'onopennamespace', {
            prefix: p,
            uri: tag.ns[p],
          })
        })
      }

      // handle deferred onattribute events
      // Note: do not apply default ns to attributes:
      //   http://www.w3.org/TR/REC-xml-names/#defaulting
      for (var i = 0, l = parser.attribList.length; i < l; i++) {
        var nv = parser.attribList[i]
        var name = nv[0]
        var value = nv[1]
        var qualName = qname(name, true)
        var prefix = qualName.prefix
        var local = qualName.local
        var uri = prefix === '' ? '' : tag.ns[prefix] || ''
        var a = {
          name: name,
          value: value,
          prefix: prefix,
          local: local,
          uri: uri,
        }

        // if there's any attributes with an undefined namespace,
        // then fail on them now.
        if (prefix && prefix !== 'xmlns' && !uri) {
          strictFail(
            parser,
            'Unbound namespace prefix: ' + JSON.stringify(prefix)
          )
          a.uri = prefix
        }
        parser.tag.attributes[name] = a
        emitNode(parser, 'onattribute', a)
      }
      parser.attribList.length = 0
    }

    parser.tag.isSelfClosing = !!selfClosing

    // process the tag
    parser.sawRoot = true
    parser.tags.push(parser.tag)
    emitNode(parser, 'onopentag', parser.tag)
    if (!selfClosing) {
      // special case for <script> in non-strict mode.
      if (!parser.noscript && parser.tagName.toLowerCase() === 'script') {
        parser.state = S.SCRIPT
      } else {
        parser.state = S.TEXT
      }
      parser.tag = null
      parser.tagName = ''
    }
    parser.attribName = parser.attribValue = ''
    parser.attribList.length = 0
  }

  function closeTag(parser) {
    if (!parser.tagName) {
      strictFail(parser, 'Weird empty close tag.')
      parser.textNode += '</>'
      parser.state = S.TEXT
      return
    }

    if (parser.script) {
      if (parser.tagName !== 'script') {
        parser.script += '</' + parser.tagName + '>'
        parser.tagName = ''
        parser.state = S.SCRIPT
        return
      }
      emitNode(parser, 'onscript', parser.script)
      parser.script = ''
    }

    // first make sure that the closing tag actually exists.
    // <a><b></c></b></a> will close everything, otherwise.
    var t = parser.tags.length
    var tagName = parser.tagName
    if (!parser.strict) {
      tagName = tagName[parser.looseCase]()
    }
    var closeTo = tagName
    while (t--) {
      var close = parser.tags[t]
      if (close.name !== closeTo) {
        // fail the first time in strict mode
        strictFail(parser, 'Unexpected close tag')
      } else {
        break
      }
    }

    // didn't find it.  we already failed for strict, so just abort.
    if (t < 0) {
      strictFail(parser, 'Unmatched closing tag: ' + parser.tagName)
      parser.textNode += '</' + parser.tagName + '>'
      parser.state = S.TEXT
      return
    }
    parser.tagName = tagName
    var s = parser.tags.length
    while (s-- > t) {
      var tag = (parser.tag = parser.tags.pop())
      parser.tagName = parser.tag.name
      emitNode(parser, 'onclosetag', parser.tagName)

      var x = {}
      for (var i in tag.ns) {
        x[i] = tag.ns[i]
      }

      var parent = parser.tags[parser.tags.length - 1] || parser
      if (parser.opt.xmlns && tag.ns !== parent.ns) {
        // remove namespace bindings introduced by tag
        Object.keys(tag.ns).forEach(function (p) {
          var n = tag.ns[p]
          emitNode(parser, 'onclosenamespace', { prefix: p, uri: n })
        })
      }
    }
    if (t === 0) parser.closedRoot = true
    parser.tagName = parser.attribValue = parser.attribName = ''
    parser.attribList.length = 0
    parser.state = S.TEXT
  }

  function parseEntity(parser) {
    var entity = parser.entity
    var entityLC = entity.toLowerCase()
    var num
    var numStr = ''

    if (parser.ENTITIES[entity]) {
      return parser.ENTITIES[entity]
    }
    if (parser.ENTITIES[entityLC]) {
      return parser.ENTITIES[entityLC]
    }
    entity = entityLC
    if (entity.charAt(0) === '#') {
      if (entity.charAt(1) === 'x') {
        entity = entity.slice(2)
        num = parseInt(entity, 16)
        numStr = num.toString(16)
      } else {
        entity = entity.slice(1)
        num = parseInt(entity, 10)
        numStr = num.toString(10)
      }
    }
    entity = entity.replace(/^0+/, '')
    if (
      isNaN(num) ||
      numStr.toLowerCase() !== entity ||
      num < 0 ||
      num > 0x10ffff ||
      !isXmlChar(num)
    ) {
      strictFail(parser, 'Invalid character entity')
      return '&' + parser.entity + ';'
    }

    return String.fromCodePoint(num)
  }

  // Returns true if `num` is a code point that matches the XML `Char`
  // production, false otherwise. Character references that resolve to a
  // character outside this range (e.g. surrogates or restricted control
  // characters) are not well-formed.
  // https://www.w3.org/TR/REC-xml/#NT-Char
  // https://www.w3.org/TR/REC-xml/#wf-Legalchar
  function isXmlChar(num) {
    return (
      num === 0x9 ||
      num === 0xa ||
      num === 0xd ||
      (num >= 0x20 && num <= 0xd7ff) ||
      (num >= 0xe000 && num <= 0xfffd) ||
      (num >= 0x10000 && num <= 0x10ffff)
    )
  }

  function beginWhiteSpace(parser, c) {
    if (c === '<') {
      parser.state = S.OPEN_WAKA
      parser.startTagPosition = parser.position
    } else if (!isWhitespace(c)) {
      // have to process this as a text node.
      // weird, but happens.
      strictFail(parser, 'Non-whitespace before first tag.')
      parser.textNode = c
      parser.state = S.TEXT
    }
  }

  function charAt(chunk, i) {
    var result = ''
    if (i < chunk.length) {
      result = chunk.charAt(i)
    }
    return result
  }

  function write(chunk) {
    var parser = this
    if (this.error) {
      throw this.error
    }
    if (parser.closed) {
      return error(
        parser,
        'Cannot write after close. Assign an onready handler.'
      )
    }
    if (chunk === null) {
      return end(parser)
    }
    if (typeof chunk === 'object') {
      chunk = chunk.toString()
    }
    var i = 0
    var c = ''
    while (true) {
      c = charAt(chunk, i++)
      parser.c = c

      if (!c) {
        break
      }

      if (parser.trackPosition) {
        parser.position++
        if (c === '\n') {
          parser.line++
          parser.column = 0
        } else {
          parser.column++
        }
      }

      switch (parser.state) {
        case S.BEGIN:
          parser.state = S.BEGIN_WHITESPACE
          if (c === '\uFEFF') {
            continue
          }
          beginWhiteSpace(parser, c)
          continue

        case S.BEGIN_WHITESPACE:
          beginWhiteSpace(parser, c)
          continue

        case S.TEXT:
          if (parser.sawRoot && !parser.closedRoot) {
            var starti = i - 1
            while (c && c !== '<' && c !== '&') {
              c = charAt(chunk, i++)
              if (c && parser.trackPosition) {
                parser.position++
                if (c === '\n') {
                  parser.line++
                  parser.column = 0
                } else {
                  parser.column++
                }
              }
            }
            parser.textNode += chunk.substring(starti, i - 1)
          }
          if (
            c === '<' &&
            !(parser.sawRoot && parser.closedRoot && !parser.strict)
          ) {
            parser.state = S.OPEN_WAKA
            parser.startTagPosition = parser.position
          } else {
            if (
              !isWhitespace(c) &&
              (!parser.sawRoot || parser.closedRoot)
            ) {
              strictFail(parser, 'Text data outside of root node.')
            }
            if (c === '&') {
              parser.state = S.TEXT_ENTITY
            } else {
              parser.textNode += c
            }
          }
          continue

        case S.SCRIPT:
          // only non-strict
          if (c === '<') {
            parser.state = S.SCRIPT_ENDING
          } else {
            parser.script += c
          }
          continue

        case S.SCRIPT_ENDING:
          if (c === '/') {
            parser.state = S.CLOSE_TAG
          } else {
            parser.script += '<' + c
            parser.state = S.SCRIPT
          }
          continue

        case S.OPEN_WAKA:
          // either a /, ?, !, or text is coming next.
          if (c === '!') {
            parser.state = S.SGML_DECL
            parser.sgmlDecl = ''
          } else if (isWhitespace(c)) {
            // wait for it...
          } else if (isMatch(nameStart, c)) {
            parser.state = S.OPEN_TAG
            parser.tagName = c
          } else if (c === '/') {
            parser.state = S.CLOSE_TAG
            parser.tagName = ''
          } else if (c === '?') {
            parser.state = S.PROC_INST
            parser.procInstName = parser.procInstBody = ''
          } else {
            strictFail(parser, 'Unencoded <')
            // if there was some whitespace, then add that in.
            if (parser.startTagPosition + 1 < parser.position) {
              var pad = parser.position - parser.startTagPosition
              c = new Array(pad).join(' ') + c
            }
            parser.textNode += '<' + c
            parser.state = S.TEXT
          }
          continue

        case S.SGML_DECL:
          if (parser.sgmlDecl + c === '--') {
            parser.state = S.COMMENT
            parser.comment = ''
            parser.sgmlDecl = ''
            continue
          }

          if (
            parser.doctype &&
            parser.doctype !== true &&
            parser.sgmlDecl
          ) {
            parser.state = S.DOCTYPE_DTD
            parser.doctype += '<!' + parser.sgmlDecl + c
            parser.sgmlDecl = ''
          } else if (CDATAre.test(parser.sgmlDecl + c)) {
            emitNode(parser, 'onopencdata')
            parser.state = S.CDATA
            parser.sgmlDecl = ''
            parser.cdata = ''
          } else if (DOCTYPEre.test(parser.sgmlDecl + c)) {
            parser.state = S.DOCTYPE
            if (parser.doctype || parser.sawRoot) {
              strictFail(
                parser,
                'Inappropriately located doctype declaration'
              )
            }
            parser.doctype = ''
            parser.sgmlDecl = ''
          } else if (c === '>') {
            emitNode(parser, 'onsgmldeclaration', parser.sgmlDecl)
            parser.sgmlDecl = ''
            parser.state = S.TEXT
          } else if (isQuote(c)) {
            parser.state = S.SGML_DECL_QUOTED
            parser.sgmlDecl += c
          } else {
            parser.sgmlDecl += c
          }
          continue

        case S.SGML_DECL_QUOTED:
          if (c === parser.q) {
            parser.state = S.SGML_DECL
            parser.q = ''
          }
          parser.sgmlDecl += c
          continue

        case S.DOCTYPE:
          if (c === '>') {
            parser.state = S.TEXT
            emitNode(parser, 'ondoctype', parser.doctype)
            parser.doctype = true // just remember that we saw it.
          } else {
            parser.doctype += c
            if (c === '[') {
              parser.state = S.DOCTYPE_DTD
            } else if (isQuote(c)) {
              parser.state = S.DOCTYPE_QUOTED
              parser.q = c
            }
          }
          continue

        case S.DOCTYPE_QUOTED:
          parser.doctype += c
          if (c === parser.q) {
            parser.q = ''
            parser.state = S.DOCTYPE
          }
          continue

        case S.DOCTYPE_DTD:
          if (c === ']') {
            parser.doctype += c
            parser.state = S.DOCTYPE
          } else if (c === '<') {
            parser.state = S.OPEN_WAKA
            parser.startTagPosition = parser.position
          } else if (isQuote(c)) {
            parser.doctype += c
            parser.state = S.DOCTYPE_DTD_QUOTED
            parser.q = c
          } else {
            parser.doctype += c
          }
          continue

        case S.DOCTYPE_DTD_QUOTED:
          parser.doctype += c
          if (c === parser.q) {
            parser.state = S.DOCTYPE_DTD
            parser.q = ''
          }
          continue

        case S.COMMENT:
          if (c === '-') {
            parser.state = S.COMMENT_ENDING
          } else {
            parser.comment += c
          }
          continue

        case S.COMMENT_ENDING:
          if (c === '-') {
            parser.state = S.COMMENT_ENDED
            parser.comment = textopts(parser.opt, parser.comment)
            if (parser.comment) {
              emitNode(parser, 'oncomment', parser.comment)
            }
            parser.comment = ''
          } else {
            parser.comment += '-' + c
            parser.state = S.COMMENT
          }
          continue

        case S.COMMENT_ENDED:
          if (c !== '>') {
            strictFail(parser, 'Malformed comment')
            // allow <!-- blah -- bloo --> in non-strict mode,
            // which is a comment of " blah -- bloo "
            parser.comment += '--' + c
            parser.state = S.COMMENT
          } else if (parser.doctype && parser.doctype !== true) {
            parser.state = S.DOCTYPE_DTD
          } else {
            parser.state = S.TEXT
          }
          continue

        case S.CDATA:
          var starti = i - 1
          while (c && c !== ']') {
            c = charAt(chunk, i++)
            if (c && parser.trackPosition) {
              parser.position++
              if (c === '\n') {
                parser.line++
                parser.column = 0
              } else {
                parser.column++
              }
            }
          }
          parser.cdata += chunk.substring(starti, i - 1)
          if (c === ']') {
            parser.state = S.CDATA_ENDING
          }
          continue

        case S.CDATA_ENDING:
          if (c === ']') {
            parser.state = S.CDATA_ENDING_2
          } else {
            parser.cdata += ']' + c
            parser.state = S.CDATA
          }
          continue

        case S.CDATA_ENDING_2:
          if (c === '>') {
            if (parser.cdata) {
              emitNode(parser, 'oncdata', parser.cdata)
            }
            emitNode(parser, 'onclosecdata')
            parser.cdata = ''
            parser.state = S.TEXT
          } else if (c === ']') {
            parser.cdata += ']'
          } else {
            parser.cdata += ']]' + c
            parser.state = S.CDATA
          }
          continue

        case S.PROC_INST:
          if (c === '?') {
            parser.state = S.PROC_INST_ENDING
          } else if (isWhitespace(c)) {
            parser.state = S.PROC_INST_BODY
          } else {
            parser.procInstName += c
          }
          continue

        case S.PROC_INST_BODY:
          if (!parser.procInstBody && isWhitespace(c)) {
            continue
          } else if (c === '?') {
            parser.state = S.PROC_INST_ENDING
          } else {
            parser.procInstBody += c
          }
          continue

        case S.PROC_INST_ENDING:
          if (c === '>') {
            const procInstEndData = {
              name: parser.procInstName,
              body: parser.procInstBody,
            }
            validateXmlDeclarationEncoding(parser, procInstEndData)
            emitNode(parser, 'onprocessinginstruction', procInstEndData)
            parser.procInstName = parser.procInstBody = ''
            parser.state = S.TEXT
          } else {
            parser.procInstBody += '?' + c
            parser.state = S.PROC_INST_BODY
          }
          continue

        case S.OPEN_TAG:
          if (isMatch(nameBody, c)) {
            parser.tagName += c
          } else {
            newTag(parser)
            if (c === '>') {
              openTag(parser)
            } else if (c === '/') {
              parser.state = S.OPEN_TAG_SLASH
            } else {
              if (!isWhitespace(c)) {
                strictFail(parser, 'Invalid character in tag name')
              }
              parser.state = S.ATTRIB
            }
          }
          continue

        case S.OPEN_TAG_SLASH:
          if (c === '>') {
            openTag(parser, true)
            closeTag(parser)
          } else {
            strictFail(
              parser,
              'Forward-slash in opening tag not followed by >'
            )
            parser.state = S.ATTRIB
          }
          continue

        case S.ATTRIB:
          // haven't read the attribute name yet.
          if (isWhitespace(c)) {
            continue
          } else if (c === '>') {
            openTag(parser)
          } else if (c === '/') {
            parser.state = S.OPEN_TAG_SLASH
          } else if (isMatch(nameStart, c)) {
            parser.attribName = c
            parser.attribValue = ''
            parser.state = S.ATTRIB_NAME
          } else {
            strictFail(parser, 'Invalid attribute name')
          }
          continue

        case S.ATTRIB_NAME:
          if (c === '=') {
            parser.state = S.ATTRIB_VALUE
          } else if (c === '>') {
            strictFail(parser, 'Attribute without value')
            parser.attribValue = parser.attribName
            attrib(parser)
            openTag(parser)
          } else if (isWhitespace(c)) {
            parser.state = S.ATTRIB_NAME_SAW_WHITE
          } else if (isMatch(nameBody, c)) {
            parser.attribName += c
          } else {
            strictFail(parser, 'Invalid attribute name')
          }
          continue

        case S.ATTRIB_NAME_SAW_WHITE:
          if (c === '=') {
            parser.state = S.ATTRIB_VALUE
          } else if (isWhitespace(c)) {
            continue
          } else {
            strictFail(parser, 'Attribute without value')
            parser.tag.attributes[parser.attribName] = ''
            parser.attribValue = ''
            emitNode(parser, 'onattribute', {
              name: parser.attribName,
              value: '',
            })
            parser.attribName = ''
            if (c === '>') {
              openTag(parser)
            } else if (isMatch(nameStart, c)) {
              parser.attribName = c
              parser.state = S.ATTRIB_NAME
            } else {
              strictFail(parser, 'Invalid attribute name')
              parser.state = S.ATTRIB
            }
          }
          continue

        case S.ATTRIB_VALUE:
          if (isWhitespace(c)) {
            continue
          } else if (isQuote(c)) {
            parser.q = c
            parser.state = S.ATTRIB_VALUE_QUOTED
          } else {
            if (!parser.opt.unquotedAttributeValues) {
              error(parser, 'Unquoted attribute value')
            }
            parser.state = S.ATTRIB_VALUE_UNQUOTED
            parser.attribValue = c
          }
          continue

        case S.ATTRIB_VALUE_QUOTED:
          if (c !== parser.q) {
            if (c === '&') {
              parser.state = S.ATTRIB_VALUE_ENTITY_Q
            } else {
              parser.attribValue += c
            }
            continue
          }
          attrib(parser)
          parser.q = ''
          parser.state = S.ATTRIB_VALUE_CLOSED
          continue

        case S.ATTRIB_VALUE_CLOSED:
          if (isWhitespace(c)) {
            parser.state = S.ATTRIB
          } else if (c === '>') {
            openTag(parser)
          } else if (c === '/') {
            parser.state = S.OPEN_TAG_SLASH
          } else if (isMatch(nameStart, c)) {
            strictFail(parser, 'No whitespace between attributes')
            parser.attribName = c
            parser.attribValue = ''
            parser.state = S.ATTRIB_NAME
          } else {
            strictFail(parser, 'Invalid attribute name')
          }
          continue

        case S.ATTRIB_VALUE_UNQUOTED:
          if (!isAttribEnd(c)) {
            if (c === '&') {
              parser.state = S.ATTRIB_VALUE_ENTITY_U
            } else {
              parser.attribValue += c
            }
            continue
          }
          attrib(parser)
          if (c === '>') {
            openTag(parser)
          } else {
            parser.state = S.ATTRIB
          }
          continue

        case S.CLOSE_TAG:
          if (!parser.tagName) {
            if (isWhitespace(c)) {
              continue
            } else if (notMatch(nameStart, c)) {
              if (parser.script) {
                parser.script += '</' + c
                parser.state = S.SCRIPT
              } else {
                strictFail(parser, 'Invalid tagname in closing tag.')
              }
            } else {
              parser.tagName = c
            }
          } else if (c === '>') {
            closeTag(parser)
          } else if (isMatch(nameBody, c)) {
            parser.tagName += c
          } else if (parser.script) {
            parser.script += '</' + parser.tagName + c
            parser.tagName = ''
            parser.state = S.SCRIPT
          } else {
            if (!isWhitespace(c)) {
              strictFail(parser, 'Invalid tagname in closing tag')
            }
            parser.state = S.CLOSE_TAG_SAW_WHITE
          }
          continue

        case S.CLOSE_TAG_SAW_WHITE:
          if (isWhitespace(c)) {
            continue
          }
          if (c === '>') {
            closeTag(parser)
          } else {
            strictFail(parser, 'Invalid characters in closing tag')
          }
          continue

        case S.TEXT_ENTITY:
        case S.ATTRIB_VALUE_ENTITY_Q:
        case S.ATTRIB_VALUE_ENTITY_U:
          var returnState
          var buffer
          switch (parser.state) {
            case S.TEXT_ENTITY:
              returnState = S.TEXT
              buffer = 'textNode'
              break

            case S.ATTRIB_VALUE_ENTITY_Q:
              returnState = S.ATTRIB_VALUE_QUOTED
              buffer = 'attribValue'
              break

            case S.ATTRIB_VALUE_ENTITY_U:
              returnState = S.ATTRIB_VALUE_UNQUOTED
              buffer = 'attribValue'
              break
          }

          if (c === ';') {
            var parsedEntity = parseEntity(parser)
            if (
              parser.opt.unparsedEntities &&
              !Object.values(sax.XML_ENTITIES).includes(parsedEntity)
            ) {
              if ((parser.entityCount += 1) > parser.opt.maxEntityCount) {
                error(
                  parser,
                  'Parsed entity count exceeds max entity count'
                )
              }

              if ((parser.entityDepth += 1) > parser.opt.maxEntityDepth) {
                error(
                  parser,
                  'Parsed entity depth exceeds max entity depth'
                )
              }

              parser.entity = ''
              parser.state = returnState
              parser.write(parsedEntity)
              parser.entityDepth -= 1
            } else {
              parser[buffer] += parsedEntity
              parser.entity = ''
              parser.state = returnState
            }
          } else if (
            isMatch(parser.entity.length ? entityBody : entityStart, c)
          ) {
            parser.entity += c
          } else {
            strictFail(parser, 'Invalid character in entity name')
            parser[buffer] += '&' + parser.entity + c
            parser.entity = ''
            parser.state = returnState
          }

          continue

        default: /* istanbul ignore next */ {
          throw new Error(parser, 'Unknown state: ' + parser.state)
        }
      }
    } // while

    if (parser.position >= parser.bufferCheckPosition) {
      checkBufferLength(parser)
    }
    return parser
  }

  /*! http://mths.be/fromcodepoint v0.1.0 by @mathias */
  /* istanbul ignore next */
  if (!String.fromCodePoint) {
    ;(function () {
      var stringFromCharCode = String.fromCharCode
      var floor = Math.floor
      var fromCodePoint = function () {
        var MAX_SIZE = 0x4000
        var codeUnits = []
        var highSurrogate
        var lowSurrogate
        var index = -1
        var length = arguments.length
        if (!length) {
          return ''
        }
        var result = ''
        while (++index < length) {
          var codePoint = Number(arguments[index])
          if (
            !isFinite(codePoint) || // `NaN`, `+Infinity`, or `-Infinity`
            codePoint < 0 || // not a valid Unicode code point
            codePoint > 0x10ffff || // not a valid Unicode code point
            floor(codePoint) !== codePoint // not an integer
          ) {
            throw RangeError('Invalid code point: ' + codePoint)
          }
          if (codePoint <= 0xffff) {
            // BMP code point
            codeUnits.push(codePoint)
          } else {
            // Astral code point; split in surrogate halves
            // http://mathiasbynens.be/notes/javascript-encoding#surrogate-formulae
            codePoint -= 0x10000
            highSurrogate = (codePoint >> 10) + 0xd800
            lowSurrogate = (codePoint % 0x400) + 0xdc00
            codeUnits.push(highSurrogate, lowSurrogate)
          }
          if (index + 1 === length || codeUnits.length > MAX_SIZE) {
            result += stringFromCharCode.apply(null, codeUnits)
            codeUnits.length = 0
          }
        }
        return result
      }
      /* istanbul ignore next */
      if (Object.defineProperty) {
        Object.defineProperty(String, 'fromCodePoint', {
          value: fromCodePoint,
          configurable: true,
          writable: true,
        })
      } else {
        String.fromCodePoint = fromCodePoint
      }
    })()
  }
})(workbookSax)

function visitWorkbookXml(text, open, close, chars) {
  const reader = workbookSax.parser(true, {strictEntities:true});
  reader.onopentag = tag => open(tag.name.split(':').pop(), tag.attributes);
  reader.onclosetag = qname => close(qname.split(':').pop());
  reader.ontext = chars;
  reader.oncdata = chars;
  reader.ondoctype = () => {throw Error('ملف Excel يحتوي تعريف XML غير مدعوم.');};
  reader.onerror = () => {throw Error('تعذر قراءة بنية XML داخل ملف Excel.');};
  reader.write(text).close();
}
async function readWorkbook(bytes){
  const data=new Uint8Array(bytes),v=new DataView(data.buffer),u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true);
  let end=data.length-22;while(end>=Math.max(0,data.length-65557)&&u32(end)!==0x06054b50)end--;
  if(end<0||u32(end)!==0x06054b50)throw Error('صيغة ملف Excel غير مدعومة.');
  const map=new Map();for(let i=0,p=u32(end+16);i<u16(end+10);i++){
    if(u32(p)!==0x02014b50)throw Error('تعذر قراءة فهرس الملف.');
    const n=u16(p+28);map.set(dec.decode(data.slice(p+46,p+46+n)),{method:u16(p+10),size:u32(p+20),out:u32(p+24),at:u32(p+42)});p+=46+n+u16(p+30)+u16(p+32);
  }
  let total=0;
  async function xml(path){const e=map.get(path);if(!e)return null;
    if(e.out>24e6||(total+=e.out)>64e6)throw Error('حجم بيانات المصنف كبير.');
    const p=e.at+30+u16(e.at+26)+u16(e.at+28),raw=data.slice(p,p+e.size);
    const str=e.method===0?dec.decode(raw):e.method===8?await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text():null;
    if(str===null)throw Error('ضغط Excel غير مدعوم.');return str;
  }
  const shared=[], paths=new Map(), names=new Map(), sheets=[];
  const ignore=()=>{};
  let inside=false, value='', phonetic=0;
  visitWorkbookXml(await xml('xl/sharedStrings.xml')||'<sst/>',(tag)=>{
    if(tag==='si')value='';
    if(tag==='rPh')phonetic++;
    if(tag==='t')inside=!phonetic;
  },tag=>{
    if(tag==='t')inside=false;
    if(tag==='rPh')phonetic--;
    if(tag==='si')shared.push(value);
  },text=>{if(inside)value+=text;});
  visitWorkbookXml(await xml('xl/_rels/workbook.xml.rels')||'<Relationships/>',(tag,a)=>{
    if(tag==='Relationship'&&a.Target)paths.set(a.Id,new URL(a.Target,'https://workbook.invalid/xl/workbook.xml').pathname.slice(1));
  },ignore,ignore);
  visitWorkbookXml(await xml('xl/workbook.xml')||'<workbook/>',(tag,a)=>{
    if(tag==='sheet')names.set(paths.get(a['r:id']),a.name);
  },ignore,ignore);
  for(const path of map.keys()){
    if(!/^xl\/worksheets\/[^/]+\.xml$/.test(path))continue;
    const rows=[];let row=null,cell=null,collect=false;
    visitWorkbookXml(await xml(path),(tag,a)=>{
      if(tag==='row')row=[];
      if(tag==='c'&&row){
        let n=0;for(const letter of (a.r||'').match(/^[A-Z]+/)?.[0]||'')n=n*26+letter.charCodeAt(0)-64;
        cell={index:n?n-1:row.length,type:a.t,text:''};
      }
      if(tag==='rPh')phonetic++;
      if(cell&&(tag==='v'||(tag==='t'&&cell.type==='inlineStr'&&!phonetic)))collect=true;
    },tag=>{
      if(tag==='rPh')phonetic--;
      if(tag==='v'||tag==='t')collect=false;
      if(tag==='c'&&cell&&row){row[cell.index]=cell.type==='s'?shared[Number(cell.text)]||'':cell.text;cell=null;}
      if(tag==='row'&&row){rows.push(row);row=null;}
    },text=>{if(collect&&cell)cell.text+=text;});
    rows.sheetName=names.get(path)||'';sheets.push(rows);
  }
  return sheets;
}
function delimited(str){
  const lines=str.replace(/^\ufeff/,'').split(/\r?\n/),sample=lines.slice(0,40);
  const sep=['\t',',',';'].sort((a,b)=>Math.max(...sample.map(s=>s.split(b).length))-Math.max(...sample.map(s=>s.split(a).length)))[0];
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<str.length;i++){const c=str[i];if(c==='"'){if(quoted&&str[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
    else if(!quoted&&c===sep){row.push(cell.trim());cell='';}
    else if(!quoted&&c==='\n'){row.push(cell.trim());rows.push(row);cell='';row=[];}else cell+=c;}
  if(quoted)throw Error('ملف CSV يحتوي حقلًا غير مغلق.');row.push(cell.trim());rows.push(row);return rows;
}
async function fileSheets(file){
  if(file.size>25e6)throw Error('الحد الأقصى 25 ميجابايت.');const b=await file.arrayBuffer();if(new Uint8Array(b)[0]===80)return readWorkbook(b);
  const a=new Uint8Array(b);return [delimited(new TextDecoder(a[0]===255&&a[1]===254?'utf-16le':a[0]===254&&a[1]===255?'utf-16be':'utf-8').decode(b))];
}
// Shared classroom data. Separate keys keep concurrent event appends from overwriting one another.
const pre='teams-plus:v1:',db=(k,d=null)=>GM_getValue(pre+k,d),save=(k,v)=>GM_setValue(pre+k,v);
const uid=()=>crypto.randomUUID(),now=()=>Date.now(),emailRE=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const keyText=s=>String(s??'').trim().toLowerCase().replace(/[\u200e\u200f\ufeff]/g,'');
const clock=t=>t?new Date(t).toLocaleString('ar-SA-u-ca-gregory-nu-latn',{hour12:false}):'';
const dayKey=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
function sessionKeys(){return GM_listValues().filter(k=>k.startsWith(pre+'lesson:')).map(k=>GM_getValue(k)).sort((a,b)=>b.start-a.start);}
function calendarLesson(item,day=new Date()){
  const start=new Date(day);start.setHours(Math.floor(item.start/60),item.start%60,0,0);
  const end=new Date(day);end.setHours(Math.floor(item.end/60),item.end%60,0,0);
  const id=dayKey(day)+'|'+item.start+'|'+item.title;
  return db('lesson:'+id)||{id,title:item.title,start:+start,end:+end,day:dayKey(day),students:[],group:'',state:'جاهزة',created:Date.now()};
}
const eventCache=new Map();
function events(id){
  if(writer&&current?.id===id&&eventCache.has(id))return eventCache.get(id);
  const prefix=pre+'event:'+id+'|';
  const all=GM_listValues().filter(k=>k.startsWith(prefix)).map(k=>GM_getValue(k)).filter(Boolean).sort((a,b)=>a.t-b.t||(a.order||0)-(b.order||0)||a.eid.localeCompare(b.eid));if(writer&&current?.id===id)eventCache.set(id,all);return all;
}
let lastLog=0,order=0;
function log(s,type,who='',note='',source='لوحة المعلم',at=now()){
  const e={eid:uid(),t:at,order:++order,type,who,note,source};save('event:'+s.id+'|'+e.eid,e);if(writer&&eventCache.has(s.id))eventCache.get(s.id).push(e);lastLog=now();return e;
}
function upload(accept,run){const f=document.createElement('input');f.type='file';f.accept=accept;f.onchange=()=>{if(f.files[0])Promise.resolve(run(f.files[0])).catch(e=>notice(e.message));};f.click();}
function download(file,blob){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}
function csv(rows){const safe=v=>{let s=String(v??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};return new Blob(['\uFEFF',rows.map(r=>r.map(safe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});}
const aliases={name:['اسم الطالب','الطالب','الاسم','student name','name','full name'],email:['البريد التعليمي','البريد الإلكتروني','البريد الالكتروني','البريد','email','e-mail','student email'],group:['الفصل','الشعبة','الصف','class','section','group']};
function rosterSheetHints(rows){
  let best={header:0,score:-1,cols:{}};for(const [i,r] of rows.slice(0,40).entries()){
    const cols=Object.fromEntries(Object.entries(aliases).map(([k,names])=>[k,r.findIndex(c=>names.includes(keyText(c)))]));
    const score=(cols.email>=0?4:0)+(cols.name>=0?3:0)+(cols.group>=0?2:0);
    if(score>best.score)best={header:i,score,cols};
  }
  return best;
}
function mapRoster(rows,header,cols,fixed){
  if(cols.name<0||cols.email<0)throw Error('اختر عمود الاسم وعمود البريد.');
  if(cols.group<0&&!fixed.trim())throw Error('اختر عمود الفصل أو اكتب اسم الفصل لهذا الملف.');
  const assigned=[cols.name,cols.email,cols.group].filter(x=>x>=0);if(new Set(assigned).size!==assigned.length)throw Error('اختر عمودًا مختلفًا لكل حقل.');
  const students=new Map(),issues=[];let duplicates=0;const conflict=new Set();
  for(let i=header+1;i<rows.length;i++){const row=rows[i];if(!row?.some(x=>String(x??'').trim()))continue;
    const name=String(row[cols.name]||'').trim(),email=keyText(row[cols.email]),group=String(cols.group>=0?row[cols.group]||'':fixed).trim();
    if(!name||!emailRE.test(email)||!group){issues.push([i+1,!name?'اسم فارغ':!emailRE.test(email)?'بريد غير صالح':'فصل فارغ']);continue;}
    const prev=students.get(email);if(prev){if(prev.name!==name||prev.group!==group){conflict.add(email);issues.push([i+1,'البريد مرتبط باسم أو فصل آخر']);}else duplicates++;continue;}
    students.set(email,{name,email,group});
  }
  return {students:[...students.values()],issues,duplicates,conflict:conflict.size};
}
function templateFile(asExcel){
  const rows=[['اسم الطالب','البريد الإلكتروني','الفصل'],['طالب تجريبي','student1@example.invalid','الأول أ'],['طالب آخر','student2@example.invalid','الأول أ']];
  download(asExcel?'قالب-الطلاب.xlsx':'قالب-الطلاب.csv',asExcel?workbook({'الطلاب':rows}):csv(rows));
}
function rosterWizard(sheets){
  if(!sheets.length)throw Error('لم يُعثر على ورقة بيانات.');
  const hints=sheets.map(rosterSheetHints);let which=hints.reduce((best,h,i)=>h.score>hints[best].score?i:best,0);
  const dialog=element('dialog',rootBox);dialog.dir='rtl';dialog.addEventListener('close',()=>dialog.remove());
  let header,cols,fixed='',method='merge',state;
  const reset=()=>{header=hints[which].header;cols={...hints[which].cols};state=null;};reset();
  function draw(){
    dialog.replaceChildren();element('h3',dialog,'استيراد كشف الطلاب');
    element('p',dialog,'اختر ورقة البيانات وصف العناوين، ثم حدّد عمود الاسم والبريد. إذا كان الملف لفصل واحد فاكتب اسم الفصل. تُقرأ الأعمدة المختارة فقط.');
    const line=(title)=>{const l=element('label',dialog);l.style.display='block';element('span',l,title+' ');return l;};
    select(line('ورقة البيانات'),sheets.map((r,i)=>[String(i),(r.sheetName||'ورقة '+(i+1))+' · '+r.length+' صف']),String(which),v=>{which=Number(v);reset();draw();});
    const rows=sheets[which];const inp=element('input',line('رقم صف العناوين'));inp.type='number';inp.min='1';inp.max=String(Math.max(1,rows.length));inp.value=String(header+1);inp.onchange=()=>{header=Math.max(0,Math.min(rows.length-1,Number(inp.value)-1||0));cols={...rosterSheetHints([rows[header]||[]]).cols};draw();};
    const hdr=rows[header]||[],names=Array.from({length:hdr.length},(_,i)=>[String(i),colName(i)+' · '+String(hdr[i]||'بلا عنوان').slice(0,80)]);
    function chooser(field,label){select(line(label),[['-1',field==='group'?'كتابة اسم الفصل يدويًا':'حدد عمودًا'],...names],String(cols[field]),v=>{cols[field]=Number(v);draw();});}
    chooser('name','اسم الطالب *');chooser('email','البريد التعليمي *');chooser('group','الفصل');
    if(cols.group<0){const field=element('input',line('اسم الفصل لجميع الصفوف *'));field.value=fixed;field.placeholder='مثل الأول المتوسط أ';field.oninput=()=>{fixed=field.value;state=null;preview.textContent='أعد المعاينة بعد التعديل.';apply.disabled=true;};}
    select(line('طريقة التحديث'),[['merge','إضافة وتحديث مع الاحتفاظ ببقية الطلاب'],['replace','استبدال الكشف الحالي بعد المعاينة']],method,v=>{method=v;draw();});
    const preview=element('div',dialog);state=null;
    function inspect(){
      state=mapRoster(rows,header,cols,fixed);const old=db('students',[]),before=new Map(old.map(p=>[p.email,p])),incoming=new Set(state.students.map(p=>p.email));
      const groups=new Map();for(const p of state.students)groups.set(p.group,(groups.get(p.group)||0)+1);
      preview.replaceChildren();element('p',preview,'صالح '+state.students.length+' · مكرر مطابق '+state.duplicates+' · صفوف بها ملاحظات '+state.issues.length);
      element('p',preview,[...groups].map(([g,n])=>g+' ('+n+')').join(' · '));
      element('p',preview,'جديد '+state.students.filter(x=>!before.has(x.email)).length+' · تحديث '+state.students.filter(x=>before.has(x.email)&&(before.get(x.email).group!==x.group||before.get(x.email).name!==x.name)).length+' · إزالة '+(method==='replace'?old.filter(x=>!incoming.has(x.email)).length:0));
      for(const st of state.students.slice(0,5))element('p',preview,[st.name,st.email,st.group].join(' · '));
      if(state.issues.length){element('p',preview,state.issues.slice(0,4).map(([i,reason])=>'صف '+i+' · '+reason).join(' / '));action(preview,'تحميل ملاحظات الصفوف',()=>download('مراجعة-الكشف.csv',csv([['صف الملف','الملاحظة'],...state.issues])));}
      if(state.conflict)element('p',preview,'صحّح البريد المرتبط بأكثر من هوية قبل الاعتماد.');
      apply.disabled=!state.students.length||!!state.conflict;
    }
    action(dialog,'معاينة البيانات',inspect);
    const apply=action(dialog,'اعتماد الاستيراد',async()=>{if(!state||!state.students.length||state.conflict)return;
      if(!await ask('اعتماد '+state.students.length+' طالبًا'+(state.issues.length?' وتجاوز الصفوف الناقصة':'')+(method==='replace'?' واستبدال الكشف الحالي':'')+'؟'))return;
      const roster=method==='merge'?new Map(db('students',[]).map(p=>[p.email,p])):new Map();for(const p of state.students)roster.set(p.email,p);
      save('students',[...roster.values()]);dialog.close();notice('تم حفظ '+roster.size+' طالبًا على الجهاز.');render();
    },true);
    action(dialog,'إلغاء',()=>dialog.close());
  }
  draw();dialog.showModal();
}
function importRoster(){upload('.xlsx,.csv,.tsv',async f=>rosterWizard(await fileSheets(f)));}
async function chooseGroup(s,addresses=[],names=[]){
  const students=db('students',[]),groups=[...new Set(students.map(x=>x.group))].sort();
  if(!groups.length){await tell('استورد كشف الطلاب أولًا.');return;}
  const evidence=classEvidence(s,{emails:addresses,names}),hint=suggestClass(evidence),saved=s.seriesKey&&db('series:'+s.seriesKey);
  const pick=await choose('اختر فصل الحصة «'+s.title+'»',groups.map(g=>g+' · '+evidenceText(evidence.find(x=>x.group===g))),groups.indexOf(hint?.group||saved||s.group));
  if(pick==null)return;const group=groups[pick];if(!group)return;
  await applyGroup(s,group,'اختيار المعلم',true);
}
// Class detection compares the lesson with the imported rosters. An email is evidence of
// a student's account; a matching display name or a class name in the lesson title only
// suggests the class, so those wait for the teacher. Mixed or weak evidence never decides.
const nameKey=x=>norm(x).replace(/[إأآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/ـ/g,'').replace(/[^\p{L}\p{N} ]/gu,' ').replace(/\s+/g,' ').trim();
// Display names in Teams are usually shorter than the roster name: first name, maybe a
// father's name, and the family name. Compare tokens without بن/آل and the ال prefix.
const nameTokens=x=>{const out=[];for(const t of nameKey(x).split(' ')){if(['بن','بنت','ابن','ال'].includes(t))continue;const k=t.replace(/^ال(?=\S{2})/,'').replace(/^عبدال(?=\S)/,'عبد');if(out.at(-1)==='عبد')out[out.length-1]+=k;else out.push(k);}return out;};
function sameName(display,full){
  const a=nameTokens(display),b=nameTokens(full);if(a.length<2||a[0]!==b[0]||a.at(-1)!==b.at(-1))return false;
  let i=0;for(const t of b)if(t===a[i])i++;return i===a.length;
}
function classEvidence(s,{emails=[],names=[]}={}){
  const students=db('students',[]),mail=new Set(emails.map(keyText).filter(x=>emailRE.test(x)));
  const shown=[...new Set(names.map(nameKey).filter(x=>x.split(' ').length>=2))],title=' '+nameKey(s?.title||'')+' ';
  return [...new Set(students.map(x=>x.group))].map(group=>{
    const members=students.filter(p=>p.group===group);
    const byMail=members.filter(p=>mail.has(p.email)),rest=members.filter(p=>!mail.has(p.email));
    const byName=shown.filter(n=>rest.filter(p=>sameName(n,p.name)).length===1).length;
    const titled=title.includes(' '+nameKey(group)+' ');
    return {group,emails:byMail.length,names:byName,title:titled,score:byMail.length*3+byName*2+(titled?4:0)};
  }).sort((a,b)=>b.score-a.score);
}
function suggestClass(evidence){
  const [a,b]=evidence;if(!a?.score)return null;
  const enough=a.emails>=2||a.names>=3||a.title||a.emails+a.names>=3;
  return enough&&a.score>=2*(b?.score||0)?a:null;
}
const evidenceText=e=>!e?'لا تطابق':[e.emails&&e.emails+' بالبريد',e.names&&e.names+' بالاسم',e.title&&'العنوان'].filter(Boolean).join('، ')||'لا تطابق';
async function applyGroup(s,group,reason,confirmFirst=false){
  if(s.group===group)return;
  if(s.group&&events(s.id).length&&!await ask('تغيير الكشف المرجعي لهذه الحصة بعد بدء الرصد؟'))return;
  s.group=group;s.students=db('students',[]).filter(p=>p.group===group);s.classHint=null;save('lesson:'+s.id,s);
  log(s,'تحديد الفصل','',group+' · '+reason);
  if(s.seriesKey&&!db('series:'+s.seriesKey)&&(!confirmFirst||await ask('تذكر الفصل لهذه السلسلة؟')))save('series:'+s.seriesKey,group);
}
// Called with whatever the page shows: invitees in the event card or people in the meeting.
function detectClass(s,signals,auto){
  if(!s||s.group||s.approved||!db('students',[]).length)return;
  const evidence=classEvidence(s,signals),hint=suggestClass(evidence);
  if(!hint){if(s.classHint){s.classHint=null;save('lesson:'+s.id,s);}return;}
  const others=evidence.slice(1).some(x=>x.score);
  const size=db('students',[]).filter(p=>p.group===hint.group).length,rival=evidence[1]?.emails+evidence[1]?.names||0,matched=hint.emails+hint.names;
  if(auto&&(hint.emails>=2&&!others||matched>=Math.max(3,Math.min(8,size/2))&&rival*5<=matched)){
    applyGroup(s,hint.group,'مطابقة '+evidenceText(hint));notice('حُدد الفصل '+hint.group+' · '+evidenceText(hint)+'. يمكنك تغييره من بطاقة الحصة.');return;}
  const text=hint.group+' · '+evidenceText(hint)+(others?' · توجد مطابقات من فصول أخرى':'');
  if(s.classHint?.text!==text){s.classHint={group:hint.group,text};save('lesson:'+s.id,s);notice('يبدو أن الحصة لفصل '+hint.group+'. راجع الاقتراح في بطاقة الحصة.',true);}
}
// Smart lobby: people waiting carry only a display name (no video tile, no e-mail), so match the
// name against the lesson roster. A name match only labels the row and enables the one-tap
// "admit class" button with a confirmation; automatic admission still needs an e-mail match.
function lobbyMatch(p){
  const mail=identify(p),byMail=current.students.find(x=>x.email===mail);
  const present=new Set([...activeRows.values()].map(identify));
  if(byMail)return {kind:'mail',student:byMail,dup:present.has(byMail.email),text:'من الكشف'+(present.has(byMail.email)?' · موجود بالفعل في الاجتماع':'')};
  const hits=current.students.filter(x=>sameName(p.title,x.name));
  if(hits.length===1){const dup=present.has(hits[0].email);return {kind:'name',student:hits[0],dup,text:'يطابق اسم: '+hits[0].name+(dup?' · تنبيه: الطالب نفسه داخل الاجتماع':'')};}
  if(hits.length>1)return {kind:'many',text:'يشبه أكثر من طالب في الكشف'};
  return current.students.length?{kind:'outside',text:'ليس في كشف الفصل'}:{kind:'unknown',text:'غير متحقق · حدّد الفصل لمطابقة الأسماء'};
}
async function admitClass(titles){
  const fresh=()=>roster()?.lobby||[];const todo=titles.filter(t=>fresh().some(p=>p.title===t)&&!lobbyMatch(fresh().find(p=>p.title===t)).dup);
  if(!todo.length)throw Error('لم يعد في الانتظار طالب مطابق.');
  if(!await ask('قبول '+todo.length+' من طلاب الفصل؟\n'+todo.join('\n')))return;
  let done=0;
  for(const t of todo){const p=fresh().find(x=>x.title===t);const b=p&&buttonBy(ADMIT,p.el);if(!enabled(b))continue;b.click();done++;log(current,'طلب قبول يدوي',identify(p),t+' · قبول الفصل');await pause(450);}
  notice('أُرسل قبول '+done+' طالب.');await pause(300);sampleLive();render();
}
function classHintBox(){
  if(!current||current.group)return;
  const box=element('div',main);box.className='group';
  if(!db('students',[]).length){element('p',box,'الفصل غير محدد. استورد كشف الطلاب ليُقارن بالحاضرين.');return;}
  if(!current.classHint){element('p',box,'الفصل غير محدد. يقارن Teams Plus المدعوين والحاضرين بالكشوف.');action(box,'تحديد الفصل',async()=>{const r=sample||roster();await chooseGroup(current,[...(current.addresses||[]),...(r?.people||[]).map(identify)],(r?.people||[]).map(p=>p.title));render();});return;}
  element('p',box,'اقتراح الفصل: '+current.classHint.text);
  action(box,'فصل آخر',async()=>{const r=sample||roster();await chooseGroup(current,[...(current.addresses||[]),...(r?.people||[]).map(identify)],(r?.people||[]).map(p=>p.title));render();});
  action(box,'اعتماد '+current.classHint.group,async()=>{await applyGroup(current,current.classHint.group,'اقتراح أكده المعلم',true);render();});
}
function spanSummary(spans){let total=0,last=-Infinity;for(const [a,b] of spans.filter(x=>Number.isFinite(x[0])&&Number.isFinite(x[1])&&x[1]>=x[0]).sort((x,y)=>x[0]-y[0])){total+=Math.max(0,b-Math.max(a,last));last=Math.max(last,b);}return total;}
function makeReport(s){
  const all=events(s.id),official=db('official:'+s.id,[]),ids=db('identity',{}),resolve=x=>ids[x]||x;
  const spans=[],open=new Map(),undone=new Set(all.filter(e=>e.type==='تصحيح مشاركة').map(e=>e.note));
  // A short gap (the roster pane hidden while the chat is open, under two minutes) keeps a period whole
  // when the same account is seen again; the gap itself still appears in the review list.
  const SHORT_GAP=120000;let paused=new Map(),gapAt=0;
  function settle(t){if(paused.size&&t-gapAt>SHORT_GAP){for(const [p,a] of paused)spans.push({who:p,a:a.at,b:null,source:'فترة غير مكتملة'});paused=new Map();}}
  function flush(t,reason,closed=false){settle(Infinity);for(const [p,a] of open)spans.push({who:p,a:a.at,b:closed?t:null,source:reason});open.clear();}
  for(const e of all){const who=resolve(e.who);settle(e.t);
    if(e.type==='فجوة رصد'){
      // A lesson the teacher ended from Teams Plus closes every open period at that moment.
      if(e.note==='نهاية الحصة'){for(const [p,a] of paused)open.set(p,a);paused=new Map();flush(e.t,'نهاية الحصة',true);}
      else{settle(Infinity);paused=new Map(open);open.clear();gapAt=e.t;}}
    if(e.type==='دخول مرصود'&&!open.has(who)){if(paused.has(who)){open.set(who,{...paused.get(who),bridged:true});paused.delete(who);}else open.set(who,{at:e.t,source:e.source});}
    if(e.type==='خروج مرصود'&&open.has(who)){spans.push({who,a:open.get(who).at,b:e.t,source:(open.get(who).source==='رصد يدوي'?'رصد يدوي':'رصد محلي')+(open.get(who).bridged?' · تخللته فجوة قصيرة':'')});open.delete(who);}}
  flush(null,'خروج غير مرصود');
  const accounts=new Set([...s.students.map(p=>p.email),...spans.map(x=>x.who),...official.map(x=>x.who),...all.filter(e=>e.who).map(e=>resolve(e.who))]);
  const head=['اسم الطالب','البريد أو الحساب','الفصل','الحضور','أول دخول','آخر خروج','مدة الحضور المكتملة بالدقائق','مرات العودة','رفع اليد المرصود','المشاركات المعتمدة','التأخر بالدقائق','المغادرة المبكرة بالدقائق','المصدر'];
  const rows=[head],review=[['الحالة','التفاصيل']],timeRows=[['الحساب','الدخول','الخروج','المصدر']];
  const known=new Map(s.students.map(p=>[p.email,p]));
  const titles=db('names:'+s.id,{});
  const display=k=>known.get(k)?.name||titles[k]||k;
  for(const k of [...accounts].sort((a,b)=>display(a).localeCompare(display(b),'ar'))){
    const matched=official.filter(x=>x.who===k),live=spans.filter(x=>x.who===k),use=matched.length?matched:live,first=use.length?Math.min(...use.map(x=>x.a)):null;
    const closed=use.filter(x=>x.b),last=closed.length?Math.max(...closed.map(x=>x.b)):null,complete=use.length>0&&closed.length===use.length;
    const history=all.filter(e=>resolve(e.who)===k);
    rows.push([display(k),k,known.get(k)?.group||'',first?'حضر':s.approved&&official.length&&!db('official-skipped:'+s.id,0)?'غائب حسب التقرير المعتمد':'لم يرصد',clock(first),clock(last),+(spanSummary(use.map(x=>[x.a,x.b]))/60000).toFixed(1),Math.max(0,use.length-1),history.filter(e=>e.type==='رفع يد').length,history.filter(e=>e.type==='مشاركة'&&!undone.has(e.eid)).length,first?Math.max(0,Math.round((first-(s.reference||s.start))/60000)):'',complete&&s.end?Math.max(0,Math.round((s.end-last)/60000)):'',matched.length?'تقرير Teams':'الرصد المحلي']);
    for(const x of [...matched,...live])timeRows.push([display(k),clock(x.a),clock(x.b),x.source]);
    if(matched.length&&live.length&&Math.abs(spanSummary(matched.map(x=>[x.a,x.b]))-spanSummary(live.map(x=>[x.a,x.b])))>60000)review.push(['فرق مدة يتجاوز دقيقة',display(k)]);
    if(!known.has(k))review.push([emailRE.test(k)?'خارج الكشف':'هوية غير متحققة',display(k)]);
    if(use.some(x=>!x.b))review.push(['فترة غير مكتملة',display(k)]);
  }
  for(const e of all.filter(e=>e.type==='فجوة رصد'))review.push([e.type,clock(e.t)+' '+e.note]);
  if(db('official-skipped:'+s.id,0))review.push(['صفوف غير مقروءة بالتقرير',String(db('official-skipped:'+s.id))]);
  return {'ملخص الحصة':[['الحصة',s.title],['الفصل',s.group],['الموعد',clock(s.start)],['مرجع التأخر',clock(s.reference||s.start)],['حالة الكشف',s.approved?'معتمد':'مسودة'],['طلاب الكشف',s.students.length],['حضر من الكشف',rows.slice(1).filter(r=>known.has(r[1])&&r[3]==='حضر').length],['شارك من الطلاب',rows.slice(1).filter(r=>known.has(r[1])&&r[9]>0).length],['إجمالي المشاركات',rows.slice(1).reduce((a,r)=>a+r[9],0)]],'كشف الطلاب':rows,'فترات الحضور':timeRows,'سجل الأحداث':[['التوقيت','الحدث','الطالب','التفاصيل','المصدر'],...all.map(e=>[clock(e.t),e.type,display(resolve(e.who)),e.type==='تصحيح مشاركة'?'إلغاء مشاركة الساعة '+(clock(all.find(x=>x.eid===e.note)?.t)||'—'):e.note,e.source])],'المراجعة':review};
}
function attendanceTime(raw,s){
  const txt=String(raw||'').replace(/[٠-٩]/g,c=>c.charCodeAt(0)-1632).replace(/[\u200e\u200f]/g,'').replace(/،/g,',').replace(/ص\s*$/,'AM').replace(/م\s*$/,'PM').trim();
  const parts=txt.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})[, ]+(.+)$/);
  if(parts){const [,a,b,y,time]=parts;const year=y.length===2?'20'+y:y;
    const possible=[...new Set([[a,b],[b,a]].map(([day,month])=>{if(+day>31||+month>12)return NaN;const at=Date.parse(year+'/'+month+'/'+day+' '+time);const d=new Date(at);return d.getDate()===+day&&d.getMonth()+1===+month?at:NaN;}))].filter(Number.isFinite);
    const sameDay=possible.filter(t=>dayKey(new Date(t))===s.day);return sameDay.length===1?sameDay[0]:possible.length===1?possible[0]:NaN;
  }
  const num=Number(txt);if(num>20000&&num<100000){const dt=new Date(1899,11,30);dt.setDate(dt.getDate()+Math.floor(num));dt.setSeconds(Math.round((num%1)*86400));return +dt;}
  return Date.parse(txt);
}
function importAttendance(s){upload('.csv,.tsv,.xlsx',async file=>{
  const sheets=await fileSheets(file),out=[],seen=new Set();let failed=0;
  for(const rows of sheets){let cols=null;
    for(const r of rows){const labels=r.map(keyText),idx=re=>labels.findIndex(c=>re.test(c));
      const mail=idx(/^(البريد( الإلكتروني| الالكتروني| التعليمي)?|email|email address|participant id \(upn\)|معرف المشارك.*)$/i),join=idx(/^(join time|وقت الانضمام|وقت الدخول)$/),leave=idx(/^(leave time|وقت المغادرة|وقت الخروج)$/);
      if(mail>=0&&join>=0&&leave>=0){cols=[mail,join,leave];continue;}
      if(!r.some(Boolean)||r.filter(Boolean).length===1){cols=null;continue;}if(!cols)continue;
      const who=keyText(r[cols[0]]),parse=x=>attendanceTime(x,s),a=parse(r[cols[1]]),b=parse(r[cols[2]]);
      if(!emailRE.test(who)||!Number.isFinite(a)||!Number.isFinite(b)||b<a){failed++;continue;}
      const sig=JSON.stringify([who,a,b]);if(!seen.has(sig)){seen.add(sig);out.push({who,a,b,source:'تقرير Teams'});}
    }
  }
  if(out.length&&!out.some(x=>dayKey(new Date(x.a))===s.day))throw Error('تواريخ التقرير لا تطابق تاريخ الحصة المحددة.');
  if(!out.length)throw Error('لم تُقرأ فترات الدخول والخروج. يلزم جدول البريد ووقت الانضمام ووقت المغادرة. تحقق من تاريخ الملف وتنسيقه.');
  if(await ask('ربط '+out.length+' فترة بالحصة «'+s.title+'»؟\nأول توقيت مقروء '+clock(Math.min(...out.map(x=>x.a)))+'\nصفوف تعذر تفسيرها '+failed)){save('official:'+s.id,out);save('official-skipped:'+s.id,failed);s.approved=false;save('lesson:'+s.id,s);log(s,'استيراد التقرير','',String(out.length));render();}
});}
const onTeams=location.hostname.includes('teams.'),onCalendar=location.hostname==='outlook.office.com';
const live=()=>document.querySelector('#hangup-button')||Array.from(document.querySelectorAll('[role=toolbar] button')).find(e=>/^(مغادرة|leave)$/i.test(name(e)));
const els=(selector,scope=document)=>Array.from(scope.querySelectorAll(selector)).filter(visible);
const ADMIT=/^(قبول|admit|السماح بدخول)/i,DENY=/^(رفض|deny|reject)/i;
const buttonBy=(re,scope=document)=>els('button,[role=button],[role=menuitem],[role=menuitemcheckbox]',scope).find(e=>re.test(name(e)));
// Meeting video tiles carry the account e-mail in data-tid; use it only when the name matches exactly one tile.
function tileAddress(row){
  const label=(row.getAttribute('aria-label')||row.querySelector('[aria-label]')?.getAttribute('aria-label')||'').split(/[,،]/)[0].trim();if(!label)return '';
  const hits=[...new Set(els('[role=menuitem][data-tid*="@"]').filter(t=>(t.getAttribute('aria-label')||'').split(/[,،]/)[0].trim()===label).map(t=>keyText(t.getAttribute('data-tid'))))].filter(x=>emailRE.test(x));
  return hits.length===1?hits[0]:'';
}
function participantKey(row){
  const identifier=[row,...row.querySelectorAll('[id]')].map(e=>e.id).join(' ').match(/8:orgid:([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})/i)?.[1]?.toLowerCase();
  const address=Array.from(row.querySelectorAll('a[href^="mailto:"]')).map(a=>keyText(a.href.slice(7).split('?')[0])).find(x=>emailRE.test(x))||tileAddress(row);
  return {identifier,address};
}
function roster(){
  const pane=document.querySelector('[role=complementary][aria-label*="المشارك"],[role=complementary][aria-label*="articipant"]')||document.querySelector('[data-tid="roster-list"]')||els('[role=tree]').find(t=>/الحضور|participants|attendees/i.test(name(t)));
  if(!pane||!visible(pane))return null;
  let part='',expected=0,count=0,folded=false,unknown=false;const people=[],lobby=[];
  for(const el of els('[role=treeitem]',pane)){
    const label=el.getAttribute('aria-label')||el.querySelector('[aria-label]')?.getAttribute('aria-label')||el.textContent;
    if(el.getAttribute('aria-level')==='1'){
      part=/انتظار|lobby/i.test(label)?'lobby':/تمت دعوة|invited|others invited|not in/i.test(label)?'offline':/الحضور|مقدّمو|مقدمو|في هذا الاجتماع|attendees|presenters|in this meeting/i.test(label)?'live':'unknown';
      if(part==='unknown')unknown=true;
      if(part==='live'){const num=norm(label).match(/\b(\d+)\b/);if(num)expected+=+num[1];else unknown=true;if(el.getAttribute('aria-expanded')==='false')folded=true;}continue;
    }
    if(el.getAttribute('aria-level')!=='2'||!['lobby','live'].includes(part))continue;
    if(part==='live')count++;
    const tid=el.querySelector('[data-tid^="participantsInCall-"],[data-tid^="attendeesInMeeting-"],[data-tid^="presentersInMeeting-"]')?.getAttribute('data-tid');
    const title=tid?.replace(/^[^-]+-/,'')||label.split(/[,،]/)[0].trim(),{identifier,address}=participantKey(el);
    const own=/المنظ[ِّ]?م|organizer/i.test(label);
    if(own)continue;
    const hand=norm(label).match(/(?:الموضع|position)\s*(\d+)/i)?.[1]||(/يد مرفوعة|hand raised|raised hand/i.test(label)?'?':'');
    const mic=/تعذر إلغاء كتم|cannot unmute/i.test(label)?'مايك ممنوع':/تم إلغاء كتم|unmuted/i.test(label)?'مايك مفتوح':/مكتوم|muted/i.test(label)?'مكتوم':'';
    (part==='lobby'?lobby:people).push({el,title,identifier,address,key:address||identifier||'',hand,mic});
  }
  return {people,lobby,complete:!unknown&&!folded&&count===expected&&!!pane.querySelector('[aria-level="1"]')};
}
// The top document owns the visible panel. Outlook supplies calendar actions over a
// private port. All option controls and event links stay inside the originating frame.
const embeddedCalendar=onCalendar&&window.parent!==window;
const outlookOrigin='https://outlook.office.com';
const teamsOrigins=['https://teams.cloud.microsoft','https://teams.microsoft.com'];
let calendarPort=null,calendarFrame=null,calendarState=null,localCalendar=null;
let publishCalendar=()=>{},calendarSequence=0;
function calendarAvailable(){return !!(localCalendar||calendarState);}
function calendarPage(){
  if(localCalendar){main.append(localCalendar);return;}
  if(!calendarState)return;
  element('p',main,calendarState.status).setAttribute('role','status');
  const snapshot=calendarState;
  snapshot.actions.forEach((item,index)=>{
    const b=action(main,item.label,()=>{
      if(calendarState!==snapshot||!calendarPort){notice('تغيّر التقويم، اختر الإجراء مجددًا.');return;}
      calendarPort.postMessage({type:'activate',seq:snapshot.seq,index});
    },snapshot.busy||item.disabled);
    if(item.title){b.className='event';b.replaceChildren();element('strong',b,item.title);element('small',b,item.detail);}
    else if(item.primary)b.classList.add('primary');
  });
}
// Tampermonkey syncs stored values between frames asynchronously, so a selection carries
// the lesson itself and does not depend on the parent's copy of storage being current.
const portLesson=(id,l)=>l&&typeof l==='object'&&l.id===id&&typeof l.title==='string'&&Array.isArray(l.students)?l:null;
function bindCalendarParent(){
  const frameNow=()=>{const all=Array.from(document.querySelectorAll('iframe[name="embedded-page-container"]'));return all.find(visible)||all[0]||null;};
  const reset=()=>{calendarPort?.close();calendarPort=null;calendarFrame=null;calendarState=null;if(view==='calendar')view='home';render();};
  window.addEventListener('message',e=>{
    const frame=frameNow();
    if(e.origin===outlookOrigin&&frame&&e.source===frame.contentWindow&&e.data?.kind==='tp-calendar-ready'){e.source.postMessage({kind:'tp-calendar-probe'},outlookOrigin);return;}
    if(e.origin!==outlookOrigin||!frame||e.source!==frame.contentWindow||e.data?.kind!=='tp-calendar-connect'||!e.ports[0])return;
    calendarPort?.close();calendarFrame=frame;const port=e.ports[0];calendarPort=port;
    port.onmessage=({data})=>{
      if(port!==calendarPort||frameNow()!==frame)return;
      if(data.type==='state'){
        const first=!calendarState;calendarState=data;
        if(first&&view==='home'&&!writer)view='calendar';
        if(first||view==='calendar')render();
      }else if(data.type==='select'){
        const lesson=portLesson(data.id,data.lesson)||db('lesson:'+data.id);if(!lesson)return;
        if(writer&&current?.id!==lesson.id){notice('أوقف الرصد قبل تبديل الحصة.');return;}
        current=lesson;view=data.report?'report':data.open||'calendar';if(data.open||data.report||dock!=='closed')openDock(dock==='page'?'page':'side');else render();
      }else if(data.type==='home'){view='home';render();}
      else if(data.type==='open'){openDock(dock==='page'?'page':'side',data.view||'calendar');}
      else if(data.type==='ask'){modal(data.kind,data.message,data.opts||{}).then(value=>port.postMessage({type:'answer',id:data.id,value}));}
      else if(data.type==='join'){try{if(data.lesson)save('autojoin',{lesson:data.lesson,at:now()});launchJoin(data.url);}catch(e){notice(e.message);}}
      else if(data.type==='notice')notice(String(data.message));
      else if(data.type==='detach')reset();
    };
    port.postMessage({type:'connected'});
  });
  let previous=null,lastProbe=0;
  const check=()=>{
    const frame=frameNow();if(calendarFrame&&calendarFrame!==frame)reset();
    if(frame!==previous||frame&&!calendarPort&&Date.now()-lastProbe>3000){previous=frame;lastProbe=Date.now();frame?.contentWindow?.postMessage({kind:'tp-calendar-probe'},outlookOrigin);}
  };
  check();setInterval(check,800);
}
function calendarController(pane,status,body){
  if(!embeddedCalendar){localCalendar=pane;view='calendar';render();return;}
  let port=null,signature='',buttons=[],connected=false;
  publishCalendar=()=>{
    if(!port||!connected)return;
    const nodes=Array.from(body.querySelectorAll('button'));
    const actions=nodes.map(b=>({label:b.textContent,title:b.querySelector('strong')?.textContent,
      detail:b.querySelector('small')?.textContent,disabled:b.disabled,primary:b.classList.contains('primary')}));
    const state={type:'state',status:status.textContent,busy:body.disabled,actions};
    const sig=JSON.stringify(state);
    buttons=nodes;
    if(sig===signature)return;
    signature=sig;port.postMessage({...state,seq:++calendarSequence});
  };
  const connect=origin=>{
    if(connected)return;
    port?.close();const channel=new MessageChannel();port=channel.port1;calendarPort=port;
    port.onmessage=({data})=>{
      if(data.type==='connected'){connected=true;signature='';publishCalendar();return;}
      if(data.type==='answer'){pendingAsks.get(data.id)?.(data.value);pendingAsks.delete(data.id);return;}
      if(data.type==='activate'&&data.seq===calendarSequence&&!body.disabled){
        const b=buttons[data.index];if(b&&body.contains(b)&&!b.disabled)b.click();
      }
    };
    window.parent.postMessage({kind:'tp-calendar-connect'},origin,[channel.port2]);
  };
  // Teams probes when it (re)discovers this frame; it may have closed the previous port.
  window.addEventListener('message',e=>{if(e.source===window.parent&&teamsOrigins.includes(e.origin)&&e.data?.kind==='tp-calendar-probe'){connected=false;connect(e.origin);}});
  const originFromRef=()=>{try{return new URL(document.referrer).origin;}catch{return '';}};
  const origin=location.ancestorOrigins?.[0]||originFromRef();
  if(teamsOrigins.includes(origin))connect(origin);
  // Handles the iframe loading before the parent userscript even without a referrer.
  if(!connected)for(const origin of teamsOrigins)window.parent.postMessage({kind:'tp-calendar-ready'},origin);
  new MutationObserver(publishCalendar).observe(pane,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['disabled']});
  window.addEventListener('pagehide',()=>port?.postMessage({type:'detach'}));
}
let current=null,mounted,rootBox,main,flash,summaryBar,toastHost,view='home',filter='الكل',search='',dock='closed',openRow='';
let running=false,writer=false,releaseLock,activeRows=new Map(),seenHands=new Map(),sample=null,gap=false,pendingLobby=new Set(),blocked=new Set(),lastSeen=0,uiBusy=false,noticeTimer;
let settings=db('prefs',{toast:true,mode:'name',seconds:5,system:false,admit:'manual'}),unread=0,chatObserved=false;
// Dialogs live inside the panel (the Outlook frame asks Teams over its port), so nothing blocks
// the page the way confirm()/prompt()/alert() did.
let askSeq=0;const pendingAsks=new Map();
const ask=(message,opts={})=>modal('confirm',message,opts),askText=(message,value='')=>modal('text',message,{value}),tell=message=>modal('info',message,{}),choose=(message,items,current=-1)=>modal('choose',message,{items,current});
function modal(kind,message,opts){
  if(embeddedCalendar){if(!calendarPort)return Promise.resolve(kind==='confirm'?false:kind==='text'?null:true);const id=++askSeq;return new Promise(ok=>{pendingAsks.set(id,ok);calendarPort.postMessage({type:'ask',id,kind,message:String(message),opts});});}
  if(!rootBox)mount();
  return new Promise(resolve=>{
    const d=element('dialog',rootBox);d.dir='rtl';d.className='ask';
    for(const line of String(message).split('\n'))element('p',d,line);
    let input=null;if(kind==='text'){input=element('input',d);input.value=opts.value??'';}
    const done=v=>{if(!d.isConnected)return;d.close();d.remove();resolve(v);};
    if(kind==='choose'){const list=element('div',d);list.className='choices';(opts.items||[]).forEach((label,i)=>{const b=element('button',list,label);b.type='button';if(i===opts.current)b.className='primary';b.onclick=()=>done(i);});const row=element('div',d);row.className='actions';const c=element('button',row,'إلغاء');c.type='button';c.onclick=()=>done(null);d.addEventListener('cancel',e=>{e.preventDefault();done(null);});d.showModal();(list.querySelector('.primary')||c).focus();return;}
    const row=element('div',d);row.className='actions';
    const ok=element('button',row,opts.ok||(kind==='info'?'حسنًا':'تأكيد'));ok.type='button';ok.className='primary';ok.onclick=()=>done(kind==='text'?input.value:true);
    if(kind!=='info'){const c=element('button',row,opts.cancel||'إلغاء');c.type='button';c.onclick=()=>done(kind==='text'?null:false);}
    d.addEventListener('cancel',e=>{e.preventDefault();done(kind==='text'?null:kind==='info');});
    if(input)input.addEventListener('keydown',e=>{if(e.key==='Enter')ok.click();});
    d.showModal();(input||ok).focus();
  });
}
function notice(s,external=false){
  if(embeddedCalendar){calendarPort?.postMessage({type:'notice',message:s});return;}
  if(!flash)return;
  if(!flash)return;flash.textContent=s;flash.hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>flash.hidden=true,Math.max(2,settings.seconds||5)*1000);
  if(external&&(document.hidden||!document.hasFocus())&&settings.system&&typeof GM_notification==='function')GM_notification({title:'Teams Plus',text:s,timeout:5000});
}
const identify=p=>p.address||db('identity',{})[p.identifier]||p.identifier||'';
let lastLobby=new Set();
function sampleLive(){
  if(!writer||!current)return;
  if(!live()){stopTracking('انتهت واجهة الاتصال؛ يلزم التحقق من انتهاء الاجتماع',false);return;}
  sample=roster();const t=now();
  if(!sample||!sample.complete||(lastSeen&&t-lastSeen>20000)){
    if(!gap){log(current,'فجوة رصد','','آخر قراءة كاملة '+clock(lastSeen));gap=true;activeRows.clear();seenHands.clear();}
    if(!sample?.complete){refreshBar();return;}
  }
  lastSeen=t;gap=false;const next=new Map(),names=db('names:'+current.id,{});let changed=false;
  for(const p of sample.people){const key=p.identifier||p.address;if(!key)continue;next.set(key,p);
    if(p.address&&p.identifier){const ids=db('identity',{});if(ids[p.identifier]!==p.address){ids[p.identifier]=p.address;save('identity',ids);}}
    if(activeRows.has(key)&&activeRows.get(key).mic!==p.mic&&p.mic)log(current,'تغير حالة المايك',key,p.mic,'قائمة Teams',t);
    if(names[key]!==p.title){names[key]=p.title;changed=true;}
    if(!activeRows.has(key)){log(current,'دخول مرصود',key,'','قائمة Teams',t);const account=identify(p);if(emailRE.test(account)&&current.group&&!current.students.some(x=>x.email===account))notice('دخل حساب خارج كشف الفصل · '+p.title,true);}
    if(p.hand&&!seenHands.get(key))log(current,'رفع يد',key,p.hand,'قائمة Teams',t);
    if(!p.hand&&seenHands.get(key))log(current,'خفض يد',key,'','قائمة Teams',t);
    seenHands.set(key,p.hand);
  }
  if(changed)save('names:'+current.id,names);
  for(const key of activeRows.keys())if(!next.has(key)){log(current,'خروج مرصود',key,'','قائمة Teams',t);seenHands.delete(key);}
  activeRows=next;
  for(const p of sample.lobby){
    const mail=identify(p),known=current.students.some(x=>x.email===mail),el=buttonBy(ADMIT,p.el);
    if(!known||!el||!enabled(el)||blocked.has(mail)||pendingLobby.has(mail))continue;
    if(settings.admit==='class'||(settings.admit==='return'&&events(current.id).some(x=>x.type==='دخول مرصود'&&[p.identifier,mail].includes(x.who)))){
      pendingLobby.add(mail);el.click();log(current,'طلب قبول',mail,'ينتظر ظهور الطالب في الحضور');
    }
  }
  const waiting=new Set(sample.lobby.map(identify).filter(Boolean));
  for(const p of sample.lobby){const k=identify(p);if(k&&!lastLobby.has(k))log(current,'انتظار مرصود',k,'','قائمة Teams');}
  lastLobby=waiting;for(const k of pendingLobby)if(!waiting.has(k))pendingLobby.delete(k);
  refreshBar();
}
// Health check: the parts of the Teams meeting page this script relies on, as observed live on
// 2026-12-03. Run when tracking starts and from the controls page, so a Teams update shows up
// before the lesson instead of in the middle of it.
function healthCheck(){
  const r=roster(),items=[
    ['قائمة المشاركين',!!r,'افتح «أشخاص» في شريط الاجتماع.'],
    ['قراءة أقسام القائمة',!!r?.complete,'قسم مطوي أو عدد غير مقروء؛ افتح الأقسام في قائمة المشاركين.'],
    ['حسابات الحاضرين',!!r&&r.people.every(p=>p.identifier||p.address),'حاضر بلا معرّف؛ قد لا تُحسب حضوره.'],
    ['زر المغادرة',!!document.querySelector('#hangup-button'),'لن يعمل «إنهاء الحصة».'],
    ['قائمة إنهاء الاجتماع',!!document.querySelector('#hangup-button-more-options'),'لن يعمل «إنهاء الحصة» لأنك لست المنظم أو تغيّر Teams.'],
    ['أدوات المنظم',!!document.querySelector('#organizer-control-button'),'أزرار الصلاحيات (المايك والكاميرا والقفل) لن تعمل.'],
    ['زر الدردشة',!!document.querySelector('#chat-button'),'تنبيهات الدردشة قد لا تعمل.'],
    ['زر الأشخاص',!!document.querySelector('#roster-button'),'لن يفتح السكربت قائمة المشاركين تلقائيًا.']
  ];
  return items.map(([label,ok,hint])=>({label,ok,hint}));
}
function healthText(list){return list.map(x=>(x.ok?'✓ ':'✗ ')+x.label+(x.ok?'':' — '+x.hint)).join('\n');}
async function healthReport(){const list=healthCheck();const bad=list.filter(x=>!x.ok);if(current)log(current,'فحص السلامة','',bad.length?bad.map(x=>x.label).join('، '):'سليم');await tell((bad.length?'يحتاج انتباهًا: '+bad.length:'كل شيء سليم')+'\n\n'+healthText(list));}
async function startTracking(auto=false){
  if(!current||!live())throw Error('اختر حصة وافتح اجتماعها في المتصفح.');
  if(!navigator.locks)throw Error('هذا المتصفح لا يدعم حماية جلسة الرصد من التكرار.');
  if(current.approved)throw Error('هذه الحصة معتمدة. افتح مراجعتها أو اختر الحصة الصحيحة.');
  if(!auto&&!await ask('ربط هذا الاجتماع بالحصة «'+current.title+'» وبدء الرصد؟'))return;
  const lesson=current;await new Promise((ok,fail)=>{navigator.locks.request('teams-plus-'+lesson.id,{ifAvailable:true},async lock=>{
    if(!lock){fail(Error('الرصد مفتوح في تبويب آخر.'));return;}
    lastLobby.clear();eventCache.delete(lesson.id);writer=true;running=true;gap=false;lastSeen=0;sample=null;activeRows.clear();seenHands.clear();blocked=new Set(events(lesson.id).filter(e=>e.type==='منع عودة تلقائية').map(e=>e.who));
    lesson.state='قيد المتابعة';lesson.approved=false;save('lesson:'+lesson.id,lesson);
    log(lesson,'فجوة رصد','','بداية مقطع رصد جديد');log(lesson,'بدء المتابعة');
    const finish=new Promise(resolve=>releaseLock=resolve);ok();await finish;
  }).catch(fail);});
  if(!roster())document.querySelector('#roster-button')?.click();view='class';sampleLive();if(dock==='closed')openDock('page','class');else render();
  setTimeout(()=>{if(!writer||current?.id!==lesson.id)return;const bad=healthCheck().filter(x=>!x.ok);log(lesson,'فحص السلامة','',bad.length?bad.map(x=>x.label).join('، '):'سليم');if(bad.length)notice('تنبيه سلامة: '+bad.map(x=>x.label).join('، ')+'. افتح «التحكم» ثم «فحص سلامة السكربت».',true);},4000);
}
function stopTracking(reason='إيقاف المتابعة',ended=false){
  if(!writer)return;speakerTimer=null;log(current,'فجوة رصد','',reason);running=false;writer=false;releaseLock?.();releaseLock=null;
  current.state=ended?'منتهية':'توقفت المتابعة';save('lesson:'+current.id,current);activeRows.clear();seenHands.clear();pendingLobby.clear();sample=null;render();
}
const skinHosts=new Set();
const prefersNight=matchMedia('(prefers-color-scheme: dark)');
let parentMode='',lastTheme='',lastFrame=null;
function localTheme(){
  const provider=document.querySelector('.fui-FluentProvider');
  const mark=provider?.getAttribute('data-theme')||document.documentElement.getAttribute('data-theme')||document.body?.getAttribute('data-theme')||'';
  if(/dark|night/i.test(mark))return 'dark';
  if(/light/i.test(mark))return 'light';
  const color=provider&&getComputedStyle(provider).getPropertyValue('--colorNeutralBackground1').trim();
  const bodyColor=document.body&&getComputedStyle(document.body).backgroundColor;
  for(const raw of [color,bodyColor]){
    if(!raw||raw==='transparent')continue;
    const hex=raw.match(/^#([a-f0-9]{6})$/i),rgb=raw.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
    if(rgb&&rgb[4]!==undefined&&Number(rgb[4])===0)continue;
    const channels=hex?hex[1].match(/../g).map(v=>parseInt(v,16)):rgb?rgb.slice(1,4).map(Number):null;
    if(channels)return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722<130?'dark':'light';
  }
  return prefersNight.matches?'dark':'light';
}
// The panel lives outside Teams' FluentProvider, so its CSS variables do not inherit.
// Copy the live Fluent tokens onto each host; the built-in palette stays as fallback.
const fluentMap={surface:'colorNeutralBackground1',layer:'colorNeutralBackground2',hover:'colorNeutralBackground1Hover',ink:'colorNeutralForeground1',muted:'colorNeutralForeground3',line:'colorNeutralStroke2',brand:'colorBrandForeground1',solid:'colorBrandBackground',on:'colorNeutralForegroundOnBrand',ok:'colorStatusSuccessForeground1',okbg:'colorStatusSuccessBackground1',warn:'colorStatusWarningForeground1',warnbg:'colorStatusWarningBackground1',shadow:'shadow16',radius:'borderRadiusXLarge',radius2:'borderRadiusMedium',font:'fontFamilyBase'};
function fluentTokens(){
  const p=document.querySelector('.fui-FluentProvider');if(!p)return null;const cs=getComputedStyle(p),out={};
  for(const [k,t] of Object.entries(fluentMap)){const v=cs.getPropertyValue('--'+t).trim();if(v)out[k]=v;}
  return Object.keys(out).length>4?out:null;
}
function syncTheme(){
  const mode=parentMode||localTheme(),tokens=fluentTokens(),sig=JSON.stringify(tokens);
  for(const h of skinHosts){if(h.isConnected){if(h.dataset.tpTheme!==mode)h.dataset.tpTheme=mode;if(sig!==h.dataset.tpTokens){h.dataset.tpTokens=sig;for(const k of Object.keys(fluentMap))h.style.removeProperty('--'+k);for(const [k,v] of Object.entries(tokens||{}))h.style.setProperty('--'+k,v);}}else skinHosts.delete(h);}
  if(onTeams&&window===window.top){
    const frame=document.querySelector('iframe[name="embedded-page-container"]')?.contentWindow;
    if(frame&&(mode!==lastTheme||lastFrame!==frame)){frame.postMessage({tpTheme:mode},'https://outlook.office.com');lastFrame=frame;}
  }
  lastTheme=mode;
}
function startSkin(){
  window.addEventListener('message',e=>{
    if(onCalendar&&window!==window.parent&&e.source===window.parent&&['https://teams.microsoft.com','https://teams.cloud.microsoft'].includes(e.origin)&&['light','dark'].includes(e.data?.tpTheme)){parentMode=e.data.tpTheme;syncTheme();}
    if(onTeams&&e.origin==='https://outlook.office.com'&&e.data?.tpThemeRequest===true&&e.source===document.querySelector('iframe[name="embedded-page-container"]')?.contentWindow)e.source.postMessage({tpTheme:localTheme()},e.origin);
  });
  if(onCalendar&&window!==window.parent){for(const origin of ['https://teams.microsoft.com','https://teams.cloud.microsoft'])window.parent.postMessage({tpThemeRequest:true},origin);}
  prefersNight.addEventListener('change',syncTheme);setInterval(syncTheme,1500);
}
const glyphs={
  brand:'M3 4h8v7H3z M14 4h7v3h-7z M14 10h7v3h-7z M3 15h8v5H3z M14 17h7m-3.5-3.5v7',
  calendar:'M4 6h16v15H4z M8 3v6m8-6v6M4 11h16m-11 4h3',
  class:'M8 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M2 21v-2a6 6 0 0 1 12 0v2m1-17a4 4 0 0 1 0 8m2 3a5 5 0 0 1 5 5',
  settings:'M3 6h8m4 0h6M3 12h2m4 0h12M3 18h12m4 0h2 M11 3v6M6 9v6m10 0v6',
  report:'M5 3h10l4 4v14H5z M9 16v-3m3 3v-6m3 6v-4',
  lesson:'M3 5h18v13H3z M8 21h8m-4-3v3',
  upload:'M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6',
  download:'M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4',
  mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 11a7 7 0 0 0 14 0m-7 7v4m-4 0h8',
  video:'M3 6h12v12H3z M15 10l6-3v10l-6-3',
  chat:'M3 4h18v13H9l-6 4z M7 9h10m-10 4h6',
  lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  hand:'M8 12V6a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-13 3l-4-6a1.5 1.5 0 0 1 2-2z',
  back:'M4 12h15m-6-6 6 6-6 6',check:'m4 12 5 5L20 6',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 6v6l4 2',
  plus:'M12 5v14M5 12h14',undo:'M9 14 4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3',more:'M5 12h.01M12 12h.01M19 12h.01',close:'M6 6l12 12M18 6 6 18',join:'M3 12h12m-4-4 4 4-4 4M14 4h6v16h-6'
};
function makeIcon(key,size=17){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
  for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linejoin':'round','stroke-linecap':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(k,v);
  p.setAttribute('d',glyphs[key]);svg.append(p);return svg;
}
function icon(parent,key){parent.prepend(makeIcon(key));}
function iconAction(parent,key,label,fn,disabled=false,on=false){const b=action(parent,'',fn,disabled);b.className='ico'+(on?' on':'');b.title=label;b.setAttribute('aria-label',label);b.append(makeIcon(key));return b;}
function actionIcon(b,label){
  const pairs=[[/^(استيراد|استعادة)/,'upload'],[/^(تصدير|تحميل|قالب Excel|قالب CSV|نسخة احتياطية)/,'download'],[/مايك|الميكروفون/,'mic'],[/كاميرا/,'video'],[/دردشة|رسالة/,'chat'],[/قفل|انتظار المعلم/,'lock'],[/خفض.*(يد|أيد)|الطالب التالي/,'hand'],[/^رجوع|^عودة/,'back'],[/^اعتماد|^حفظ|^تأكيد/,'check'],[/^مؤقت/,'clock']];
  const key=pairs.find(([r])=>r.test(label))?.[1];if(key)icon(b,key);
}
function about(parent){
  const box=element('details',parent);element('summary',box,'عن Teams Plus · المطوّر');element('p',box,'تصميم وتطوير محمد المالكي · M0HM3D85');
  const links=element('div',box);links.className='links';
  for(const [title,url] of [['GitHub','https://github.com/M0HM3D85/teacher-userscripts'],['الدعم','https://github.com/M0HM3D85/teacher-userscripts/issues'],['GreasyFork','https://greasyfork.org/en/users/1636459-m0hm3d85'],['X','https://x.com/M0HM3D85'],['Snapchat','https://www.snapchat.com/add/M0HM3D85']]){
    const a=element('a',links,title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';
  }
  element('small',box,'© 2026 Mohammed Almalki (M0HM3D85) · جميع الحقوق محفوظة');
}

const toastCss=':host{top:58px;bottom:auto;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:8px}aside{max-width:min(520px,90vw);margin:0;box-shadow:var(--shadow)}.tcard{min-width:320px;max-width:min(480px,92vw);padding:12px 14px;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-top:3px solid var(--brand);border-radius:var(--radius,8px);box-shadow:var(--shadow)}.tcard>strong{display:flex;align-items:center;gap:6px;font-size:15px}.tcard p{margin:4px 0 10px;color:var(--muted)}.tcard .acts{display:flex;gap:6px;justify-content:flex-end}.tcard button{margin:0}';
const panelCss=":host{all:initial;position:fixed;z-index:2147483645;bottom:12px;left:12px;direction:rtl;text-align:start;font:14px/1.55 var(--font,\"Segoe UI\",Tahoma,Arial,sans-serif);color:var(--ink);color-scheme:light;--surface:#fff;--layer:#f5f5f8;--hover:#eeeef7;--ink:#242428;--muted:#555563;--line:#d8d8e0;--brand:#514da2;--solid:#55509f;--on:#fff;--ok:#176346;--okbg:#eaf6ef;--warn:#875319;--warnbg:#fff3df;--shadow:0 6px 28px #24213d26}\n:host([data-tp-theme=dark]){color-scheme:dark;--surface:#292929;--layer:#222224;--hover:#383642;--ink:#f5f4f8;--muted:#c3c1cb;--line:#505055;--brand:#bdb8ff;--solid:#615ba6;--ok:#8bdeaf;--okbg:#243c31;--warn:#f5c889;--warnbg:#413426;--shadow:0 6px 28px #0006}\n:host([data-role=calendar]){left:auto;right:12px}\n*,*::before,*::after{box-sizing:border-box}[hidden]{display:none!important}\nsection,dialog,header.bar,aside,#open{background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:var(--radius,8px);box-shadow:var(--shadow)}\nsection{width:min(610px,calc(100vw - 28px));max-height:68vh;overflow:auto;padding:14px;scrollbar-color:var(--line) transparent}\nheader.bar{display:flex;align-items:center;width:fit-content;max-width:90vw;gap:10px;padding:4px 9px;margin-block-end:5px}.bar>span{font-size:12px;color:var(--muted)}\nbutton,select,input{font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:var(--radius2,4px);margin:3px;max-width:100%;padding:6px 10px}\nbutton{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:34px;font-size:13px;font-weight:550}button:hover:enabled,a:hover{background:var(--hover)}button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible,a:focus-visible{outline:2px solid var(--brand);outline-offset:2px}\nbutton:disabled{opacity:.56;cursor:default}svg{flex:none;color:var(--brand)}\n.bar button,#open{font-weight:650;color:var(--brand)}.bar button{border:0;background:transparent}#open{padding:7px 14px}\nnav{display:flex;flex-wrap:wrap;gap:2px;border-bottom:1px solid var(--line);padding-bottom:6px;margin-bottom:12px}nav button{border:0;background:transparent;margin:0}nav button[aria-current=page]{opacity:1;color:var(--brand);background:var(--hover);box-shadow:inset 0 -2px var(--brand)}\nh3,section>header{font-size:17px;line-height:1.5;margin:8px 3px;font-weight:650}p{margin:8px 4px;color:var(--muted)}fieldset{border:0;margin:0;padding:0;min-width:0}\n.row{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid var(--line);padding:6px 2px}\n.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(137px,1fr));gap:6px;margin:10px 0}\n.grid button,.event{align-items:flex-start;flex-direction:column;text-align:start;gap:2px;padding:9px 11px}.grid button{margin:0;border-inline-start:3px solid var(--line);background:var(--layer)}\n.grid .in{border-inline-start-color:var(--ok);background:var(--okbg)}.grid .out{border-inline-start-color:var(--warn);background:var(--warnbg)}small{font-size:12px;color:var(--muted)}strong{font-weight:650}\n.event{display:flex;width:calc(100% - 6px);border-inline-start:3px solid var(--brand);margin-block:6px}\naside{padding:9px 12px;margin-bottom:6px;max-width:350px}details{border-top:1px solid var(--line);padding:8px 4px;margin-top:6px}summary{cursor:pointer;font-weight:600}.links{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0}a{color:var(--brand)}\ndialog{width:min(620px,92vw);max-height:84vh;overflow:auto;padding:18px;direction:rtl;font:inherit}dialog::backdrop{background:#1413206b}dialog label{display:grid!important;grid-template-columns:minmax(90px,1fr) minmax(0,2fr);align-items:center;gap:10px;padding:3px 0}\nbutton.primary{background:var(--solid);color:var(--on);border-color:transparent}button.primary svg{color:inherit}button.primary:hover:enabled{filter:brightness(1.12);background:var(--solid)}\n:host([data-role=calendar]) section{width:min(410px,calc(100vw - 28px))}\n@media(max-width:660px){section{max-height:54vh}nav{gap:0}nav button{padding:5px 7px}.row{flex-wrap:wrap}}\n@media(forced-colors:active){button,section,dialog{border:1px solid ButtonText}nav button[aria-current=page]{border-bottom:3px solid Highlight}}\n:host([data-dock]) section{width:100%;height:100%;max-height:none;border-radius:var(--radius,8px)}\nheader.top{display:flex;align-items:center;gap:8px;position:sticky;top:-14px;z-index:2;background:var(--surface);padding:6px 0 8px;margin:-6px 0 4px;border-bottom:1px solid var(--line)}header.top>strong{display:flex;align-items:center;gap:6px;font-size:15px}header.top>small{flex:1;color:var(--muted);font-size:12px}\n.chips{display:flex;flex-wrap:wrap;gap:4px;margin:6px 0}.chip{font-size:12px;padding:2px 9px;border-radius:999px;background:var(--layer);border:1px solid var(--line);color:var(--ink)}button.chip{min-height:26px;margin:0;font-weight:500}button.chip[aria-pressed=true]{background:var(--solid);color:var(--on);border-color:transparent}\n.list{display:flex;flex-direction:column;gap:3px;margin:6px 0}.st{display:flex;align-items:center;gap:4px;padding:4px 6px;border-radius:var(--radius2,4px);border-inline-start:3px solid var(--line);background:var(--layer)}.st.in{border-inline-start-color:var(--ok)}.st.out{border-inline-start-color:var(--warn)}.st.off{opacity:.66}.st.lobby{border-inline-start-color:var(--brand)}.st.warn{border-inline-start-color:var(--warn);background:var(--warnbg)}\nbutton.who{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:0;border:0;background:transparent;padding:2px 0;margin:0;min-height:0;text-align:start}button.who strong{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}button.who:hover:enabled{background:transparent;text-decoration:underline}\nbutton.ico{width:30px;min-height:30px;padding:0;margin:0;border-color:transparent;background:transparent}button.ico:hover:enabled{background:var(--hover)}button.ico.on{background:var(--solid);color:var(--on)}button.ico.on svg{color:inherit}\n.badge{font-size:11px;font-weight:700;min-width:18px;text-align:center;padding:0 5px;border-radius:999px;background:var(--solid);color:var(--on)}\n.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(138px,1fr));gap:6px;margin:8px 0}.card{position:relative;display:flex;flex-direction:column;gap:2px;min-height:96px;padding:8px 8px 4px;border-radius:var(--radius,8px);background:var(--layer);border:1px solid var(--line);border-top:3px solid var(--line)}.card.in{border-top-color:var(--ok)}.card.out{border-top-color:var(--warn)}.card.off{opacity:.6}.card.hand{box-shadow:inset 0 0 0 2px var(--brand)}.card.open{outline:2px solid var(--brand)}.card button.who strong{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal;overflow:hidden;padding-inline-end:22px}.card .acts{display:flex;gap:2px;margin-top:auto}.cards[data-size] .card .acts{position:absolute;bottom:3px;inset-inline-end:4px;margin:0;background:var(--layer);border-radius:var(--radius2,4px)}.cards[data-size] .card{padding-bottom:34px}.cards[data-size=xs] .card{padding-bottom:2px}.cards[data-size=xs] .card .acts{position:static}.card button.who{flex:none;min-height:0;width:100%}.card button.who strong{font-size:13px;line-height:1.35}.cards .card button.who strong{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;padding-inline-end:24px}.cards[data-size=m] .card button.who strong,.cards:not([data-size]) .card button.who strong{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal}.card>.badge{position:absolute;top:6px;inset-inline-end:6px}.cards>p{grid-column:1/-1}section.fit{overflow:hidden;display:flex;flex-direction:column}section.fit>.cards{flex:1;min-height:0;align-content:start}.toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.toolbar .chips{margin:0}.toolbar input{flex:1;min-width:140px}.cards[data-size] .card{min-height:0;overflow:hidden}.cards[data-size=s] .card button.who strong{-webkit-line-clamp:1}.cards[data-size=s] .card{padding:5px 6px 2px}.cards[data-size=xs] .card{flex-direction:row;align-items:center;padding:2px 6px;border-top-width:0;border-inline-start:3px solid var(--line)}.cards[data-size=xs] .card.in{border-inline-start-color:var(--ok)}.cards[data-size=xs] .card.out{border-inline-start-color:var(--warn)}.cards[data-size=xs] .card small{display:none}.cards[data-size=xs] .card button.who strong{-webkit-line-clamp:1;font-size:12px}.cards[data-size=xs] .card .acts{margin:0}.cards[data-size=xs] .card>.badge{position:static}.drawer{grid-column:1/-1;margin:0 0 4px;padding:6px;border:1px dashed var(--line);border-radius:var(--radius2,4px);display:flex;flex-wrap:wrap}\n.queue{display:flex;flex-direction:column;gap:3px;margin:6px 0;padding:6px;border:1px solid var(--line);border-radius:var(--radius2,4px)}\nnav.compact{gap:0;padding-bottom:4px;margin-bottom:6px}nav.compact button{padding:4px 9px;min-height:28px;font-size:12px}.lead{display:block;font-size:15px;margin:2px 4px}\nbutton.danger{background:#c4314b;border-color:#c4314b;color:#fff}button.danger:hover:enabled{background:#a52a40}\ndialog.ask .choices{display:flex;flex-direction:column;gap:4px}dialog.ask .choices button{justify-content:flex-start;margin:0}\ndialog.ask{width:min(440px,92vw)}dialog.ask p{color:var(--ink);white-space:pre-wrap}dialog.ask input{width:calc(100% - 6px)}dialog.ask .actions{display:flex;gap:6px;justify-content:flex-end;margin-top:12px}\n.group{border-block-start:1px solid var(--line);margin-top:10px;padding-top:7px}.group h4{margin:2px 4px 5px;color:var(--muted);font-weight:600;font-size:13px}.group.end button{color:var(--warn)}.tablewrap{overflow:auto;max-height:280px}table{width:100%;border-collapse:collapse;font-size:12px}td,th{text-align:start;padding:6px 9px;border-bottom:1px solid var(--line);white-space:nowrap}th{position:sticky;top:0;background:var(--layer);color:var(--ink)}\n";
function element(tag,parent,text){const e=document.createElement(tag);if(text!=null)e.textContent=text;parent?.append(e);return e;}
function action(parent,label,fn,disabled=false){
  const b=element('button',parent,label);b.disabled=disabled;b.type='button';if(parent.tagName!=='NAV'&&parent.className!=='grid')actionIcon(b,label);if(/^(اعتماد الاستيراد|بدء متابعة هذا الاجتماع|تحميل تقرير Excel)$/.test(label))b.classList.add('primary');
  b.onclick=async()=>{if(uiBusy){notice('ينفّذ Teams Plus أمرًا سابقًا. أعد الضغط بعد لحظة.');return;}uiBusy=true;b.disabled=true;try{await fn();}catch(e){notice(e.message);}finally{uiBusy=false;if(!disabled)b.disabled=false;}};return b;
}
function select(parent,values,value,fn){const e=element('select',parent);for(const [id,label] of values){const o=element('option',e,label);o.value=id;}e.value=value;e.onchange=()=>fn(e.value);return e;}
// Teams Plus lives inside Teams: an item in the app bar opens it over the main area, a button in the
// meeting toolbar opens it over the side panel, and the Outlook lesson card carries lesson actions.
function mount(){
  if(embeddedCalendar)return;
  if(!toastHost?.isConnected){toastHost=document.createElement('div');toastHost.dataset.teamsPlusToast='';document.body.append(toastHost);const r=toastHost.attachShadow({mode:'open'});element('style',r,panelCss+toastCss);flash=element('aside',r);flash.setAttribute('role','status');flash.hidden=true;skinHosts.add(toastHost);}
  if(mounted?.isConnected)return;mounted=document.createElement('div');mounted.dataset.teamsPlusPanel='main';document.body.append(mounted);rootBox=mounted.attachShadow({mode:'open'});
  element('style',rootBox,panelCss);skinHosts.add(mounted);syncTheme();
  main=element('section',rootBox);main.setAttribute('aria-label','Teams Plus');render();
}
const mainArea=()=>document.querySelector('[data-tid="app-layout-area--main"]');
function dockRect(){
  const area=mainArea()?.getBoundingClientRect(),box=area&&area.width>300?area:{left:68,top:48,width:innerWidth-68,height:innerHeight-48};
  // In a meeting the panel starts under Teams' meeting toolbar so leave, mic and camera stay reachable.
  const tb=live()&&document.querySelector('#hangup-button')?.closest('[role=toolbar]')?.getBoundingClientRect(),top0=tb&&tb.bottom>box.top?tb.bottom+4:box.top+8;
  if(dock==='page')return {left:box.left+8,top:top0,width:box.width-16,height:box.top+box.height-top0-8};
  const side=els('[role=complementary]').map(c=>c.getBoundingClientRect()).find(r=>r.width>220&&r.height>200);
  if(side&&live())return {left:side.left,top:side.top,width:side.width,height:side.height};
  const bar=document.querySelector('#hangup-button')?.closest('[role=toolbar]')?.getBoundingClientRect(),top=Math.max(box.top,bar?bar.bottom:box.top)+6,w=Math.min(400,box.width-16);
  return {left:box.left+8,top,width:w,height:box.top+box.height-top-8};
}
function placeDock(){
  if(!mounted)return;
  if(dock==='closed'){mounted.style.display='none';mounted.removeAttribute('data-dock');return;}
  const r=dockRect();mounted.dataset.dock=dock;
  Object.assign(mounted.style,{display:'block',left:Math.round(r.left)+'px',top:Math.round(r.top)+'px',width:Math.round(r.width)+'px',height:Math.round(r.height)+'px',bottom:'auto',right:'auto'});
}
function openDock(kind,v){
  mount();dock=kind;if(v)view=v;
  if(kind==='side'&&live()&&!roster())document.querySelector('#roster-button')?.click();
  render();syncLaunchers();
}
function closeDock(){dock='closed';placeDock();syncLaunchers();}
function stripIds(node){for(const e of [node,...node.querySelectorAll('[id],[data-tid]')]){e.removeAttribute('id');e.removeAttribute('data-tid');}}
function relabel(node,from,to){const t=[...node.querySelectorAll('*')].find(e=>!e.children.length&&e.textContent.trim()===from);if(t)t.textContent=to;}
function swapIcon(node,key){for(const svg of node.querySelectorAll('svg')){const n=makeIcon(key,Number(svg.getAttribute('width'))||20);n.setAttribute('class',svg.getAttribute('class')||'');if(svg.getAttribute('style'))n.setAttribute('style',svg.getAttribute('style'));svg.replaceWith(n);}}
function injectLaunchers(){
  if(!onTeams||window!==window.top)return;
  const nav=document.querySelector('[data-tid="app-bar-wrapper"] [role=navigation]');
  if(nav&&!nav.querySelector('[data-tp-app]')){
    const ref=[...nav.children].find(c=>c.querySelector('button[aria-pressed="false"]'));
    if(ref){
      const item=ref.cloneNode(true),from=ref.querySelector('button').getAttribute('aria-label');item.dataset.tpApp='1';stripIds(item);
      const b=item.querySelector('button');b.setAttribute('aria-label','Teams Plus');b.title='Teams Plus · مدير الحصص';relabel(item,from,'Teams Plus');swapIcon(item,'brand');
      b.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();dock==='page'?closeDock():openDock('page',current?'lesson':'home');},true);
      nav.append(item);
    }
  }
  const chat=document.querySelector('#chat-button');
  if(chat&&!document.querySelector('[data-tp-ubar]')){
    const b=chat.cloneNode(true);b.dataset.tpUbar='1';stripIds(b);b.removeAttribute('aria-expanded');b.removeAttribute('aria-pressed');
    b.setAttribute('aria-label','الفصل · Teams Plus');b.title='الفصل · Teams Plus';relabel(b,chat.getAttribute('aria-label')||'دردشة','الفصل');swapIcon(b,'class');
    b.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();dock!=='closed'?closeDock():openDock('page',current?'class':'home');},true);
    chat.before(b);
  }
  syncLaunchers();
}
function syncLaunchers(){
  const app=document.querySelector('[data-tp-app] button'),bar=document.querySelector('[data-tp-ubar]');
  app?.setAttribute('aria-pressed',String(dock==='page'&&!live()));bar?.setAttribute('aria-pressed',String(dock!=='closed'));
}
function refreshBar(){const bar=document.querySelector('[data-tp-ubar]');if(bar)bar.title='الفصل · Teams Plus'+(writer?' · '+(gap?'الرصد غير مكتمل':'حاضر '+(sample?.people.filter(p=>current?.students.some(x=>x.email===identify(p))).length||0)+'/'+current.students.length):'');if(!summaryBar)return;const k=sample?.people.filter(p=>current?.students.some(x=>x.email===identify(p))).length||0;
  summaryBar.textContent=writer?(gap?'الرصد غير مكتمل':'حاضر '+k+'/'+current.students.length)+' · انتظار '+(sample?.lobby.length||0)+' · ✋ '+(sample?.people.filter(x=>x.hand).length||0)+' · رسائل '+unread:'إدارة الحصص';
}
function setCurrent(s){if(writer&&s.id!==current.id)throw Error('أوقف الرصد قبل تبديل الحصة.');current=db('lesson:'+s.id)||s;save('lesson:'+s.id,current);detectClass(current,{emails:current.addresses||[]},true);save('selected',s.id);view='lesson';if(embeddedCalendar){calendarPort?.postMessage({type:'select',id:s.id,lesson:current});return;}mount();if(dock==='closed')openDock(live()?'side':'page','lesson');else render();}
function rememberInfo(item,day){setCurrent(calendarLesson(item,day));}
function discoverClass(s,url,scope){
  if(!s)return;const thread=url.searchParams.get('threadId');if(thread){s.seriesKey=thread;save('lesson:'+s.id,s);}
  const addresses=new Set(Array.from(scope?.querySelectorAll('[href^="mailto:"],[title*="@"],[aria-label*="@"]')||[]).flatMap(e=>([e.title,e.getAttribute('aria-label'),e.getAttribute('href')].join(' ').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/ig)||[]).map(keyText)));
  const hits=db('students',[]).filter(x=>addresses.has(x.email)),series=s.seriesKey&&db('series:'+s.seriesKey);
  s.addresses=[...addresses].filter(x=>hits.some(p=>p.email===x));s.invitees=inviteeNames(scope);save('lesson:'+s.id,s);
  if(series&&!s.group)applyGroup(s,series,'فصل السلسلة المحفوظ');else detectClass(s,{emails:s.addresses,names:s.invitees},true);if(embeddedCalendar)calendarPort?.postMessage({type:'select',id:s.id,lesson:s});render();
}
function rememberJoin(){
  const links=Array.from(document.querySelectorAll('a[href*="/l/meetup-join/"]')),a=links.find(visible)||links[0];
  if(a&&current)save('join:'+current.id,a.href);return a?.href||'';
}
// Outlook's event form lists invitees as Fluent tags with display names only (no email).
function inviteeNames(scope){
  const pick=root=>Array.from(root?.querySelectorAll('.fui-Tag__primaryText,.fui-Tag .primaryText')||[]).filter(visible).map(e=>e.textContent.replace(/\s+/g,' ').trim());
  const names=pick(scope).length?pick(scope):pick(document);
  return [...new Set(names)].filter(x=>x&&!/^(online meeting|اجتماع عبر الإنترنت|اجتماع Microsoft Teams)$/i.test(x));
}
function backups(){
  action(main,'نسخة احتياطية للكشوف والربط',()=>{const series=GM_listValues().filter(k=>k.startsWith(pre+'series:')).map(k=>[k.slice(pre.length+7),GM_getValue(k)]);download('teams-plus-rosters.json',new Blob([JSON.stringify({format:1,students:db('students',[]),series})],{type:'application/json'}));});
  action(main,'استعادة النسخة',()=>upload('.json',async f=>{const d=JSON.parse(await f.text());if(d.format!==1||!Array.isArray(d.students)||!d.students.every(x=>emailRE.test(x.email)&&typeof x.name==='string'&&typeof x.group==='string')||!Array.isArray(d.series)||!d.series.every(x=>Array.isArray(x)&&x.every(y=>typeof y==='string')))throw Error('نسخة غير صالحة.');
    if(await ask('استعادة كشف من '+d.students.length+' طالبًا وروابط فصوله؟')){save('students',d.students);for(const [k,v] of d.series)save('series:'+k,v);render();}}));
}
const organCommands=[
  ['دردشة الطلاب',/^(إجراء دردشة|chat)$/i],['إذن المايكات',/^(إلغاء كتم صوت أنفسهم|unmute themselves)$/i],
  ['إذن الكاميرات',/^(تشغيل كاميراتهم|turn on their cameras)$/i],['إذن التقديم',/^(تقديم|present)$/i],
  ['ساحة الانتظار',/^(تمكين ساحة الانتظار|enable lobby)$/i],['قفل الدخول للجميع',/^(تأمين الاجتماع|lock meeting|lock the meeting)$/i]
];
const personCommands=[
 ['كتم المايك',/^(كتم صوت المشارك|mute participant)$/i],['السماح بالمايك',/^(السماح بالميكروفون|allow mic|allow microphone)$/i],
 ['منع المايك',/^(تعطيل الميكروفون|disable mic|disable microphone)$/i],['السماح بالكاميرا',/^(السماح بالكاميرا|allow camera)$/i],
 ['منع الكاميرا',/^(تعطيل الكاميرا|disable camera)$/i],['خفض اليد',/^(خفض يد|خفض اليد|lower hand)$/i],
 ['منح التقديم',/^(جعله مقدم عرض|جعل مقدم عرض|make a presenter)$/i],['إعادته للحضور',/^(جعل أحد الحضور|make an attendee)$/i],
 ['إزالة من الاجتماع',/^(إزالة من الاجتماع|remove from meeting)$/i]
];
const openMenu=()=>els('[role=menu]').filter(m=>m.querySelector('[role^="menuitem"]')).at(-1);
function dismiss(menu){(menu?.querySelector(':focus')||menu)?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));}
async function orgMenu(){const trigger=document.querySelector('#organizer-control-button')||buttonBy(/^(عناصر التحكم|controls)$/i);if(!trigger)throw Error('أدوات المنظم غير متاحة.');
  if(!openMenu()?.querySelector('[role=menuitemcheckbox]')||!buttonBy(organCommands[5][1],openMenu()||document))trigger.click();
  return sleepUntil(()=>{const lock=buttonBy(organCommands[5][1]);return lock?.closest('[role=menu]');});}
async function orgAction(label,re){
  const m=await orgMenu(),el=buttonBy(re,m);if(!enabled(el))throw Error('الصلاحية غير متاحة.');
  const was=el.getAttribute('aria-checked')==='true';
  if(!await ask(label+' · الحالة '+(was?'مفعّلة':'غير مفعّلة')+'\n'+(label==='قفل الدخول للجميع'&&!was?'القفل يمنع عودة الطالب عند انقطاعه.\n':'')+'تغيير هذه الحالة؟')){dismiss(m);return;}
  el.click();if(current)log(current,'طلب تغيير '+label,'',was?'إيقاف':'تفعيل');
  notice('راجع تأكيد Teams إن ظهر.');await pause(400);
  if(els('[role=alertdialog],[role=dialog]').some(d=>buttonBy(/^(تأمين|قفل|lock|تأكيد|confirm)$/i,d)))return;
  const menu=await orgMenu(),check=buttonBy(re,menu);if(check?.getAttribute('aria-checked')===String(!was)){if(current)log(current,'تأكد تغيير '+label,'',was?'إيقاف':'تفعيل');notice('تأكد التغيير.');}else notice('لم يتأكد التغيير.');dismiss(menu);
}
async function personMenu(p){
  const fresh=roster()?.people.find(x=>(x.identifier||x.address)===(p.identifier||p.address));if(!fresh||!p.key)throw Error('تعذّر تحديد المشارك الحالي.');
  const others=els('[role=menuitem]').filter(e=>e.getAttribute('aria-label')?.split(/[,،]/)[0].trim()===p.title);
  const more=buttonBy(/المزيد من الخيارات|more options/i,fresh.el);
  if(more)more.click();else{const target=others.length===1&&roster().people.filter(x=>x.title===p.title).length===1?others[0]:fresh.el;
    target.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2}));}
  return sleepUntil(()=>{const m=openMenu();return m&&personCommands.some(([,re])=>buttonBy(re,m))&&m;},2200);
}
async function personAct(p,label,re){
  const m=await personMenu(p),e=buttonBy(re,m);if(!enabled(e)){dismiss(m);throw Error('لا يعرض Teams هذا الإجراء حاليًا.');}
  if(label==='إزالة من الاجتماع'&&!await ask('إزالة '+p.title+' من الاجتماع؟')){dismiss(m);return;}
  e.click();log(current,'طلب '+label,p.identifier||p.address);
  if(label==='إزالة من الاجتماع'){const mail=identify(p);blocked.add(mail);log(current,'منع عودة تلقائية',mail);}
  notice('أُرسل الإجراء إلى Teams.');await pause(300);sampleLive();render();
}
async function profile(p){
  const row=roster()?.people.find(x=>x.identifier===p.identifier&&p.identifier);const av=row?.el.querySelector('[data-tid="calling-roster-item-avatar"]');if(!av)throw Error('بطاقة الحساب غير متاحة.');
  if(els('[role=dialog]').some(d=>buttonBy(/^البريد الإلكتروني:|^email:/i,d)))throw Error('أغلق بطاقة الحساب المفتوحة وأعد المحاولة.');
  av.click();const dialog=await sleepUntil(()=>els('[role=dialog]').find(d=>buttonBy(/^البريد الإلكتروني:|^email:/i,d)));
  const mail=keyText(name(buttonBy(/^البريد الإلكتروني:|^email:/i,dialog)).split(':').slice(1).join(':'));
  if(!emailRE.test(mail)||!await ask('ربط '+p.title+' بالبريد '+mail+'؟'))return;
  const ids=db('identity',{});ids[p.identifier]=mail;save('identity',ids);log(current,'مطابقة هوية',p.identifier);
  dismiss(dialog);render();
}
function participation(who,label){if(current.approved)throw Error('الكشف معتمد. أعد فتح المراجعة أولًا.');log(current,'مشاركة',who,label);notice('احتُسبت مشاركة '+label);render();}
function partCounts(){
  const ids=db('identity',{}),h=events(current.id),removed=new Set(h.filter(e=>e.type==='تصحيح مشاركة').map(e=>e.note)),m=new Map();
  for(const e of h)if(e.type==='مشاركة'&&!removed.has(e.eid)){const k=ids[e.who]||e.who;m.set(k,(m.get(k)||0)+1);}
  return m;
}
function undoParticipation(who){
  if(current.approved)throw Error('أعد فتح مراجعة الكشف أولًا.');
  const ids=db('identity',{}),hist=events(current.id),removed=new Set(hist.filter(x=>x.type==='تصحيح مشاركة').map(x=>x.note));
  const last=hist.filter(e=>e.type==='مشاركة'&&(ids[e.who]||e.who)===(ids[who]||who)&&!removed.has(e.eid)).at(-1);
  if(!last)throw Error('لا توجد مشاركة قابلة للتراجع.');log(current,'تصحيح مشاركة',who,last.eid);notice('أُلغي احتساب آخر مشاركة.');render();
}
const keyOf=p=>identify(p)||p.identifier||p.address||'';
const micCmd=p=>p.mic==='مايك مفتوح'?personCommands[0]:p.mic==='مايك ممنوع'?personCommands[1]:personCommands[2];
const micLabel=p=>({'مايك مفتوح':'كتم المايك','مايك ممنوع':'السماح بالمايك'})[p.mic]||'منع المايك';
async function endTurn(p){if(p.mic==='مايك مفتوح')await personAct(p,...personCommands[0]);if(p.hand)await personAct(p,...personCommands[5]);if(settings.restoreBlock)await personAct(p,...personCommands[2]);}
// Each student card carries the actions a teacher uses during the lesson; the drawer holds the rest.
function studentRow(list,{st,p,state},counts){
  const who=st?.email||keyOf(p),label=st?.name||p.title,count=counts.get(who)||0,id='r:'+who,locked=!!current.approved;
  const r=element('div',list);r.className='card '+(state==='حاضر'?'in':state==='غادر'?'out':state==='لم يدخل'?'off':'')+(p?.hand?' hand':'')+(openRow===id?' open':'');
  if(count)element('span',r,'+'+count).className='badge';
  const w=element('button',r);w.type='button';w.className='who';w.title='المزيد من الإجراءات · '+label;w.onclick=()=>cardMenu({st,p,state},label,who);
  element('strong',w,label);
  element('small',w,[state,p?.hand?'✋ '+p.hand:'',p?.mic||'',!st?(emailRE.test(identify(p))?'خارج الكشف':'هوية غير متحققة'):''].filter(Boolean).join(' · '));
  // "+" is last: the action row is pinned at that edge, so "+" never moves when others appear.
  const acts=element('div',r);acts.className='acts';
  if(p)iconAction(acts,'mic',micLabel(p)+' · '+label,()=>personAct(p,...micCmd(p)),!writer,p.mic==='مايك مفتوح');
  if(p?.hand)iconAction(acts,'hand','خفض يد '+label,()=>personAct(p,...personCommands[5]),!writer);
  if(count)iconAction(acts,'undo','تراجع عن آخر مشاركة · '+label,()=>undoParticipation(who),locked);
  iconAction(acts,'plus','تسجيل مشاركة · '+label,()=>participation(who,label),locked);
}
// The rest of a student's actions open in a short menu over the cards.
async function cardMenu({st,p,state},label,who){
  const items=[],locked=!!current.approved;
  if(!locked){items.push(['تسجيل مشاركة',()=>participation(who,label)]);if((partCounts().get(who)||0))items.push(['تراجع عن آخر مشاركة',()=>undoParticipation(who)]);}
  if(p&&writer){
    items.push(['إذن كلام مؤقت',()=>timedSpeaker(p)],['إنهاء الدور',()=>endTurn(p)],[micLabel(p),()=>personAct(p,...micCmd(p))]);
    for(const [l,re] of personCommands.filter((_,i)=>i>=3&&i!==8))items.push([l,()=>personAct(p,l,re)]);
    items.push(['إزالة من الاجتماع',()=>personAct(p,...personCommands[8])]);
    if(p.identifier&&!identify(p).includes('@'))items.push(['مطابقة بريد الحساب',()=>profile(p)]);
  }
  if(st&&!writer&&!locked){
    const h=events(current.id).filter(e=>(db('identity',{})[e.who]||e.who)===st.email&&['دخول مرصود','خروج مرصود'].includes(e.type)),inside=h.at(-1)?.type==='دخول مرصود';
    items.push([inside?'تسجيل خروج يدوي':'تسجيل حضور يدوي',()=>{log(current,inside?'خروج مرصود':'دخول مرصود',st.email,'تأكيد المعلم','رصد يدوي');notice('حُفظ التوقيت');render();}]);
  }
  if(!items.length){notice(writer?'لا توجد إجراءات أخرى.':'إجراءات Teams متاحة أثناء الرصد.');return;}
  const pick=await choose(label+' · '+state+(st?.group?' · '+st.group:''),items.map(x=>x[0]));
  if(pick!=null){try{await items[pick][1]();}catch(e){notice(e.message);}}
}
let gridStamp='';
function classPage(){
  if(!current)return;
  element('small',main,'كشف '+(current.group||'غير مربوط'));classHintBox();
  const people=sample?.people||[],students=current.students,counts=partCounts(),ids=db('identity',{});
  const past=new Set(events(current.id).filter(e=>e.type==='دخول مرصود').map(e=>ids[e.who]||e.who));
  const manual=new Map();for(const ev of events(current.id))if(ev.source==='رصد يدوي')manual.set(ev.who,ev.type);
  const cards=students.map(st=>({st,p:people.find(x=>identify(x)===st.email)}));
  for(const p of people)if(!students.some(st=>st.email===identify(p)))cards.push({p});
  for(const c of cards)c.state=c.p?'حاضر':!writer&&manual.has(c.st?.email)?(manual.get(c.st.email)==='دخول مرصود'?'حاضر':'غادر'):gap||!writer?'غير مؤكد':past.has(c.st.email)?'غادر':'لم يدخل';
  const sum=element('div',main);sum.className='chips';
  for(const k of ['حاضر','لم يدخل','غادر','غير مؤكد']){const n=cards.filter(c=>c.state===k).length;if(n||k==='حاضر')element('span',sum,k+' '+n).className='chip';}
  if(sample?.lobby.length)element('span',sum,'انتظار '+sample.lobby.length).className='chip';
  if(gap)element('span',sum,'الرصد غير مكتمل · آخر قراءة '+(clock(lastSeen)||'—')).className='chip';
  if(!writer&&live()&&!current.approved)action(main,'بدء متابعة هذا الاجتماع',()=>startTracking());
  if(sample?.lobby.length){
    const q=element('div',main);q.className='queue';element('strong',q,'ساحة الانتظار · '+sample.lobby.length);
    const matched=sample.lobby.filter(p=>['mail','name'].includes(lobbyMatch(p).kind));
    if(matched.length)action(q,'قبول طلاب الفصل · '+matched.length,()=>admitClass(matched.map(p=>p.title)));
    for(const p of sample.lobby){const m=lobbyMatch(p),r=element('div',q);r.className='st lobby'+(m.kind==='outside'||m.dup?' warn':'');const w=element('div',r);w.style.flex='1';element('strong',w,p.title);element('small',w,' · '+m.text);
      iconAction(r,'check','قبول '+p.title,()=>{const b=buttonBy(ADMIT,p.el);if(!p.el.isConnected||!enabled(b))throw Error('طلب الانتظار غير متاح.');b.click();log(current,'طلب قبول يدوي',identify(p),p.title);});
      iconAction(r,'close','رفض '+p.title,async()=>{const b=buttonBy(DENY,p.el);if(!p.el.isConnected||!enabled(b))throw Error('طلب الانتظار غير متاح.');if(!await ask('رفض دخول '+p.title+'؟'))return;b.click();log(current,'رفض من الانتظار',identify(p),p.title);});}
  }
  const queue=people.filter(x=>x.hand).sort((a,b)=>(Number(a.hand)||99)-(Number(b.hand)||99));
  if(queue.length){
    const q=element('div',main);q.className='queue';element('strong',q,'الأيدي المرفوعة · '+queue.length);
    for(const p of queue){const r=element('div',q);r.className='st';element('span',r,p.hand).className='badge';const n=element('strong',r,p.title);n.style.flex='1';
      iconAction(r,'mic','السماح بالكلام · '+p.title,()=>personAct(p,...personCommands[1]),p.mic!=='مايك ممنوع');
      iconAction(r,'plus','تسجيل مشاركة · '+p.title,()=>participation(keyOf(p),p.title),!!current.approved);
      iconAction(r,'hand','خفض يد '+p.title,()=>personAct(p,...personCommands[5]));}
    action(q,'خفض جميع الأيدي',()=>groupAction(/^(خفض جميع الأيدي|خفض كل الأيدي|lower all hands)$/i));
  }
  const bar=element('div',main);bar.className='toolbar';const chips=element('div',bar);chips.className='chips';
  for(const f of ['الكل','حاضر','لم يدخل','غادر','رفع اليد','شارك','لم يشارك','خارج الكشف']){const b=element('button',chips,f);b.type='button';b.className='chip';b.setAttribute('aria-pressed',String(filter===f));b.onclick=()=>{filter=f;render();};}
  if(live()&&current)action(bar,'إنهاء الحصة',endLesson).classList.add('danger');
  const sr=element('input',bar);sr.placeholder='بحث باسم الطالب';sr.value=search;sr.setAttribute('aria-label','بحث باسم الطالب');
  action(bar,'اختيار حاضر لم يشارك',()=>{const pool=cards.filter(c=>c.p&&c.st&&!(counts.get(c.st.email)||0));if(!pool.length)throw Error('لا يوجد حاضر مطابق لم يشارك.');const c=pool[Math.floor(Math.random()*pool.length)];cardMenu(c,c.st.name,c.st.email);});
  const list=element('div',main);list.className='cards';
  function draw(){
    list.replaceChildren();
    const shown=cards.filter(c=>{const label=c.st?.name||c.p.title,n=counts.get(c.st?.email||keyOf(c.p))||0;if(search&&!norm(label).includes(norm(search)))return false;
      return filter==='الكل'||(filter==='رفع اليد'?!!c.p?.hand:filter==='شارك'?n>0:filter==='لم يشارك'?n===0&&c.state==='حاضر':filter==='خارج الكشف'?!c.st:c.state===filter);})
      .sort((a,b)=>(a.p?0:1)-(b.p?0:1)||(a.st?.name||a.p.title).localeCompare(b.st?.name||b.p.title,'ar'));
    for(const c of shown)studentRow(list,c,counts);
    fitCards(list,shown.length);
    if(!shown.length)element('p',list,students.length||people.length?'لا يوجد طلاب في هذا التصنيف.':'الفصل غير محدد بعد. اعتمد اقتراح الفصل أو اختره من بطاقة الحصة.');
  }
  sr.oninput=()=>{search=sr.value;draw();};draw();
}
// All cards of the class fit the panel without scrolling: pick the column count that gives the
// largest card for the space left, and shrink the card content as cards get smaller.
function fitCards(list,count){
  list.removeAttribute('data-size');list.style.gridTemplateColumns='';list.style.gridAutoRows='';main.classList.remove('fit');
  if(dock!=='page'||!count)return;
  main.classList.add('fit');
  const top=list.getBoundingClientRect().top,bottom=main.getBoundingClientRect().bottom-12,W=list.clientWidth,H=Math.max(90,bottom-top),gap=6;
  let best=null;
  for(let c=1;c<=count;c++){const r=Math.ceil(count/c),w=(W-(c-1)*gap)/c,h=(H-(r-1)*gap)/r;if(w<92)break;const s=Math.min(w/2.2,h);if(!best||s>best.s)best={c,h,s};}
  if(!best)return;
  list.style.gridTemplateColumns='repeat('+best.c+',minmax(0,1fr))';list.style.gridAutoRows=Math.floor(Math.min(best.h,150))+'px';
  list.dataset.size=best.h<56?'xs':best.h<80?'s':'m';
}
// A small participation counter inside Teams' own people list, next to each name.
function rosterChips(){
  if(!writer||!sample||!current||current.approved)return;const counts=partCounts();
  for(const p of sample.people){
    const row=p.el;if(!row?.isConnected)continue;const who=keyOf(p),n=counts.get(who)||0;
    let host=row.querySelector('[data-tp-chip]');
    if(!host){
      host=document.createElement('span');host.dataset.tpChip='';host.style.cssText='display:inline-flex;align-items:center;flex:none;margin-inline:6px';
      const r=host.attachShadow({mode:'open'});element('style',r,'button{font:600 12px/1 var(--font,"Segoe UI"),sans-serif;min-width:30px;height:24px;padding:0 7px;border-radius:12px;border:1px solid var(--brand,#7f85f5);background:transparent;color:var(--brand,#7f85f5);cursor:pointer}button:hover{background:var(--brand,#7f85f5);color:var(--on,#fff)}');
      const b=element('button',r);b.type='button';
      for(const ev of ['pointerdown','mousedown','keydown','contextmenu'])b.addEventListener(ev,e=>e.stopPropagation());
      b.addEventListener('click',e=>{e.stopPropagation();e.preventDefault();try{participation(host.dataset.who,host.dataset.name);}catch(err){notice(err.message);}});
      (row.firstElementChild||row).append(host);skinHosts.add(host);syncTheme();
    }
    host.dataset.who=who;host.dataset.name=p.title;const b=host.shadowRoot.querySelector('button');const text=n?'+'+n:'+';
    if(b.textContent!==text){b.textContent=text;b.title='تسجيل مشاركة · '+p.title;b.setAttribute('aria-label','تسجيل مشاركة · '+p.title+(n?' · '+n:''));}
  }
}
async function groupAction(re){
  if(!roster())document.querySelector('#roster-button')?.click();const more=await sleepUntil(()=>buttonBy(/^(المزيد من الإجراءات|more actions)$/i,document.querySelector('[role=complementary]')||document));
  more.click();const m=await sleepUntil(openMenu);const e=buttonBy(re,m);if(!enabled(e)){dismiss(m);throw Error('لا يعرض Teams هذا الأمر الجماعي الآن.');}e.click();log(current,'طلب إجراء جماعي','',name(e));notice('راجع نتيجة الإجراء في Teams.');
}
let deadline=0;
async function classMode(mode){
  const plans={'شرح':[false,false,false,false],'مناقشة':[true,true,false,false],'هدوء سريع':[false,false,false,false]};
  const plan=plans[mode];if(!plan)return;const changed=[];
  let menu=await orgMenu();for(let i=0;i<4;i++){const e=buttonBy(organCommands[i][1],menu);if(e&&enabled(e)&&(e.getAttribute('aria-checked')==='true')!==plan[i])changed.push(i);}
  dismiss(menu);if(!changed.length){notice('الإعدادات الظاهرة متطابقة.');return;}
  if(!await ask('وضع '+mode+' · تغيير '+changed.map(i=>organCommands[i][0]+' '+(plan[i]?'سماح':'منع')).join('، ')+'؟'))return;
  const done=[];
  try{for(const i of changed){menu=await orgMenu();const e=buttonBy(organCommands[i][1],menu);if(!enabled(e))throw Error('تغيرت صلاحيات التحكم.');
    if((e.getAttribute('aria-checked')==='true')!==plan[i])e.click();await pause(250);menu=await orgMenu();
    const check=buttonBy(organCommands[i][1],menu);if(check?.getAttribute('aria-checked')!==String(plan[i]))throw Error('يرجى مراجعة تأكيد Teams لـ '+organCommands[i][0]);done.push(organCommands[i][0]);dismiss(menu);}}
  finally{log(current,'تطبيق وضع '+mode,'','تأكد: '+done.join('، '));notice('تأكد تغيير '+done.length+' خيارات');}
}
async function timedSpeaker(p){
  const minutes=Number(await askText('مدة إذن الكلام بالدقائق','1'));if(!(minutes>0&&minutes<=60))return;
  if(p.mic==='مايك ممنوع')await personAct(p,...personCommands[1]);
  speakerTimer={until:now()+minutes*60000,key:p.identifier||p.address,lesson:current.id};
  log(current,'إذن كلام مؤقت',speakerTimer.key,minutes+' دقيقة');notice('بدأ مؤقت إذن الكلام.');
}
let speakerTimer=null;
async function expireSpeaker(){
  if(!speakerTimer||now()<speakerTimer.until||uiBusy)return;
  const task=speakerTimer;speakerTimer=null;
  if(!writer||task.lesson!==current.id)return;const p=roster()?.people.find(x=>(x.identifier||x.address)===task.key);
  if(!p)return;uiBusy=true;try{await personAct(p,...personCommands[2]);}catch{notice('انتهت المهلة. تعذر تأكيد سحب إذن المايك.');}finally{uiBusy=false;}
}
function inspectToasts(){
  // Observed live 2026-12-03: with the chat pane closed Teams shows [data-tid=chat-bubble-message]
  // (sender name followed by the text) and re-renders it a few seconds later, so dedupe by text.
  const selectors='[data-tid="chat-bubble-message"],[data-tid*="chat-notification"],[data-tid*="message-notification"],[data-tid*="message-toast"]';
  for(const toast of els(selectors)){
    if(toastSeen.has(toast))continue;toastSeen.add(toast);if(settings.mode==='off')continue;
    const txt=toast.textContent.trim();if(!txt||chatObserved)continue;
    const t=now();for(const [k,v] of bubbleSeen)if(t-v>20000)bubbleSeen.delete(k);if(bubbleSeen.has(txt))continue;bubbleSeen.set(txt,t);
    const author=(sample?.people||[]).map(p=>p.title).filter(n=>n&&txt.startsWith(n)).sort((a,b)=>b.length-a.length)[0]||'';
    const content=author?txt.slice(author.length).trim():txt;
    unread++;notice('رسالة جديدة'+(author&&settings.mode!=='private'?' · '+author:'')+(settings.mode==='text'?' · '+content.slice(0,100):''),true);
  }
}
const toastSeen=new WeakSet(),bubbleSeen=new Map();
async function manageMembers(){
  const rows=els('[role=row],[role=listitem]').filter(e=>e.querySelector('a[href^="mailto:"]'));
  if(!rows.length)throw Error('افتح قائمة أعضاء فريق تعرض أسماءهم وبريدهم ثم أعد المحاولة.');
  const group=await askText('اسم الفصل لربط الأعضاء الظاهرين به');if(!group?.trim())return;
  const data=rows.map(e=>{const a=e.querySelector('a[href^="mailto:"]');const email=keyText(a.href.slice(7).split('?')[0]);const name=e.querySelector('[data-tid*="display-name"],[data-tid*="displayName"],[role=gridcell]')?.textContent.trim()||a.textContent.trim();return [name,email,group.trim()];}).filter(([n,m])=>n&&emailRE.test(m));
  if(!data.length)throw Error('لم تظهر حسابات قابلة للقراءة.');
  download('أعضاء الفريق الظاهرون.csv',csv([['اسم الطالب','البريد','الفصل'],...data]));notice('صُدّرت الصفوف الظاهرة فقط.');
}
async function preparedMessage(){
  const draft=await askText('عدّل الرسالة ثم انسخها إلى دردشة الحصة',db('message-template','اكتب إجابتك في دردشة الحصة.'));if(!draft?.trim())return;
  save('message-template',draft);await navigator.clipboard.writeText(draft);const b=document.querySelector('#chat-button')||buttonBy(/^(دردشة|الدردشة|المحادثة|chat)$/i);if(b&&b.getAttribute('aria-expanded')!=='true')b.click();notice('نُسخت الرسالة. الصقها وأرسلها في الدردشة.');
}

function controlsPage(){
  function group(title){const block=element('div',main);block.className='group';element('h4',block,title);return block;}
  const modes=group('أوضاع الحصة'),controls=group('صلاحيات الاجتماع'),tools=group('أدوات الشرح'),finish=group('نهاية الحصة');finish.classList.add('end');
  action(controls,'قراءة حالة عناصر التحكم',async()=>{const m=await orgMenu();const summary=organCommands.map(([l,re])=>{const e=buttonBy(re,m);return l+' · '+(e?(e.getAttribute('aria-checked')==='true'?'مفعّل':'متوقف'):'غير متاح');});dismiss(m);await tell(summary.join('\n'));});
  for(const mode of ["شرح","مناقشة","هدوء سريع"])action(modes,"وضع "+mode,()=>classMode(mode));action(tools,"رسالة جاهزة",preparedMessage);
  const toggles=organCommands.map(([label,re])=>action(controls,label,async()=>{await orgAction(label,re);await readStates();},!live()));
  // Read the organizer menu once when the tab opens and show each state on its button.
  async function readStates(){
    if(!live())return;let m;try{m=await orgMenu();}catch{return;}
    organCommands.forEach(([label,re],i)=>{const e=buttonBy(re,m),b=toggles[i];if(!b?.isConnected)return;const on=e?.getAttribute('aria-checked')==='true';
      b.lastChild.textContent=label+' · '+(e?(on?'مسموح':'متوقف'):'غير متاح');b.classList.toggle('primary',!!on&&i<4);b.setAttribute('aria-pressed',String(!!on));});
    dismiss(m);
  }
  if(live()&&!uiBusy)setTimeout(()=>{if(view==='controls')readStates();},50);
  action(tools,'كتم الجميع الآن',()=>groupAction(/^(كتم الجميع|كتم صوت الجميع|mute all)$/i));
  action(tools,'خفض جميع الأيدي',()=>groupAction(/^(خفض جميع الأيدي|خفض كل الأيدي|lower all hands)$/i));
  action(tools,'فحص سلامة السكربت',healthReport);
  action(tools,'عرض المزيد من الخيارات',async()=>{const m=await orgMenu();const e=buttonBy(/^(عرض المزيد من الخيارات|more options)$/i,m);if(!e)throw Error('الخيار غير متاح.');e.click();});
  action(tools,'فتح دردشة الاجتماع',()=>{const b=document.querySelector('#chat-button')||buttonBy(/^(دردشة|الدردشة|المحادثة|chat|show chat)$/i);if(!b)throw Error('تعذّر تحديد زر الدردشة.');b.click();unread=0;refreshBar();});
  action(tools,'مؤقت نشاط',async()=>{const m=Number(await askText('مدة النشاط بالدقائق','3'));if(m>0&&m<=180){deadline=now()+m*60000;notice('بدأ مؤقت النشاط');}});
  action(finish,'إنهاء الحصة',endLesson).classList.add('danger');
  action(finish,'فتح أمر إنهاء الاجتماع في Teams فقط',async()=>{if(!await ask('فتح أمر إنهاء الاجتماع للجميع؟ أكمل تأكيد Teams.'))return;
    const leave=document.querySelector('#hangup-button')||live(),area=leave?.closest('[role=group]');const b=area&&buttonBy(/المزيد من الخيارات|more options/i,area);if(!b)throw Error('استخدم القائمة بجوار مغادرة في Teams.');b.click();
    const e=await sleepUntil(()=>buttonBy(/^(إنهاء الاجتماع|end meeting)$/i));e.click();log(current,'طلب إنهاء الاجتماع','','يحتاج تأكيد Teams');});
}
function reportPage(){
  const s=current,data=makeReport(s),summary=data['ملخص الحصة'];element('p',main,summary.slice(5).map(r=>r.join(' ')).join(' · '));
  action(main,'استيراد فترات تقرير Teams',()=>importAttendance(s));
  element('p',main,db('official:'+s.id,[]).length?'أُضيفت فترات من تقرير Teams.':'بانتظار استيراد تقرير Teams. يمكنك تصدير مسودة الرصد المحلي الآن.');
  action(main,'مرجع التأخر',async()=>{const v=await askText('توقيت بداية الحصة الفعلي HH:MM',new Date(s.reference||s.start).toTimeString().slice(0,5));if(!v)return;if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))throw Error('وقت غير صحيح.');const d=new Date(s.start);d.setHours(...v.split(':').map(Number),0,0);s.reference=+d;s.approved=false;save('lesson:'+s.id,s);render();});
  action(main,'تأكيد انتهاء الحصة',async()=>{if(!await ask('هل انتهى الاجتماع للجميع؟'))return;if(writer)stopTracking('تأكيد المعلم انتهاء الحصة',true);s.state='منتهية';save('lesson:'+s.id,s);render();});
  if(s.approved)action(main,'إعادة فتح المراجعة',async()=>{if(await ask('فتح الكشف المعتمد للتصحيح؟')){s.approved=false;save('lesson:'+s.id,s);log(s,'إعادة فتح المراجعة');render();}});
  action(main,'اعتماد الكشف',async()=>{if(writer||s.state!=='منتهية')throw Error('أكد انتهاء الحصة قبل الاعتماد.');if(await ask('اعتماد الكشف بعد مراجعة الحالات؟')){s.approved=now();save('lesson:'+s.id,s);log(s,'اعتماد الكشف');render();}});
  action(main,'تحميل تقرير Excel',()=>download('Teams Plus - '+s.title+' - '+s.day+'.xlsx',workbook(makeReport(s))));
  action(main,'تحميل كشف CSV',()=>download('Teams Plus - '+s.day+'.csv',csv(makeReport(s)['كشف الطلاب'])));
  for(const [kind,rows] of Object.entries(data).slice(1)){const box=element('details',main);element('summary',box,kind+' · '+(rows.length-1));box.addEventListener('toggle',()=>{if(!box.open||box.querySelector('table'))return;const wrap=element('div',box);wrap.className='tablewrap';const table=element('table',wrap);const head=element('tr',element('thead',table));for(const col of rows[0])element('th',head,col).scope='col';const tbody=element('tbody',table);for(const row of rows.slice(1)){const tr=element('tr',tbody);for(const cell of row)element('td',tr,cell);}});}
}
function prefsPage(){
  function pref(label,key,items){const row=element('label',main);row.className='row';element('span',row,label);select(row,items,String(settings[key]),v=>{settings[key]=v==='true'?true:v==='false'?false:v;save('prefs',settings);});}
  pref('الميكروفون عند الانضمام المباشر','joinMic',[['true','تشغيل'],['false','كتم']]);pref('الكاميرا عند الانضمام المباشر','joinCam',[['false','إيقاف'],['true','تشغيل']]);
  pref('تنبيه قبل الحصة','remind',[['5','قبل 5 دقائق'],['10','قبل 10 دقائق'],['2','قبل دقيقتين'],['0','إيقاف']]);
  action(main,'التحقق من وجود تحديث',async()=>{const v=await checkUpdate(true);if(v&&!newerVersion(v,localVersion))notice('لديك أحدث نسخة · '+localVersion);else if(!v)notice('تعذر التحقق الآن.');});
  pref('تنبيهات الرسائل','mode',[['off','إيقاف'],['private','تنبيه عام'],['name','اسم المرسل'],['text','معاينة الرسالة']]);
  pref('مدة التنبيه','seconds',[['3','3 ثوانٍ'],['5','5 ثوانٍ'],['10','10 ثوانٍ']]);
  pref('إشعار النظام إذا كان التبويب في الخلفية','system',[['false','إيقاف'],['true','تفعيل']]);
  pref('سياسة قبول هوية مطابقة في الانتظار','admit',[['manual','يدوي'],['return','من سبق حضوره'],['class','جميع المطابقين للكشف']]);
  pref('إعادة منع المايك بعد إنهاء الدور','restoreBlock',[['false','إيقاف'],['true','تفعيل']]);
  element('p',main,'ملف Excel أو CSV بعناوين من اختيارك. المطلوب اسم وبريد لكل طالب؛ أضف عمود الفصل لعدة فصول أو اكتب اسمه عند الاستيراد. احذف الصفوف التجريبية من القالب قبل التعبئة.');action(main,'قالب Excel',()=>templateFile(true));action(main,'قالب CSV',()=>templateFile(false));action(main,'استيراد كشف الطلاب',importRoster);if(onTeams)action(main,'تصدير أعضاء الفريق الظاهرين',manageMembers);backups();about(main);
}
function render(){
  if(!main)return;placeDock();if(dock==='closed'){refreshBar();return;}
  const keep=main.scrollTop;main.replaceChildren();main.classList.remove('fit');
  const top=element('header',main);top.className='top';const title=element('strong',top,'Teams Plus');icon(title,'brand');summaryBar=element('small',top);refreshBar();
  if(dock==='side')iconAction(top,'lesson','توسيع اللوحة',()=>openDock('page'));else if(live())iconAction(top,'back','لوحة جانبية',()=>openDock('side'));
  iconAction(top,'close','إغلاق',closeDock);
  queueMicrotask(()=>{main.scrollTop=keep;});
  const nav=element('nav',main);nav.setAttribute('aria-label','أقسام مدير الحصص');
  const tabs=dock==='side'&&current
    ?[...(current&&live()?[['class','الفصل'],['controls','التحكم']]:[]),['lesson','الحصة'],['report','التقرير'],...(calendarAvailable()?[['calendar','حصص اليوم']]:[]),...(!live()?[['class','الفصل']]:[])]
    :[...(calendarAvailable()?[['calendar','حصص اليوم']]:[]),['home','الحصص المحفوظة'],['prefs','الإعدادات والكشوف'],...(current?[['lesson','بطاقة الحصة'],['class','الفصل'],['report','التقرير']]:[]),...(current&&onTeams&&live()?[['controls','التحكم']]:[])];
  if(dock==='side')nav.classList.add('compact');
  for(const [v,l] of tabs){const b=action(nav,l,()=>{view=v;render();},view===v);if(view===v)b.setAttribute('aria-current','page');if(dock!=='side')icon(b,({calendar:'calendar',home:'calendar',prefs:'settings',lesson:'lesson',class:'class',report:'report',controls:'settings'})[v]);}
  if(view==='calendar'&&calendarAvailable()){calendarPage();return;}
  if(view==='prefs'){prefsPage();return;}
  if(view==='home'||!current){
    element('h3',main,'الحصص المحفوظة');for(const s of sessionKeys())action(main,s.day+' · '+s.title+' · '+s.state,()=>setCurrent(s));
    action(main,'فتح حصة يدوية / مرافقة التطبيق',async()=>{const title=await askText('اسم الحصة اليدوية');if(!title?.trim())return;const d=new Date();setCurrent({...calendarLesson({title:title.trim(),start:d.getHours()*60+d.getMinutes(),end:0}),end:0});});
    action(main,'حصة من الاجتماع الحالي',async()=>{const title=await askText('اسم الحصة',document.title.split('|')[0].trim());if(title){const d=new Date();setCurrent({...calendarLesson({title,start:d.getHours()*60+d.getMinutes(),end:d.getHours()*60+d.getMinutes()}),end:0});}},!live());
    if(onCalendar)element('p',main,'اختر موعدًا من لوحة حصص اليوم لإظهاره هنا.');about(main);return;
  }
  if(dock==='side'&&view==='class')element('strong',main,current.title).className='lead';else element('h3',main,current.title);
  if(view==='report')reportPage();else if(view==='class')classPage();else if(view==='controls')controlsPage();else{
    if(!writer&&onTeams&&live())element('p',main,'افتح قائمة الأشخاص أثناء الرصد. تُعلَّم الفترات التي يتعذر فيها قراءة القائمة الكاملة.');
    element('p',main,[current.day,current.group||'الفصل غير محدد',current.students.length+' طالب',current.state].join(' · '));
    classHintBox();
    action(main,'استيراد كشف الطلاب',importRoster);action(main,'تحديد أو مراجعة الفصل',async()=>{const r=sample||roster();await chooseGroup(current,[...(current.addresses||[]),...(r?.people||[]).map(identify)],(r?.people||[]).map(p=>p.title));render();});
    if(onTeams&&live())action(main,writer?'إيقاف الرصد':'بدء متابعة هذا الاجتماع',()=>writer?stopTracking():startTracking());
    const joinUrl=db('join:'+current.id);if(onTeams&&!live()&&joinUrl)action(main,'انضمام مباشر من المتصفح',()=>{save('autojoin',{lesson:current.id,at:now()});launchJoin(joinUrl);});
    if(live())action(main,'الفصل',()=>{view='class';render();});
    action(main,'سجل الحصة والتقرير',()=>{view='report';render();});
  }
}
const seenMessages=new Set();
function observeChat(){
  // Observed 2026-12: the meeting chat is [data-tid=chat-pane-message-list]; system lines such as
  // "the meeting started" also carry data-mid but render through control-message-renderer.
  const scope=document.querySelector('[data-tid="chat-pane-message-list"],[data-tid="meeting-chat-pane"],[data-tid="chat-pane-list"],[role=complementary][aria-label*="دردشة"],[role=complementary][aria-label*="chat" i]');
  const msgs=scope?els('[data-message-id],[data-mid]',scope).filter(m=>!m.closest('[data-tid="chat-pane-item"]')?.querySelector('[data-tid="control-message-renderer"]')):[];
  for(const m of msgs){const key=m.getAttribute('data-message-id')||m.getAttribute('data-mid');if(!key||seenMessages.has(key))continue;
    seenMessages.add(key);if(!chatObserved||settings.mode==='off')continue;
    const author=m.closest('[data-tid="chat-pane-item"]')?.querySelector('[data-tid*="author"],[data-tid*="sender"]')?.textContent?.trim()||m.querySelector('[data-tid*="author"],[data-tid*="sender"]')?.textContent?.trim();
    const content=m.querySelector('[data-tid="message-body-content"],[data-tid="chat-pane-message"]')?.textContent?.trim();
    unread++;notice('رسالة جديدة'+(author&&settings.mode!=='private'?' · '+author:'')+(content&&settings.mode==='text'?' · '+content.slice(0,100):''),true);
  }
  chatObserved=!!scope;
}
// Direct join stays in the browser: the launcher with msLaunch=false never offers the desktop app;
// Teams Plus presses "join on web", sets camera and microphone on the pre-join screen, joins, and
// starts tracking the lesson that asked for it.
function launchJoin(url){
  const u=new URL(url);if(!['teams.microsoft.com','teams.cloud.microsoft'].includes(u.hostname)||!/^\/l\/meetup-join\//.test(u.pathname))throw Error('رابط الاجتماع غير صالح.');
  const l=new URL('https://teams.microsoft.com/dl/launcher/launcher.html');
  for(const [k,v] of Object.entries({url:'/_#'+u.pathname+u.search,type:'meetup-join',directDl:'true',msLaunch:'false',enableMobilePage:'true',suppressPrompt:'true',tpjoin:'1'}))l.searchParams.set(k,v);
  notice('جارٍ الانضمام من المتصفح…');setTimeout(()=>location.assign(l.href),700);
}
function autoJoinTick(){
  let aj=db('autojoin');const mark=Number(sessionStorage.getItem('tpjoin')||0);
  if(!aj&&mark&&now()-mark<180000)aj={lesson:db('selected',''),at:mark,clicked:Number(sessionStorage.getItem('tpjoinClicked')||0)||undefined};
  if(!aj)return;if(now()-aj.at>180000){save('autojoin',null);sessionStorage.removeItem('tpjoin');return;}
  const join=document.querySelector('#prejoin-join-button');
  if(join&&visible(join)&&enabled(join)&&!aj.clicked){
    const set=(tid,want)=>{const sw=document.querySelector('[data-tid="'+tid+'"]');if(sw&&sw.checked!==want)sw.click();};
    set('toggle-video',!!settings.joinCam);set('toggle-mute',settings.joinMic!==false);
    save('autojoin',{...aj,clicked:now()});sessionStorage.setItem('tpjoinClicked',String(now()));setTimeout(()=>join.click(),500);return;
  }
  if(live()){
    save('autojoin',null);sessionStorage.removeItem('tpjoin');sessionStorage.removeItem('tpjoinClicked');const lesson=db('lesson:'+aj.lesson);
    if(lesson&&!writer){current=lesson;save('selected',lesson.id);openDock('page','class');startTracking(true).catch(e=>notice(e.message));}
  }
}
// Short cards under the toast: a reminder before a lesson, a new version.
function showCard({key,title,text,actions}){
  mount();const root=toastHost.shadowRoot;root.querySelector('[data-card="'+key+'"]')?.remove();
  const c=element('div',root);c.className='tcard';c.dataset.card=key;c.setAttribute('role','alertdialog');c.setAttribute('aria-label',title);
  const h=element('strong',c,title);icon(h,'brand');if(text)element('p',c,text);const row=element('div',c);row.className='acts';
  for(const [label,fn,primary] of actions){const b=element('button',row,label);b.type='button';if(primary)b.className='primary';b.onclick=async()=>{c.remove();try{await fn();}catch(e){notice(e.message);}};}
  return c;
}
// Tampermonkey also updates from @updateURL on its own schedule; this check tells the teacher sooner.
const updateURL='https://raw.githubusercontent.com/M0HM3D85/teacher-userscripts/feature/teams-plus-calendar-v010/scripts/teams-plus/teams-plus.user.js';
const localVersion=(typeof GM_info!=='undefined'&&GM_info?.script?.version)||'0';
function newerVersion(a,b){const x=String(a).split('.').map(Number),y=String(b).split('.').map(Number);for(let i=0;i<Math.max(x.length,y.length);i++)if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0);return false;}
function checkUpdate(force=false){
  return new Promise(done=>{
    if(typeof GM_xmlhttpRequest!=='function'||(!force&&now()-db('update-check',0)<6*3600e3))return done(null);save('update-check',now());
    GM_xmlhttpRequest({method:'GET',url:updateURL+'?t='+now(),timeout:15000,onerror:()=>done(null),ontimeout:()=>done(null),onload:r=>{
      const v=String(r.responseText||'').match(/@version\s+(\S+)/)?.[1];
      if(v&&newerVersion(v,localVersion))showCard({key:'update',title:'نسخة جديدة من Teams Plus · '+v,text:'لديك '+localVersion+'. يفتح التحديث صفحة Tampermonkey: اضغط «تحديث» ثم حدّث صفحة Teams.',actions:[['تحديث الآن',()=>GM_openInTab(updateURL,{active:true,insert:true}),true],['لاحقًا',()=>{}]]});
      done(v||null);}});
  });
}
// Before a lesson: the calendar frame stores today's lessons; Teams shows a card with direct join.
function joinLesson(id){
  const lesson=db('lesson:'+id);if(lesson){current=lesson;save('selected',id);}
  const url=db('join:'+id);if(url){save('autojoin',{lesson:id,at:now()});launchJoin(url);return;}
  save('joinRequest',{id,at:now()});const cal=document.querySelector('[data-tid="app-bar-wrapper"] button[aria-label="التقويم"],[data-tid="app-bar-wrapper"] button[aria-label="Calendar"]');
  if(!cal)throw Error('افتح التقويم واضغط «انضمام مباشر» في بطاقة الحصة.');cal.click();notice('جارٍ فتح الحصة من التقويم ثم الانضمام…');
}
function reminderTick(){
  const lead=Number(settings.remind??5);if(!lead||live())return;
  const sc=db('schedule'),today=new Date().toDateString();if(!sc||sc.day!==today)return;
  const done=db('reminded',{});if(done.day!==today){done.day=today;done.ids=[];}
  const t=now(),it=sc.items.find(x=>x.start-t<=lead*60000&&t<x.end-10*60000&&!done.ids.includes(x.id));if(!it)return;
  done.ids.push(it.id);save('reminded',done);const mins=Math.round((it.start-t)/60000);
  const text=(mins>0?'تبدأ بعد '+mins+' دقيقة':'بدأ وقت الحصة')+' · '+(it.group||'الفصل غير محدد');
  showCard({key:'remind',title:it.title,text,actions:[['انضمام مباشر',()=>joinLesson(it.id),true],['لاحقًا',()=>{}]]});
  if(document.hidden)GM_notification?.({title:'Teams Plus · '+it.title,text,timeout:10000});
}
// End of lesson in one step: stop tracking, end the meeting for everyone, then open the report.
let afterEnd='';
async function endLesson(){
  if(!live())throw Error('لا يوجد اجتماع مفتوح.');if(!current)throw Error('اختر الحصة أولًا.');
  if(!await ask('إنهاء الحصة «'+current.title+'»؟\nيتوقف الرصد، ويُنهى الاجتماع لجميع الحاضرين، ثم يُفتح التقرير.',{ok:'إنهاء الحصة'}))return;
  const more=document.querySelector('#hangup-button-more-options');if(!more)throw Error('لم يظهر زر خيارات المغادرة في Teams.');
  log(current,'نهاية الحصة','','من Teams Plus');if(writer)stopTracking('نهاية الحصة',true);else{current.state='منتهية';save('lesson:'+current.id,current);}
  afterEnd=current.id;more.click();
  const end=await sleepUntil(()=>document.querySelector('#end-meeting,[data-tid="hangup-end-meeting-btn"]'),4000);end.click();
  const ok=await sleepUntil(()=>Array.from(document.querySelectorAll('[role=dialog] button,[role=alertdialog] button')).filter(visible).find(b=>/^(إنهاء|end)$/i.test(b.textContent.trim())),4000);ok.click();
}
function initApp(){
  current=db('lesson:'+db('selected',''));
  for(const k of GM_listValues().filter(k=>k.startsWith(pre+'lesson:'))){const l=GM_getValue(k);if(l?.state==='قيد المتابعة'){l.state='توقفت المتابعة';GM_setValue(k,l);if(current?.id===l.id)current=l;}}
  mount();
  window.addEventListener('keydown',e=>{if(e.altKey&&e.shiftKey&&e.code==='KeyT'){dock==='closed'?openDock(live()?'side':'page'):closeDock();}});
  window.addEventListener('resize',()=>{placeDock();if(view==='class'&&dock==='page')render();});
  document.addEventListener('click',e=>{const b=e.target.closest?.('[data-tid="app-bar-wrapper"] button');if(b&&!b.closest('[data-tp-app]')&&dock==='page')closeDock();},true);
  let wasLive=false;
  setInterval(()=>{injectLaunchers();placeDock();autoJoinTick();const on=!!live();
    if(wasLive&&!on){if(afterEnd){current=db('lesson:'+afterEnd)||current;afterEnd='';openDock('page','report');notice('انتهت الحصة. هذا تقريرها.');}else if(dock==='side'||dock==='page'&&['class','controls'].includes(view)){closeDock();notice('انتهى الاجتماع. افتح Teams Plus لمراجعة الحصة والتقرير.');}}
    wasLive=on;},700);
  setInterval(reminderTick,20000);setTimeout(reminderTick,4000);setTimeout(()=>checkUpdate(),8000);setInterval(()=>checkUpdate(),3600e3);
  window.addEventListener('pagehide',()=>{if(writer)stopTracking('أغلق تبويب الرصد');});
  setInterval(()=>{
    if(!mounted?.isConnected)mount();
    if(!writer&&!uiBusy&&onTeams){const selected=db('selected','');if(selected&&selected!==current?.id){current=db('lesson:'+selected);view='lesson';render();}}
    if(onTeams&&current&&!current.group&&live()){
      const r=writer?sample:roster(),before=JSON.stringify(current.classHint||null);
      if(r?.people.length)detectClass(current,{emails:r.people.map(identify),names:r.people.map(p=>p.title)},true);
      if((current.group||JSON.stringify(current.classHint||null)!==before)&&['lesson','class'].includes(view)&&!uiBusy)render();
    }
    if(deadline&&now()>=deadline){deadline=0;notice('انتهى وقت النشاط',true);}
    if(!writer)return;sampleLive();observeChat();inspectToasts();void expireSpeaker();
    const stamp=JSON.stringify([gap,[...activeRows.values()].map(p=>[identify(p),p.hand,p.mic]),sample?.lobby.map(p=>p.title),lastLog,openRow,filter]);
    rosterChips();
    if(view==='class'&&dock!=='closed'&&!uiBusy&&rootBox.activeElement?.tagName!=='INPUT'&&!rootBox.querySelector('dialog[open]')&&gridStamp!==stamp){gridStamp=stamp;render();}
  },1800);
}

  if(onTeams&&window.top!==window.self)return;
  if(document.documentElement.hasAttribute('data-teams-plus-running'))return;
  if(onTeams&&/\/dl\/launcher\//.test(location.pathname)){
    const aj=db('autojoin'),marked=new URLSearchParams(location.search).get('tpjoin')==='1';
    if(aj&&now()-aj.at<120000||marked){sessionStorage.setItem('tpjoin',String(now()));const t=setInterval(()=>{const b=document.querySelector('[data-tid="joinOnWeb"]');if(b){clearInterval(t);b.click();}},300);setTimeout(()=>clearInterval(t),20000);}
    return;
  }
  document.documentElement.setAttribute('data-teams-plus-running','0.5.3');
  startSkin();if(!embeddedCalendar){initApp();if(onTeams)bindCalendarParent();}
  if(!onCalendar)return;
  const pane=document.createElement('div');
  const status=element('p',pane);status.setAttribute('role','status');
  const body=element('fieldset',pane);
  let mode='list', session=null, tab=null, n=0, dirty={}, base={}, info=null;
  function end(){if(session)clear(session);tab?.close();tab=null;session=null;dirty={};}
  window.addEventListener('pagehide',end);
  function btn(label,fn,disabled=false){
    const b=document.createElement('button');b.textContent=label;b.disabled=disabled;actionIcon(b,label);if(/^(حفظ خيارات|عرض خيارات الحصة)/.test(label))b.classList.add('primary');
    b.onclick=async()=>{body.disabled=true;try{await fn();}catch(e){status.textContent=e.message;}finally{body.disabled=false;}};body.append(b);return b;
  }
  const controls=()=>Array.from(document.querySelectorAll('button,[role=button]')).filter(visible);
  let period=0;
  function list(){
    mode='list';body.replaceChildren();const now=new Date(), minute=now.getHours()*60+now.getMinutes();
    const dates=Array.from({length:period===7?7:1},(_,i)=>{const d=new Date(now);d.setDate(d.getDate()+(period===1?1:i));return d;});
    const rows=dates.flatMap(day=>controls().map(el=>({el,day,item:eventInfo(name(el).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)),day)})).filter(x=>x.item).sort((a,b)=>a.item.start-b.item.start));
    status.textContent=rows.length?'المواعيد الظاهرة في التقويم':'لا تظهر مواعيد في الفترة المطلوبة في عرض Teams الحالي.';
    for(const [k,l] of [[0,'اليوم'],[1,'غدًا'],[7,'سبعة أيام']])btn(l,()=>{period=k;list();},period===k);
    for(const {el,item,day} of rows){const saved=calendarLesson(item,day);
      const state=saved.state==='منتهية'?'منتهية':now<saved.start?'قادمة':now<saved.end?'في وقت الحصة':'انتهى الوقت المجدول';
      const card=btn(item.title,()=>{if(!el.isConnected)throw Error('تغيّر عرض التقويم. حدّث القائمة.');el.click();info=item;rememberInfo(item,day);if(!embeddedCalendar){view='calendar';render();}detail();});
      card.className='event';card.replaceChildren();element('strong',card,item.title);
      element('small',card,[period===7?day.toLocaleDateString('ar-SA-u-ca-gregory'):'',item.time,state].filter(Boolean).join(' · '));
      if(saved.state==='منتهية'||saved.approved)btn('تقرير '+item.title,()=>{setCurrent(saved);if(embeddedCalendar)calendarPort?.postMessage({type:'select',id:saved.id,report:true,lesson:current});else{view='report';render();}});
    }
    btn('انتقل إلى اليوم',async()=>{const today=controls().find(e=>/^(الانتقال إلى اليوم|go to today)/i.test(name(e)));if(!today)throw Error('افتح تقويم Teams أولًا.');today.click();await pause(450);list();});
    btn('معاينة إعدادات الحصص دفعة واحدة',()=>bulkTemplate(rows),!rows.length);btn('تحديث',list);
    if(period===0)storeSchedule(rows);
  }
  function storeSchedule(rows){
    const today=new Date().toDateString(),items=rows.filter(r=>r.day.toDateString()===today).map(({item,day})=>{const l=calendarLesson(item,day);return {id:l.id,title:item.title,start:+new Date(l.start),end:+new Date(l.end),group:l.group||''};});
    if(!items.length)return;const next={day:today,items},old=db('schedule');if(JSON.stringify(old)!==JSON.stringify(next))save('schedule',next);
  }
  // A reminder card in Teams asked to join a lesson: open its card here and join directly.
  let joining=false;
  setInterval(async()=>{
    const jr=db('joinRequest');if(joining||!jr||Date.now()-jr.at>120000)return;
    const today=new Date(),row=controls().map(el=>({el,item:eventInfo(name(el).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)),today)})).find(r=>r.item&&calendarLesson(r.item,today).id===jr.id);
    if(!row)return;joining=true;save('joinRequest',null);
    try{row.el.click();info=row.item;rememberInfo(row.item,today);await pause(900);await directJoin();}
    catch(e){calendarPort?.postMessage({type:'notice',message:'تعذر الانضمام تلقائيًا: '+e.message});}finally{joining=false;}
  },1200);
  async function eventView(){
    const v=controls().find(e=>/^(عرض الحدث|view event)$/i.test(name(e)));if(v)v.click();
    return sleepUntil(()=>Array.from(document.querySelectorAll('a[href]')).find(e=>{try{return visible(e)&&optionURL(new URL(e.href));}catch{return false;}}));
  }
  // The event opens as an editable form; close it with its own close button and nothing else.
  function closeEventForm(a){const scope=a?.closest('[role=dialog]')||document;const x=Array.from(scope.querySelectorAll('button')).filter(visible).find(b=>/^(إغلاق|close)$/i.test((b.getAttribute('aria-label')||b.title||'').trim()));x?.click();}
  async function openOptions(){
    const a=await eventView();
    const url=new URL(a.href);save('option-url:'+current.id,canonical(url));rememberJoin();discoverClass(current,url,a.closest('[role=dialog]')||a.closest('form'));closeEventForm(a);session=crypto.randomUUID();put(session,'target',canonical(url));put(session,'opened',Date.now());
    tab=GM_openInTab(canonical(url),{active:false,insert:true,setParent:true});
    mode='options';status.textContent='جارٍ قراءة إعدادات Teams…';body.replaceChildren();btn('العودة إلى القائمة',()=>{end();list();});
    const r=await rpc('read');base=r.data;draw(r.data);
  }
  async function directJoin(){
    if(!current)throw Error('اختر الحصة أولًا.');let url=db('join:'+current.id);
    if(!url||!current.group){status.textContent='جارٍ قراءة رابط الاجتماع…';const a=await eventView();url=rememberJoin()||url;try{discoverClass(current,new URL(a.href),a.closest('[role=dialog]')||a.closest('form'));}catch{}closeEventForm(a);}
    if(!url)throw Error('لم يظهر رابط الاجتماع في الموعد.');
    save('autojoin',{lesson:current.id,at:Date.now()});calendarPort?.postMessage({type:'join',url,lesson:current.id});
  }
  function detail(){mode='detail';body.replaceChildren();status.textContent=info.title+(current?.group?' · '+current.group:'');
    btn('عرض خيارات الحصة',openOptions);
    btn('انضمام مباشر من المتصفح',directJoin);
    btn('عودة إلى القائمة',list);
  }
  // Lesson card (Outlook peek): Teams Plus actions appear inside the card the teacher opened.
  let lastPick=null;
  document.addEventListener('click',e=>{
    const el=e.target.closest?.('[role=button][aria-label],button[aria-label]');if(!el||el.closest('[data-tp-peek]'))return;
    const label=name(el).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)),base=new Date();
    for(let d=-31;d<=31;d++){const day=new Date(base);day.setDate(base.getDate()+d);const item=eventInfo(label,day);if(item){lastPick={item,day};return;}}
  },true);
  // "+4" lists describe events differently; the card itself shows "title" and "day dd/mm/yy hh:mm م - hh:mm م".
  function peekPick(peek){
    const text=peek.innerText.replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)),lines=text.split('\n').map(x=>x.trim()).filter(Boolean);
    const d=text.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/),t=text.match(/(\d{1,2}):(\d{2})\s*(صباح|مساء|ص|م|AM|PM)?[^\d\n]{0,6}[-–]\s*(\d{1,2}):(\d{2})\s*(صباح|مساء|ص|م|AM|PM)?/i);
    if(!d||!t||!lines[0])return null;
    const year=+d[3]<100?2000+ +d[3]:+d[3],day=new Date(year,+d[2]-1,+d[1]);
    const mins=(h,m,p)=>((+h%12)+(/مساء|^م$|pm/i.test(p||'')?12:(!p&&+h===12?12:0)))*60+ +m;
    return {day,item:{title:lines[0],time:t[0],start:mins(t[1],t[2],t[3]),end:mins(t[4],t[5],t[6]),series:/متكرر|recurr/i.test(text)}};
  }
  const peekCss=':host{all:initial;position:static;display:block;margin:4px 12px 10px;transform:none}.peek{border-top:1px solid var(--line);padding-top:8px;direction:rtl;font:13px/1.5 var(--font,"Segoe UI"),sans-serif;color:var(--ink)}.peek>strong{display:inline-flex;gap:5px;align-items:center}.peek .acts{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}.peek button{margin:0}';
  setInterval(()=>{
    const peek=Array.from(document.querySelectorAll('[data-app-section="CalendarItemPeek"]')).find(visible);
    if(!peek||peek.querySelector('[data-tp-peek]'))return;
    const pick=lastPick&&norm(peek.innerText).includes(norm(lastPick.item.title).slice(0,24))?lastPick:peekPick(peek);if(!pick)return;
    const lesson=calendarLesson(pick.item,pick.day),host=document.createElement('div');host.dataset.tpPeek='';peek.append(host);skinHosts.add(host);syncTheme();
    const root=host.attachShadow({mode:'open'});element('style',root,panelCss+peekCss);
    const box=element('div',root);box.className='peek';const h=element('strong',box,'Teams Plus');icon(h,'brand');
    element('small',box,' · '+(lesson.group||'الفصل غير محدد')+(lesson.students?.length?' · '+lesson.students.length+' طالب':''));
    const row=element('div',box);row.className='acts';
    const go=fn=>async()=>{try{info=pick.item;rememberInfo(pick.item,pick.day);await fn();}catch(e){calendarPort?.postMessage({type:'notice',message:e.message});}};
    const mk=(label,key,fn,primary)=>{const b=element('button',row,label);b.type='button';icon(b,key);if(primary)b.classList.add('primary');b.onclick=go(fn);};
    mk('انضمام مباشر','join',directJoin,true);
    mk('إعدادات الحصة','settings',async()=>{detail();calendarPort?.postMessage({type:'open',view:'calendar'});await openOptions();});
    mk('الفصل والتقرير','class',()=>calendarPort?.postMessage({type:'select',id:current.id,lesson:current,open:'lesson'}));
  },600);
// Preview native choices before applying a classroom template.
async function prepareWaiting(){
  const plan={AutoAdmittedUsers:/^(المنظمون.*(التنظيم|المنظمون المشاركون)|only organizers and co-organizers|organizers and co-organizers)/i,UsersCanAdmitFromLobby:/^(المنظمون.*(التنظيم|المنظمون المشاركون)|only organizers and co-organizers|organizers and co-organizers)/i,PresenterOption:/^(المنظمون.*(التنظيم|المنظمون المشاركون)|only organizers and co-organizers|organizers and co-organizers)/i,AllowMeetingChat:/^(إيقاف|إيقاف التشغيل|تعطيل|off|disabled)$/i,AttendeeRestrictions_DisableAudio:false,AttendeeRestrictions_DisableVideo:false,AllowPstnUsersToBypassLobby:false,AttendanceReportEnabled:true};
  const data=(await rpc('read')).data,changes=[],missing=[];
  for(const [field,target] of Object.entries(plan)){
    if(!data[field]?.enabled){missing.push(fields[field]);continue;}
    let value=target;if(target instanceof RegExp){if(target.test(data[field].value))continue;const opts=(await rpc('choices',{field})).choices;value=opts.find(o=>target.test(o));if(!value){missing.push(fields[field]);continue;}}
    if(value!==data[field].value)changes.push([field,value]);
  }
  if(!changes.length){notice('لا تغييرات متاحة'+(missing.length?' · تعذّر تحديد '+missing.join('، '):''));return;}
  if(!await ask('انتظار المعلم · تجهيز التغييرات التالية\n'+changes.map(([k,v])=>fields[k]+' ← '+(typeof v==='boolean'?(v?'تشغيل':'إيقاف'):v)).join('\n')+(missing.length?'\nتحتاج مراجعة: '+missing.join('، '):'')))return;
  for(const [k,v] of changes)await stage(k,v);
}
async function bulkTemplate(rows){
  const tpl=db('protection');if(!tpl)throw Error('احفظ إعداداتك المعتادة من بطاقة حصة أولًا.');
  // A URL is cached only after the teacher has explicitly opened this event's options.
  const targets=new Map(),unread=[];
  for(const {item,day} of rows){const l=calendarLesson(item,day),addr=db('option-url:'+l.id);if(!addr){unread.push(item.title);continue;}const url=new URL(addr);if(!optionURL(url))continue;
    const k=url.searchParams.get('threadId')||canonical(url);if(!targets.has(k))targets.set(k,{url,title:item.title,series:item.series});}
  if(!targets.size)throw Error('افتح خيارات الحصص المطلوبة مرة لتحديد روابطها قبل التطبيق الجماعي.');
  const display=[...targets.values()].map(x=>x.title+(x.series?' (سلسلة)':'')).join('\n');
  if(!await ask('فحص الإعدادات للحصص التالية؟\n'+display+'\nأُستبعد غير المفحوص: '+unread.length))return;
  let results=[];
  async function connect(url){session=crypto.randomUUID();put(session,'target',canonical(url));put(session,'opened',Date.now());tab=GM_openInTab(canonical(url),{active:false,insert:true,setParent:true});return (await rpc('read')).data;}
  mode='batch';
  try{
    const preview=[];
    for(const x of targets.values()){try{status.textContent='فحص '+x.title;const d=await connect(x.url),changes=Object.entries(tpl).filter(([k,v])=>d[k]?.enabled&&d[k].value!==v);preview.push({...x,changes,missing:Object.keys(tpl).filter(k=>!d[k]?.enabled)});}catch(e){results.push(x.title+' · '+e.message);}finally{end();}}
    const changed=preview.filter(x=>x.changes.length);const summary=preview.map(x=>x.title+' · '+(x.changes.map(([k])=>fields[k]).join('، ')||'مطابق')+(x.missing.length?' · غير متاح: '+x.missing.map(k=>fields[k]).join('، '):''));
    if(!changed.length||!await ask(summary.join('\n')+'\nالحفظ قد يشمل السلاسل. تطبيق الفروق المعروضة؟')){await tell([...summary,...results].join('\n'));return;}
    for(const x of changed){try{const d=await connect(x.url),values={};for(const [k,v] of x.changes){if(!d[k]?.enabled)throw Error('تغيرت الصلاحية');if(d[k].value!==v){await rpc('set',{field:k,value:v});values[k]=v;}}
        if(Object.keys(values).length)await rpc('save',{values});results.push(x.title+' · تأكد التطابق');}
      catch(e){results.push(x.title+' · لم يتأكد الحفظ: '+e.message);}finally{end();}}
    await tell(results.join('\n'));
  }finally{end();list();}
}
  async function rpc(op,extra={}){
    const id=session,seq=++n;put(id,'request',{op,n:seq,...extra});
    const r=await sleepUntil(()=>{const reply=get(id,'reply');return reply?.n===seq&&reply;},op==='save'?75000:30000).catch(()=>{throw Error(op==='save'?'لم يصل تأكيد الحفظ بعد. أعد فتح الإعدادات للتحقق.':'لم ترد صفحة خيارات Teams.');});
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
    btn('انتظار المعلم',prepareWaiting);btn('حفظ كإعداداتي المعتادة',()=>{save('protection',Object.fromEntries(Object.entries(data).filter(([,f])=>f.enabled).map(([k,f])=>[k,f.value])));notice('حُفظ قالب الإعدادات على الجهاز.');});
    btn('معاينة وتطبيق القالب',async()=>{const template=db('protection');if(!template)throw Error('احفظ إعداداتك المعتادة أولًا.');const diffs=Object.entries(template).filter(([k,v])=>data[k]?.enabled&&data[k].value!==v);if(!diffs.length){notice('الإعدادات متطابقة.');return;}
      if(!await ask(diffs.map(([k,v])=>fields[k]+' ← '+(typeof v==='boolean'?(v?'تشغيل':'إيقاف'):v)).join('\n')+'\nتجهيز التغييرات للحفظ؟'))return;
      for(const [k,v] of diffs)await stage(k,v);
    });
    btn(info.series?'حفظ خيارات السلسلة':'حفظ خيارات الاجتماع',async()=>{
      if(!await ask('حفظ خيارات '+info.title+'؟ قد تشمل الإعدادات كل مواعيد السلسلة المشتركة.'))return;
      const r=await rpc('save',{values:{...dirty}});dirty={};base=r.data;draw(r.data);status.textContent='تأكد الحفظ بعد إعادة قراءة الخيارات.';
    },!Object.keys(dirty).length);
    btn('إغلاق الخيارات',()=>{end();list();});
  }
  async function stage(field,value){const r=await rpc('set',{field,value});if(base[field].value===value)delete dirty[field];else dirty[field]=value;draw(r.data);}
  list();calendarController(pane,status,body);
  let key='';
  setInterval(()=>{if(mode!=='list'||pane.hidden||body.disabled)return;const next=controls().map(name).filter(s=>/\d[:：]\d|[٠-٩]:[٠-٩]/.test(s)).join('|')+Math.floor(Date.now()/60000);if(key!==next){key=next;list();}},2500);
})();
