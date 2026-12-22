const $=s=>document.querySelector(s)
const el=(tag,value,cls)=>{
 const e=document.createElement(tag)
 if(value!=null)e.textContent=value
 if(cls)e.className=cls
 return e
}
const fmt=m=>m>=60? (m/60).toLocaleString('en-US',{maximumFractionDigits:1})+'h':m+'m'
const labels='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
let ranked, profile, minutes, completed, limit, sample
$('#help').onclick=()=>$('dialog').showModal()
$('#close').onclick=()=>$('dialog').close()
$('#back').onclick=()=>{
 document.body.classList.remove('results')
 $('#home').hidden=false
 $('#report').hidden=true
 $('input').focus()
}
let players=[], active=0, year='', platform='GOG'
const rows=()=>Array.from(document.querySelectorAll('.entry'))
function refreshForm(){
 const entries=rows()
 entries.forEach((row,i)=>{
  const name=row.querySelector('input')
  row.querySelector('small').textContent=String(i+1).padStart(2,'0')
  name.placeholder='GOG username or profile URL'
  name.setAttribute('aria-label','Profile '+(i+1))
  row.querySelector('button').hidden=entries.length===1
  row.querySelector('button').setAttribute('aria-label','Remove profile '+(i+1))
 })
 $('#add').disabled=entries.length>=5
 $('#run').textContent=entries.length>1?'Compare players →':'Generate replay →'
}
function addRow(){
 if(rows().length>=5)return
 const row=el('div',null,'entry'),field=el('input'),remove=el('button','×')
 field.required=true;field.maxLength=240;field.autocomplete='off';field.spellcheck=false
 remove.type='button'
 remove.onclick=()=>{row.remove();refreshForm()}
 row.append(el('small',String(rows().length+1).padStart(2,'0')),field,remove)
 $('#entries').append(row)
 refreshForm()
 if(rows().length>1)field.focus()
}
$('#add').onclick=addRow
addRow()
$('form').onsubmit=async event=>{
 event.preventDefault()
 const controls=document.querySelectorAll('#home button,#home input,#home select')
 controls.forEach(c=>c.disabled=true)
 $('#run').textContent='Loading…'
 $('#error').textContent=''
 try{
  const checks=await Promise.allSettled(rows().map(async row=>{
   const params=new URLSearchParams({user:row.querySelector('input').value.trim()})
   const response=await fetch('/api?'+params)
   const data=await response.json()
   if(!response.ok){
    const privacy=response.status===403||response.status===401||/no public games|privacy|private/i.test(data.error)
    const message=privacy&&response.status!==400?'GOG couldn’t show this profile’s game library.':data.error
    throw Object.assign(new Error(message),{privacy})
   }
   return data
  }))
  const errors=$('#error')
  let needsPrivacy=false
  checks.forEach((result,i)=>{
   if(result.status!=='rejected')return
   const reason=result.reason
   errors.append(el('div','Profile '+(i+1)+' · '+reason.message))
   if(reason.privacy)needsPrivacy=true
  })
  if(needsPrivacy){
   errors.append(el('div','The profile owner can set their profile and Games list to public, then try again.'),
    sourceLink('https://www.gog.com/en/account/settings/privacy','Open GOG privacy settings ↗'))
  }
  if(errors.childElementCount)return
  const results=checks.map(r=>r.value)
  if(new Set(results.map(d=>d.platform+d.uid)).size<results.length)throw new Error('Each profile can only appear once.')
  start(results,false)
 }catch(e){$('#error').textContent=e.message}
 finally{controls.forEach(c=>c.disabled=false);refreshForm()}
}
function start(list,demo){
 comparisonMode=false;matrixFilter="All tracked";matrixMetric="Playtime"
 players=list;active=0;
 $('#compareToggle').hidden=list.length<2
 $('#compareToggle').setAttribute('aria-expanded','true')
 sample=demo;chapter="Overview"
 year=''
 updateYears()
 $('#period').onchange=()=>showPlayer(active)
 $('#home').hidden=true
 $('#report').hidden=false
 document.body.classList.add('results')
 showPlayer(0)
 window.scrollTo(0,0)
}
function scope(d){
 const games=year?d.games.filter(g=>g.last?.startsWith(year+'-')):d.games
 const played=games.filter(g=>g.minutes>0).sort((a,b)=>b.minutes-a.minutes)
 const unavailable=!!year&&!d.games.some(g=>g.last)
 return {...d,games,played,unavailable,minutes:played.reduce((s,g)=>s+g.minutes,0)}
}
function showPlayer(index){
 active=index;year=$('#period').value
 const group=players.map(scope),d=group[index]
 comparison(group)
 platform=d.platform
 profile=d.name
 ranked=d.played;minutes=d.minutes
 completed=d.games.filter(g=>g.progress===100).length
 const progress=d.games.some(g=>g.progress!=null)
 $('#scopeText').textContent=year?'Last played in '+year+' · Lifetime hours for these games. Achievements use unlock dates.':$('#period').disabled?'No last-played dates available for year filtering.':'Choose a year to filter by each game’s last recorded session.'
 $('#mode').textContent=(sample?'SAMPLE · ':'')+(year?'LAST PLAYED IN '+year:'ALL-TIME REPLAY')
 $('#player').textContent=profile+'’s '+platform+' Replay'
 const notes=[]
 if(players[index].games.length!==d.total)notes.push(platform+' returned '+players[index].games.length+' of '+d.total+' titles.')
 if(year)notes.push(d.unavailable?'No session dates for this profile.':!d.games.length?'No games with a latest session in '+year+'.':'Lifetime hours for games last played in '+year+'.')
 $('#notice').textContent=notes.join(' ')
 achievementPanel(players[index])
 getUnlocks(players[index])
 const visible=!!(d.games.length||d.unlocks?.years[year])
 $('#ranks').parentElement.hidden=!d.games.length
 $('#save').hidden=$('#summary').hidden=!visible
 if(visible)drawBoard(d,progress)
 else {revision++;$('#credits').hidden=true;$('#summary').replaceChildren();emptyExport()}
 limit=6;ranks();renderChapter();captureIfEnabled()
 const dated=d.games.filter(g=>/^\d{4}-\d{2}-\d{2}$/.test(g.last))
 $('#dates').hidden=!dated.length
 if(!dated.length)return
 $('#explain').textContent=dated.length+' games by latest recorded session '+(year?'in '+year:'across all years')+' (UTC). Choose a month to see titles.'
 const groups=labels.map((_,i)=>dated.filter(g=>Number(g.last.slice(5,7))===i+1))
 const max=Math.max(...groups.map(g=>g.length))
 $('#months').replaceChildren()
 groups.forEach((group,i)=>{
  const btn=el('button',group.length),bar=el('span')
  bar.style.height=Math.max(2,group.length/max*80)+'px'
  btn.append(bar,labels[i])
  btn.onclick=()=>{
   $('#months .active')?.classList.remove('active')
   btn.classList.add('active')
   $('#detail').textContent=labels[i]+' · '+(group.map(g=>g.title+' ('+g.last+')').join(', ')||'No latest sessions')
  }
  $('#months').append(btn)
 })
 $('#months').children[groups.findIndex(g=>g.length===max)].click()
}
function sampleGroup(count){
 const games=['The Witcher 3: Wild Hunt','Cyberpunk 2077','Stardew Valley','Baldur’s Gate 3','Hollow Knight','Divinity: Original Sin','Heroes of Might and Magic III','The Ultimate Doom','The Witcher 2','The Witcher: Enhanced Edition','Beneath a Steel Sky','Myst'].map((title,i)=>({
 id:[1207664643,1423049311,1453375253,1456460669,1308320804,1445516929,1207658787,1435827232,1207658930,1207658924][i],title,minutes:[9972,6921,4626,3942,2086,1911,856,712,430,56,0,0][i],
 progress:[84,71,100,41,92,100,null,31,7,null,null,null][i],
 last:i<10?(i<8?'2026':'2025')+'-'+String([11,7,5,9,9,2,7,7,12,8][i]).padStart(2,'0')+'-12':''}))
 const names=['PixelNomad','Nova','Vesper','Ember','Echo']
 start(names.slice(0,count).map((name,i)=>{
  const titles=games.map((game,j)=>({...game,minutes:i?Math.round(game.minutes*(.4+((j+2*i)%5)*.32)):game.minutes,
   last:game.last&&i&&j%3===0?'2025-06-08':game.last})).filter((g,j)=>!i||(j+i)%5!==0)
  const unlocks={years:{},details:{},complete:true,verified:0}
  titles.forEach(game=>{
   if(!game.progress)return
   const count=Math.ceil(game.progress/2),gap=86400*[23,9,7,4,6,40,1,3,2,1][games.findIndex(g=>g.id===game.id)]+21740
   const events=Array.from({length:count},(_,n)=>({time:Date.parse(game.last)/1000-n*gap,title:'Sample trophy '+(n+1),rarity:((n+2)*13)%93+.4,description:'Illustrative unlock for '+game.title}))
   const dates=events.map(e=>new Date(e.time*1000).toISOString().slice(0,10))
   for(const d of dates)unlocks.years[d.slice(0,4)]=(unlocks.years[d.slice(0,4)]||0)+1
   unlocks.details[game.id]={dates,events,count,available:Math.round(count*100/game.progress)}
   unlocks.verified+=count
  })
  return {name,platform:'GOG',games:titles,total:titles.length,unlocks,achievements:unlocks.verified}
 }),true)
}
$('#demo').onclick=()=>sampleGroup(1)
$('#tryGroup').onclick=()=>sampleGroup(5)
const rankDates=new Map()
function enrichRank(game,node){
 rankDates.set(game,node)
 if(rankDates.size===1)queueMicrotask(async()=>{
  const entries=[...rankDates];rankDates.clear()
  for(let i=0;i<entries.length;i+=12){
   const batch=entries.slice(i,i+12).filter(([,n])=>n.isConnected)
   await enrich(batch.map(([g])=>g))
   for(const [g,n] of batch)if(n.isConnected)n.textContent=' · '+releaseText(g)
  }
 })
}
function ranks(){
 $('#ranks').replaceChildren()
 if(!ranked.length)$('#ranks').append(el('p','No public playtime for these games.'))
 ranked.slice(0,limit).forEach((g,i)=>{
  const row=el('div',null,'row'),track=el('div',null,'track'),bar=el('div',null,'bar'),fill=el('div')
  row.append(el('small',String(i+1).padStart(2,'0')))
  if(g.art){
   const img=el('img')
   img.alt=''
   img.loading='lazy'
   const link=sourceLink(g.art,'')
   link.setAttribute('aria-label','View original thumbnail for '+g.title)
   img.onerror=()=>link.remove()
   img.src=g.art
   link.append(img);row.append(link)
  }
  fill.style.width=100*g.minutes/ranked[0].minutes+'%'
  bar.append(fill)
  const share=100*g.minutes/minutes
  track.append(action(g.title,()=>gameDetails(g),'gameLink'),bar,el('small',(share<1?'<1':Math.round(share))+'% of playtime'+(g.progress==null?'':' · '+g.progress+'% achievements')))
  const date=el('small',meta(g).release?' · '+releaseText(g):'')
  track.append(date)
  if(!meta(g).release)enrichRank(g,date)
  row.append(track,el('strong',fmt(g.minutes)))
  $('#ranks').append(row)
 })
 $('#more').hidden=limit>=ranked.length
}
$('#more').onclick=()=>{limit+=20;ranks()}
const W=640,H=500
let revision=0
function tile(label){
 const canvas=el('canvas')
 canvas.width=W;canvas.height=H
 canvas.setAttribute('role','img')
 canvas.setAttribute('aria-label',label)
 $('#summary').append(canvas)
 const c=canvas.getContext('2d')
 function text(str,x,y,size,color='white',width=570,weight=700){
  c.fillStyle=color;c.font=weight+' '+size+'px Space, sans-serif'
  c.fillText(str,x,y,width)
 }
 function gradient(...stops){
  const g=c.createLinearGradient(0,0,0,H)
  stops.forEach(([pos,color])=>g.addColorStop(pos,color))
  c.fillStyle=g;c.fillRect(0,0,W,H)
 }
 function cover(img,focus=.5,height=H){
  const scale=Math.max(W/img.naturalWidth,height/img.naturalHeight)
  const w=img.naturalWidth*scale,h=img.naturalHeight*scale
  c.drawImage(img,(W-w)*focus,(height-h)*.5,w,h)
 }
 return {c,text,gradient,cover}
}
const motifs=[
 'M5 6H19Q21 6 22 12L23 18Q22 22 19 19L16 16H8L5 19Q2 22 1 18L2 12Q3 6 5 6ZM5 11H9M7 9V13M16 12H16.2M18 10H18.2',
 'M12 2A10 10 0 1 1 11.99 2M12 6V12L17 15',
 'M6 3H18V8Q18 15 12 16Q6 15 6 8ZM6 5H2Q2 12 7 12M18 5H22Q22 12 17 12M12 16V21M7 21H17'
]
function headline([value,title,detail],i){
 const {c,text,gradient,cover}=tile(title+' '+value+'. '+detail)
 const accent=['#dbabff','#ffb8de','#99ecff'][i]
 cover($('#scene'),[.25,.75,1][i])
 gradient([0,['#38196bd9','#551c50db','#122e57df'][i]],[1,'#100c23f5'])
 c.save();c.translate(415,171);c.rotate(-.3);c.scale(19,19);c.translate(-12,-12)
 c.strokeStyle=accent+'20';c.lineWidth=1.45;c.lineJoin=c.lineCap='round'
 c.stroke(new Path2D(motifs[i]));c.restore()
 c.textAlign='center'
 text(value,320,249,164,'white',530)
 text(title,320,314,43,accent)
 c.fillStyle=accent+'66';c.fillRect(268,367,104,3)
 text(detail,320,436,30,'#f5f0ff',580,500)
}
function sourceLink(url,label){
 const link=el('a',label)
 link.href=url
 link.target='_blank'
 link.rel='noopener noreferrer'
 return link
}
async function loadArt(game){
 if(!game.id)return null
 try{
  const scene=$('#artMode').value==='scene'
  const file=game.art?.split('/').pop()||''
  const path='/art?'+new URLSearchParams({id:game.id,cover:file,scene:scene?'1':'0'})
  const response=await fetch(path)
  if(!response.ok)return null
  const img=new Image()
  img.isCover=!!file&&!scene
  img.source=response.headers.get('Content-Location')||path
  img.src=URL.createObjectURL(await response.blob())
  try{await img.decode()}finally{URL.revokeObjectURL(img.src)}
  return img
 }catch{return null}
}
function credits(games,images){
 const list=$('#sources')
 list.replaceChildren()
 games.forEach((game,i)=>{
  const row=el('div',null,'source')
  row.append(el('span',game.title))
  if(images[i])row.append(sourceLink(images[i].source,platform+' artwork ↗'))
  else row.append(el('small','Dusk landscape'))
  list.append(row)
 })
 $('#credits').hidden=false
}
function feature(game,i,img,played){
 const percent=played?(game.minutes/minutes<.01?'<1':Math.round(game.minutes/minutes*100))+'%':'—'
 const stats=[[played?fmt(game.minutes):'—','Playtime'],[percent,'Time share'],[game.progress==null?'—':game.progress+'%','Achievements']]
 const {c,text,cover}=tile((played?'Rank '+(i+1):'In library')+' '+game.title+'. '+stats.map(([v,k])=>k+' '+v).join(', '))
 const artHeight=360
 c.canvas.height=580
 c.fillStyle='#1b162e';c.fillRect(0,0,W,580)
 c.save()
 c.beginPath();c.rect(0,0,W,artHeight);c.clip()
 if(img&&img.isCover){
  const h=Math.min(artHeight,W*img.naturalHeight/img.naturalWidth)
  c.filter='blur(15px) brightness(.65)'
  cover(img,.5,artHeight+25)
  c.filter='none'
  c.drawImage(img,0,(artHeight-h)/2,W,h)
 }else cover(img||$('#scene'),.5,artHeight)
 c.restore()
 text(played?'#'+String(i+1).padStart(2,'0'):'LIB',25,425,33,'#ce9fff',68)
 text(game.title,112,425,39,'white',505)
 c.fillStyle='#ffffff25';c.fillRect(24,456,592,2)
 c.textAlign='center'
 stats.forEach(([v,k],j)=>{
  const x=110+j*207
  text(v,x,516,46,j===1?'#e1baff':'white',188)
  text(k,x,554,25,'#e6e0f6',190,500)
 })
 {
  c.canvas.classList.add('zoomable')
  c.canvas.tabIndex=0
  c.canvas.setAttribute('role','button')
  c.canvas.onclick=()=>gameDetails(game,img?.source)
  c.canvas.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();c.canvas.click()}}
 }
}
$('#viewer button').onclick=()=>$('#viewer').close()
$('#artMode').onchange=()=>showPlayer(active)
function achievementStat(d){
 const withProgress=d.games.filter(g=>g.progress>0).length
 if(!year){
  if(d.achievements!=null)return [d.achievements,'Achievements unlocked',withProgress+' games with unlocks · '+completed+' at 100%']
  return [d.games.some(g=>g.progress!=null)?withProgress:'—','Games with unlocks','Profile total unavailable']
 }
 const info=d.unlocks
 if(!info)return ['…','Checking unlocks','Reading dated achievements']
 const n=info.years[year]||0
 const titles=Object.values(info.details).filter(item=>item?.dates.some(date=>date.startsWith(year+'-'))).length
 return [info.complete?n:n?n+'+':'—','Achievements in '+year,info.complete?titles+' games with unlocks':'Partial unlock history']
}
function updateYears(){
 const years=[...new Set(players.flatMap(d=>[...Object.keys(d.unlocks?.years||{}),...d.games.map(g=>g.last?.slice(0,4))]).filter(y=>/^\d{4}$/.test(y)))].sort().reverse()
 $('#period').replaceChildren(new Option('All time',''),...years.map(y=>new Option(y,y)))
 $('#period').disabled=!years.length
 $('#period').value=year
 syncPeriod()
}
async function getUnlocks(player){
 if(player.unlocks||player.loading)return
 player.loading=true
 try{
  const response=await fetch('/unlocks?user='+encodeURIComponent(player.name))
  if(!response.ok)throw Error()
  player.unlocks=await response.json()
 }catch{player.unlocks={years:{},details:{},complete:false}}
 if(!players.includes(player))return
 updateYears()
 if(players[active]!==player&&year)comparison(players.map(scope))
 if(players[active]===player){
  if(year)showPlayer(active)
  else {achievementPanel(player);if(!['Universe','Library','Gaming DNA'].includes(chapter))renderChapter();if($('#card').open&&!comparisonMode&&!universeExport&&['Yearbook','Years'].includes($('#shape').value))refreshExport()}
 }
}
function achievementPanel(player){
 const box=$('#milestones')
 const report=player.unlocks
 box.replaceChildren()
 if(!report){box.textContent='Checking individual unlock dates…';return}
 const items=player.games.map(game=>{
  const detail=report.details[game.id]
  const n=detail?.dates.filter(date=>!year||date.startsWith(year+'-')).length
  return {game,n}
 }).filter(x=>x.n).sort((a,b)=>b.n-a.n)
 const count=year?report.years[year]||0:player.achievements
 const heading=el('h3',year?'Achievements earned in '+year:'Achievement highlights')
 box.append(heading)
 if(!report.complete)box.append(el('p','Some unlock dates are missing. The breakdown includes only verified public records.'))
 if(!items.length){box.append(el('p',report.complete?'No unlocks in this period.':'No dated unlocks available.'));return}
 const head=el('p',(year&&!report.complete?'At least ':'')+(count??report.verified)+' unlocks across '+items.length+' games'+(year?' · Based on unlock dates, even if you played again later.':'.'))
 box.append(head)
 const list=el('div',null,'unlocks')
 items.forEach(({game,n},i)=>{
  const row=el('div')
  row.append(el('strong',n),el('span',game.title))
  row.append(action('View →',()=>gameDetails(game)))
  if(i>=6)row.hidden=true
  list.append(row)
 })
 box.append(list)
 if(items.length>6){
  const expand=el('button','Show all '+items.length+' games')
  expand.onclick=()=>{for(const r of list.children)r.hidden=false;expand.remove()}
  box.append(expand)
 }
}
async function drawBoard(data,progress){
 $('#credits').hidden=true
 $('#credits').open=false
 const current=++revision
 const button=$('#save')
 button.disabled=true
 loadingExport()
 button.textContent='Preparing export…'
 $('#summary').replaceChildren()
 const choices=[...ranked,...data.games.filter(g=>!(g.minutes>0))].slice(0,+$('#count').value)
 const images=choices.map(cachedArt)
 const stats=[
  [ranked.length,'Games played',data.games.length.toLocaleString()+(year?' titles last played in '+year:' visible library titles')],
  [minutes?fmt(minutes):'—',year?'Lifetime playtime':'Total playtime',ranked.length?fmt(Math.round(minutes/ranked.length))+' per played game':'No recorded playtime'],
  achievementStat(data)
 ]
 await Promise.all([document.fonts.ready,$('#scene').decode().catch(()=>{})])
 if(current!==revision)return
 stats.forEach(headline)
 choices.forEach((game,i)=>feature(game,i,null,i<ranked.length))
 const artwork=await Promise.all(images)
 if(current!==revision)return
 $('#summary').replaceChildren()
 stats.forEach(headline)
 choices.forEach((game,i)=>feature(game,i,artwork[i],i<ranked.length))
 credits(choices,artwork)
 button.disabled=!!year&&!data.unlocks;button.textContent=button.disabled?'Checking unlocks…':'Export replay ↓'
 if($('#card').open&&!comparisonMode&&!universeExport&&!button.disabled)refreshExport()
}
function buildPoster(){
 const tiles=[...document.querySelectorAll('#summary canvas')]

 const poster=el('canvas'),rows=Math.ceil(tiles.length/3)
 poster.width=2016;poster.height=212+516+(rows-1)*596
 const c=poster.getContext('2d')
 c.fillStyle='#100b20';c.fillRect(0,0,poster.width,poster.height)
 c.font='700 76px Space';c.fillStyle='white'
 c.fillText(posterTitle(),34,104,1320)
 c.textAlign='right';c.font='700 34px Space';c.fillStyle='#d6adff'
 c.fillText($('#mode').textContent,1980,94)
 tiles.forEach((t,i)=>{
  const x=32+i%3*656,y=i<3?150:666+(Math.floor(i/3)-1)*596
  c.save();c.beginPath();c.roundRect(x,y,W,t.height,24);c.clip()
  c.drawImage(t,x,y);c.restore()
 })
 c.textAlign='left';c.font='500 26px Space';c.fillStyle='#c5bbda'
 c.fillText($('#notice').textContent||(sample?'Sample data':'Public '+platform+' profile · Recorded playtime'),36,poster.height-30,1100)
 c.textAlign='right'
 c.fillText($('#sources a')?'Game artwork via '+platform+'  ·  Landscape by GOG Replay':'Landscape by GOG Replay',1980,poster.height-30,810)
 return customPoster(poster,tiles)
}
