const modal=$('#card'),file=$('#fileType'),statusLine=$('#renderStatus'),download=$('#card a')
const still=$('#card img'),motion=$('#motion'),encodeButton=$('#encode'),pauseButton=$('#pauseClip')
let universeExport=null
const artCache=new Map()
const entire=()=>!comparisonMode&&$('#extent').value==='library'&&(universeExport||animated())
function allTimeStats(){
 const player=current(),games=[...player.games].sort(libraryOrders['Most played'])
 const played=games.filter(g=>g.minutes>0)
 return {...player,games,played,minutes:played.reduce((a,g)=>a+g.minutes,0)}
}
let artGames=[]
$('#extent').onchange=$('#pace').onchange=refreshExport
$('#cancelRender').onclick=refreshExport
let generation=0,objectURL,animationFrame,renderRequest,clip,paused=false
const animated=()=>file.selectedIndex>=3
function cachedArt(g){
 const key=[$('#artMode').value,g.id,g.art].join('/')
 if(!artCache.has(key)){
  if(artCache.size>=30)artCache.delete(artCache.keys().next().value)
  artCache.set(key,loadArt(g).then(img=>{if(!img)artCache.delete(key);return img}))
 }
 return artCache.get(key)
}
function columnsFor(n,layout){
 const target=layout===4?(n>8?6:Math.ceil(n/2)):layout===2||layout===3||layout===6?(n>8?3:2):n>6?4:3
 return Math.max(1,Math.min(n,target))
}
for(const s of [$('#count'),$('#postCount')]){
 for(let n=1;n<=12;n++)s.append(new Option(n,n))
 s.value='6'
 s.onchange=()=>{
  $('#count').value=$('#postCount').value=s.value
  if(modal.open&&comparisonMode){refreshExport();if(scope(current()).games.length)drawBoard(scope(current()));return}
  if(scope(current()).games.length||current().unlocks?.years[year])drawBoard(scope(current()))
  else emptyExport()
 }
}
function syncPeriod(){
 $('#postPeriod').replaceChildren(...[...$('#period').options].map(o=>new Option(o.text,o.value)))
 $('#postPeriod').value=year
}
$('#postPeriod').onchange=()=>{
 $('#period').value=$('#postPeriod').value
 showPlayer(active)
 if(comparisonMode)refreshExport()
}
function resetExport(){
 generation++
 $('#cancelRender').hidden=$('#seekBar').hidden=true
 cancelAnimationFrame(animationFrame)
 renderRequest?.abort()
 renderRequest=null
 if(objectURL)URL.revokeObjectURL(objectURL)
 if(previewURL){URL.revokeObjectURL(previewURL);previewURL=null}
 objectURL=null;clip=null
 download.hidden=still.hidden=motion.hidden=encodeButton.hidden=pauseButton.hidden=true
 download.removeAttribute('href');still.removeAttribute('src')
 encodeButton.disabled=seek.disabled=pauseButton.disabled=false
}
function loadingExport(){
 if(!modal.open||comparisonMode||universeExport)return
 resetExport()
 statusLine.textContent='Loading replay data and artwork…'
}
function emptyExport(){
 if(!modal.open||comparisonMode||universeExport)return
 resetExport()
 statusLine.textContent='No games with recorded sessions in this period. Choose another year or All time.'
}
function filename(){
 if(entire())return 'GOG-'+(universeExport?'Universe':'Replay')+'-entire-library.'+(animated()?file.value.toLowerCase():'zip')
 if(universeExport)return 'GOG-Universe-'+(year||'all-time')+'-p'+(1+universeExport.start/19)+'.'+file.value.toLowerCase()
 const name=comparisonMode?'GOG-comparison':$('#hideName').checked?'GOG':profile.replace(/[^a-z0-9_-]/gi,'_')
 const design=comparisonMode?'Stats':$('#design').value.replaceAll(' ','-')
 if(!comparisonMode&&$('#shape').value==='Years')return name+'-Years.'+file.value.toLowerCase()
 return [name,year||'all-time',design,$('#count').value].join('-')+'.'+file.value.toLowerCase()
}
function publish(blob){
 objectURL=URL.createObjectURL(blob)
 download.href=objectURL;download.download=filename()
 download.textContent='Download '+(blob.type==='application/zip'?'ZIP':file.value)+' ↓'
 download.hidden=false
}
const blobOf=(canvas,mime,quality)=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Image encoding failed.')),mime,quality))
function countNote(n){
 return n<+$('#count').value?'Showing '+n+' of '+$('#count').value+' requested games. ':''
}
async function refreshExport(){
 resetExport()
 const token=generation
 const isClip=animated()
 const wide=entire()
 $('#rangeTools').hidden=!isClip&&!universeExport
 $('#extent').parentElement.hidden=comparisonMode
 $('#extent').options[0].text=universeExport?'Current page':'Featured games'
 $('#extent').options[1].text='Entire library · '+current().games.length+' games · All time'
 $('#speedLabel').hidden=!isClip
 $('#postPeriod').disabled=$('#postCount').disabled=!!wide
 $('#batchStatus').textContent=''
 artGames=[]
 $('#findCover').value=''
 $('#design').disabled=comparisonMode&&!isClip
 $('#customArt').hidden=!isClip
 $('#card h2').textContent=comparisonMode?'Export comparison':'Export replay'
 $('#artSlots').replaceChildren()
 $('#artError').textContent=''
 if(universeExport)return exportUniverse(token)
 if(comparisonMode)return refreshComparison(token)

 
 if(wide)return showReel(allTimeStats().games,null,true)
 if($('#save').hidden)return emptyExport()
 if($('#save').disabled){statusLine.textContent='Preparing replay…';return}
 const yearsLayout=$('#shape').value==='Years'
 if(['Yearbook','Years'].includes($('#shape').value)&&!current().unlocks&&!isClip){statusLine.textContent='Loading dated achievements…';return}
 if(yearsLayout&&isClip){statusLine.textContent='Years is a still layout. Choose PNG, JPG or WebP, or another layout for an animation.';return}
 const games=[...ranked,...scope(current()).games.filter(g=>!g.minutes)].slice(0,+$('#count').value)
 try{
  if(isClip){
   return showReel(games)
  }
  statusLine.textContent='Preparing '+file.value+'…'
  const canvas=yearsLayout?await yearsPoster(token):buildPoster()
  if(!canvas||token!==generation)return
  const mime=['image/png','image/jpeg','image/webp'][file.selectedIndex]
  const blob=await blobOf(canvas,mime,.94)
  if(token!==generation)return
  if(blob.type!==mime)throw Error('This browser cannot export '+file.value+'. Choose another file type.')
  publish(blob);still.src=objectURL;still.hidden=false
  statusLine.textContent=(yearsLayout?'Every year of the replay · Design, games and period don’t apply · ':countNote(games.length))+canvas.width+' × '+canvas.height+' · '+(blob.size/1048576).toFixed(2)+' MB'
 }catch(e){if(token===generation)statusLine.textContent=e.message}
}
$('#save').onclick=()=>{
 comparisonMode=false
 syncPeriod();$('#postCount').value=$('#count').value
 if(!modal.open)modal.showModal()
 refreshExport()
}
for(const id of ['hideName','design','theme','shape','fileType'])$('#'+id).onchange=refreshExport
$('#dismiss').onclick=()=>modal.close()
modal.onclose=()=>{
 resetExport();comparisonMode=false;$('#extent').value='selection';artGames=[]
 if(universeExport){
  universeExport=null
  modal.classList.remove('mapExport')
  file.value=previousType
  for(const id of ['postCount','postPeriod','shape','design'])$('#'+id).parentElement.hidden=false
 }
}

let previewTime=0
function timestamp(t){return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')}
const seek=$('#seekTime')
seek.oninput=()=>{
 if(!clip||renderRequest)return
 paused=true;previewTime=+seek.value;previewClip(true)
}
function previewClip(resume=false){
 $('#seekBar').hidden=false
 seek.max=clip.seconds-.1
 seek.disabled=!!renderRequest
 cancelAnimationFrame(animationFrame)
 if(!resume)previewTime=paused?1.9:0
 pauseButton.textContent=paused?'Play preview':'Pause preview'
 const start=performance.now()-previewTime*1000
 let last=-1
 function tick(now){
  if(!clip||document.hidden)return
  previewTime=Math.max(0,(now-start)/1000)%clip.seconds
  if(Math.abs(seek.value-previewTime)>.099)seek.value=previewTime
  const stamp=timestamp(previewTime)+' / '+timestamp(clip.seconds)
  if($('#timeText').textContent!==stamp)$('#timeText').textContent=stamp
  const step=Math.floor(previewTime*clip.fps)
  if(step!==last){clip.draw(motion,step/clip.fps);last=step}
  if(!paused)animationFrame=requestAnimationFrame(tick)
 }
 tick(performance.now())
}
pauseButton.onclick=()=>{paused=!paused;previewClip(true)}
encodeButton.onclick=async()=>{
 const token=generation,video=clip,type=file.value.toLowerCase()
 if(!video)return
 const request=new AbortController();renderRequest=request
 encodeButton.disabled=seek.disabled=pauseButton.disabled=true;$('#cancelRender').hidden=false
 const resumePreview=!paused
 if(resumePreview){paused=true;cancelAnimationFrame(animationFrame);pauseButton.textContent='Play preview'}
 const frame=el('canvas')
 frame.width=video.width;frame.height=video.height
 frame.getContext('2d',{willReadFrequently:true,alpha:false})
 const frames=[],n=video.seconds*video.fps
 let job='',batch=0,blob
 try{
  for(let i=0;i<n;i++){
   if(token!==generation)return
   video.draw(frame,i/video.fps)
   const bytes=atob(frame.toDataURL('image/jpeg',.86).split(',')[1])
   const data=new Uint8Array(bytes.length)
   for(let j=0;j<data.length;j++)data[j]=bytes.charCodeAt(j)
   frames.push(data)
   if(i%6===5)await new Promise(resolve=>{
    const channel=new MessageChannel()
    channel.port1.onmessage=()=>{channel.port1.close();channel.port2.close();resolve()}
    channel.port2.postMessage(null)
   })
   if(token!==generation)return
   if(i%4===0)statusLine.textContent='Rendering · '+Math.round(100*(i+1)/n)+'% · '+Math.floor(i/video.fps)+' / '+video.seconds+'s'
   const more=i+1<n
   if(frames.length<48&&more)continue
   const params=new URLSearchParams({type,job,batch:batch++,more:more?'1':'0'})
   const body=new Blob(frames,{type:'application/x-replay-frames'})
   frames.length=0
   const response=await fetch('/encode?'+params,{method:'POST',body,signal:request.signal})
   if(!response.ok)throw Error(response.status===503?'Install FFmpeg on the local server for animation exports.':response.status===429?'Two other exports are running. Retry shortly.':'Could not encode the animation. Restart the updated local server and retry.')
   if(more)job=await response.text()
   else {blob=await response.blob();job=''}
  }
  if(token!==generation)return
  publish(blob);encodeButton.hidden=true
  statusLine.textContent=video.seconds+' seconds · No audio · '+(blob.size/1048576).toFixed(2)+' MB'
 }catch(e){if(token===generation)statusLine.textContent=e.message}
 finally{
  if(job)fetch('/encode?'+new URLSearchParams({type,job,cancel:1}),{method:'POST',body:''}).catch(()=>{})
  if(token===generation){
   renderRequest=null;$('#cancelRender').hidden=true
   encodeButton.disabled=seek.disabled=pauseButton.disabled=false
   if(resumePreview&&paused){paused=false;previewClip(true)}
  }
 }
}

async function showReel(games,group,whole=false){
   const token=generation
   statusLine.textContent='Matching scene colors to the selected GOG artwork…'
   const colors=await paletteFor(games,token)
   if(token!==generation)return
   $('#customArt p').textContent='Original scenery automatically picks up colors from GOG artwork. Add your own image for a full background. Images stay in this tab and rendered frames go to the local encoder.'
   prepareArt(games,colors)
   clip=studioClip(games,group,colors,whole)
   motion.width=clip.width;motion.height=clip.height
   paused=matchMedia('(prefers-reduced-motion: reduce)').matches
   motion.hidden=encodeButton.hidden=pauseButton.hidden=false
   encodeButton.textContent='Render '+file.value+' · '+durationLabel(clip.seconds)
   statusLine.textContent=(whole?games.length+' games · ':countNote(games.length))+(group?matrixFilter+' · '+matrixMetric+' · ':'Silent game reel · ')+clip.width+' × '+clip.height+' · Rendered locally with FFmpeg.'
   previewClip()
}

document.addEventListener('visibilitychange',()=>{
 if(!modal.open||!clip)return
 if(document.hidden)cancelAnimationFrame(animationFrame)
 else previewClip(true)
})

// Freeze the visible page while background catalog lookups continue.
let previousType
function openUniverse(view){
 universeExport=view
 previousType=file.value;file.value='PNG'
 for(const id of ['postCount','postPeriod','shape','design'])$('#'+id).parentElement.hidden=true
 modal.classList.add('mapExport')
 modal.showModal();refreshExport()
}
function gameCover(g){
 return cachedArt(g.art||!meta(g).cover?g:{...g,art:meta(g).cover})
}
const hues=new Map()
async function paletteFor(games,token){
 const mode=$('#artMode').value
 const colors=games.map(g=>hues.get(mode+gameKey(g))??null)
 // Beyond the first page, use already sampled hues or the game's own generated palette.
 for(let i=0;i<Math.min(19,games.length)&&token===generation;i+=4){
  await Promise.all(games.slice(i,Math.min(i+4,19)).map(async(g,j)=>{
   const key=mode+gameKey(g)
   if(!customImages.has(gameKey(g))&&!hues.has(key)){
    colors[i+j]=posterHue(await gameCover(g))
    if(colors[i+j]!=null)hues.set(key,colors[i+j])
   }
  }))
 }
 return colors
}
function coverName(name){
 return name.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
}
async function importCovers(event){
 const files=[...event.target.files].filter(f=>/^image\/(jpeg|png|webp)$/.test(f.type))
 event.target.value=''
 const token=generation,games=current().games,lookup=new Map(),used=new Set()
 for(const g of [...games,...artGames]){
  for(const name of [g.id,g.title,g.art?.split('/').pop()?.split('.')[0]].filter(Boolean)){
   const k=coverName(String(name))
   if(k)lookup.set(k,!lookup.has(k)||lookup.get(k)===gameKey(g)?gameKey(g):null)
  }
 }
 for(const f of files){
  if(token!==generation)return
  const name=f.name.replace(/\.[^.]+$/,'')
  const key=lookup.get(coverName(name))||lookup.get(coverName(name.replace(/[ _-]+(front|cover|boxart)$/i,'')))
  if(!key||used.has(key))continue
  const url=URL.createObjectURL(f)
  try{
   const img=new Image();img.src=url;await img.decode()
   if(token!==generation)return
   const canvas=el('canvas'),ratio=Math.min(1,(files.length>40?480:960)/Math.max(img.width,img.height))
   canvas.width=Math.max(1,img.width*ratio);canvas.height=Math.max(1,img.height*ratio)
   canvas.getContext('2d',{willReadFrequently:true}).drawImage(img,0,0,canvas.width,canvas.height)
   customImages.set(key,canvas);used.add(key)
   $('#batchStatus').textContent=used.size+' covers matched…'
  }catch{}finally{URL.revokeObjectURL(url)}
 }
 if(token!==generation)return
 refreshExport()
 $('#batchStatus').textContent=used.size+' matched · '+(files.length-used.size)+' unmatched, duplicate or unreadable. Use the GOG ID for ambiguous titles.'
}
$('#batchArt').onchange=$('#folderArt').onchange=importCovers
$('#clearArt').onclick=()=>{customImages.clear();refreshExport()}

function libraryCSV(games){
 const cell=v=>{
  let s=String(v??'')
  if(/^[\s]*[=+@-]/.test(s))s="'"+s
  return '"'+s.replaceAll('"','""')+'"'
 }
 const rows=games.map(g=>[g.id,g.title,g.minutes,g.progress,g.last,meta(g).release,meta(g).genre,meta(g).studio].map(cell).join(','))
 return new Blob(['\ufeffGOG ID,Game,Minutes,Achievement percent,Last session,Release date,Genre,Studio\r\n',rows.join('\r\n')],{type:'text/csv;charset=utf-8'})
}
// A stored ZIP avoids recompressing already compressed images.
async function archive(entries){
 const data=[],directory=[],table=new Uint32Array(256)
 for(let i=0;i<256;i++){
  let x=i;for(let j=0;j<8;j++)x=(x>>>1)^((x&1)?0xedb88320:0)
  table[i]=x
 }
 let offset=0,size=0
 for(const [filename,blob] of entries){
  const name=new TextEncoder().encode(filename)
  let crc=-1
  for(const v of new Uint8Array(await blob.arrayBuffer()))crc=(crc>>>8)^table[(crc^v)&255]
  const header=new DataView(new ArrayBuffer(30)),entry=new DataView(new ArrayBuffer(46))
  header.setUint32(0,0x04034b50,true);header.setUint16(4,20,true);header.setUint16(12,33,true)
  header.setUint32(14,~crc,true);header.setUint32(18,blob.size,true);header.setUint32(22,blob.size,true);header.setUint16(26,name.length,true)
  entry.setUint32(0,0x02014b50,true);entry.setUint16(4,20,true)
  new Uint8Array(entry.buffer,6,26).set(new Uint8Array(header.buffer,4))
  entry.setUint32(42,offset,true)
  data.push(header,name,blob);directory.push(entry,name)
  offset+=30+name.length+blob.size;size+=46+name.length
  if(offset+size>0xffffffff)throw Error('Archive exceeds 4 GB. Choose JPG or WebP.')
 }
 const end=new DataView(new ArrayBuffer(22))
 end.setUint32(0,0x06054b50,true);end.setUint16(8,entries.length,true);end.setUint16(10,entries.length,true)
 end.setUint32(12,size,true);end.setUint32(16,offset,true)
 return new Blob([...data,...directory,end],{type:'application/zip'})
}
async function exportUniverse(token){
 const view=universeExport,whole=!!entire(),moving=animated()
 const games=whole?allTimeStats().games:view.items
 const order=whole?'Most played':view.order
 const count=whole?games.length:view.total
 const first=whole?0:Math.max(0,games.findIndex(g=>gameKey(g)===view.focus))
 const options={whole,moving,order,count,first,base:whole?0:view.start,period:whole?'':year}
 $('#card h2').textContent='Export Universe'
 try{
  if(moving){
   statusLine.textContent='Preparing the game tour…'
   const colors=await paletteFor(games,token)
   if(token!==generation)return
   prepareArt(games,colors)
   $('#customArt p').textContent='Match your own covers to games by filename. Games without covers use original landscapes. Images stay in this tab. Only rendered frames go to the local encoder.'
   clip=orbitClip(games,options,colors)
   motion.width=clip.width;motion.height=clip.height
   paused=matchMedia('(prefers-reduced-motion: reduce)').matches
   motion.hidden=encodeButton.hidden=pauseButton.hidden=false
   encodeButton.textContent='Render '+file.value+' · '+durationLabel(clip.seconds)
   statusLine.textContent=games.length+' games · '+$('#pace').value+'s each · Silent orbit'+(whole?' · All time':'')
   previewClip()
   return
  }
  const entries=[],mime=['image/png','image/jpeg','image/webp'][file.selectedIndex]
  const pages=Math.ceil(games.length/19)
  let preview
  for(let start=0;start<games.length;start+=19){
   const items=games.slice(start,start+19)
   statusLine.textContent='Preparing page '+(1+start/19)+' of '+pages+(whole?' · Images and CSV':'')
   if(whole)await enrich(items)
   if(token!==generation)return
   const images=[]
   for(let j=0;j<items.length;j+=4){
    images.push(...await Promise.all(items.slice(j,j+4).map(gameCover)))
    if(token!==generation)return
   }
   const page=orbitClip(items,{...options,base:options.base+start},images.map(posterHue),images)
   const canvas=el('canvas');canvas.width=page.width;canvas.height=page.height;page.draw(canvas,0)
   const blob=await blobOf(canvas,mime,.95)
   if(token!==generation)return
   if(blob.type!==mime)throw Error('This format is unavailable in your browser. Choose PNG.')
   entries.push(['Universe-'+String(1+start/19).padStart(3,'0')+'.'+file.value.toLowerCase(),blob])
   if(!preview)preview=blob
  }
  if(whole)entries.push(['Library.csv',libraryCSV(games)])
  const result=whole?await archive(entries):preview
  if(token!==generation)return
  publish(result)
  if(whole){
   previewURL=URL.createObjectURL(preview);still.src=previewURL
  }else still.src=objectURL
  still.hidden=false
  statusLine.textContent=whole?'Preview of page 1 · ZIP with '+pages+' maps and '+games.length+' games in Library.csv':'Page '+(1+view.start/19)+' of '+view.pages+' · '+games.length+' games · 2160 × 1440'
 }catch(e){if(token===generation)statusLine.textContent=e.message}
}
let previewURL
function durationLabel(seconds){return seconds<60?seconds+'s':Math.floor(seconds/60)+'m '+seconds%60+'s'}
function orbitClip(games,{moving,base,count,order,first,period},colors,stills){
 const gif=file.value==='GIF',pace=+$('#pace').value
 const width=moving?gif?648:1296:2160,height=width*2/3
 const seconds=pace*games.length,fps=gif?10:24
 const [bg,accent,shade]=themes[$('#theme').selectedIndex]
 const byline=[$('#hideName').checked?'':profile,sample?'SAMPLE':'',period?'LAST PLAYED IN '+period:'ALL TIME'].filter(Boolean).join('  /  ')
 const plate=el('canvas');plate.width=width;plate.height=height
 const p=plate.getContext('2d',{willReadFrequently:true,alpha:false});p.scale(width/1500,width/1500)
 const sky=p.createRadialGradient(455,519,0,455,519,810)
 sky.addColorStop(0,shade);sky.addColorStop(.8,bg)
 p.fillStyle=sky;p.fillRect(0,0,1500,1000)
 for(let j=0;j<500;j++){
  p.fillStyle=j%5?'#ffffff54':'#ffffffbc'
  p.fillRect(j*941%1500,j*j*23%991,1+j%3,1+j%3)
 }
 function text(c,label,x,y,size,color,max){
  c.fillStyle=color;c.font='bold '+size+'px Space, sans-serif';c.fillText(String(label),x,y,max)
 }
 function circle(c,x,y,r){c.beginPath();c.arc(x,y,r,0,Math.PI*2)}
 function cover(c,img,x,y,w,h){
  const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height,z=Math.max(w/iw,h/ih)
  c.drawImage(img,x+(w-iw*z)/2,y+(h-ih*z)/2,iw*z,ih*z)
 }
 text(p,'GOG   /   LIBRARY UNIVERSE',52,69,37,accent,700)
 p.textAlign='right';text(p,byline,1448,66,28,'white',690);p.textAlign='left'
 for(const d of [46,82,96]){
  circle(p,450,505,d*4.2);p.strokeStyle='#ffffff35';p.lineWidth=1.5;p.stroke()
 }
 p.fillStyle=shade+'b0';p.fillRect(900,126,548,782)
 text(p,'Lifetime stats   /   Rings show achievement progress',900,963,21,'#eeeafa',548)
 let page=-1,badges=[],heroIndex=-1,hero
 function draw(canvas,t){
  const c=canvas.getContext('2d',{willReadFrequently:true,alpha:false})
  c.setTransform(1,0,0,1,0,0);c.drawImage(plate,0,0);c.scale(width/1500,width/1500)
  const step=moving?Math.floor(t/pace):0,index=(first+step)%games.length
  const start=Math.floor(index/19)*19,g=games[index]
  if(start!==page){
   page=start
   const items=games.slice(start,start+19)
   badges=items.map((game,i)=>{
    const [x,y,d]=planetPosition(i,items.length)
    const tone=colors[start+i]==null?galaxyColors[i%6]:'hsl('+colors[start+i]+' 90% 75%)'
    const img=moving?customImages.get(gameKey(game)):stills[i]
    const small=el('canvas');small.width=small.height=i?150:320
    const b=small.getContext('2d',{willReadFrequently:true})
    if(img)cover(b,img,0,0,small.width,small.height)
    else{
     const scene=landscape(game,820,accent,colors[start+i],.3)
     cover(b,scene,0,0,small.width,small.height)
     b.fillStyle='#080522a0';b.fillRect(0,small.height*.54,small.width,small.height*.46)
     b.textAlign='center';text(b,'#'+(base+start+i+1),small.width/2,small.width*.74,small.width*.17,'white',small.width*.69)
    }
    return {game,i,r:d*4.2,dx:(x-50)*8.4,dy:(y-50)*8.4,tone,img:small}
   })
  }
  const age=t%pace,grow=moving?1-Math.pow(Math.max(0,1-age/.72),3):1
  const a=moving?Math.PI*2*t/Math.max(12,Math.min(seconds,54)):0
  for(const {game,i,r,dx,dy,tone,img} of badges){
   const angle=i<=6?a:-a,x=450+dx*Math.cos(angle)-dy*Math.sin(angle),y=505+dy*Math.cos(angle)+dx*Math.sin(angle)
   c.save()
   circle(c,x,y,r);c.fillStyle=bg;c.fill();c.strokeStyle='#645579';c.lineWidth=5;c.stroke()
   if(game.progress){
    c.beginPath();c.arc(x,y,r,-Math.PI/2,-Math.PI/2+Math.PI*2*game.progress/100);c.strokeStyle=tone;c.stroke()
   }
   if(i+start===index){circle(c,x,y,r+8);c.strokeStyle='white';c.lineWidth=4;c.stroke()}
   circle(c,x,y,r-4);c.clip();c.drawImage(img,x-r,y-r,2*r,2*r);c.restore()
  }
  text(c,'PAGE '+(1+(base+start)/19)+' / '+Math.ceil(count/19)+'     ·     '+badges.length+' OF '+count+' GAMES     ·     '+order.toUpperCase(),52,963,25,accent,840)
  if(heroIndex!==index){
   heroIndex=index
   hero=(moving?customImages.get(gameKey(g)):stills[index])||landscape(g,640,accent,colors[index],.75)
  }
  c.save()
  if(moving)c.translate(0,16*(1-grow))
  c.save();c.beginPath();c.rect(900,126,548,256);c.clip()
  cover(c,hero,900,126,548,256)
  if(moving&&customImages.has(gameKey(g))){
   c.fillStyle='#110c22aa';c.fillRect(900,126,548,256)
   const fit=Math.min(548/hero.width,256/hero.height)
   c.drawImage(hero,1174-hero.width*fit/2,254-hero.height*fit/2,hero.width*fit,hero.height*fit)
  }
  c.restore()
  text(c,'#'+(base+index+1)+'   /   '+genreOf(g),936,438,25,accent,475)
  const lines=['']
  for(const word of g.title.split(' ')){
   if(lines.length===1&&lines[0]&&lines[0].length+word.length>19)lines.push('')
   lines[lines.length-1]=(lines[lines.length-1]+' '+word).trim()
  }
  lines.forEach((v,i)=>text(c,v,936,503+53*i,47,'#fff',474))
  text(c,releaseText(g),936,612,26,accent,470)
  const stats=[['Playtime',g.minutes?fmt(Math.round(g.minutes*grow)):'—'],['Achievements',g.progress==null?'—':Math.round(g.progress*grow)+'%'],['Last session',g.last||'—']]
  stats.forEach(([k,v],i)=>{
   const y=700+i*75
   c.fillStyle='#ffffff33';c.fillRect(936,y-47,472,1)
   text(c,k,936,y,27,'#eeeafa',225)
   c.textAlign='right';text(c,v,1408,y,32,accent,235);c.textAlign='left'
  })
  c.restore()
  if(moving){c.fillStyle=accent;c.fillRect(900,905,548*age/pace,4)}
 }
 return {draw,width,height,seconds,fps}
}
