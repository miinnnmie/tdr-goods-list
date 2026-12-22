/**
 * 公式サイトのグッズページで実行するブックマークレットのソース。
 *
 * 動き：
 *   1. いま開いているページ（グッズ特集・イベント・商品詳細）から 商品ID・正式名・価格・画像URL・発売日 を読み取る
 *   2. このアプリを新しいタブで開き（#import）、準備ができたら postMessage でデータを渡す
 *   3. 念のためクリップボードにもコピーし、うまく渡せないときは画面の「貼り付けて取り込む」で使えるようにする
 *
 * 商品が載っているページでは、そのページだけを読む。イベントページ（/treasure/…）の商品一覧は
 * iframe に入っているので、開いているページに表示された分だけを読む（公式サイトの robots.txt に従い、/iframe/ のページを取りに行くことはしない）。
 * グッズは、種類別の一覧（/tdl|tds/goods/list/…）と「新商品」「発売予定」のページも、「もっと見る」と同じ読み方で最後まで読む。
 * おすすめグッズの一覧ページ（またはボタン）では、ランド・シーの特集・イベントページを約1.2秒間隔で順に読み、まとめて取り込む。
 * フード（/food/番号/ へのリンク）も同じように読む。おすすめメニューの一覧ページではフードをまとめて取り込む。
 * 改行を取り除いて1行にするため、SOURCE の中では // コメントを使わず、文末のセミコロンを省かないこと。
 * 実際に読み取りを試せるよう、抽出部分は extractFromDocument として単体でも使える形にしてある。
 */
const SOURCE = String.raw`(function(){
var APP='__APP_URL__';
function pad(n){return ('0'+n).slice(-2)}
function clean(s){return String(s||'').replace(/\s+/g,' ').trim()}
function ymd(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
var today=ymd(new Date());
var DATE_RE=/販売開始(?:予定日|予定|日)\s*[：:]?\s*(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/;
function findDate(t){var m=String(t||'').match(DATE_RE);return m?m[1]+'-'+pad(m[2])+'-'+pad(m[3]):''}
function pageInfo(doc,loc){
  var tt=doc.title||'',pk=loc.pathname.match(/\/(tdl|tds)(\/|\.html|$)/i);
  var hl=/東京ディズニーランド/.test(tt),hs=/東京ディズニーシー/.test(tt);
  var park=pk?pk[1].toUpperCase():hl&&hs?'共通':hl?'TDL':hs?'TDS':'';
  var h1=doc.querySelector('h1'),title='';
  if(/^\/(treasure|special)\//.test(loc.pathname)){
    var li=doc.querySelectorAll('li');
    for(var i=0;i<li.length&&!title;i++){var t=clean(li[i].textContent),m=t.length<100&&t.match(/スペシャルイベント「([^」]+)」/);if(m)title=m[1]}
    if(!title)title=clean(tt).replace(/^【公式】/,'').replace(/\s*[|｜]\s*東京ディズニーリゾート$/,'').replace(/^\s*東京ディズニー(?:ランド|シー)\s*[|｜]\s*/,'').replace(/\s*[|｜]\s*メニュー$/,'');
  }else title=clean(h1?h1.textContent:tt).replace(/\s*NEW$/,'');
  var date='',mixed=false;
  function put(d){if(!d)return;if(date&&date!==d)mixed=true;date=date||d}
  doc.querySelectorAll('time[datetime]').forEach(function(e){if(/販売開始/.test(e.parentElement?e.parentElement.textContent:''))put(e.getAttribute('datetime').slice(0,10))});
  (doc.body.textContent.match(new RegExp(DATE_RE.source,'g'))||[]).forEach(function(x){put(findDate(x))});
  return {title:title,park:park,date:mixed?'':date};
}
function extract(doc,loc,info){
  var path=loc.pathname,own=info||pageInfo(doc,loc);
  var park=own.park,title=own.title,h1=doc.querySelector('h1');
  var items=[],seen={},cur=info?info.date:'';
  var single=path.match(/^\/goods\/(\d+)\/?$/);
  if(single){
    var main=doc.querySelector('main')||doc.body;
    var text=main.innerText||main.textContent||'';
    var pm=text.match(/¥\s*([\d,]+)/);
    var shops=text.split('販売店舗')[1]||'';
    var l=/東京ディズニーランド/.test(shops),s=/東京ディズニーシー/.test(shops);
    var og=doc.querySelector('meta[property="og:image"]');
    if(pm&&title)items.push({id:single[1],name:title,price:Number(pm[1].replace(/,/g,'')),imageUrl:og?og.content:'',officialUrl:loc.origin+'/goods/'+single[1]+'/',releaseDate:findDate(text),park:l&&s?'共通':l?'TDL':s?'TDS':park,series:'',isNew:!!(h1&&/NEW/.test(h1.textContent))});
    return {title:title,items:items};
  }
  var w=doc.createTreeWalker(doc.body,1),n;
  while((n=w.nextNode())){
    if(n.tagName==='TIME'){
      var dt=n.getAttribute('datetime')||'';
      if(/^\d{4}-\d{2}-\d{2}/.test(dt)&&/販売開始/.test(n.parentElement?n.parentElement.textContent:''))cur=dt.slice(0,10);
      continue;
    }
    if(n.children.length<=2&&(n.textContent||'').length<80&&!n.closest('a')){
      var fd=findDate(n.textContent);
      if(fd)cur=fd;
    }
    if(n.tagName!=='A')continue;
    var g=(n.href||'').match(/tokyodisneyresort\.jp\/goods\/(\d+)\/?(?:[?#].*)?$/);
    if(!g||seen[g[1]])continue;
    var nm=n.querySelector('.linkText, h4, h3')||[].filter.call(n.querySelectorAll('p'),function(e){return clean(e.textContent)&&!/price|text/.test(e.className)&&!/¥/.test(e.textContent)})[0];
    var pe=n.querySelector('.price')||n;
    var p=(pe.textContent||'').match(/¥\s*([\d,]+)/);
    var im=n.querySelector('img');
    if(!nm||!p)continue;
    seen[g[1]]=1;
    items.push({id:g[1],name:clean(nm.textContent),price:Number(p[1].replace(/,/g,'')),imageUrl:im?(im.currentSrc||im.src):'',officialUrl:loc.origin+'/goods/'+g[1]+'/',releaseDate:findDate(n.textContent)||cur,park:park,series:title,isNew:!!n.querySelector('.new')});
  }
  return {title:title,items:items};
}
var JD='(\\d{4})年\\s*(\\d{1,2})月\\s*(\\d{1,2})日';
function jd(m,i){return m[i]+'-'+pad(m[i+1])+'-'+pad(m[i+2])}
function extractFood(doc,info){
  var out=[];
  doc.querySelectorAll('a[href]').forEach(function(a){
    var g=a.getAttribute('href').match(/^(?:https:\/\/www\.tokyodisneyresort\.jp)?\/food\/(\d+)\/?(?:[?#].*)?$/),h=a.querySelector('h3, h4, .linkText');
    if(!g||!h)return;
    var defs=a.querySelector('.definitionList'),pr=[];
    a.querySelectorAll('.text, .text *, .price').forEach(function(e){
      if(defs&&defs.contains(e))return;
      if([].some.call(e.children,function(c){return /¥/.test(c.textContent)}))return;
      var re=/([^¥]*)¥\s*([\d,]+)/g,m,t=clean(e.textContent);
      while((m=re.exec(t))){
        var lb=clean(m[1]).replace(/^[\/／、,・\s]+|[：:\s]+$/g,''),n=Number(m[2].replace(/,/g,''));
        if(/^[～〜~-]$/.test(lb)&&pr.length){var q=pr[pr.length-1];q[0]=clean(q[0]+' ¥'+q[1].toLocaleString('ja-JP')+'～'+m[2])}
        else pr.push([lb,n]);
      }
    });
    if(!pr.length)return;
    var shops=[],start='',end='',open=false,last=false;
    if(defs)defs.querySelectorAll('li').forEach(function(li){
      var t=clean(li.textContent);
      if(!li.classList.contains('no-disc')){if(last)open=true;if(t&&shops.indexOf(t)<0)shops.push(t);last=true;return}
      var m=t.match(new RegExp(JD+'\\s*[～〜~-]\\s*(?:'+JD+')?'));
      if(!m)return;
      last=false;
      var s=jd(m,1);if(!start||s<start)start=s;
      if(m[4]){var f=jd(m,4);if(f>end)end=f}else open=true;
    });
    if(last)open=true;
    var sd=clean(a.textContent).match(new RegExp(JD+'\\s*販売開始')),im=a.querySelector('img');
    pr.forEach(function(p,i){
      out.push({id:'food_'+g[1]+(i?'_'+(i+1):''),kind:'food',name:clean(h.textContent),option:p[0]&&(pr.length>1||/¥/.test(p[0]))?p[0]:'',price:p[1],imageUrl:im?im.src:'',officialUrl:'https://www.tokyodisneyresort.jp/food/'+g[1]+'/',releaseDate:sd?jd(sd,1):start,endDate:open?'':end,shops:shops.slice(),park:info.park,series:info.title});
    });
  });
  return out;
}
function read(doc,loc,info,kind){
  return (kind==='food'?[]:extract(doc,loc,info).items).concat(kind==='goods'?[]:extractFood(doc,info||pageInfo(doc,loc)));
}
var fails=[];
if(APP==='__TEST__'){window.__tdrExtract=extract;window.__tdrFood=extractFood;window.__tdrInfo=pageInfo;window.__tdr={fails:fails,newStore:newStore,listOf:listOf,listQueue:listQueue,crawl:crawl,goodsLists:goodsLists};return}
if(!/(^|\.)tokyodisneyresort\.jp$/.test(location.hostname)){alert('東京ディズニーリゾート公式サイトのグッズかフードのページを開いてから実行してください。');return}
var payload=null,json='',sent=false,cancelled=false,origin=new URL(APP).origin;
function setPayload(title,items){payload={type:'tdr-goods-import',version:1,page:location.href,title:title,items:items};json=JSON.stringify(payload)}
var old=document.getElementById('tdr-goods-ov');if(old)old.remove();
var ov=document.createElement('div');ov.id='tdr-goods-ov';
ov.style.cssText='position:fixed;inset:auto 12px 12px 12px;z-index:2147483647;background:#fff;color:#2a1520;border:3px solid #d81b60;border-radius:16px;padding:14px 16px;font:15px/1.5 sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.3);max-width:520px;margin:0 auto';
var msg=document.createElement('div');ov.appendChild(msg);
var row=document.createElement('div');row.style.cssText='display:flex;gap:8px;margin-top:10px;flex-wrap:wrap';ov.appendChild(row);
function btn(t,f,main){var b=document.createElement('button');b.textContent=t;b.style.cssText='min-height:44px;padding:0 16px;border-radius:999px;border:2px solid #d81b60;font-weight:bold;cursor:pointer;'+(main?'background:#d81b60;color:#fff':'background:#fff;color:#d81b60');b.onclick=f;row.appendChild(b);return b}
function show(b,on){b.style.display=on?'':'none'}
function say(t){if(msg)msg.textContent=t}
function copy(loud){if(!payload)return;try{navigator.clipboard.writeText(json).then(function(){if(loud)say(payload.items.length+'件をコピーしました。アプリの「取り込み」→「貼り付けて取り込む」に貼り付けてください。')},function(){if(loud)say('コピーできませんでした。')})}catch(e){}}
function open1(){
  if(!payload)return;
  sent=false;
  window.open(APP+'#import','tdrgoodsapp');
  say(payload.items.length+'件をアプリに渡しています…');
  setTimeout(function(){if(!sent)say('アプリに直接渡せませんでした。「コピーする」を押して、アプリの「取り込み」→「貼り付けて取り込む」に貼り付けてください。')},12000);
}
window.addEventListener('message',function(e){
  if(e.origin!==origin||!e.data||e.data.type!=='tdr-goods-ready'||sent||!payload)return;
  sent=true;e.source.postMessage(payload,origin);
  say(payload.items.length+'件をアプリに渡しました。アプリのタブで「取り込む」を押してください。');
});
function sleep(ms){return new Promise(function(r){setTimeout(r,ms)})}
async function getDoc(u){var r=await fetch(u,{credentials:'same-origin'});if(!r.ok)throw new Error(String(r.status));return new DOMParser().parseFromString(await r.text(),'text/html')}
function frames(){return [].slice.call(document.querySelectorAll('iframe[src*="/iframe/goods/"], iframe[src*="/iframe/menu/"]'))}
function subPages(doc,base,kind){
  var o=[],dir=new URL('.',base).pathname;
  if(!/^\/(treasure|special)\//.test(dir))return o;
  var gr=/\/goods[^\/]*\.html$|\/goods\/([^\/]*\.html)?$/,fr=/\/menu[^\/]*\.html$|\/menu\/$/;
  doc.querySelectorAll('a[href]').forEach(function(a){
    var u;try{u=new URL(a.getAttribute('href'),base)}catch(e){return}
    if(u.origin!==location.origin||u.pathname.indexOf(dir)!==0||u.pathname===base.pathname)return;
    if(((kind!=='food'&&gr.test(u.pathname))||(kind!=='goods'&&fr.test(u.pathname)))&&o.indexOf(u.pathname)<0)o.push(u.pathname);
  });
  return o;
}
function newStore(){return {all:{},order:[]}}
function addItems(st,items){
  items.forEach(function(g){
    var c=st.all[g.id];
    if(!c){st.all[g.id]=g;st.order.push(g.id);return}
    if(g.park&&c.park!==g.park)c.park=c.park?'共通':g.park;
    if(!c.releaseDate)c.releaseDate=g.releaseDate;
    if(c.shops&&g.shops){
      if(!g.endDate||!c.endDate)c.endDate='';else if(g.endDate>c.endDate)c.endDate=g.endDate;
      g.shops.forEach(function(s){if(c.shops.indexOf(s)<0)c.shops.push(s)});
    }
  });
}
function listOf(st){return st.order.map(function(id){return st.all[id]})}
async function crawl(queue,st,kind){
  var seen={},done=0,fail=0;
  queue.forEach(function(q){seen[q.path]=1});
  while(queue.length){
    if(cancelled)return -1;
    var q=queue.shift();
    say('まとめて取り込み中… '+(done+1)+' / '+(done+1+queue.length)+' ページ（ここまで '+st.order.length+'件）。この画面を開いたままお待ちください。');
    try{
      var u=new URL(q.path,location.origin);
      var d=await getDoc(u.href);
      var info=pageInfo(d,u);
      if(q.detail)info.park=q.park;else if(!info.park)info.park=q.park;
      addItems(st,read(d,u,info,kind));
      if(!q.sub)subPages(d,u,kind).forEach(function(p){if(!seen[p]){seen[p]=1;queue.push({path:p,park:info.park,sub:true})}});
    }catch(e){fail++;fails.push([q.path,String(e&&e.message||e)]);if(/^(403|429|503)$/.test(e&&e.message))queue.length=0}
    done++;
    if(queue.length)await sleep(1200);
  }
  return fail;
}
function finish(title,st,fail){
  if(fail<0)return;
  if(!st.order.length){say('商品が見つかりませんでした。'+(fail?'（読めなかったページ '+fail+'件）':''));bulkBtns(true);return}
  setPayload(title,listOf(st));
  show(bCopy,true);show(bOpen,true);
  say(st.order.length+'件の商品をそろえました'+(fail?'（読めなかったページ '+fail+'件）':'')+'。「アプリを開く」を押すと取り込めます。');
}
async function listQueue(kind){
  var food=kind==='food',queue=[],by={};
  for(var li=0;li<2;li++){
    var lp=(li?'/tds/':'/tdl/')+kind+'.html',pk=li?'TDS':'TDL';
    say('特集ページの一覧を読んでいます…（'+(li?'シー':'ランド')+'）');
    var ld=await getDoc(lp);
    ld.querySelectorAll('a[href]').forEach(function(a){
      var u;try{u=new URL(a.getAttribute('href'),location.origin)}catch(e){return}
      var dt=u.pathname.match(food?/\/food\/detail\/(\d+)/:/\/goods\/detail\/(\d+)/)||(food&&u.pathname.match(/\/(td[ls]\/food\/popcorn)\.html$/));
      if(u.origin!==location.origin||!(dt||u.pathname.indexOf('/treasure/')===0||(food&&u.pathname.indexOf('/special/')===0))||/\/tdrapp|\/bbb\/|\/frozenselection\//.test(u.pathname))return;
      var key=dt?dt[1]:u.pathname;
      if(by[key]){if(by[key].park!==pk)by[key].park='共通';return}
      by[key]={path:u.pathname,park:pk,detail:!!dt};queue.push(by[key]);
    });
    await sleep(1000);
  }
  return queue;
}
function listItems(doc,park){
  var o=[];
  doc.querySelectorAll('a[href]').forEach(function(a){
    var g=a.getAttribute('href').match(/\/goods\/(\d+)\/?$/),h=a.querySelector('h3'),pe=a.querySelector('.price'),p=pe&&pe.textContent.match(/¥\s*([\d,]+)/),im=a.querySelector('img');
    if(!g||!h||!p)return;
    o.push({id:g[1],name:clean(h.textContent),price:Number(p[1].replace(/,/g,'')),imageUrl:im?im.src:'',officialUrl:location.origin+'/goods/'+g[1]+'/',releaseDate:findDate(a.textContent),park:park,series:'',isNew:!!a.querySelector('.new')});
  });
  return o;
}
async function goodsLists(st){
  var GOODS_LISTS=['list/8004/','list/8012/','list/8097/','list/8047/','list/8073/','list/8008/','new.html','comingsoon.html'];
  var fail=0;
  for(var i=0;i<GOODS_LISTS.length*2;i++){
    var pk=i<GOODS_LISTS.length?'TDL':'TDS',path='/'+pk.toLowerCase()+'/goods/'+GOODS_LISTS[i%GOODS_LISTS.length];
    try{
      await sleep(1200);
      if(cancelled)return -1;
      say('種類別の一覧を読んでいます… '+(i+1)+' / '+GOODS_LISTS.length*2+'（ここまで '+st.order.length+'件）。この画面を開いたままお待ちください。');
      var d=await getDoc(path),box=d.querySelector('.list-block')||d,js='',tg=d.querySelector('.more a');
      d.querySelectorAll('script').forEach(function(s){if(s.textContent.indexOf('view_interface')>=0)js=s.textContent});
      var b=js.match(/'blockId'\s*:\s*(\d+)/),pb=js.match(/'pageBlockId'\s*:\s*(\d+)/),tot=/list\//.test(path)?d.body.textContent.match(/(\d+)\s*件/):null;
      var got=listItems(box,pk),n=got.length,last=n;
      addItems(st,got);
      if(!n)throw new Error('empty');
      while(b&&pb&&last===20&&n<3000){
        await sleep(1200);
        if(cancelled)return -1;
        got=listItems(await getDoc('/view_interface.php?blockId='+b[1]+'&pageBlockId='+pb[1]+'&offset='+n+(tg&&tg.getAttribute('data-tags')?'&tags='+encodeURIComponent(tg.getAttribute('data-tags')):'')),pk);
        last=got.length;n+=last;addItems(st,got);
      }
      if(tot&&n<Number(tot[1]))throw new Error(n+'/'+tot[1]);
    }catch(e){fail++;fails.push([path,String(e&&e.message||e)]);if(/^(403|429|503)$/.test(e&&e.message))return fail}
  }
  return fail;
}
async function bulk(kind){
  var food=kind==='food';
  cancelled=false;bulkBtns(false);show(bOpen,false);show(bCopy,false);
  var queue=[],st=newStore();
  try{
    queue=await listQueue(kind);
  }catch(e){say('特集ページの一覧を読めませんでした。少し待ってからもう一度押してください。');bulkBtns(true);return}
  if(!queue.length){say('特集ページが見つかりませんでした。公式サイトの作りが変わった可能性があります。');return}
  var bad=await crawl(queue,st,kind);
  if(!food&&bad>=0&&!fails.some(function(f){return /^(403|429|503)$/.test(f[1])})){var more=await goodsLists(st);bad=more<0?-1:bad+more}
  finish('ランド・シーの'+(food?'フード':'グッズ')+'まとめ',st,bad);
}
async function onePage(){
  bulkBtns(false);show(bOpen,false);show(bCopy,false);
  var info=pageInfo(document,location),st=newStore(),fail=0,fs=frames(),subs=subPages(document,location);
  say('このページの商品を読んでいます…');
  for(var i=0;i<fs.length;i++){
    for(var w=0;w<10;w++){
      try{
        var fd=fs[i].contentDocument;
        if(fd&&fd.readyState==='complete'&&fd.URL!=='about:blank'){addItems(st,read(fd,new URL(fs[i].src),info));break}
      }catch(e){break}
      await sleep(500);
    }
  }
  if(!st.order.length&&!fs.length&&subs.length)fail=await crawl(subs.map(function(p){return {path:p,park:info.park,sub:true}}),st);
  if(st.order.length||fail){finish(info.title,st,fail);return}
  bulkBtns(true);
  if(info.date&&info.date>today)say('このページのグッズは '+info.date.replace(/-/g,'/')+' 発売予定ですが、価格付きの商品一覧はまだ載っていません。日を置いて、もう一度このページで押してください。');
  else say('このページには価格付きの商品一覧がありません。下のボタンで、ランド・シーの分をまとめて取り込めます（グッズは5分、フードは3分ほどかかります）。');
}
btn('閉じる',function(){cancelled=true;ov.remove()});
var bCopy=btn('コピーする',function(){copy(true)});
var bOpen=btn('アプリを開く',open1,true);
var bBulk=btn('グッズをまとめて取り込む',function(){bulk('goods')});
var bBulkF=btn('フードをまとめて取り込む',function(){bulk('food')});
function bulkBtns(on){show(bBulk,on);show(bBulkF,on)}
document.body.appendChild(ov);
var isList=location.pathname.match(/^\/td[ls]\/(goods|food)(?:\.html|\/)?$/);
if(isList)bulk(isList[1]);
else{
  var now=newStore(),inf=pageInfo(document,location);
  addItems(now,read(document,location,/^\/goods\/\d+/.test(location.pathname)?null:inf));
  frames().forEach(function(f){
    try{if(f.contentDocument&&f.contentDocument.readyState==='complete')addItems(now,read(f.contentDocument,new URL(f.src),inf))}catch(e){}
  });
  if(now.order.length){setPayload(inf.title,listOf(now));bulkBtns(false);copy(false);open1()}
  else onePage();
}
})()`

/** アプリのURLを埋め込んだブックマークレット（javascript: URL）を作る */
export function buildBookmarklet(appUrl: string): string {
  const code = SOURCE.replace('__APP_URL__', appUrl.replace(/'/g, "\\'"))
  return 'javascript:' + encodeURIComponent(code.replace(/\n/g, ''))
}

/** 画面を出さず、読み取りの関数だけを使えるようにしたソース（週1回の自動更新 scripts/update/collect.js が使う） */
export const READER_SOURCE = SOURCE.replace('__APP_URL__', '__TEST__')
