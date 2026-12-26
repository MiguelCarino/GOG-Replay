let chapter='Overview',timelineMode='Years',spanLimit=30
const tabs=['Overview','Stats','Activity','Timeline','Trophies','Gaming DNA','Universe','Library','History']
const current=()=>players[active]
const panel=$('#panel')
const day=t=>new Date(t*1000).toISOString().slice(0,10)
const dateLabel=t=>new Date(t*1000).toLocaleString('en-GB',{timeZone:'UTC',dateStyle:'medium',timeStyle:'short'})+' UTC'
const pct=(a,b)=>b?Math.round(a/b*100)+'%':'—'
const eventsOf=(p,period=year)=>p.games.flatMap(game=>(p.unlocks?.details[game.id]?.events||[]).filter(e=>e.time&&day(e.time).startsWith(period)).map(e=>({...e,game}))).sort((a,b)=>a.time-b.time)
function action(label,fn,cls=''){
 const node=el('button',label,cls)
 node.onclick=fn
 return node
}
function imageNode(src,alt=''){
 const node=el('img')
 node.alt=alt;node.loading='lazy';node.onerror=()=>node.hidden=true
 if(src)node.src=src
 else node.hidden=true
 return node
}
function block(parent,title,subtitle){
 const s=el('section')
 if(title)s.append(el('h3',title))
 if(subtitle)s.append(el('p',subtitle))
 parent.append(s);return s
}
function metrics(parent,values){
 const grid=el('div',null,'metricGrid')
 for(const [value,key] of values){
  const box=el('div');box.append(el('strong',value),el('small',key));grid.append(box)
 }
 parent.append(grid)
}
function selectControl(label,values,fn){
 const s=el('select');s.setAttribute('aria-label',label)
 for(const value of values)s.append(new Option(value,value))
 s.onchange=()=>fn(s.value)
 return s
}
for(const name of tabs){
 const btn=action(name,()=>{
  chapter=name;renderChapter()
  if($('#chapters').getBoundingClientRect().top<1)$('#chapters').scrollIntoView()
 })
 $('#chapters').append(btn)
}
function renderChapter(){
 for(const b of $('#chapters').children)b.setAttribute('aria-pressed',String(chapter===b.textContent))
 $('#overview').hidden=chapter!=='Overview'
 panel.hidden=chapter==='Overview';panel.replaceChildren()
 if(panel.hidden)return
 const p=current(),ev=eventsOf(p)
 if(chapter==='Stats')return statsView(p)
 if(chapter==='History')return historyView(p)
 if(chapter==='Library'||chapter==='Universe')return libraryView(p,chapter==='Universe')
 if(chapter==='Gaming DNA')return dnaView()
 if(chapter==='Timeline'){
  const modes=el('div',null,'viewSwitch')
  modes.setAttribute('role','group');modes.setAttribute('aria-label','Timeline view')
  for(const mode of ['Years','Play spans','Unlock story']){
   const b=action(mode,()=>{timelineMode=mode;spanLimit=30;renderChapter();$('.viewSwitch [aria-pressed=true]')?.focus({preventScroll:true})})
   b.setAttribute('aria-pressed',String(mode===timelineMode));modes.append(b)
  }
  panel.append(modes)
  if(timelineMode==='Years')return yearsView(p)
  if(timelineMode==='Play spans')return spansView(p)
 }
 if(!p.unlocks)return block(panel,'Reading unlock dates…','Loading public achievement records from GOG.')
 if(!p.unlocks.complete)panel.append(el('p','Partial history · Only verified dates are shown.'))
 if(!ev.length)return block(panel,'No dated achievements in this period','Choose another period to explore your history.')
 if(chapter==='Activity')activity(ev)
 if(chapter==='Timeline')timeline(ev)
 if(chapter==='Trophies')trophies(ev)
}
function eventRow(e){
 const row=action('',()=>gameDetails(e.game),'event')
 const copy=el('span')
 copy.append(el('strong',e.title),el('small',e.game.title+' · '+dateLabel(e.time)))
 if(e.description)copy.append(el('span',e.description))
 row.append(imageNode(e.icon),copy,el('b',e.rarity==null?'—':e.rarity+'%'))
 return row
}
function aggregate(ev){
 const days=new Map()
 for(const e of ev){
  const key=day(e.time)
  if(!days.has(key))days.set(key,[])
  days.get(key).push(e)
 }
 let last=0,streak=0,best=0,peak=''
 for(const [key,items] of days){
  const now=Date.parse(key)
  streak=now-last===86400000?streak+1:1;last=now;best=Math.max(best,streak)
  if(!peak||items.length>days.get(peak).length)peak=key
 }
 return {days,best,peak}
}
function activity(ev){
 const {days,best,peak}=aggregate(ev)
 metrics(panel,[[ev.length,'Unlocks'],[days.size,'Days with unlocks'],[best+' days','Longest unlock streak'],[days.get(peak).length,'Peak · '+peak]])
 const s=block(panel,'Achievement calendar','Select a colored day to see its trophies. Darker squares have fewer unlocks. Dates use UTC.')
 const grid=el('div',null,'calScroll'),detail=el('div')
 s.append(grid,detail)
 const pick=(key,b)=>{
  grid.querySelector('.picked')?.classList.remove('picked');b.classList.add('picked')
  detail.replaceChildren(el('h4',key+' · '+days.get(key).length+' unlocks'),...days.get(key).map(eventRow))
 }
 const years=[...new Set([...days.keys()].map(k=>k.slice(0,4)))].reverse()
 for(const y of years){
  const cal=el('div',null,'calendar')
  const months=el('div',null,'monthLabels')
  for(const label of labels)months.append(el('small',label))
  grid.append(el('h4',y),months,cal)
  const start=Date.UTC(+y,0,1),offset=(new Date(start).getUTCDay()+6)%7
  for(let n=0;n<offset;n++)cal.append(el('i'))
  for(let t=start;t<Date.UTC(+y+1,0,1);t+=86400000){
   const k=day(t/1000),count=days.get(k)?.length||0
   const b=count?action('',()=>pick(k,b)):el('span')
   if(count)b.title=k+' · '+count+(count===1?' unlock':' unlocks')
   if(count){b.setAttribute('aria-label',b.title);b.style.background=['#7050a0','#a16de6','#d797ff','#ffaece','#ffe4a0'][Math.min(4,Math.floor(Math.log2(count)))]}
   cal.append(b);if(k===peak)pick(k,b)
  }
 }
 const rhythm=block(panel,'When you unlock achievements','Unlock times approximate your gaming rhythm. They do not measure session length.')
 const zone=selectControl('Time zone',['Local time','UTC'],draw)
 const mount=el('div');rhythm.append(zone,mount)
 function draw(){
  const hours=Array(24).fill(0),week=Array(7).fill(0),months={}
  for(const e of ev){
   const d=new Date(e.time*1000),utc=zone.value==='UTC'
   hours[utc?d.getUTCHours():d.getHours()]++
   week[((utc?d.getUTCDay():d.getDay())+6)%7]++
   const key=day(e.time).slice(0,7);months[key]=(months[key]||0)+1
  }
  mount.replaceChildren()
  const flex=el('div',null,'split'),ring=el('div'),side=el('div')
  flex.append(ring,side);mount.append(flex)
  const clock=el('canvas');clock.width=clock.height=520;clock.className='plot'
  const c=clock.getContext('2d');c.translate(260,260);c.textAlign='center';c.font='22px Space'
  hours.forEach((v,i)=>{
   const a=i*Math.PI/12-Math.PI/2,r=84+112*v/Math.max(...hours)
   c.lineWidth=16;c.strokeStyle=v?'#da9dff':'#47345e';c.beginPath();c.moveTo(76*Math.cos(a),76*Math.sin(a));c.lineTo(r*Math.cos(a),r*Math.sin(a));c.stroke()
   if(i%3===0){c.fillStyle='#e1d5f5';c.fillText(String(i).padStart(2,'0'),224*Math.cos(a),224*Math.sin(a)+7)}
  })
  const peakHour=hours.indexOf(Math.max(...hours))
  c.fillStyle='white';c.font='bold 34px Space';c.fillText(String(peakHour).padStart(2,'0')+':00',0,2);c.font='18px Space';c.fillText('Peak hour',0,29)
  clock.setAttribute('aria-label',hours.map((v,i)=>i+'h '+v+' unlocks').join(', '));clock.role='img'
  ring.append(clock)
  side.append(el('h4',pct(week[5]+week[6],ev.length)+' on weekends · '+pct(ev.length-week[5]-week[6],ev.length)+' weekdays'))
  bars(side,['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((k,i)=>[k,week[i]]))
  mount.append(el('h4','Monthly unlocks · UTC'))
  bars(mount,Object.entries(months))
 }
 draw()
}
function bars(parent,items,format=String){
 const max=Math.max(1,...items.map(x=>x[1]))
 for(const [name,value] of items){
  const row=el('div',null,'measure'),bar=el('div',null,'bar'),fill=el('div')
  fill.style.width=value/max*100+'%';bar.append(fill)
  row.append(el('span',name),bar,el('strong',format(value)));parent.append(row)
 }
}
function timeline(ev){
 let n=0
 const s=block(panel,'Your story in unlocks','Step through milestone trophies, or choose any achievement below. Times use UTC.')
 const indices=[...new Set([0,...ev.map((_,i)=>i).filter(i=>(i+1)%25===0),ev.length-1])]
 const hero=el('div',null,'story'),controls=el('div',null,'tools'),markers=el('div',null,'markers')
 s.append(hero,controls,markers)
 const move=i=>{
  n=(i+ev.length)%ev.length
  const e=ev[n],info=el('div')
  info.append(el('small','UNLOCK '+(n+1)+' / '+ev.length+'   ·   '+dateLabel(e.time)),el('h2',e.title),el('strong',e.game.title),el('p',e.description),action('Explore game →',()=>gameDetails(e.game)))
  hero.replaceChildren(imageNode(e.game.art||('/art?id='+e.game.id)),info)
  for(const b of markers.children)b.setAttribute('aria-pressed',String(+b.dataset.index===n))
 }
 controls.append(action('← Previous',()=>move(n-1)),action('Next unlock →',()=>move(n+1)))
 for(const i of indices){const b=action('#'+(i+1),()=>move(i));b.dataset.index=i;markers.append(b)}
 move(0)
 const log=el('div',null,'log')
 ev.forEach((e,i)=>log.append(action('#'+(i+1)+'   ·   '+day(e.time)+'   ·   '+e.title+' — '+e.game.title,()=>{move(i);hero.scrollIntoView({block:'center'})})))
 s.append(log)
}
// Years at a glance: each game in the year of its latest recorded session (the app's rule everywhere), with lifetime
// hours, and the year's achievement unlocks from their UTC dates. GOG reports no playtime per year.
function yearStats(p){
 const by={},get=y=>by[y]||(by[y]={year:y,games:[],unlocks:0,minutes:0})
 for(const g of p.games)if(/^\d{4}-/.test(g.last||'')){const y=get(g.last.slice(0,4));y.games.push(g);y.minutes+=g.minutes||0}
 for(const [y,n] of Object.entries(p.unlocks?.years||{}))if(/^\d{4}$/.test(y)&&n)get(y).unlocks=n
 for(const g of p.games)for(const e of p.unlocks?.details[g.id]?.events||[]){
  if(!e.time)continue
  const y=by[day(e.time).slice(0,4)];if(!y)continue
  const u=y.unlocked||(y.unlocked=new Map());u.set(g,(u.get(g)||0)+1)
 }
 for(const y of Object.values(by))y.games.sort((a,b)=>(b.minutes||0)-(a.minutes||0))
 return Object.values(by).sort((a,b)=>a.year.localeCompare(b.year))
}
function openYear(y){
 $('#period').value=y
 if($('#period').value!==y)return
 showPlayer(active)
 $('#chapters').scrollIntoView({block:'nearest'})
}
function yearsView(p){
 const s=block(panel,'Years at a glance','Each game sits in the year of its latest recorded session, with its lifetime hours. Achievements count by unlock date in UTC. Choose a year to open its replay.')
 const stats=yearStats(p)
 if(!stats.length){s.append(el('p','No session or unlock dates are available for this profile.'));return}
 if(!p.unlocks)s.append(el('p','Reading unlock dates… Achievement counts appear when they load.'))
 else if(!p.unlocks.complete)s.append(el('p','Partial history · Achievement counts are lower bounds.'))
 const most=(key)=>stats.reduce((a,b)=>b[key]>a[key]?b:a)
 const hoursYear=most('minutes'),unlockYear=most('unlocks')
 metrics(s,[[stats[0].year+'–'+stats.at(-1).year,stats.length+(stats.length===1?' year with activity':' years with activity')],
  [hoursYear.year,'Most hours · '+fmt(hoursYear.minutes)],
  [unlockYear.unlocks?unlockYear.year:'—',unlockYear.unlocks?'Most unlocks · '+unlockYear.unlocks:'No dated unlocks yet']])
 const ladder=el('div',null,'yearLadder'),max=Math.max(1,...stats.map(y=>y.minutes))
 for(const y of [...stats].reverse()){
  const card=el('button',null,'yearCard')
  card.setAttribute('aria-pressed',String(year===y.year))
  card.setAttribute('aria-label',y.year+': '+y.games.length+' games last played, '+fmt(y.minutes)+', '+y.unlocks+' unlocks. Open this year.')
  const bar=el('span',null,'yearBar'),fill=el('span');fill.style.width=Math.max(2,y.minutes/max*100)+'%';bar.append(fill)
  const top=el('ol',null,'yearTop')
  const unlocked=[...(y.unlocked||[])].sort((a,b)=>b[1]-a[1]).slice(0,3)
  const rows=y.games.length?y.games.slice(0,3).map(g=>[g,g.minutes?fmt(g.minutes):'—']):unlocked.map(([g,n])=>[g,n+(n===1?' unlock':' unlocks')])
  for(const [g,value] of rows){const li=el('li');li.append(imageNode(thumbnail(g)),el('span',g.title),el('small',value));top.append(li)}
  const unl=y.unlocks+(y.unlocks===1?' unlock':' unlocks')
  const summary=y.games.length?y.games.length+(y.games.length===1?' game':' games')+' last played · '+fmt(y.minutes)+' · '+unl:unl+' · none last played this year'
  card.append(el('h4',y.year),el('small',summary),bar,top)
  if(!y.games.length)bar.hidden=true
  card.onclick=()=>openYear(y.year)
  ladder.append(card)
 }
 s.append(ladder)
 if(year)s.append(action('Show all years in the replay',()=>openYear('')))
 if(players.length>1){
  const t=block(panel,'Players by year','Each player’s most played game among those last played that year, with its lifetime hours.')
  const years=[...new Set(players.flatMap(q=>yearStats(q).map(y=>y.year)))].sort().reverse()
  const table=el('table',null,'yearTable'),head=el('tr')
  head.append(el('th','Year'),...players.map(q=>el('th',$('#hideName').checked?'Player '+(players.indexOf(q)+1):q.name)))
  table.append(head)
  const per=players.map(q=>Object.fromEntries(yearStats(q).map(y=>[y.year,y])))
  for(const yr of years){
   const row=el('tr'),th=el('th');th.append(action(yr,()=>openYear(yr),'gameLink'));row.append(th)
   per.forEach(m=>{const g=m[yr]?.games[0];row.append(el('td',g?g.title+' · '+(g.minutes?fmt(g.minutes):'—'):'—'))})
   table.append(row)
  }
  const wrap=el('div',null,'tableScroll');wrap.append(table);t.append(wrap)
 }
}
// Play spans: from a game's first achievement unlock to its latest recorded session (or latest unlock, if later).
// The first unlock is the earliest date GOG makes public for a game; play may have started before it.
const dayStart=d=>Date.parse(d+'T00:00:00Z')/1000
function playSpans(p){
 return p.games.map(g=>{
  const times=(p.unlocks?.details[g.id]?.events||[]).map(e=>e.time).filter(Boolean)
  const last=/^\d{4}-\d{2}-\d{2}$/.test(g.last||'')?dayStart(g.last):0
  const end=Math.max(last,...times,0)
  if(!end)return null
  const start=times.length?Math.min(...times,end):end
  return {game:g,start,end,unlocks:times.length}
 }).filter(Boolean)
}
function spanLength(seconds){
 const days=Math.round(seconds/86400)
 if(days<1)return 'One day'
 if(days<60)return days+(days===1?' day':' days')
 if(days<730)return Math.round(days/30.44)+' months'
 return (days/365.25).toLocaleString('en-US',{maximumFractionDigits:1})+' years'
}
function spansView(p){
 const s=block(panel,'Play spans','Bars run from a game’s first achievement unlock to its latest recorded session (UTC). Play may have started before the first unlock. Games without dated achievements are a dot on their latest session. Hours are lifetime.')
 if(!p.unlocks)s.append(el('p','Reading unlock dates… Until they load, games appear as dots on their latest session.'))
 else if(!p.unlocks.complete)s.append(el('p','Partial history · Some bars can start later than the game did.'))
 let all=playSpans(p)
 const from=year?dayStart(year+'-01-01'):0,to=year?dayStart((+year+1)+'-01-01'):0
 if(year)all=all.filter(x=>x.end>=from&&x.start<to)
 if(!all.length){s.append(el('p',year?'No dated games in '+year+'. Choose another period.':'No session or unlock dates are available for this profile.'));return}
 const companion=all.filter(x=>x.unlocks).reduce((a,b)=>!a||b.end-b.start>a.end-a.start?b:a,null)
 const points=all.flatMap(x=>[[year?Math.max(x.start,from):x.start,1],[year?Math.min(x.end+86400,to):x.end+86400,-1]]).sort((a,b)=>a[0]-b[0]||a[1]-b[1])
 let open=0,busiest=0,when=0
 for(const [t,d] of points){open+=d;if(open>busiest){busiest=open;when=t}}
 metrics(s,[[all.length,year?'Games active in '+year:'Games with dates'],
  [companion?spanLength(companion.end-companion.start):'—',companion?'Longest span · '+companion.game.title:'No dated unlocks yet'],
  [busiest,'Most at once · '+new Date(when*1000).toLocaleString('en-GB',{timeZone:'UTC',month:'short',year:'numeric'})]])
 const shown=[...all].sort((a,b)=>(b.game.minutes||0)-(a.game.minutes||0)).slice(0,spanLimit).sort((a,b)=>a.start-b.start||a.end-b.end)
 const lo=year?from:dayStart(new Date(Math.min(...shown.map(x=>x.start))*1000).toISOString().slice(0,4)+'-01-01')
 const hi=year?to:dayStart((+new Date(Math.max(...shown.map(x=>x.end))*1000).toISOString().slice(0,4)+1)+'-01-01')
 const at=t=>Math.min(100,Math.max(0,(t-lo)/(hi-lo)*100))
 const ticks=[]
 if(year)for(let m=0;m<12;m++)ticks.push([dayStart(year+'-'+String(m+1).padStart(2,'0')+'-01'),labels[m]])
 else{
  const first=+new Date(lo*1000).toISOString().slice(0,4),last=+new Date(hi*1000).toISOString().slice(0,4),step=last-first>14?5:last-first>7?2:1
  for(let y=first;y<last;y++)ticks.push([dayStart(y+'-01-01'),(y-first)%step?'':String(y)])
 }
 const chart=el('div',null,'spanChart')
 chart.style.setProperty('--grid',ticks.slice(1).map(([t])=>'linear-gradient(90deg,transparent calc('+at(t)+'% - .5px),#ffffff17 calc('+at(t)+'% - .5px),#ffffff17 calc('+at(t)+'% + .5px),transparent calc('+at(t)+'% + .5px))').join(',')||'none')
 const axis=el('div',null,'spanAxis'),scale=el('div',null,'spanScale')
 for(const [t,label] of ticks)if(label){const tick=el('span',label);tick.style.left=at(t)+'%';scale.append(tick)}
 axis.append(el('span','Game · lifetime hours'),scale);chart.append(axis)
 const peak=Math.max(1,...shown.map(x=>x.game.minutes||0))
 for(const x of shown){
  const g=x.game,row=el('button',null,'spanRow'),label=el('span',null,'spanLabel'),track=el('span',null,'spanTrack'),bar=el('span',null,'spanBar')
  label.append(el('strong',g.title),el('small',(g.minutes?fmt(g.minutes):'No recorded time')+(x.unlocks?' · '+spanLength(x.end-x.start):' · latest session only')))
  const a=at(x.start),b=at(x.end+86400)
  bar.style.left=a+'%';bar.style.width=Math.max(0,b-a)+'%'
  bar.style.opacity=.45+.55*Math.sqrt((g.minutes||0)/peak)
  if(!x.unlocks)bar.classList.add('dot')
  if(year&&x.start<from)bar.classList.add('before')
  if(year&&x.end>=to)bar.classList.add('after')
  track.append(bar);row.append(label,track)
  row.setAttribute('aria-label',g.title+': '+(x.unlocks?'first unlock '+day(x.start)+', ':'')+'latest '+day(x.end)+', '+(g.minutes?fmt(g.minutes):'no recorded time')+'. Open game details.')
  row.title=(x.unlocks?'First unlock '+day(x.start)+' · ':'')+'Latest '+day(x.end)+' · '+(g.minutes?fmt(g.minutes):'No recorded time')
  row.onclick=()=>gameDetails(g)
  chart.append(row)
 }
 s.append(chart)
 if(all.length>shown.length)s.append(el('p','Showing the '+shown.length+' most played of '+all.length+' games, ordered by first date.'),action('Show more',()=>{spanLimit+=30;renderChapter()}))
}
function trophies(ev){
 const sorted=ev.filter(e=>e.rarity!=null).sort((a,b)=>a.rarity-b.rarity)
 const s=block(panel,'Trophy room','Percentages show how many players earned each achievement according to GOG. Lower percentages mean rarer trophies.')
 if(sorted.length){
  const featured=el('div',null,'prizes')
  for(const [title,e] of [['Rarest',sorted[0]],['First',ev[0]],['Latest',ev.at(-1)]]){
   const card=action('',()=>gameDetails(e.game),'prize')
   card.append(el('small',title),imageNode(e.icon),el('strong',e.title),el('span',e.game.title),el('b',e.rarity==null?'—':e.rarity+'%'));featured.append(card)
  }
  s.append(featured)
  const tiers={}
  sorted.forEach(e=>{const k=e.level||'Other';tiers[k]=(tiers[k]||0)+1})
  bars(s,Object.entries(tiers))
 }
 const list=el('div',null,'log'),search=el('input'),tools=el('div',null,'tools')
 search.placeholder='Search games or trophies';search.setAttribute('aria-label',search.placeholder)
 const order=selectControl('Trophy order',['Rarest first','Newest first','Oldest first'],draw)
 function draw(){
  const values=ev.filter(e=>(e.title+' '+e.game.title).toLowerCase().includes(search.value.toLowerCase()))
  if(order.value==='Rarest first')values.sort((a,b)=>(a.rarity??101)-(b.rarity??101))
  if(order.value==='Newest first')values.reverse()
  list.replaceChildren(...values.map(eventRow))
  if(!values.length)list.append(el('p','No matching trophies.'))
 }
 search.oninput=draw;tools.append(search,order);s.append(tools,list);draw()
}
const catalog=new Map(),reading=new Map()
async function enrich(games){
 const ids=[...new Set(games.filter(g=>g.id).map(g=>String(g.id)))].filter(id=>!catalog.has(id))
 for(let i=0;i<ids.length;i+=12){
  const batch=ids.slice(i,i+12),fresh=batch.filter(id=>!reading.has(id))
  if(fresh.length){
   const job=fetch('/catalog?ids='+fresh.join(',')).then(r=>r.ok?r.json():{}).then(data=>{
    for(const [id,value] of Object.entries(data))if(value&&Object.keys(value).length)catalog.set(id,value)
   }).catch(()=>{}).finally(()=>fresh.forEach(id=>reading.delete(id)))
   fresh.forEach(id=>reading.set(id,job))
  }
  await Promise.all(batch.map(id=>reading.get(id)))
 }
}
const meta=g=>catalog.get(String(g.id))||{}
function radar(parent,series,keys){
 const canvas=el('canvas');canvas.width=760;canvas.height=640;canvas.className='plot'
 const c=canvas.getContext('2d');c.translate(380,320);c.textAlign='center'
 const xy=(i,r)=>[Math.sin(i*2*Math.PI/keys.length)*r,-Math.cos(i*2*Math.PI/keys.length)*r]
 function polygon(values,color,fill){
  c.beginPath();values.forEach((v,i)=>c.lineTo(...xy(i,v*214)));c.closePath()
  if(fill){c.fillStyle=color+'44';c.fill()}
  c.strokeStyle=color;c.lineWidth=fill?4:2;c.stroke()
 }
 for(let i=1;i<=4;i++)polygon(keys.map(()=>i/4),'#53416b')
 keys.forEach((k,i)=>{
  c.beginPath();c.moveTo(0,0);c.lineTo(...xy(i,214));c.stroke()
  c.fillStyle='#ede6ff';c.font='bold 23px Space';c.fillText(k,...xy(i,264),205)
 })
 const max=Math.max(.01,...series.flatMap(s=>s.values))
 for(const s of series)polygon(s.values.map(v=>v/max),s.color,true)
 canvas.role='img';canvas.setAttribute('aria-label',series.map(s=>s.name+' '+keys.map((k,i)=>k+' '+pct(s.values[i],1)).join(', ')).join('. '))
 parent.append(canvas)
}
async function dnaView(){
 const games=ranked.slice(0,50),total=minutes
 const s=block(panel,'Gaming DNA','Reading primary genres from the GOG catalog…')
 if(!games.length){s.lastChild.textContent='No tracked playtime for this period.';return}
 const top=games.slice(0,3).reduce((a,g)=>a+g.minutes,0)
 metrics(s,[[pct(top,total),'Top three share'],[fmt(games[0].minutes),'Most played'],[ranked.filter(g=>g.minutes>=600).length,'Games over 10h'],[pct(ranked.filter(g=>g.progress>0).length,ranked.length),'With unlocks']])
 await enrich(games)
 if(!s.isConnected)return
 const groups={},eras={}
 let covered=0
 for(const g of games){
  const {genre,release}=meta(g)
  if(genre){groups[genre]=(groups[genre]||0)+g.minutes;covered+=g.minutes}
  if(release){const era=release.slice(0,3)+'0s';eras[era]=(eras[era]||0)+g.minutes}
 }
 const sorted=Object.entries(groups).sort((a,b)=>b[1]-a[1])
 s.querySelector('p').textContent='Primary GOG genres cover '+pct(covered,total)+' of tracked time. Catalog lookup covers up to 50 top titles.'
 const flex=el('div',null,'split'),left=el('div'),right=el('div')
 s.append(flex);flex.append(left,right)
 if(sorted.length>=3){
  const axes=sorted.slice(0,7)
  radar(left,[{values:axes.map(x=>x[1]/covered),color:'#cf91ff',name:profile}],axes.map(x=>x[0]))
 }else left.append(el('p','A radar needs three or more known genres.'))
 bars(right,sorted,fmt)
 if(sorted.length){
  const role=top/total>=.7?'The loyalist':sorted.length>=6?'The explorer':'The specialist'
  right.prepend(el('h3',role),el('p','A playful estimate based on genre variety and top-three share. Your leading genre is '+sorted[0][0]+'.'))
 }
 const age=block(panel,'Release decades','Recorded hours by original release decade, where GOG supplies a date.')
 bars(age,Object.entries(eras).sort(),fmt)
 age.append(action('Explore the library universe →',()=>{chapter='Universe';renderChapter();$('#chapters').scrollIntoView()}))
}
const libraryPreferences=new WeakMap()
const dateFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
function releaseText(g){
 const value=meta(g).release
 return value&&Number.isFinite(Date.parse(value))?'Released '+dateFormat.format(new Date(value)):'Release date unavailable'
}
const eraOf=g=>meta(g).release?meta(g).release.slice(0,3)+'0s':'Undated'
const idleGame=g=>!g.minutes&&!g.last&&!g.progress
const genreOf=g=>meta(g).genre||'Unclassified'
const activityTests={
 'All activity':()=>true,'Played':g=>g.minutes>0,'No visible activity':idleGame,
 'Under 1 hour':g=>g.minutes>0&&g.minutes<60,'10+ hours':g=>g.minutes>=600,
 'In progress':g=>g.progress>0&&g.progress<100,'At 100%':g=>g.progress===100,
 'With unlocks':g=>g.progress>0,'Recently played':g=>!!g.last
}
const libraryOrders={
 'Most played':(a,b)=>(b.minutes||0)-(a.minutes||0),
 'Title A–Z':(a,b)=>a.title.localeCompare(b.title),
 'Last session':(a,b)=>(b.last||'').localeCompare(a.last||''),
 'Newest releases':(a,b)=>(meta(b).release||'').localeCompare(meta(a).release||''),
 'Oldest releases':(a,b)=>(meta(a).release||'9999').localeCompare(meta(b).release||'9999'),
 'Achievement progress':(a,b)=>(b.progress??-1)-(a.progress??-1)
}
function libraryMatches(games,pref){
 const q=pref.search.trim().toLowerCase()
 return games.filter(g=>activityTests[pref.activity](g)
  &&(!pref.genre||genreOf(g)===pref.genre)
  &&(!pref.era||eraOf(g)===pref.era)
  &&(!q||[g.title,meta(g).studio,meta(g).release,...(meta(g).tags||[])].join(' ').toLowerCase().includes(q))
 ).sort(libraryOrders[pref.order])
}
function planetPosition(i,n){
 if(!i)return [50,50,25]
 const ring=i<=6?1:2
 const start=[0,1,7][ring],count=Math.min(ring*6,n-start)
 const angle=2*Math.PI*(i-start)/count-Math.PI/2+(ring===2 ? .26 : 0)
 const radius=[0,23,41][ring]
 return [50+radius*Math.cos(angle),50+radius*Math.sin(angle),[25,15,12][ring]]
}
const galaxyColors=['#cca4ff','#68e7d3','#ffb478','#89baff','#fa8ac7','#ffe286']
function thumbnail(g){
 return g.art||meta(g).cover||(g.id?'/art?id='+g.id:'')
}
function libraryView(p,universe){
 const games=scope(p).games
 const defaults={search:'',activity:'All activity',genre:'',era:'',order:'Most played',page:0,focus:null,year}
 const previous=libraryPreferences.get(p)
 const pref=previous?.year===year?previous:{...defaults}
 libraryPreferences.set(p,pref)
 const s=block(panel,universe?'Library universe':'Library explorer',year?'Latest session in '+year+' · Time and achievement progress are lifetime values.':'All visible games · Missing time can include offline or untracked play.')
 s.classList.add('explorer')
 const exportMap=action('Export Universe ↓',()=>{},'primary')
 if(universe)s.prepend(exportMap)
 else{
  const saveCSV=action('Full library CSV ↓',async()=>{
   const full=allTimeStats().games
   saveCSV.disabled=true
   for(let i=0;i<full.length;i+=12){
    saveCSV.textContent='Reading '+Math.min(i+12,full.length)+' / '+full.length
    await enrich(full.slice(i,i+12))
    if(!saveCSV.isConnected)return
   }
   const a=el('a'),url=URL.createObjectURL(libraryCSV(full))
   a.href=url;a.download='GOG-library-all-time.csv';a.hidden=true
   s.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
   saveCSV.disabled=false;saveCSV.textContent='Full library CSV ↓'
  },'primary')
  saveCSV.title='All visible titles across all years, regardless of filters'
  s.prepend(saveCSV)
 }
 const tools=el('div',null,'tools libraryTools'),body=el('div'),status=el('small'),readout=el('div',null,'resultCount')
 const search=el('input');search.type='search';search.placeholder='Title, studio, tag or year';search.value=pref.search
 search.setAttribute('aria-label','Search games')
 const activity=selectControl('Activity filter',Object.keys(activityTests),value=>{
  pref.activity=value
  if(value==='Recently played')order.value=pref.order='Last session'
  resetPage()
 })
 const order=selectControl('Sort games',Object.keys(libraryOrders),value=>{pref.order=value;resetPage()})
 const genre=selectControl('Genre',[],value=>{pref.genre=value;resetPage()})
 const era=selectControl('Release decade',[],value=>{pref.era=value;resetPage()})
 activity.value=pref.activity;order.value=pref.order
 const clear=action('Reset',()=>{
  Object.assign(pref,defaults)
  search.value='';activity.value=pref.activity;order.value=pref.order;genre.value=era.value=''
  resetPage()
 })
 const pick=action('Shuffle backlog ↻',()=>{
  const options=libraryMatches(games,pref).filter(idleGame)
  if(options.length)gameDetails(options[Math.floor(Math.random()*options.length)])
 })
 search.oninput=()=>{pref.search=search.value;resetPage()}
 tools.append(search,activity,genre,era,order,clear,pick)
 const note=el('div',null,'catalogState'),count=el('strong'),nav=el('div',null,'pageNav')
 readout.append(count,nav);note.append(status)
 s.append(tools,note,readout,body)
 if(universe)s.append(el('small','Closest orbits follow the current sort. Rings show achievement progress. Select a game to inspect it.'))
 const size=universe?19:12
 let lastPageKey,navKey
 let ready=false,seen=0
 function resetPage(){pref.page=0;pref.focus=null;draw()}
 function facets(control,label,values,key){
  if(!values.includes(pref[key])&&pref[key])values.push(pref[key])
  const options=[label,...values]
  if(options.join('|')===[...control.options].map(o=>o.text).join('|'))return
  control.replaceChildren(...options.map((v,i)=>new Option(v,i?v:'')))
  control.value=pref[key]
 }
 function draw(){
  const matches=libraryMatches(games,pref),pages=Math.ceil(matches.length/size)
  pref.page=Math.min(pref.page,Math.max(0,pages-1))
  const start=pref.page*size,items=matches.slice(start,start+size)
  if(universe){
   exportMap.disabled=!items.length
   exportMap.onclick=()=>openUniverse({items,start,pages,total:matches.length,focus:pref.focus,order:pref.order})
  }
  pick.disabled=!matches.some(idleGame)
  count.textContent=matches.length+' of '+games.length+' games · '+fmt(matches.reduce((sum,g)=>sum+(g.minutes||0),0))
  const pagination=pref.page+'/'+pages
  if(navKey!==pagination){
   navKey=pagination;nav.replaceChildren()
   if(pages>1){
   const back=action('←',()=>{pref.page--;pref.focus=null;draw()}),next=action('→',()=>{pref.page++;pref.focus=null;draw()})
   back.setAttribute('aria-label','Previous games');next.setAttribute('aria-label','Next games')
   back.disabled=!start;next.disabled=pref.page+1>=pages
   nav.append(back,el('span',(pref.page+1)+' / '+pages),next)
   }
  }
  const pageKey=JSON.stringify([start,items.map(g=>[gameKey(g),meta(g).release,meta(g).genre,meta(g).studio,meta(g).cover])])
  if(items.length&&pageKey===lastPageKey)return
  lastPageKey=pageKey
  if(!items.length){body.replaceChildren(el('p',ready?'No matching titles. Reset the filters or change the period.':'Looking for matching titles…'));return}
  if(universe)return renderOrbit(body,items,pref,start)
  const list=el('div',null,'libraryRows')
  for(const g of items){
   const row=action('',()=>gameDetails(g),'event'),title=el('span')
   title.append(el('strong',g.title),el('small',[releaseText(g),genreOf(g),meta(g).studio].filter(Boolean).join(' · ')))
   const stats=el('span',null,'rowStats')
   stats.append(el('strong',g.minutes?fmt(g.minutes):'—'),el('small',[g.progress!=null?g.progress+'% unlocked':'',g.last?'Last played '+g.last:''].filter(Boolean).join(' · ')))
   row.append(imageNode(thumbnail(g)),title,stats);list.append(row)
  }
  body.replaceChildren(list)
 }
 async function populate(){
  const missing=[...games].sort(libraryOrders[pref.order]).filter(g=>g.id&&!catalog.has(String(g.id)))
  seen=games.length-missing.length
  function update(){
   ready=seen===games.length
   facets(genre,'All genres',[...new Set(games.map(genreOf))].sort(),'genre')
   facets(era,'All decades',[...new Set(games.map(eraOf))].sort().reverse(),'era')
   const known=games.filter(g=>meta(g).release).length
   status.textContent=ready?known+' release dates available from GOG': 'Reading GOG catalog · '+seen+' / '+games.length+' · '+known+' release dates'
   if(!ready||known<games.length)status.title='Unknown dates are listed under Undated.'
   if(ready&&games.some(g=>g.id&&!catalog.has(String(g.id)))){
    note.append(action('Retry missing details',()=>{note.replaceChildren(status);populate()}))
   }
   draw()
  }
  update()
  for(let i=0;i<missing.length&&s.isConnected;i+=12){
   const batch=missing.slice(i,i+12)
   await enrich(batch)
   if(!s.isConnected)return
   seen+=batch.length;update()
  }
 }
 populate()
}
function renderOrbit(body,items,pref,start){
 const box=el('div',null,'universeGrid'),sky=el('div',null,'orbitMap'),card=el('div',null,'inspector')
 const focus=items.find(g=>gameKey(g)===pref.focus)||items[0]
 for(const d of [46,82,96]){
  const ring=el('i');ring.style.width=d+'%';sky.append(ring)
 }
 function inspect(g,index){
  pref.focus=gameKey(g)
  card.setAttribute('aria-live','polite')
  for(const node of sky.querySelectorAll('button'))node.setAttribute('aria-pressed',String(node.dataset.key===pref.focus))
  const art=imageNode(thumbnail(g),g.title),title=el('h3',g.title)
  card.replaceChildren(el('small','NO. '+String(start+index+1).padStart(2,'0')+'   /   '+genreOf(g)),art,title,el('p',releaseText(g)),el('small',meta(g).studio||''))
  for(const [name,value] of [['Playtime',g.minutes?fmt(g.minutes):'—'],['Achievements',g.progress!=null?g.progress+'%':'—'],['Last session',g.last||'—']]){
   const line=el('div',name,'compareLine');line.append(el('span',value));card.append(line)
  }
  card.append(action('Game details →',()=>gameDetails(g),'primary'))
 }
 items.forEach((g,i)=>{
  const node=action('',()=>inspect(g,i),'planet'),[x,y,d]=planetPosition(i,items.length)
  node.dataset.key=gameKey(g)
  node.ondblclick=()=>gameDetails(g)
  node.onkeydown=e=>{
   if(e.key==='Enter'&&node.getAttribute('aria-pressed')==='true'){e.preventDefault();gameDetails(g)}
  }
  node.style.left=x+'%';node.style.top=y+'%';node.style.width=d+'%'
  node.style.setProperty('--tone',galaxyColors[i%galaxyColors.length]);node.style.setProperty('--arc',(g.progress||0)+'%')
  node.title=g.title+' · '+releaseText(g)+' · '+(g.minutes?fmt(g.minutes):'No recorded playtime')
  node.setAttribute('aria-label',node.title)
  node.append(el('span',String(start+i+1)),imageNode(thumbnail(g)))
  sky.append(node)
 })
 inspect(focus,items.indexOf(focus));box.append(sky,card);body.replaceChildren(box)
}
let gameVersion=0
$('#gameInfo button').onclick=()=>$('#gameInfo').close()
async function gameDetails(g,source){
 const version=++gameVersion,p=current(),info=p.unlocks?.details[g.id],ev=eventsOf(p,'').filter(e=>e.game===g)
 const box=$('#gameInfo article'),art=imageNode(source||g.art||(g.id?'/art?id='+g.id:''),g.title)
 art.className='gameArt'
 const about=el('p','Reading catalog…')
 box.replaceChildren(el('small','GAME DETAILS · ALL TIME'),el('h2',g.title),art,about)
 if(source||g.art)box.append(sourceLink(source||g.art,'Original image ↗'))
 metrics(box,[[g.minutes?fmt(g.minutes):'—','Playtime'],[g.last||'—','Last session'],[info?info.count+' / '+info.available:g.progress!=null?g.progress+'%':'—','Achievements'],[info?info.available-info.count:'—','Remaining']])
 if(ev.length){
  const rare=ev.filter(e=>e.rarity!=null).sort((a,b)=>a.rarity-b.rarity)[0]
  box.append(el('h3','Unlock progression'),el('p',day(ev[0].time)+' → '+day(ev.at(-1).time)))
  const graph=el('div',null,'progression'),dates=aggregate(ev).days
  let n=0
  for(const [key,items] of dates){
   n+=items.length
   const col=el('span');col.style.height=pct(n,info.available);col.title=key+' · '+n+' of '+info.available;graph.append(col)
  }
  box.append(graph,el('small','Cumulative completion on each unlock day'))
  if(rare)box.append(el('h4','Rarest · '+rare.title+' · '+rare.rarity+'%'))
  for(const e of ev){
   const row=el('div',null,'event')
   row.append(imageNode(e.icon),el('span',e.title+' · '+dateLabel(e.time)),el('small',e.rarity==null?'—':e.rarity+'%'));box.append(row)
  }
 }else box.append(el('p',p.unlocks?'No dated unlocks available.':'Unlocks are loading. Reopen this game shortly.'))
 if(!$('#gameInfo').open)$('#gameInfo').showModal()
 $('#gameInfo').scrollTop=0
 await enrich([g])
 if(version!==gameVersion)return
 const m=meta(g)
 about.textContent=[releaseText(g),m.studio,m.tags?.join(' / '),m.modes?.join(', ')].filter(Boolean).join(' · ')||'Catalog details unavailable.'
}
function historyKey(p){return 'replay-history-v1-'+p.uid}
function readHistory(p){
 try{return JSON.parse(localStorage.getItem(historyKey(p)))||{enabled:false,rows:[]}}catch{return {enabled:false,rows:[]}}
}
function storeHistory(p,h){
 try{localStorage.setItem(historyKey(p),JSON.stringify(h));return true}catch{return false}
}
function captureIfEnabled(){
 if(sample)return
 const p=current(),h=readHistory(p)
 if(!h.enabled)return
 const stamp=new Date().toISOString(),values=Object.fromEntries(p.games.map(g=>[g.id,g.minutes||0]))
 const row={stamp,values,total:p.games.length,ach:p.achievements,time:Object.values(values).reduce((a,b)=>a+b,0)}
 if(h.rows.at(-1)?.stamp.slice(0,10)===stamp.slice(0,10))h.rows.pop()
 h.rows.push(row);h.rows=h.rows.slice(-366)
 return storeHistory(p,h)
}
function historyView(p){
 const s=block(panel,'Local history','Optional daily snapshots of recorded minutes, visible game IDs and achievement totals. Saved only in this browser for this address, when you view the profile. Up to 366 days with visits. No background tracking.')
 if(sample){s.append(el('p','Use a public profile to start a personal history.'));return}
 const h=readHistory(p)
 const toggle=action(h.enabled?'Pause tracking':'Start tracking',()=>{
  h.enabled=!h.enabled
  if(!storeHistory(p,h)||captureIfEnabled()===false){s.append(el('p','Browser storage is unavailable or full.'));return}
  renderChapter()
 },'primary')
 s.append(toggle)
 if(h.rows.length){
  const clear=action('Delete local history',()=>{
   if(confirm('Remove saved snapshots for '+p.name+' from this browser?')){localStorage.removeItem(historyKey(p));renderChapter()}
  });s.append(clear)
  if(h.rows.length===1)s.append(el('p','Baseline saved. Return on another UTC day to compare changes.'))
  if(h.rows.length>1){
   const first=h.rows[0],last=h.rows.at(-1)
   const shared=Object.keys(last.values).filter(id=>id in first.values)
   const added=shared.reduce((n,id)=>n+Math.max(0,last.values[id]-first.values[id]),0)
   metrics(s,[[fmt(added),'Increases on shared titles'],[last.total-first.total,'Visible library change'],[first.ach!=null&&last.ach!=null?last.ach-first.ach:'—','Achievement change']])
   s.append(el('p','Changes between first and latest snapshots. New titles and decreases are excluded from time increases.'))
  }
  for(const row of [...h.rows].reverse())s.append(el('p',row.stamp.slice(0,10)+' · '+fmt(row.time)+' · '+row.total+' titles · '+(row.ach??'—')+' achievements'))
 }
}
function compareExtras(group){
 let extra=$('#extraCompare')
 if(!extra){extra=el('details');extra.id='extraCompare';$('#comparison').append(extra)}
 extra.open=false
 extra.replaceChildren(el('summary','Compatibility, awards & genre comparison'))
 const contents=el('div');extra.append(contents)
 extra.ontoggle=async()=>{
  if(!extra.open||contents.childElementCount||!contents.isConnected)return
  const me=group[active]
  const ids=new Set(me.played.map(g=>String(g.id)))
  contents.append(el('p','Compatibility is shared tracked games divided by the combined set. Similar titles with different game IDs count separately.'))
  const shared=new Set()
  for(const d of group)if(d!==me){
   const overlap=d.played.filter(g=>ids.has(String(g.id)))
   overlap.forEach(g=>shared.add(g))
   contents.append(el('h4',me.name+' × '+d.name+' · '+pct(overlap.length,ids.size+d.played.length-overlap.length)+' match'))
   const pairs=el('div',null,'pairs')
   for(const g of overlap){
    const own=me.played.find(a=>String(a.id)===String(g.id))
    pairs.append(el('div',g.title+' · '+fmt(own.minutes)+' vs '+fmt(g.minutes)))
   }
   contents.append(pairs)
  }
  const winner=key=>{
   const high=Math.max(...group.map(key))
   return high?group.filter(x=>key(x)===high).map(x=>x.name).join(', '):'—'
  }
  metrics(contents,[[winner(d=>d.minutes),'Most tracked time'],[winner(d=>d.played.length),'Most tracked games'],[winner(d=>d.played.filter(g=>g.progress===100).length),'Most 100% games']])
  const status=el('p','Reading catalog data…');contents.append(status)
  const selections=group.map(d=>d.played.slice(0,20))
  await enrich([...selections.flat(),...[...shared].slice(0,30)])
  if(!contents.isConnected)return
  status.textContent='Primary genre shares of each player’s top 20 games with catalog matches.'
  const keys=new Set(),colors=['#e3a2ff','#87efdf','#ffab86','#ffe680','#89b8ff']
  const series=selections.map((games,i)=>{
   const values={};let sum=0
   for(const g of games){const k=meta(g).genre;if(k){keys.add(k);values[k]=(values[k]||0)+g.minutes;sum+=g.minutes}}
   return {name:group[i].name,color:colors[i],values,sum}
  })
  const axes=[...keys].slice(0,8)
  if(axes.length>=3){
   for(const x of series){
    x.values=axes.map(k=>(x.values[k]||0)/(x.sum||1))
    const legend=el('span',x.name+'   ');legend.style.color=x.color;contents.append(legend)
   }
   radar(contents,series,axes)
  }else status.textContent='Too few genres to draw a comparison radar.'
  const multi=[...new Set([...shared].filter(g=>meta(g).modes?.some(m=>/multi|co-op/i.test(m))).map(g=>g.title))]
  contents.append(el('h4','Shared multiplayer picks'),el('p',multi.join(' · ')||'No shared multiplayer tags found among the checked games.'))
 }
}
const themes=[
 ['#100b20','#d6adff','#39205e'],['#061f1c','#81f7c2','#115240'],['#090b2b','#06f7ff','#a12787'],['#1b112e','#ffc16f','#6b3296'],['#29132d','#ffbd8a','#9b3852'],['#131313','#efefef','#404040']
]
function customPoster(original,tiles){
 const style=$('#theme').selectedIndex,layout=$('#shape').selectedIndex
 if(!style&&!layout&&!$('#design').selectedIndex&&tiles.length===9)return original
 const [bg,accent,shade]=themes[style]
 const [w,h]=[[2016,1920],[2048,2048],[1440,2560],[1800,2250],[2560,1440],[1800,2900],[1800,2250]][layout]
 if($('#design').selectedIndex)return specialPoster(w,h,tiles,style,layout)
 const out=el('canvas');out.width=w;out.height=h
 const c=out.getContext('2d'),wash=c.createLinearGradient(0,0,w,h)
 wash.addColorStop(0,shade);wash.addColorStop(.53,bg);wash.addColorStop(1,bg)
 c.fillStyle=wash;c.fillRect(0,0,w,h)
 function write(t,x,y,size,color,max=w-120){
  c.fillStyle=color;c.font='700 '+size+'px Space';c.fillText(t,x,y,max)
 }
 const wide=layout===4,story=layout===2,book=layout===5,portrait=layout===3
 const margin=48,gap=18
 write($('#mode').textContent,margin,72,36,accent)
 write(posterTitle(),margin,164,78,'#fff')
 const draw=(tile,x,y,width,height)=>{
  c.save();c.beginPath();c.roundRect(x,y,width,height,20);c.clip()
  if(style===5)c.filter='grayscale(1)'
  c.drawImage(tile,x,y,width,height)
  c.restore()
 }
 const count=tiles.length-3
 const cols=columnsFor(count,layout)
 const tw=(w-2*margin-gap*2)/3
 const statsH=wide?270:story?310:portrait?350:book?430:420
 const y0=208
 const d=scope(current()),ach=achievementStat(d)
 const stats=[[ranked.length,'Tracked games'],[minutes?fmt(minutes):'—','Lifetime playtime'],[ach[0],ach[1]]]
 c.textAlign='center'
 stats.forEach(([v,k],i)=>{
  const x=margin+(tw+gap)*i
  c.fillStyle=shade;c.beginPath();c.roundRect(x,y0,tw,statsH,20);c.fill()
  write(v,x+tw/2,y0+statsH*.55,statsH*.4,'white',tw-54)
  write(k,x+tw/2,y0+statsH*.8,Math.min(44,tw*.071),accent,tw-32)
 })
 c.textAlign='left'
 const start=y0+statsH+gap
 const available=h-start-(book?1020:145)
 const rows=Math.max(1,Math.ceil(count/cols))
 const cellW=(w-2*margin-(cols-1)*gap)/cols,cellH=(available-(rows-1)*gap)/rows
 tiles.slice(3).forEach((t,i)=>{
  const inRow=Math.min(cols,count-Math.floor(i/cols)*cols)
  const x=margin+(cols-inRow)*(cellW+gap)/2+i%cols*(cellW+gap),y=start+Math.floor(i/cols)*(cellH+gap)
  if(count===1){
   const g=[...ranked,...d.games.filter(g=>!g.minutes)][0]
   const headingH=Math.min(cellH*.24,220)
   const k=Math.min(cellW/640,(cellH-headingH)/360)
   const ax=x+(cellW-640*k)/2,ay=y+(cellH-headingH-360*k)/2
   c.save();c.beginPath();c.roundRect(ax,ay,640*k,360*k,28);c.clip()
   if(style===5)c.filter='grayscale(1)'
   c.drawImage(t,0,0,640,360,ax,ay,640*k,360*k);c.restore()
   c.textAlign='center'
   write(g.title,w/2,ay+360*k+headingH*.48,headingH*.42,'white',cellW-30)
   write([g.minutes?fmt(g.minutes)+' lifetime':'In library',g.minutes?pct(g.minutes,minutes)+' of playtime':'',g.progress!=null?g.progress+'% achievements':''].filter(Boolean).join('   /   '),w/2,ay+360*k+headingH*.88,headingH*.25,accent,cellW-30)
   c.textAlign='left'
  }else if(cellW/cellH>1.42){
   c.save();c.beginPath();c.roundRect(x,y,cellW,cellH,18);c.clip()
   c.fillStyle='#1b162e';c.fillRect(x,y,cellW,cellH)
   const artW=cellW*.56
   if(style===5)c.filter='grayscale(1)'
   const imageH=artW*360/640
   c.drawImage(t,0,0,640,360,x,y+(cellH-imageH)/2,artW,imageH)
   c.filter='none'
   const game=[...ranked,...d.games.filter(g=>!g.minutes)][i]
   const tx=x+artW+20,max=cellW-artW-38
   write(game.minutes?'#'+String(i+1).padStart(2,'0'):'LIBRARY',tx,y+cellH*.18,30,accent,max)
   write(game.title,tx,y+cellH*.38,36,'white',max)
   write(game.minutes?fmt(game.minutes):'—',tx,y+cellH*.64,54,'white',max)
   write(game.progress==null?'—':game.progress+'% achievements',tx,y+cellH*.84,25,accent,max)
   c.restore()
  }else{
   const scale=Math.min(cellW/640,cellH/580)
   draw(t,x+(cellW-scale*640)/2,y+(cellH-scale*580)/2,640*scale,580*scale)
  }
 })
 if(book){
  const ev=eventsOf(current()),a=aggregate(ev)
  write('Achievement yearbook',margin,h-873,64,accent)
  write(ev.length+' dated unlocks   ·   '+a.days.size+' active dates   ·   '+a.best+' day streak',margin,h-778,44,'white')
  const picks=[...new Set([ev[0],ev.filter(e=>e.rarity!=null).sort((a,b)=>a.rarity-b.rarity)[0],ev.at(-1)])].filter(Boolean)
  picks.forEach((e,i)=>{
   write((e===ev[0]?'FIRST':e===ev.at(-1)?'LATEST':'RAREST')+'    /    '+day(e.time)+'    /    '+e.game.title,margin,h-640+i*164,32,accent)
   write(e.title,margin,h-578+i*164,50,'white')
  })
 }
 write($('#notice').textContent||'Recorded public stats',margin,h-77,27,accent)
 write('Game artwork via GOG.com   ·   GOG Replay',margin,h-34,24,'#fff')
 return out
}
// The Years layout: every year of the player's replay on one still poster, from the same data as Timeline › Years
// (games by latest recorded session with lifetime hours, unlocks by UTC date). The selected period is outlined.
const yearsPosterLimit=24
async function yearsPoster(token){
 const p=current(),style=$('#theme').selectedIndex,[bg,accent,shade]=themes[style]
 const all=yearStats(p),stats=all.slice(-yearsPosterLimit)
 if(!all.length)throw Error('No session or unlock dates to place on a Years poster.')
 const rowsOf=y=>y.games.length?y.games.slice(0,3).map(g=>[g,g.minutes?fmt(g.minutes):'—']):[...(y.unlocked||[])].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([g,n])=>[g,n+(n===1?' unlock':' unlocks')])
 const wanted=[...new Set(stats.flatMap(y=>rowsOf(y).map(([g])=>g)))]
 const art=new Map()
 for(let i=0;i<wanted.length;i+=4){
  const images=await Promise.all(wanted.slice(i,i+4).map(g=>cachedArt(g).catch(()=>null)))
  if(token!==generation)return null
  wanted.slice(i,i+4).forEach((g,j)=>art.set(g,images[j]))
 }
 const W=1800,M=72,R=250,G=24,top=600
 const H=top+stats.length*(R+G)+190
 const out=el('canvas');out.width=W;out.height=H
 const c=out.getContext('2d'),wash=c.createLinearGradient(0,0,W*.6,H)
 wash.addColorStop(0,shade);wash.addColorStop(.35,bg);wash.addColorStop(1,bg)
 c.fillStyle=wash;c.fillRect(0,0,W,H)
 const write=(t,x,y,size,color,max=W-2*M,weight=700)=>{c.fillStyle=color;c.font=weight+' '+size+'px Space';c.fillText(String(t),x,y,max)}
 const most=key=>all.reduce((a,b)=>b[key]>a[key]?b:a)
 const hoursYear=most('minutes'),unlockYear=most('unlocks')
 write((sample?'SAMPLE · ':'')+'YEARS IN REPLAY',M,112,34,accent)
 write(posterTitle(),M,212,84,'#fff')
 write(all[0].year+'–'+all.at(-1).year+'   ·   '+all.length+(all.length===1?' year':' years')+' with activity'+(year?'   ·   '+year+' outlined':''),M,276,36,accent)
 const boxes=[[all.length,'Years with activity'],[hoursYear.year,'Most hours · '+fmt(hoursYear.minutes)],[unlockYear.unlocks?unlockYear.year:'—',unlockYear.unlocks?'Most unlocks · '+unlockYear.unlocks:'No dated unlocks']]
 const bw=(W-2*M-2*G)/3
 boxes.forEach(([v,k],i)=>{
  const x=M+i*(bw+G)
  c.fillStyle=shade;c.beginPath();c.roundRect(x,320,bw,220,22);c.fill()
  write(v,x+34,438,88,'#fff',bw-68);write(k,x+34,500,32,accent,bw-68)
 })
 const max=Math.max(1,...stats.map(y=>y.minutes))
 ;[...stats].reverse().forEach((y,i)=>{
  const ry=top+i*(R+G)
  c.fillStyle='#ffffff0d';c.beginPath();c.roundRect(M,ry,W-2*M,R,24);c.fill()
  if(year===y.year){c.strokeStyle=accent;c.lineWidth=5;c.stroke()}
  write(y.year,M+40,ry+R/2+36,104,accent,300)
  const unl=y.unlocks+(y.unlocks===1?' unlock':' unlocks')
  write(y.games.length?y.games.length+(y.games.length===1?' game':' games')+' last played':'None last played',420,ry+86,38,'#fff',540)
  write(y.games.length?fmt(y.minutes)+' lifetime   ·   '+unl:unl,420,ry+138,32,accent,540)
  if(y.games.length){
   c.fillStyle='#ffffff1a';c.beginPath();c.roundRect(420,ry+170,520,14,7);c.fill()
   const fill=c.createLinearGradient(420,0,940,0);fill.addColorStop(0,accent);fill.addColorStop(1,'#ffce87')
   c.fillStyle=fill;c.beginPath();c.roundRect(420,ry+170,Math.max(14,520*y.minutes/max),14,7);c.fill()
  }
  rowsOf(y).forEach(([g,value],j)=>{
   const x=1010+j*240,size=150,img=art.get(g)
   c.save();c.beginPath();c.roundRect(x,ry+24,size,size,18);c.clip()
   c.fillStyle=shade;c.fillRect(x,ry+24,size,size)
   if(img){
    const s=Math.min(img.width,img.height)
    if(style===5)c.filter='grayscale(1)'
    c.drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,x,ry+24,size,size)
   }
   c.restore()
   write(g.title,x,ry+206,24,'#fff',220,600)
   write(value,x,ry+236,22,accent,220,600)
  })
 })
 const notes=[all.length>stats.length?'Showing the latest '+stats.length+' of '+all.length+' years.':'','Games by latest recorded session with lifetime hours. Achievements by UTC unlock date.',p.unlocks&&!p.unlocks.complete?'Partial history: unlock counts are lower bounds.':''].filter(Boolean).join('   ')
 write(notes,M,H-96,26,accent)
 write('Game artwork via GOG.com   ·   GOG Replay',M,H-50,24,'#fff')
 return out
}
const posterTitle=()=>$('#hideName').checked?'GOG Replay':$('#player').textContent
// Poster art uses a 1600-unit page so type and rules scale with the export.
function specialPoster(w,h,tiles,style,layout){
 const out=el('canvas');out.width=w;out.height=h
 const c=out.getContext('2d'),kind=$('#design').selectedIndex
 c.scale(w/1600,w/1600)
 const height=h*1600/w,wide=layout===4,tall=layout===2,book=layout===5
 const end=height-(book?455:wide?55:83)
 const [bg,accent,shade]=themes[style]
 const d=scope(current()),a=achievementStat(d)
 const games=[...ranked,...d.games.filter(g=>!g.minutes)].slice(0,tiles.length-3)
 const cards=tiles.slice(3)
 const colors=[
  ['#16102c','#ffe344','#f6466d'],['#161126','#ff784f','#d9b3fa'],
  ['#243734','#c64523','#f8edcf'],['#100a32','#68fff0','#ff668e']
 ]
 const [ink,hot,pop]=style?[bg,accent,style===5?'#bfbfbf':shade]:colors[kind-1]
 const paper=style===5?'#eee':kind===3&&!style?pop:'#fff5e3'
 const mode=$('#mode').textContent
 const user=$('#hideName').checked?'':profile
 const stats=[[ranked.length,'TRACKED GAMES'],[minutes?fmt(minutes):'—','LIFETIME PLAYTIME'],[a[0],a[1].toUpperCase()]]
 const text=(s,x,y,size,color,max=1500,align='left',face='Space',italic=false)=>{
  c.fillStyle=color;c.font=(italic?'italic ':'')+'700 '+size+'px '+face+', sans-serif';c.textAlign=align;c.fillText(s,x,y,max)
 }
 const rect=(x,y,b,r,color)=>{c.fillStyle=color;c.fillRect(x,y,b,r)}
 const circle=(x,y,r,fill,stroke,strokeW=1)=>{
  c.beginPath();c.arc(x,y,r,0,Math.PI*2)
  if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=strokeW;c.stroke()}
 }
 function path(points){
  c.beginPath();points.forEach(([x,y])=>c.lineTo(x,y));c.closePath()
 }
 function art(i,x,y,b,r){
  const t=cards[i]
  if(!t)return
  c.save()
  const srcH=t.height-220,k=Math.max(b/640,r/srcH)
  c.beginPath();c.rect(x,y,b,r);c.clip()
  c.drawImage(t,0,0,640,srcH,x+(b-640*k)/2,y+(r-srcH*k)/2,k*640,k*srcH)
  c.restore()
 }
 function fade(x,y,b,r){
  const g=c.createLinearGradient(x,y,x,y+r)
  g.addColorStop(0,'#09082000');g.addColorStop(1,'#070416f5');rect(x,y,b,r,g)
 }
 function line(x,y,u,v,color,width=2){
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke()
 }
 function number(i){return games[i].minutes?String(i+1).padStart(2,'0'):'LIB'}
 function detail(i){
  const g=games[i]
  return [g.minutes?fmt(g.minutes)+'  /  '+pct(g.minutes,minutes)+' of time':'Library',g.progress!=null?g.progress+'% achievements':''].filter(Boolean).join('  ·  ')
 }
 function strip(y,r,fg,sub){
  stats.forEach(([v,k],i)=>{
   const x=300+500*i
   text(v,x,y+r*.59,r*.63,fg,445,'center')
   text(k,x,y+r*.91,r*.20,sub,455,'center')
  })
 }
 function grid(top,cols,gap,fn){
  cols=columnsFor(games.length,layout)
  const rows=Math.ceil(games.length/cols)||1
  const r=(end-top-(rows-1)*gap)/rows
  games.forEach((g,i)=>{
   const row=Math.floor(i/cols),n=Math.min(cols,games.length-row*cols)
   const b=(1500-gap*(n-1))/n
   fn(i,50+(i%cols)*(b+gap),top+row*(r+gap),b,r)
  })
 }
 rect(0,0,1600,height,ink)
 if(kind===1){
  rect(0,0,1600,end+12,hot)
  for(let y=0;y<end;y+=22)for(let x=(y%44?11:0);x<1600;x+=22)circle(x,y,4,'#140a2730')
  const top=wide?205:tall?510:355
  c.save();c.translate(44,top*.61);c.rotate(-.045)
  const size=wide?110:175
  for(const [x,y,color] of [[11,14,ink],[4,7,pop],[0,0,ink]])text('GOG REPLAY!',x,y,size,color,777,'left','Space',true)
  c.restore()
  text(mode,52,top*.91,wide?24:34,ink,760)
  text(user,1546,top*.18,wide?27:40,ink,625,'right')
  stats.forEach(([v,k],i)=>{
   const y=top*(.37+i*.217)
   rect(900,y-top*.139,660,top*.18,ink)
   text(k,922,y,Math.min(32,top*.111),paper,350)
   text(v,1536,y,Math.min(55,top*.15),hot,235,'right','Space',true)
  })
  grid(top,tall?2:3,23,(i,x,y,b,r)=>{
   const skew=i%2?1:-1
   const frame=[[x,y+15+skew*13],[x+b,y+15-skew*13],[x+b,end===y+r?y+r:y+r-15+skew*13],[x,y+r-15-skew*13]]
   c.save();path(frame);c.clip();art(i,x,y,b,r);fade(x,y+r*.48,b,r*.52)
   text(games[i].title,x+24,y+r-82,45,'white',b-48,'left','Space',true)
   text(detail(i),x+24,y+r-45,25,hot,b-48);c.restore()
   path(frame);c.strokeStyle=ink;c.lineWidth=12;c.stroke()
   c.save();c.translate(x+55,y+48);c.rotate(-.14);rect(-48,-34,105,68,ink);text(number(i),4,19,48,hot,90,'center','Space',true);c.restore()
  })
 }else if(kind===2){
  const split=wide?640:680,header=wide?170:250
  text('GOG / REPLAY',55,wide?94:146,wide?95:150,paper,1070)
  text('33⅓  RPM',1545,wide?72:100,54,hot,345,'right','Georgia')
  text(mode,55,header-30,29,hot,900,'left','monospace')
  text(user,1545,header-30,34,paper,600,'right')
  line(50,header,1550,header,paper,3)
  const r=Math.min(306,(end-header)*.275),cx=split/2+10,cy=header+r+34
  circle(cx,cy,r,'#070611',hot,4)
  for(let i=0;i<57;i++)circle(cx,cy,r*(.44+i*.0095),null,i%7?'#b5a8d82b':'#f6e6ff73',2)
  c.save();circle(cx,cy,r*.43,hot);c.clip();art(0,cx-r*.44,cy-r*.44,r*.88,r*.88);c.restore()
  circle(cx,cy,r*.05,ink,paper,4)
  const sy=cy+r+24,slot=(end-sy)/3
  stats.forEach(([v,k],i)=>{
   const y=sy+i*slot
   line(56,y,split-28,y,'#ffffff44')
   if(slot<100){
    text(k,55,y+slot*.65,20,paper,290);text(v,split-28,y+slot*.73,slot*.65,hot,228,'right')
   }else{
    text(v,56,y+slot*.58,Math.min(128,slot*.6),hot,split-110)
    text(k,58,y+slot*.84,Math.min(36,slot*.18),paper,split-110,'left','monospace')
   }
  })
  const vinylCols=games.length>7&&wide?2:1
  const vinylRows=Math.ceil(games.length/vinylCols)
  const step=(end-header-20)/Math.max(1,vinylRows)
  games.forEach((g,i)=>{
   const left=split+Math.floor(i/vinylRows)*455,right=vinylCols===2?left+436:1530
   const y=header+18+(i%vinylRows)*step,coverW=Math.min(302,step*1.12),x=left+coverW+20
   art(i,left,y,coverW,step-14)
   text('SIDE '+(i<3?'A':'B')+'   /   '+number(i),x,y+step*.22,Math.min(26,step*.18),hot,right-x,'left','monospace')
   text(g.title,x,y+step*.53,Math.min(48,step*.29),paper,right-x)
   text(detail(i),x,y+step*.78,Math.min(28,step*.17),paper,right-x)
   line(x,y+step-8,right,y+step-8,'#ffffff38')
  })
 }else if(kind===3){
  rect(0,0,1600,end+12,paper)
  for(let y=14;y<end;y+=28)for(let x=14;x<1600;x+=28)circle(x,y,1.8,'#77583230')
  const stamp=style?ink:hot,top=wide?230:tall?510:365
  text('GOG Replay',52,top*.44,top*.40,ink,730,'left','Georgia',true)
  text(mode,60,top*.68,28,stamp,800,'left','monospace')
  text(user||'FIELD NOTES',60,top*.88,32,ink,740,'left','monospace')
  c.save();c.translate(1190,top*.47);c.rotate(.04)
  c.strokeStyle=stamp;c.lineWidth=4;c.strokeRect(-350,-top*.37,700,top*.77);c.strokeRect(-341,-top*.37+9,682,top*.77-18)
  stats.forEach(([v,k],i)=>{
   const y=(i-1)*top*.21+14
   text(k,-307,y,Math.min(32,top*.104),stamp,360,'left','monospace')
   text(v,303,y,Math.min(54,top*.16),stamp,220,'right')
  });c.restore()
  grid(top,tall?2:3,34,(i,x,y,b,r)=>{
   c.save();c.translate(x+b/2,y+r/2);c.rotate([-.028,.03,-.018,.022,-.03,.017][i]);c.translate(-b/2,-r/2)
   c.shadowColor='#24192057';c.shadowBlur=15;c.shadowOffsetY=8;rect(0,0,b,r,'#fffef7');c.shadowColor='transparent'
   art(i,14,14,b-28,r-112)
   rect(b*.32,-9,b*.35,34,'#e4ca91ba')
   text(number(i),19,r-52,34,stamp,55,'left','monospace')
   text(games[i].title,85,r-52,33,ink,b-104,'left','Georgia',true)
   text(detail(i),20,r-18,21,ink,b-42,'left','monospace')
   c.restore()
  })
 }else{
  const top=wide?270:tall?690:490
  const sky=c.createLinearGradient(0,0,0,top)
  sky.addColorStop(0,ink);sky.addColorStop(.59,pop);sky.addColorStop(.6,ink);sky.addColorStop(1,ink);rect(0,0,1600,top,sky)
  for(let i=0;i<146;i++)circle((i*439)%1600,(i*i*37)%(top*.54),i%3+1,'#ffffffaa')
  c.save();circle(1260,top*.49,top*.38,hot);c.clip()
  for(let i=0;i<12;i++)rect(800,top*(.28+i*.035),800,top*(.004+i*.001),pop)
  c.restore()
  rect(0,top*.59,1600,top*.41,ink)
  for(let i=-12;i<=12;i++)line(800+i*48,top*.59,800+i*150,top,hot+'46')
  for(let j=0;j<10;j++)line(0,top*(.59+.005*j*j),1600,top*(.59+.005*j*j),pop+'70')
  c.shadowColor=ink;c.shadowBlur=14;text(mode,54,top*.15,32,hot,950)
  text('GOG REPLAY',40,top*.45,top*.35,'white',990,'left','Space',true)
  text(user,55,top*.565,top*.09,paper,890);strip(top*.62,top*.32,paper,hot);c.shadowBlur=0
  grid(top+12,tall?2:3,20,(i,x,y,b,r)=>{
   c.save();c.beginPath();c.roundRect(x,y,b,r,24);c.clip();art(i,x,y,b,r);fade(x,y+r*.46,b,r*.54)
   text(games[i].title,x+22,y+r-68,42,'white',b-44)
   text(detail(i),x+22,y+r-24,25,hot,b-44)
   rect(x,y,94,58,hot);text(number(i),x+47,y+43,40,ink,74,'center')
   c.restore();c.beginPath();c.roundRect(x,y,b,r,24);c.strokeStyle=hot;c.lineWidth=4;c.stroke()
  })
 }
 if(book){
  const ev=eventsOf(current()),summary=aggregate(ev)
  text('UNLOCK JOURNAL',50,end+90,52,hot,1450)
  text(ev.length+' dated unlocks   /   '+summary.days.size+' active dates   /   '+summary.best+' day streak',50,end+152,39,paper)
  const picks=[ev[0],ev.filter(e=>e.rarity!=null).sort((a,b)=>a.rarity-b.rarity)[0],ev.at(-1)]
  picks.forEach((e,i)=>{
   if(!e)return
   text(['FIRST','RAREST','LATEST'][i]+'  /  '+day(e.time),50,end+218+i*62,29,hot,394)
   text(e.title+'   ·   '+e.game.title,484,end+218+i*62,32,paper,1054)
  })
 }
 text($('#notice').textContent||'Public profile stats',48,height-18,wide?18:22,paper,1030)
 text('ARTWORK  /  GOG.COM',1550,height-18,wide?18:22,paper,415,'right','monospace')
 if(style===5){const mono=el('canvas');mono.width=w;mono.height=h;const m=mono.getContext('2d');m.filter='grayscale(1)';m.drawImage(out,0,0);return mono}
 return out
}

const compareToggle=$('#compareToggle')
compareToggle.onclick=()=>compareToggle.setAttribute('aria-expanded',String(compareToggle.getAttribute('aria-expanded')!=='true'))
const chapterButtons=()=>[...$('#chapters').children]
const selectedTab=()=>chapterButtons()[tabs.indexOf(chapter)]
function moveFocus(node){
 if(!node)return
 node.focus({preventScroll:true})
 node.scrollIntoView({block:'nearest',inline:'nearest'})
}
function directional(nodes,origin,key){
 const center=n=>{const r=n.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}
 const [ox,oy]=center(origin),horizontal=key==='ArrowRight'||key==='ArrowLeft'
 let best=null,score=Infinity
 for(const node of nodes){
  if(node===origin)continue
  const [x,y]=center(node),dx=x-ox,dy=y-oy
  const along=(horizontal?dx:dy)*(['ArrowUp','ArrowLeft'].includes(key)?-1:1)
  if(along<2)continue
  const across=Math.abs(horizontal?dy:dx),cost=along+across*1.8+across*across/along
  if(cost<score){score=cost;best=node}
 }
 return best
}
document.addEventListener('keydown',e=>{
 const target=e.target,key=e.key
 if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||target.isContentEditable||target.closest('input,select,textarea,[role="textbox"]')||$('dialog[open]'))return
 const horizontal=key==='ArrowLeft'||key==='ArrowRight',vertical=key==='ArrowUp'||key==='ArrowDown'
 const report=!$('#report').hidden,dir=key==='ArrowLeft'||key==='ArrowUp'?-1:1
 if(report&&key==='Escape'&&target.closest('#panel,#overview,#comparison')){e.preventDefault();moveFocus(selectedTab());return}
 if(!horizontal&&!vertical)return
 const visible=n=>n.getClientRects().length&&!n.disabled
 if(e.shiftKey){
  if(report&&horizontal&&$('.pageNav')){
   e.preventDefault()
   const btn=$('.pageNav')?.querySelectorAll('button')[dir<0?0:1]
   if(btn&&!btn.disabled){
    btn.click()
    const next=$('.planet[aria-pressed=true]')||$('.libraryRows button')
    moveFocus(next)
   }
  }
  return
 }
 const grid=target.closest('.orbitMap,#summary,#columns,#months,.calendar,.prizes,.yearLadder')
 if(grid){
  e.preventDefault()
  const nodes=[...grid.querySelectorAll('button,[tabindex="0"]')].filter(visible)
  const next=directional(nodes,target,key)
  if(next){
   moveFocus(next)
   if(grid.matches('.orbitMap,#months'))next.click()
  }else if(key==='ArrowUp')moveFocus(selectedTab())
  else if(key==='ArrowDown'){
   const following=[...$('#report').querySelectorAll('button,a[href],summary')].find(n=>!grid.contains(n)&&visible(n)&&(grid.compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING))
   moveFocus(following||selectedTab())
  }
  return
 }
 if(horizontal&&target.closest('.libraryRows')){
  const rows=[...target.closest('.libraryRows').querySelectorAll('button')]
  const next=directional(rows,target,key)
  if(next){e.preventDefault();moveFocus(next);return}
 }
 if(report&&horizontal){
  e.preventDefault()
  if(target.closest('#panel .story,#panel .markers')||target.closest('#panel .tools')&&$('.story')){
   document.querySelectorAll('.story + .tools button')[dir<0?0:1]?.click()
   return
  }
  const next=chapterButtons()[(tabs.indexOf(chapter)+dir+tabs.length)%tabs.length]
  next.click();moveFocus(next)
  return
 }
 const parent=report?$('#report'):$('#home')
 const nodes=[...parent.querySelectorAll('button,a[href],summary,[tabindex="0"]')].filter(n=>visible(n)&&!n.closest('#chapters')&&(!n.matches('.planet')||n.getAttribute('aria-pressed')==='true'))
 if(!nodes.length)return
 e.preventDefault()
 if(target.matches('.inspector button')&&dir<0){moveFocus($('.planet[aria-pressed=true]'));return}
 if(report&&(target.closest('#chapters')||target===document.body)){
  if(dir<0){moveFocus($('#save').hidden?$('#back'):$('#save'));return}
  moveFocus($('.planet[aria-pressed=true]')||$('.libraryRows button')||nodes.find(n=>n.closest('#panel,#overview'))||selectedTab())
  return
 }
 if(target.closest('.libraryRows')){
  const rows=[...target.closest('.libraryRows').querySelectorAll('button')]
  const next=directional(rows,target,key)
  if(next){moveFocus(next);return}
  if(dir<0){moveFocus(selectedTab());return}
 }
 const i=nodes.indexOf(target),next=nodes[i+dir]
 if(report&&(!next||!!target.closest('#panel,#overview')!==!!next.closest('#panel,#overview')))moveFocus(selectedTab())
 else moveFocus(next||nodes[dir>0?0:nodes.length-1])
})
