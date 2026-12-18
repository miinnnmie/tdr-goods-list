/**
 * 公式サイトのグッズページで実行するブックマークレットのソース。
 *
 * 動き：
 *   1. いま開いているページ（グッズ特集・イベント・商品詳細）から 商品ID・正式名・価格・画像URL・発売日 を読み取る
 *   2. このアプリを新しいタブで開き（#import）、準備ができたら postMessage でデータを渡す
 *   3. 念のためクリップボードにもコピーし、うまく渡せないときは画面の「貼り付けて取り込む」で使えるようにする
 *
 * 商品が載っているページでは、そのページだけを読む。
 * おすすめグッズの一覧ページ（またはボタン）では、ランド・シーの特集ページを約1.2秒間隔で順に読み、まとめて取り込む。
 * 実際に読み取りを試せるよう、抽出部分は extractFromDocument として単体でも使える形にしてある。
 */
const SOURCE = String.raw`(function(){
var APP='__APP_URL__';
function pad(n){return ('0'+n).slice(-2)}
function clean(s){return String(s||'').replace(/\s+/g,' ').trim()}
function ymd(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
var today=ymd(new Date());
function extract(doc,loc){
  var DATE_RE=/販売開始(?:予定)?日\s*[：:]\s*(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/;
  var path=loc.pathname;
  var pk=path.match(/\/(tdl|tds)(\/|\.html|$)/i);
  var park=pk?pk[1].toUpperCase():'';
  if(!park){var tt=doc.title||'',hl=/東京ディズニーランド/.test(tt),hs=/東京ディズニーシー/.test(tt);park=hl&&hs?'共通':hl?'TDL':hs?'TDS':''}
  var h1=doc.querySelector('h1');
  var title=clean(h1?h1.textContent:doc.title).replace(/\s*NEW$/,'');
  var items=[],seen={},cur='';
  var single=path.match(/^\/goods\/(\d+)\/?$/);
  if(single){
    var main=doc.querySelector('main')||doc.body;
    var text=main.innerText||main.textContent||'';
    var pm=text.match(/¥\s*([\d,]+)/);
    var shops=text.split('販売店舗')[1]||'';
    var l=/東京ディズニーランド/.test(shops),s=/東京ディズニーシー/.test(shops);
    var og=doc.querySelector('meta[property="og:image"]');
    if(pm&&title)items.push({id:single[1],name:title,price:Number(pm[1].replace(/,/g,'')),imageUrl:og?og.content:'',officialUrl:loc.origin+'/goods/'+single[1]+'/',releaseDate:'',park:l&&s?'共通':l?'TDL':s?'TDS':park,series:'',isNew:!!(h1&&/NEW/.test(h1.textContent))});
    return {title:title,items:items};
  }
  var w=doc.createTreeWalker(doc.body,1),n;
  while((n=w.nextNode())){
    if(n.tagName==='TIME'){
      var dt=n.getAttribute('datetime')||'';
      if(/^\d{4}-\d{2}-\d{2}/.test(dt)&&/販売開始/.test(n.parentElement?n.parentElement.textContent:''))cur=dt.slice(0,10);
      continue;
    }
    if(n.children.length<=2&&(n.textContent||'').length<80){
      var m=(n.textContent||'').match(DATE_RE);
      if(m)cur=m[1]+'-'+pad(m[2])+'-'+pad(m[3]);
    }
    if(n.tagName!=='A')continue;
    var g=(n.href||'').match(/tokyodisneyresort\.jp\/goods\/(\d+)\/?(?:[?#].*)?$/);
    if(!g||seen[g[1]])continue;
    var nm=n.querySelector('.linkText, h4, h3');
    var pe=n.querySelector('.price')||n;
    var p=(pe.textContent||'').match(/¥\s*([\d,]+)/);
    var im=n.querySelector('img');
    if(!nm||!p)continue;
    seen[g[1]]=1;
    items.push({id:g[1],name:clean(nm.textContent),price:Number(p[1].replace(/,/g,'')),imageUrl:im?(im.currentSrc||im.src):'',officialUrl:loc.origin+'/goods/'+g[1]+'/',releaseDate:cur,park:park,series:title,isNew:!!n.querySelector('.new')});
  }
  return {title:title,items:items};
}
if(APP==='__TEST__'){window.__tdrExtract=extract;return}
if(!/(^|\.)tokyodisneyresort\.jp$/.test(location.hostname)){alert('東京ディズニーリゾート公式サイトのグッズページを開いてから実行してください。');return}
var payload=null,json='',sent=false,cancelled=false,origin=new URL(APP).origin;
function setPayload(title,items){payload={type:'tdr-goods-import',version:1,page:location.href,title:title,items:items};json=JSON.stringify(payload)}
var old=document.getElementById('tdr-goods-ov');if(old)old.remove();
var ov=document.createElement('div');ov.id='tdr-goods-ov';
ov.style.cssText='position:fixed;inset:auto 12px 12px 12px;z-index:2147483647;background:#fff;color:#2a1520;border:3px solid #d81b60;border-radius:16px;padding:14px 16px;font:15px/1.5 sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.3);max-width:520px;margin:0 auto';
var msg=document.createElement('div');ov.appendChild(msg);
var row=document.createElement('div');row.style.cssText='display:flex;gap:8px;margin-top:10px;flex-wrap:wrap';ov.appendChild(row);
function btn(t,f,main){var b=document.createElement('button');b.textContent=t;b.style.cssText='min-height:44px;padding:0 16px;border-radius:999px;border:2px solid #d81b60;font-weight:bold;cursor:pointer;'+(main?'background:#d81b60;color:#fff':'background:#fff;color:#d81b60');b.onclick=f;row.appendChild(b);return b}
function show(b,on){b.style.display=on?'':'none'}
function say(t){msg.textContent=t}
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
async function bulk(){
  cancelled=false;show(bBulk,false);show(bOpen,false);show(bCopy,false);
  var feats=[],have={},all={},order=[],fail=0;
  try{
    for(var li=0;li<2;li++){
      var lp=li?'/tds/goods.html':'/tdl/goods.html';
      say('特集ページの一覧を読んでいます…（'+(li?'シー':'ランド')+'）');
      var ld=await getDoc(lp);
      ld.querySelectorAll('a[href*="/goods/detail/"]').forEach(function(a){var u=new URL(a.getAttribute('href'),location.origin);u.hash='';u.search='';if(!have[u.href]){have[u.href]=1;feats.push(u.href)}});
      await sleep(1000);
    }
  }catch(e){say('特集ページの一覧を読めませんでした。少し待ってからもう一度押してください。');show(bBulk,true);return}
  if(!feats.length){say('特集ページが見つかりませんでした。公式サイトの作りが変わった可能性があります。');return}
  for(var i=0;i<feats.length;i++){
    if(cancelled)return;
    say('まとめて取り込み中… '+(i+1)+' / '+feats.length+' ページ（ここまで '+order.length+'件）');
    try{
      var u=new URL(feats[i]);
      var r2=extract(await getDoc(u.href),u);
      r2.items.forEach(function(g){var cur=all[g.id];if(!cur){all[g.id]=g;order.push(g.id)}else{if(cur.park&&g.park&&cur.park!==g.park)cur.park='共通';if(!cur.releaseDate&&g.releaseDate)cur.releaseDate=g.releaseDate}});
    }catch(e){fail++}
    if(i<feats.length-1)await sleep(1200);
  }
  if(cancelled)return;
  if(!order.length){say('商品が見つかりませんでした。');show(bBulk,true);return}
  setPayload('ランド・シーのおすすめグッズ（'+feats.length+'特集）',order.map(function(id){return all[id]}));
  show(bCopy,true);show(bOpen,true);
  say(order.length+'件の商品をそろえました'+(fail?'（読めなかったページ '+fail+'件）':'')+'。「アプリを開く」を押すと取り込めます。');
}
btn('閉じる',function(){cancelled=true;ov.remove()});
var bCopy=btn('コピーする',function(){copy(true)});
var bOpen=btn('アプリを開く',open1,true);
var bBulk=btn('ランド・シーの全特集をまとめて取り込む',function(){bulk()});
document.body.appendChild(ov);
var isList=/^\/(tdl|tds)\/goods(\.html|\/)?$/.test(location.pathname);
var r=extract(document,location);
if(r.items.length&&!isList){
  setPayload(r.title,r.items);
  copy(false);
  open1();
}else{
  show(bCopy,false);show(bOpen,false);
  if(isList)bulk();
  else{
    var tm=null,te=document.querySelectorAll('time[datetime]');
    for(var k=0;k<te.length;k++){if(/販売開始/.test(te[k].parentElement?te[k].parentElement.textContent:'')){tm=te[k].getAttribute('datetime').slice(0,10);break}}
    if(!tm){var dm=(document.body.innerText||'').match(/販売開始(?:予定)?日\s*[：:]\s*(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/);if(dm)tm=dm[1]+'-'+pad(dm[2])+'-'+pad(dm[3])}
    if(tm&&tm>today)say('このページのグッズは '+tm.replace(/-/g,'/')+' 発売予定です。公式サイトでは、価格付きの商品一覧が発売のおよそ2日前に公開されるため、今は取り込める商品がありません。公開されたら、もう一度このページで押してください。');
    else say('このページには価格付きの商品一覧がありません。ランド・シーのおすすめグッズをまとめて取り込みますか？（20〜30秒ほどかかります）');
  }
}
})()`

/** アプリのURLを埋め込んだブックマークレット（javascript: URL）を作る */
export function buildBookmarklet(appUrl: string): string {
  const code = SOURCE.replace('__APP_URL__', appUrl.replace(/'/g, "\\'"))
  return 'javascript:' + encodeURIComponent(code.replace(/\n/g, ''))
}

/** 動作確認用：抽出関数だけを有効にしたソース */
export const TEST_SOURCE = SOURCE.replace('__APP_URL__', '__TEST__')
