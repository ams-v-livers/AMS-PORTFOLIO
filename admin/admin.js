"use strict";
const $=s=>document.querySelector(s), repo="ams-v-livers/AMS-PORTFOLIO", api="https://api.github.com/repos/"+repo, branch="main", dataPath="data/portfolio.json";
let token="",data=null,editing=null,editImages=[],imageQueue=0,editorVersion=0,busy=false,baseSha=null,baseline=null,db=null;
function elem(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function status(s,err=false,target="#status"){const e=$(target);e.textContent=s;e.classList.toggle("error",err)}
function clone(d){return JSON.parse(JSON.stringify(d))}
function newID(){return crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2)}
function validAsset(s){return /^images\/[\w-]+\.webp$/.test(s||"")}
function validImage(s){return validAsset(s)||/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(s||"")}
function imagesOf(p){const values=Array.isArray(p?.images)?p.images:(p?.image?[p.image]:[]);return values.filter(x=>typeof x==="string"&&validImage(x))}
function imageUrl(s){return validAsset(s)?"../"+s:validImage(s)?s:""}
function validate(d){if(!d||!d.site||!Array.isArray(d.categories)||!Array.isArray(d.works))throw Error("データ形式が不正です");const cats=[...new Set(d.categories.filter(c=>typeof c==="string"&&c.trim()&&c.length<=80))];const site={title:String(d.site.title||"PORTFOLIO").slice(0,80),subtitle:String(d.site.subtitle||"").slice(0,120),accent:/^#[0-9a-f]{6}$/i.test(d.site.accent)?d.site.accent:"#222222"};const ids=new Set();const works=d.works.map(p=>{if(!p||typeof p.title!=="string"||!p.title.trim())throw Error("作品名がないデータがあります");let id=String(p.id||newID());if(!/^[\w-]{1,100}$/.test(id)||ids.has(id))id=newID();ids.add(id);let category=String(p.category||"その他").slice(0,80);if(!cats.includes(category))cats.push(category);let url=String(p.url||"");if(url&&!/^https?:\/\//i.test(url))url="";return {id,title:p.title.slice(0,150),category,description:String(p.description||"").slice(0,5000),url,images:imagesOf(p),published:p.published!==false}});return {site,categories:cats,works}}
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open("ams-portfolio-admin",1);r.onupgradeneeded=()=>r.result.createObjectStore("data");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function dbGet(){return new Promise((resolve,reject)=>{if(!db)return resolve(null);const r=db.transaction("data").objectStore("data").get("draft");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function dbSave(){return new Promise((resolve,reject)=>{if(!db)return reject(Error("ブラウザ保存を利用できません"));const t=db.transaction("data","readwrite");t.objectStore("data").put({data:clone(data),baseSha,baseline},"draft");t.oncomplete=resolve;t.onerror=()=>reject(t.error)})}
async function save(message="下書きを保存しました"){try{await dbSave();status(message)}catch(e){status("下書きの保存に失敗しました。バックアップをご利用ください。",true)}}
async function fetchPublic(){const r=await fetch("../"+dataPath,{cache:"no-store"});if(!r.ok)throw Error("公開データを読み込めません");return validate(await r.json())}
async function request(method,path,body){if(!token)throw Error("GitHubに接続してください");const r=await fetch(api+path,{method,headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","Content-Type":"application/json","X-GitHub-Api-Version":"2022-11-28"},...(body?{body:JSON.stringify(body)}:{})});if(!r.ok){let m="GitHub API: "+r.status;try{m+=" "+(await r.json()).message}catch{}throw Error(m)}return r.json()}
async function head(){return (await request("GET","/git/ref/heads/"+branch)).object.sha}
function fromBase64(s){const b=Uint8Array.from(atob(s.replace(/\s/g,"")),c=>c.charCodeAt(0));return new TextDecoder().decode(b)}
async function remoteData(sha){const v=await request("GET","/contents/"+dataPath+"?ref="+encodeURIComponent(sha));return validate(JSON.parse(fromBase64(v.content)))}

const sameData=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const conflictMessage="公開データが別の端末などで変更されています。下書きは保持されています。上書きを防ぐため公開を停止しました。";
function reconcileDraft(d,base,latest,sameHead=false){
  // Code-only changes do not invalidate a draft.
  if(sameHead||sameData(base,latest)||sameData(d,latest))return {data:d};
  // Remote category additions can be combined without deleting any draft work.
  if(base&&sameData(base.site,latest.site)&&sameData(base.works,latest.works)&&
     base.categories.every(c=>latest.categories.includes(c))&&
     sameData(base.categories,latest.categories.filter(c=>base.categories.includes(c)))){
    const additions=latest.categories.filter(c=>!base.categories.includes(c));
    return {data:{...d,categories:[...new Set([...d.categories,...additions])]}};
  }
  return null;
}
async function syncPublishBase({allowInitial=false}={}){
  const h=await head(),latest=await remoteData(h);
  let base=baseline;
  if(!base&&baseSha&&baseSha!==h){
    try{base=await remoteData(baseSha)}catch(e){/* Unknown historical baseline: fail closed unless explicitly confirmed below. */}
  }
  let result=reconcileDraft(data,base,latest,baseSha===h);
  if(!result&&!base&&!latest.works.length&&allowInitial){
    if(confirm("このバックアップには公開時点の情報がありません。GitHub上に公開作品は0件です。現在の下書きを保持し、公開先のカテゴリーも追加して接続しますか？ 次回公開時には下書きのサイト設定が使用されます。")){
      result={data:{...data,categories:[...new Set([...data.categories,...latest.categories])]}};
    }
  }
  if(!result)throw Error(conflictMessage+" 下書きバックアップを保存し、公開済みデータとの違いを確認してください。");
  if(result.data!==data){
    data=result.data;
    drawCategories();
    drawPreview();
  }
  baseSha=h;baseline=clone(latest);
  return {h,latest};
}
async function refreshPublishState(message,allowInitial=false){
  $("#publish").disabled=true;
  if(!token)return false;
  try{
    await syncPublishBase({allowInitial});
    await save(message);
    $("#publish").disabled=false;
    status("接続済み / 公開可能",false,"#connection-status");
    return true;
  }catch(e){
    status(e.message,true);
    status("接続済み / 公開停止: "+e.message,true,"#connection-status");
    return false;
  }
}

function drawCategories(){const box=$("#categories");box.replaceChildren();for(const name of data.categories){const row=elem("div","category-row");const input=elem("input");input.value=name;input.maxLength=80;input.dataset.original=name;const del=elem("button","secondary danger","削除");del.onclick=()=>{if(data.works.some(w=>w.category===name)){status("使用中のカテゴリーは、作品のカテゴリーを変更してから削除してください。",true);return}row.remove()};row.append(input,del);box.append(row)}}
function drawSettings(){$("#site-title").value=data.site.title;$("#site-subtitle").value=data.site.subtitle;$("#site-accent").value=data.site.accent;drawCategories()}
function thumb(src){const box=elem("div","entry-image");if(imageUrl(src)){const i=elem("img");i.src=imageUrl(src);i.alt="";box.append(i)}else box.textContent="画像なし";return box}
function action(t,fn,disabled=false){const b=elem("button","secondary",t);b.type="button";b.disabled=disabled;b.onclick=fn;return b}
function drawList(){const list=$("#work-list");list.replaceChildren();$("#work-count").textContent=data.works.length+"件";data.works.forEach((p,i)=>{const row=elem("article","entry");const info=elem("div");info.append(elem("h3","",p.title),elem("p","",p.category+" / 画像 "+p.images.length+"枚"),elem("span","tag"+(p.published?" live":""),p.published?"公開対象":"非公開"));const controls=elem("div","controls");controls.append(action("編集",()=>openEditor(p)),action("上へ",()=>move(i,-1),i===0),action("下へ",()=>move(i,1),i===data.works.length-1),action(p.published?"非公開にする":"公開対象にする",()=>{p.published=!p.published;drawList();drawPreview();save()}),action("削除",()=>{if(confirm("この作品を下書き一覧から削除しますか？")){data.works.splice(i,1);drawList();drawPreview();save()}}));row.append(thumb(p.images[0]),info,controls);list.append(row)});if(!data.works.length)list.append(elem("p","muted","作品を追加してください。"))}
function move(i,d){[data.works[i],data.works[i+d]]=[data.works[i+d],data.works[i]];drawList();drawPreview();save()}
function drawPreview(){const box=$("#preview");$("#preview-title").textContent=data.site.title;box.replaceChildren();for(const p of data.works.filter(x=>x.published)){const card=elem("div");const img=thumb(p.images[0]);img.className="work-image";if(!imageUrl(p.images[0]))img.textContent="画像未掲載";if(p.images.length>1)img.append(elem("span","image-label",p.images.length+"枚"));card.append(img,elem("p","",p.title));box.append(card)}if(!box.children.length)box.append(elem("p","muted","公開対象の作品がありません。"))}
function draw(){document.documentElement.style.setProperty("--accent",data.site.accent);drawSettings();drawList();drawPreview()}
function imagePreview(){const box=$("#image-preview");box.replaceChildren();$("#image-count").textContent=editImages.length+"枚";editImages.forEach((src,i)=>{const item=elem("div","upload-item");const thumbnail=elem("div","upload-thumb");const img=elem("img");img.src=imageUrl(src);img.alt="作品画像 "+(i+1);thumbnail.append(img);if(i===0)thumbnail.append(elem("span","image-label","サムネイル"));const buttons=elem("div","upload-actions");buttons.append(action("前へ",()=>{[editImages[i-1],editImages[i]]=[editImages[i],editImages[i-1]];imagePreview()},i===0),action("後へ",()=>{[editImages[i+1],editImages[i]]=[editImages[i],editImages[i+1]];imagePreview()},i===editImages.length-1),action("削除",()=>{editImages.splice(i,1);imagePreview()}));item.append(thumbnail,buttons);box.append(item)});}
function openEditor(p=null){if(!data.categories.length){status("カテゴリーを追加してから作品を登録してください。",true);return}editorVersion++;imageQueue=0;editing=p?p.id:null;editImages=p?[...p.images]:[];$("#editor-title").textContent=p?"作品編集":"作品追加";$("#work-title").value=p?.title||"";$("#work-description").value=p?.description||"";$("#work-url").value=p?.url||"";$("#work-published").checked=p?.published??false;$("#work-category").replaceChildren(...data.categories.map(c=>{const o=elem("option","",c);o.value=c;return o}));if(p)$("#work-category").value=p.category;$("#work-image").value="";$("#save-work").disabled=false;status("",false,"#image-status");imagePreview();$("#editor").classList.remove("hidden");$("#work-title").focus()}
function closeEditor(){editorVersion++;imageQueue=0;$("#editor").classList.add("hidden");editing=null;editImages=[];$("#save-work").disabled=false}
async function convert(file){if(file.size>20*1024*1024)throw Error("画像は20MB以下にしてください");const url=URL.createObjectURL(file);try{const im=new Image();im.src=url;await im.decode();let scale=Math.min(1,2048/Math.max(im.naturalWidth,im.naturalHeight));const canvas=document.createElement("canvas");let result="";for(let n=0;n<8;n++){canvas.width=Math.max(1,Math.round(im.naturalWidth*scale));canvas.height=Math.max(1,Math.round(im.naturalHeight*scale));canvas.getContext("2d").drawImage(im,0,0,canvas.width,canvas.height);result=canvas.toDataURL("image/webp",n<2?.9:.82);if(result.length<=1100000&&validImage(result))return result;scale*=.8}throw Error("画像を圧縮できませんでした")}finally{URL.revokeObjectURL(url)}}
async function addImages(files){const list=[...files].filter(f=>f&&f.type.startsWith("image/"));if(!list.length){status("画像ファイルを選択してください。",true,"#image-status");return}const version=editorVersion;imageQueue++;$("#save-work").disabled=true;const errors=[];let count=0;for(const file of list){if(version!==editorVersion)return;try{const img=await convert(file);if(version!==editorVersion)return;editImages.push(img);count++;imagePreview();status(count+" / "+list.length+"枚 追加中…",false,"#image-status")}catch(e){errors.push((file.name||"画像")+": "+e.message)}}if(version!==editorVersion)return;imageQueue--;$("#save-work").disabled=imageQueue>0;status(count+"枚追加しました。"+(errors.length?"\n"+errors.join("\n"):""),errors.length>0,"#image-status")}
$("#connect").onclick=async()=>{
 if(busy)return;
 if(!data){status("初期データを読み込み中です。少し待ってから接続してください。",true,"#connection-status");return}
 const value=$("#token").value.trim();
 if(!value){status("トークンを入力してください",true,"#connection-status");return}
 token=value;$("#token").value="";$("#connect").disabled=true;$("#publish").disabled=true;
 try{
   const r=await request("GET","");
   if(r.permissions?.push===false)throw Error("書き込み権限がありません");
   $("#logout").hidden=false;
   await refreshPublishState("接続しました。下書きは保持されています。公開前に内容を確認してください。",true);
 }catch(e){token="";status(e.message,true,"#connection-status");$("#publish").disabled=true;$("#logout").hidden=true}
 finally{$("#connect").disabled=false}
}
$("#logout").onclick=()=>{if(busy)return;token="";$("#publish").disabled=true;$("#logout").hidden=true;status("未接続",false,"#connection-status")}
$("#save-settings").onclick=()=>{data.site={title:$("#site-title").value.trim()||"PORTFOLIO",subtitle:$("#site-subtitle").value.trim(),accent:$("#site-accent").value};draw();save()}
$("#add-category").onclick=()=>{const row=elem("div","category-row");const input=elem("input");input.placeholder="カテゴリー名";input.maxLength=80;const b=action("削除",()=>row.remove());row.append(input,b);$("#categories").append(row);input.focus()}
$("#save-categories").onclick=()=>{const inputs=[...$("#categories").querySelectorAll("input")];const cats=inputs.map(i=>i.value.trim()).filter(Boolean);if(new Set(cats).size!==cats.length){status("同じカテゴリー名は登録できません。",true);return}const changes=new Map(inputs.filter(i=>i.dataset.original&&i.value.trim()).map(i=>[i.dataset.original,i.value.trim()]));const next=data.works.map(w=>({...w,category:changes.get(w.category)||w.category}));if(next.some(w=>!cats.includes(w.category))){status("使用中のカテゴリーは削除できません。",true);return}data.categories=cats;data.works=next;draw();save()}
$("#add-work").onclick=()=>openEditor();$("#cancel-work").onclick=closeEditor;
$("#work-image").onchange=e=>{const selected=[...e.target.files];e.target.value="";if(selected.length)addImages(selected)};
const drop=$("#image-drop");
drop.ondragover=e=>{e.preventDefault();drop.classList.add("dragging")};drop.ondragleave=()=>drop.classList.remove("dragging");drop.ondrop=e=>{e.preventDefault();drop.classList.remove("dragging");if(e.dataTransfer.files.length)addImages(e.dataTransfer.files)};
document.addEventListener("paste",e=>{if($("#editor").classList.contains("hidden"))return;const files=[...e.clipboardData.items].filter(x=>x.kind==="file"&&x.type.startsWith("image/")).map(x=>x.getAsFile()).filter(Boolean);if(files.length){e.preventDefault();addImages(files)}});
$("#save-work").onclick=()=>{if(imageQueue)return;const title=$("#work-title").value.trim(),url=$("#work-url").value.trim();if(!title){status("作品名を入力してください。",true);$("#work-title").focus();return}if(url){try{const u=new URL(url);if(!["https:","http:"].includes(u.protocol))throw Error()}catch{status("有効な http:// または https:// の URL を入力してください。",true);return}}const p={id:editing||newID(),title,category:$("#work-category").value,description:$("#work-description").value.trim(),url,images:[...editImages],published:$("#work-published").checked};const i=data.works.findIndex(w=>w.id===p.id);if(i===-1)data.works.push(p);else data.works[i]=p;closeEditor();drawList();drawPreview();save()}
$("#refresh-preview").onclick=drawPreview;
$("#reload").onclick=async()=>{if(busy)return;if(!confirm("現在の下書きを公開済みデータで置き換えますか？ 必要な場合は先にバックアップしてください。"))return;try{if(token){const h=await head(),latest=await remoteData(h);baseSha=h;data=latest;$("#publish").disabled=false}else{data=await fetchPublic();baseSha=null}baseline=clone(data);closeEditor();draw();await save("公開データを読み込みました。");if(token)status("接続済み / 公開可能",false,"#connection-status")}catch(e){status(e.message,true)}}
$("#export").onclick=()=>{const blob=new Blob([JSON.stringify({data,baseSha,baseline},null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=elem("a");a.href=url;a.download="portfolio-draft.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
$("#import").onchange=async e=>{
 const f=e.target.files[0];if(!f||busy||$("#connect").disabled){e.target.value="";return}
 try{
   const v=JSON.parse(await f.text()),d=validate(v.data||v);
   if(!confirm("現在の下書きをバックアップで置き換えますか？"))return;
   $("#publish").disabled=true;
   data=d;baseSha=v.baseSha||null;baseline=v.baseline?validate(v.baseline):null;
   closeEditor();draw();await save("バックアップを読み込みました。");
   if(token)await refreshPublishState("バックアップを読み込みました。公開できます。",true);
 }catch(err){status(err.message,true)}finally{e.target.value=""}
}
$("#publish").onclick=async()=>{if(busy||!token||$("#connect").disabled)return;if(!$("#editor").classList.contains("hidden")){status("編集中の作品を先に保存してください。",true);return}if(!confirm("公開対象の作品とサイト設定をGitHubへ公開しますか？"))return;busy=true;$("#publish").disabled=true;try{status("公開データを確認中…");const {h,latest:old}=await syncPublishBase();const commit=await request("GET","/git/commits/"+h);const preserve=new Set(data.works.filter(p=>p.published).flatMap(p=>p.images.filter(validAsset)));const preservedData=new Map();for(const p of data.works.filter(w=>!w.published)){for(let i=0;i<p.images.length;i++){const src=p.images[i];if(!validAsset(src)||preserve.has(src))continue;if(!preservedData.has(src)){const asset=await request("GET","/contents/"+src+"?ref="+h);if(!asset.content)throw Error("非公開作品の画像を保全できません: "+p.title);preservedData.set(src,"data:image/webp;base64,"+asset.content.replace(/\s/g,""))}p.images[i]=preservedData.get(src)}}const publishData=clone(data);publishData.works=publishData.works.filter(p=>p.published);const tree=[];const total=publishData.works.reduce((n,p)=>n+p.images.filter(src=>src.startsWith("data:")).length,0);let uploaded=0;for(const p of publishData.works){for(let i=0;i<p.images.length;i++){const src=p.images[i];if(src.startsWith("data:image/webp;base64,")){status("画像をアップロード中: "+(++uploaded)+" / "+total+"枚 — "+p.title);const blob=await request("POST","/git/blobs",{content:src.split(",")[1],encoding:"base64"});const path="images/"+p.id+"-"+newID()+".webp";p.images[i]=path;tree.push({path,mode:"100644",type:"blob",sha:blob.sha})}}}const keep=new Set(publishData.works.flatMap(p=>p.images));const previous=new Set(old.works.flatMap(p=>p.images).filter(validAsset));for(const path of previous)if(!keep.has(path))tree.push({path,mode:"100644",type:"blob",sha:null});tree.push({path:dataPath,mode:"100644",type:"blob",content:JSON.stringify(publishData,null,2)+"\n"});status("GitHubへ保存中…");const newTree=await request("POST","/git/trees",{base_tree:commit.tree.sha,tree});const next=await request("POST","/git/commits",{message:"Update portfolio works",tree:newTree.sha,parents:[h]});await request("PATCH","/git/refs/heads/"+branch,{sha:next.sha,force:false});baseSha=next.sha;baseline=clone(publishData);for(const p of data.works){const v=publishData.works.find(x=>x.id===p.id);if(v)p.images=[...v.images];}draw();await save("GitHubへ公開しました。Pagesの反映には時間がかかる場合があります。")}catch(e){status("公開に失敗しました: "+e.message,true)}finally{busy=false;try{if(token){await syncPublishBase();$("#publish").disabled=false;status("接続済み / 公開可能",false,"#connection-status")}else $("#publish").disabled=true}catch(e){$("#publish").disabled=true;status("接続済み / 公開停止: "+e.message,true,"#connection-status")}}}
async function init(){try{db=await openDB();const draft=await dbGet();if(draft){data=validate(draft.data);baseSha=draft.baseSha||null;baseline=draft.baseline?validate(draft.baseline):null}}catch(e){status("ブラウザの下書き保存を利用できません。バックアップをご利用ください。",true)}try{if(!data){data=await fetchPublic();baseline=clone(data)}}catch(e){data={site:{title:"PORTFOLIO",subtitle:"WEB / DESIGN",accent:"#222222"},categories:["Webサイト","サムネイル","ロゴ","グラフィック","その他"],works:[]};status(e.message,true)}draw()}init();