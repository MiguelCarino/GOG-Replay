let comparisonMode=false,matrixFilter='All tracked',matrixMetric='Playtime'
const inks=['#e3a2ff','#87efdf','#ffab86','#ffe680','#89b8ff']
const gameKey=g=>String(g.id||g.title)
const customImages=new Map()
function combinedGames(group){
 const catalog=new Map()
 group.forEach((p,i)=>p.played.forEach(g=>{
  const key=gameKey(g)
  if(!catalog.has(key))catalog.set(key,{...g,entries:Array(group.length).fill(null),total:0,owners:0})
  const row=catalog.get(key)
  row.entries[i]=g;row.total+=g.minutes;row.owners++
 }))
 return [...catalog.values()].sort((a,b)=>b.owners-a.owners||b.total-a.total)
}
function matrixGames(games,n){
 return games.filter(g=>g.owners>=(matrixFilter==='Everyone'?n:matrixFilter==='All tracked'?1:2))
}
function comparison(group){
 $('#comparison').hidden=group.length<2
 if(group.length<2)return
 const games=combinedGames(group),shared=games.filter(g=>g.owners>1).length
 $('#comparisonNote').textContent=(sample?'Sample · ':'')+shared+' shared games · '+games.length+' distinct games · '+fmt(group.reduce((s,p)=>s+p.minutes,0))+' combined'+(year?' · Lifetime stats for games last played in '+year:' · All time')
 const cols=$('#columns'),peak=Math.max(...group.map(p=>p.minutes))
 cols.replaceChildren()
 group.forEach((p,i)=>{
  const b=action('',()=>showPlayer(i),'person'),top=p.played[0]
  b.setAttribute('aria-pressed',active===i)
  b.style.setProperty('--ink',inks[i])
  b.style.setProperty('--amount',(p.minutes/(peak||1)*100)+'%')
  b.append(el('small',(active===i?'● Viewing':'View replay ↗')+(peak&&p.minutes===peak?' · Leader':'')),el('strong',p.name),el('b',p.unavailable?'—':fmt(p.minutes)),el('div',null,'meter'))
  const trophy=year?(p.unlocks?.complete?p.unlocks.years[year]||0:p.unlocks?.years[year]?p.unlocks.years[year]+'+':'—'):p.achievements??'—'
  for(const [label,value] of [['Played',p.unavailable?'—':p.played.length],['Per game',top?fmt(Math.round(p.minutes/p.played.length)):'—'],['Unlocks',trophy],['At 100%',p.played.some(g=>g.progress!=null)?p.played.filter(g=>g.progress===100).length:'—']]){
   const line=el('div',label,'compareLine');line.append(el('span',value));b.append(line)
  }
  b.append(el('small','MOST PLAYED'),el('span',top?.title||'No tracked time'))
  cols.append(b)
  if(year)getUnlocks(players[i])
 })
 const root=$('#matrix'),tools=el('div',null,'actions'),wrap=el('div',null,'tableScroll'),more=action('Show more games',()=>{limitRows+=12;paint()})
 let limitRows=8
 function picker(label,options,value,fn){
  const s=el('select');s.setAttribute('aria-label',label)
  options.forEach(o=>s.append(new Option(o,o)));s.value=value
  s.onchange=()=>{fn(s.value);limitRows=8;paint()}
  return s
 }
 tools.append(el('h4','Head to head'),picker('Compare titles',['All tracked','Shared by 2+','Everyone'],matrixFilter,v=>matrixFilter=v),picker('Compare metric',['Playtime','Achievement progress'],matrixMetric,v=>matrixMetric=v))
 root.replaceChildren(tools,wrap,more,el('small','Bars compare time within each row or show lifetime achievement progress. A dash means no matching record. Export uses these filters and lists shared games first.'))
 function paint(){
  const list=matrixGames(games,group.length)
  more.hidden=list.length<=limitRows
  if(!list.length){wrap.textContent='No matching games for this period.';return}
  const table=el('table'),head=table.createTHead().insertRow(),body=table.createTBody()
  head.append(el('th','Game'))
  group.forEach((p,i)=>{const th=el('th',p.name);th.style.color=inks[i];head.append(th)})
  for(const g of list.slice(0,limitRows)){
   const row=body.insertRow(),time=matrixMetric==='Playtime',max=time?Math.max(...g.entries.map(x=>x?.minutes||0)):100
   row.append(el('th',g.title))
   g.entries.forEach((x,i)=>{
    const td=row.insertCell(),v=time?x?.minutes:x?.progress
    td.textContent=v==null?'—':time?fmt(v):v+'%'
    td.style.setProperty('--ink',inks[i]);td.style.setProperty('--amount',(v||0)/max*100+'%')
    td.append(el('div',null,'meter'))
   })
  }
  wrap.replaceChildren(table)
 }
 paint();compareExtras(group)
}
$('#groupExport').onclick=()=>{
 comparisonMode=true;syncPeriod();$('#postCount').value=$('#count').value
 modal.showModal();refreshExport()
}
function prepareArt(games,colors){
 artGames=games
 const slots=$('#artSlots')
 $('#customArt summary').textContent='Animation artwork · '+games.filter(g=>customImages.has(gameKey(g))).length+' of '+games.length+' custom · '+colors.filter(h=>h!=null).length+' GOG palettes'
 const find=$('#findCover')
 find.hidden=games.length<=19
 if(find.hidden)find.value=''
 function populateSlots(){
  const q=find.value.trim().toLowerCase()
  const filtered=games.map((g,i)=>({g,i})).filter(({g})=>!q||g.title.toLowerCase().includes(q)||String(g.id).includes(q))
  slots.replaceChildren()
  let offset=0
  function more(){
   for(const {g,i} of filtered.slice(offset,offset+19))addSlot(g,i)
   offset+=19
   if(offset<filtered.length){
    const next=action('More games ↓',()=>{next.remove();more()})
    slots.append(next)
   }
  }
  more()
  if(!filtered.length)slots.append(el('small','No games match that title or ID.'))
 }
 find.oninput=populateSlots
 populateSlots()
 function addSlot(g,index){
  const key=gameKey(g),row=el('div'),label=el('label',g.title),input=el('input')
  input.type='file';input.accept='image/png,image/jpeg,image/webp'
  input.onchange=async()=>{
   const f=input.files[0];if(!f)return
   const url=URL.createObjectURL(f)
   try{
    const img=new Image();img.src=url;await img.decode()
    const canvas=el('canvas'),ratio=Math.min(1,1200/Math.max(img.width,img.height))
    canvas.width=Math.max(1,img.width*ratio);canvas.height=Math.max(1,img.height*ratio)
    canvas.getContext('2d',{willReadFrequently:true}).drawImage(img,0,0,canvas.width,canvas.height)
    customImages.set(key,canvas)
    if(modal.open)refreshExport()
   }catch{$('#artError').textContent='Could not read '+g.title+' artwork. Try a JPG, PNG or WebP.'}
   finally{URL.revokeObjectURL(url)}
  }
  label.append(input);row.append(label)
  if(colors[index]!=null){
   const swatch=el('span',null,'artHue')
   swatch.style.background='hsl('+colors[index]+' 70% 60%)';swatch.title='Color sampled from GOG artwork'
   row.append(swatch)
  }
  if(customImages.has(key))row.append(customImages.get(key),action('Remove',()=>{customImages.delete(key);refreshExport()}))
  slots.append(row)
 }
}
// Seeded landscape plates keep the preview and every encoded frame in sync.
// Reduce a still to one dominant hue, without storing any pixels in the motion scene.
function posterHue(img){
 if(!img)return null
 try{
  const swatch=el('canvas');swatch.width=swatch.height=12
  const c=swatch.getContext('2d',{willReadFrequently:true})
  c.drawImage(img,0,0,12,12)
  const pixels=c.getImageData(0,0,12,12).data,scores=new Float32Array(24)
  for(let i=0;i<pixels.length;i+=4){
   const r=pixels[i],g=pixels[i+1],b=pixels[i+2],v=Math.max(r,g,b),delta=v-Math.min(r,g,b)
   if(delta<18||pixels[i+3]<125)continue
   const h=v===r?(g-b)/delta:v===g?2+(b-r)/delta:4+(r-g)/delta
   scores[Math.round((h+6)*4)%24]+=delta
  }
  const peak=Math.max(...scores)
  return peak>0?scores.indexOf(peak)*15:null
 }catch{return null}
}
function landscape(g,H,accent,color,scale=1.2){
 let seed=17
 for(const ch of g.title)seed=(Math.imul(seed,31)+ch.charCodeAt(0))>>>0
 const mode=seed%4,hue=color??[259,199,329,168,17,222,282][seed%7]
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const plate=el('canvas');plate.width=1000*scale;plate.height=H*scale
 const c=plate.getContext('2d',{willReadFrequently:true});c.scale(scale,scale)
 const sky=c.createLinearGradient(0,0,0,H*.7),tint=(h,l)=>'hsl('+h+' 70% '+l+'%)'
 ;['#0c082a',tint(hue,40),tint(hue+36,72),'#ffd491'].forEach((v,i)=>sky.addColorStop(i/3,v))
 c.fillStyle=sky;c.fillRect(0,0,1000,H)
 for(let i=0;i<250;i++){
  const x=rand()*1000,y=rand()*H*.44,r=rand()*1.9
  c.fillStyle='#ffffffad';c.fillRect(x,y,r,r)
  if(i%21===0){c.fillRect(x-5,y,11,1);c.fillRect(x,y-5,1,11)}
 }
 const sunX=580+rand()*240,Y=H*.33,R=Math.min(175,H*.19)
 c.shadowColor='#ffb876';c.shadowBlur=65;c.fillStyle='#fff3c6'
 c.beginPath();c.arc(sunX,Y,R,0,7);c.fill();c.shadowBlur=0
 c.strokeStyle='#ffffff50'
 for(let i=1;i<=3;i++){c.beginPath();c.arc(sunX,Y,R+16*i,0,7);c.stroke()}
 for(let i=0;i<45;i++){
  c.fillStyle='#fff2d234';c.fillRect(rand()*1100-150,H*(.25+rand()*.29),rand()*220,rand()*6)
 }
 for(let layer=0;layer<4;layer++){
  const ground=H*(.47+layer*.095),ink=tint(hue-layer*7,44-layer*11)
  let y=ground
  for(let x=-40;x<1040;){
   const w=mode===1?15+rand()*55:7+rand()*26
   const prev=y
   y=ground+Math.sin(x/95+layer)*H*.06+(rand()-.5)*H*.045
   c.fillStyle=ink
   if(mode===1){
    y-=rand()*H*.23
    c.fillRect(x,y,w+1,H);c.fillRect(x+6,y-9,w*.4,10)
    if(rand()<.25)c.fillRect(x+9,y-50,2,50)
    c.fillStyle=accent+'aa'
    for(let a=x+5;a<x+w-4;a+=8)for(let b=y+5;b<ground+40;b+=11)if(rand()<.39)c.fillRect(a,b,4,3)
   }else{
    c.beginPath();c.moveTo(x-1,H);c.lineTo(x-1,prev);c.lineTo(x+w,y);c.lineTo(x+w,H);c.fill()
    if(mode===2&&layer===1&&rand()<.16){
     const h=rand()*135+35
     c.fillRect(x,y-h,23,h+50);c.fillRect(x-4,y-h,31,6)
    }
    if(layer>1&&mode!==2){
     const h=rand()*layer*38+18
     for(let j=0;j<4;j++){
      c.beginPath();c.moveTo(x,prev-h+j*h*.2);c.lineTo(x-h*(.07+j*.035),prev-h*.56+j*h*.23);c.lineTo(x+h*(.07+j*.035),prev-h*.56+j*h*.23);c.fill()
     }
    }
   }
   x+=w
  }
 }
 return plate
}
function studioClip(games,group,colors,whole=false){
 const gif=file.value==='GIF',layout=$('#shape').selectedIndex,design=$('#design').selectedIndex
 const [width,height]=[[1008,960],[1080,1080],[720,1280],[864,1080],[1280,720],[720,1160],[864,1080]][layout].map(v=>gif?Math.round(v/4)*2:v)
 const H=height*1000/width,wide=H<700,pace=+$('#pace').value,seconds=6+pace*games.length
 const [bg,accent,shade]=themes[$('#theme').selectedIndex]
 const progress=group&&matrixMetric!=='Playtime'
 const anon=$('#hideName').checked,names=group?.map((p,i)=>anon?'Player '+(i+1):p.name)
 const label=(sample?'SAMPLE   /   ':'')+(year&&!whole?'LAST PLAYED IN '+year+'   ·   LIFETIME STATS':'ALL TIME')
 const data=whole?allTimeStats():scope(current()),[unlock,unlockLabel]=whole?[data.achievements??'—','Achievements unlocked']:achievementStat(data)
 const plates=new Map()
 function plateFor(i){
  if(!games[i])return null
  if(customImages.has(gameKey(games[i])))return customImages.get(gameKey(games[i]))
  if(!plates.has(i)){
   if(plates.size>=3)plates.delete(plates.keys().next().value)
   plates.set(i,landscape(games[i],H,accent,colors[i]))
  }
  return plates.get(i)
 }
 const ease=t=>1-Math.pow(1-Math.min(1,Math.max(0,t)),3)
 function draw(canvas,t){
  const c=canvas.getContext('2d')
  c.setTransform(width/1000,0,0,width/1000,0,0)
  function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
  function text(v,x,y,size,color='#fff',max=880,align='left'){
   c.font='700 '+size+'px Space, sans-serif';c.fillStyle=color;c.textAlign=align;c.fillText(v,x,y,max)
  }
  function shot(index,age){
   const intro=index===-1,end=index===games.length,overview=intro||end
   const k=intro?0:end?Math.max(0,games.length-1):index,g=games[k],img=plateFor(k)
   const reveal=ease((age-.12)/.88)
   rect(0,0,1000,H,bg)
   if(img){
    const scale=Math.max(1000/img.width,H/img.height)*(1.02+.036*age)
    const w=img.width*scale,h=img.height*scale
    c.save()
    if(design===2){
     c.translate(674,H*.36);c.rotate(.12*age-.14)
     c.beginPath();c.arc(0,0,Math.min(H*.37,358),0,7);c.clip();c.translate(-500,-H/2)
    }
    c.drawImage(img,(1000-w)/2,(H-h)/2,w,h);c.restore()
    if(design===2){
     c.strokeStyle=accent;c.lineWidth=3
     for(let j=0;j<4;j++){c.beginPath();c.arc(674,H*.36,Math.min(H*.37,358)+j*10,0,7);c.stroke()}
    }
   }
   const fade=c.createLinearGradient(0,0,0,H)
   fade.addColorStop(0,bg+'ec');fade.addColorStop(.24,bg+'11');fade.addColorStop(group ? .34 : .46,bg+'33');fade.addColorStop(.76,bg+'ef');fade.addColorStop(1,bg)
   rect(0,0,1000,H,fade)
   if(group)rect(0,0,1000,H,bg+'44')
   for(let j=0;j<30;j++){
    const x=(j*137+age*15)%1000,y=(H+j*163-age*34)%H
    rect(x,y,2+j%4,2+j%4,'#fff8')
   }
   if(design===1){
    c.save();c.transform(1,-.09,-.22,1,0,0)
    for(let i=0;i<16;i++)rect(780+i*20,0,6,H*.38,accent+'99')
    c.restore()
    for(let x=0;x<220;x+=14)for(let y=0;y<H*.45;y+=14)rect(x,y,5-x/50,5-x/50,'#fff6')
   }
   if(design===3){
    c.strokeStyle='#ffebc5';c.lineWidth=23;c.strokeRect(0,0,1000,H)
    c.save();c.translate(820,H*.24);c.rotate(-.22);c.lineWidth=4;c.setLineDash([8,5]);c.beginPath();c.arc(0,0,68,0,7);c.stroke()
    text('GOG',0,12,37,'#ffebc5',120,'center');c.restore()
   }
   if(design===4){
    c.save();c.strokeStyle=accent+'88';c.shadowColor=accent;c.shadowBlur=10;c.lineWidth=2
    for(let j=-10;j<=10;j++){c.beginPath();c.moveTo(500+j*30,H*.69);c.lineTo(500+j*118,H);c.stroke()}
    for(let j=0;j<12;j++)rect(0,H*(.69+.31*((j+age)%12/12)**2),1000,2,accent+'77')
    c.restore()
   }
   text(group?'GOG  /  VERSUS':'GOG  /  REPLAY',52,62,29,accent,330)
   text(label,948,61,21,'#fff',540,'right')
   function headline(title,y,size){
    c.save();c.translate(52-(1-reveal)*82,y)
    c.shadowColor='#080416';c.shadowBlur=15
    if(design===1){c.rotate(-.045);c.shadowBlur=0;c.shadowOffsetY=6;c.shadowOffsetX=6}
    if(design===4){c.shadowColor=accent;c.shadowBlur=22}
    const lines=[title]
    if(title.length>24&&!wide){
     const words=title.split(' ');let split=1
     while(split<words.length-1&&words.slice(0,split).join(' ').length<title.length*.42)split++
     if(split<words.length)lines.splice(0,1,words.slice(0,split).join(' '),words.slice(split).join(' '))
    }
    lines.forEach((v,i)=>text(v,0,(i-lines.length+1)*size,size,'#fff',885))
    c.restore()
   }
   if(group){
    const y=H*(wide?.38:.48),step=(H-y-70)/group.length
    const values=group.map((p,i)=>intro?p.minutes:end?p.played.length:progress?g.entries[i]?.progress:g.entries[i]?.minutes)
    const max=progress&&!overview?100:Math.max(1,...values.map(v=>v||0))
    text(overview?(intro?'COMBINED   /   '+fmt(values.reduce((a,b)=>a+b,0)):'FINAL   /   DISTINCT TITLES BY PLAYER'):(progress?'ACHIEVEMENTS':'PLAYTIME')+'   /   '+String(k+1).padStart(2,'0'),52,y-(wide?65:142),23,accent)
    headline(intro?'Tracked time':end?'Games played':g.title,y,wide?56:68)
    group.forEach((p,i)=>{
     const v=values[i],a=ease((age-.15-i*.06)/.82),base=y+step*(i+.68)
     const size=Math.min(44,step*.48)
     text(names[i],52,base,size,inks[i],570)
     text(v==null||p.unavailable?'—':end?Math.round(v*a):progress&&!intro?Math.round(v*a)+'%':fmt(Math.round(v*a)),948,base,size,'#fff',280,'right')
     rect(52,base+10,896,8,'#ffffff30');rect(52,base+10,896*(v||0)/max*a,8,inks[i])
    })
   }else{
    const y=H*.68
    if(!overview&&customImages.has(gameKey(g))&&design!==2){
     const h=H*.37,ratio=Math.min(375/img.width,h/img.height)
     const w=img.width*ratio,hh=img.height*ratio
     c.save();c.shadowColor='#070412cc';c.shadowBlur=20
     c.drawImage(img,945-w,H*.14+(h-hh)/2,w,hh);c.restore()
    }
    const tag=overview?(anon?'MY GOG REPLAY':data.name):'NO. '+String(k+1).padStart(2,'0')+'   /   '+games.length
    const tagY=y-(wide?94:!overview&&g.title.length>24?201:114)
    rect(52,tagY-29,Math.min(770,38+tag.length*18),45,accent)
    text(tag,67,tagY+3,26,bg,730)
    headline(intro?'Game highlights':end?'That’s a wrap':g.title,y,wide?79:86)
    if(!overview&&!g.minutes)text('No tracked time'+(g.last?'   /   Last session '+g.last:''),52,H*.735,20,accent)
    const stats=overview?[[data.minutes,'Playtime',fmt],[data.played.length,'Games played'],[unlock,unlockLabel]]:
     [[g.minutes||null,'Playtime',fmt],[data.minutes&&g.minutes?100*g.minutes/data.minutes:null,'Of total time',v=>v+'%'],[g.progress,'Achievements',v=>v+'%']]
    stats.forEach(([v,name,format=String],i)=>{
     const x=52+307*i,a=ease((age-.24-i*.08)/.85)
     text(v==null?'—':typeof v==='number'?format(Math.round(v*a)):v,x,H*.846,wide?60:78,i===0?accent:'#fff',272)
     text(name,x,H*.91,25,'#eee9fa',272)
    })
   }
   if(games.length>40){
    rect(50,H-26,900,5,shade);rect(50,H-26,900*(index+1+Math.min(1,age/(overview?3:pace)))/(games.length+2),5,accent)
    return
   }
   const seg=900/(games.length+2)
   for(let j=0;j<games.length+2;j++){
    rect(50+j*seg,H-26,seg-6,5,shade)
    rect(50+j*seg,H-26,(seg-6)*(j<index+1?1:j===index+1?Math.min(1,age/(overview?3:pace)):0),5,accent)
   }
  }
  const index=Math.min(games.length,Math.floor((t-3)/pace)),i=Math.max(-1,index),age=i<0?t:t-3-pace*i
  if(i>=0&&age<.46){
   shot(i-1,(i===0?3:pace)+age)
   const edge=(.5-.5*Math.cos(Math.PI*age/.46))*1230-220
   c.save();c.beginPath();c.moveTo(-1,0);c.lineTo(edge+200,0);c.lineTo(edge,H);c.lineTo(-1,H);c.closePath()
   c.strokeStyle=accent;c.lineWidth=15;c.stroke();c.clip();shot(i,age);c.restore()
  }else shot(i,age)
 }
 return {width,height,seconds,fps:gif?10:24,draw}
}
async function refreshComparison(token){
 const group=players.map(scope),progress=matrixMetric!=='Playtime'
 const games=matrixGames(combinedGames(group),group.length).slice(0,+$('#postCount').value)
 if(!games.length){statusLine.textContent='No games match this filter. Change the period or select All tracked in Head to head.';return}
 if(animated())return showReel(games,group)
 const canvas=el('canvas'),[bg,accent,shade]=themes[$('#theme').selectedIndex]
 const ratio=[.95,1,16/9,1.25,9/16,1.61,1.25][$('#shape').selectedIndex]
 canvas.width=2000;canvas.height=2000*ratio
 const c=canvas.getContext('2d'),H=canvas.height
 c.fillStyle=bg;c.fillRect(0,0,2000,H)
 const write=(v,x,y,size,color,max)=>{c.font='bold '+size+'px Space';c.fillStyle=color;c.fillText(v,x,y,max)}
 write('GOG  /  HEAD TO HEAD',75,108,68,accent,1000)
 write((sample?'SAMPLE  /  ':'')+(year?'LAST PLAYED IN '+year+'  ·  LIFETIME STATS':'ALL TIME'),1170,103,36,'white',760)
 const w=1290/group.length,start=H*.22+110,row=(H-start-50)/(games.length+2)
 write(matrixFilter+'   /   '+matrixMetric,75,172,37,'white',1200)
 const line=(title,values,y,format,percentage=false)=>{
  const max=percentage?100:Math.max(1,...values.map(v=>v||0)),size=Math.min(47,row*.55)
  write(title,75,y,size,'#fff',540)
  values.forEach((v,i)=>{
   const x=640+w*i
   write(v==null?'—':format(v),x,y,size,inks[i],w-22)
   c.fillStyle=shade;c.fillRect(x,y+9,w-23,6)
   c.fillStyle=inks[i];c.fillRect(x,y+9,(w-23)*(v||0)/max,6)
  })
 }
 group.forEach((p,i)=>write($('#hideName').checked?'Player '+(i+1):p.name,640+w*i,start-55,50,inks[i],w-22))
 line('Total time',group.map(p=>p.unavailable?null:p.minutes),start+row*.5,fmt)
 line('Games played',group.map(p=>p.unavailable?null:p.played.length),start+row*1.5,String)
 games.forEach((g,i)=>line(g.title,g.entries.map(x=>progress?x?.progress:x?.minutes),start+row*(i+2.5),progress?v=>v+'%':fmt,progress))
 try{
  const mime=['image/png','image/jpeg','image/webp'][file.selectedIndex],blob=await blobOf(canvas,mime,.95)
  if(token!==generation)return
  if(blob.type!==mime)throw Error('Unsupported image type')
  publish(blob);still.src=objectURL;still.hidden=false
  statusLine.textContent=countNote(games.length)+matrixFilter+' · '+matrixMetric+' · '+canvas.width+' × '+canvas.height
 }catch(e){if(token===generation)statusLine.textContent=e.message}
}
