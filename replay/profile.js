// Your profile's Stats chapter: the profile's games read against True GOG's copy of GOG's catalog (the server's
// /api adds them as `profile`; sample profiles ask /profilestats). Prices are GOG's US prices today.
const usd=c=>c==null?'—':'$'+(c/100).toLocaleString('en-US',c>=10000?{maximumFractionDigits:0}:{minimumFractionDigits:2,maximumFractionDigits:2})
const num=n=>n.toLocaleString('en-US')
const plural=(n,one,many)=>num(n)+' '+(n===1?one:many)

function profileCards(list){
 const ul=el('ul',null,'searchResults profileCards')
 for(const g of list){
  const li=el('li'),a=el('a',null,'result')
  a.href=g.u;a.target='_blank';a.rel='noopener noreferrer'
  const img=imageNode(g.c?g.c.replace(/\.(jpg|png)$/,'_196.jpg'):'')
  const text=el('span',null,'resultText')
  text.append(el('strong',g.t+' ↗'),el('span',[g.y,g.r!=null?g.r.toFixed(1)+' of 5':'',g.n?num(g.n)+' ratings':''].filter(Boolean).join(' · '),'meta'))
  if(g.x)text.append(el('span',g.x,'flag'))
  a.title=[g.t,g.x].filter(Boolean).join('\n')+'\nOpen on GOG'
  a.append(img,text);li.append(a);ul.append(li)
 }
 return ul
}
// Rows of two bars on one scale: this profile against GOG's whole catalog
function versus(rows){
 const box=el('div',null,'versus'),top=Math.max(1,...rows.flatMap(r=>[r[1],r[2]]))
 for(const [label,mine,all,extra] of rows){
  const row=el('div',null,'versusRow')
  const bars=el('span',null,'versusBars')
  for(const [v,cls] of [[mine,'mine'],[all,'all']]){const b=el('i',null,cls);b.style.width=100*v/top+'%';bars.append(b)}
  row.append(el('span',label,'versusLabel'),bars,el('span',Math.round(mine)+'% · '+Math.round(all)+'%'+(extra?' · '+extra:''),'versusValue'))
  row.title=label+': '+mine+'% of your games, '+all+'% of GOG’s'
  box.append(row)
 }
 const key=el('p',null,'versusKey');key.append(el('i',null,'mine'),' Your library ',el('i',null,'all'),' GOG’s catalog')
 box.append(key)
 return box
}

async function sampleProfile(p){
 const games=p.games.slice(0,60).map(g=>[g.id,g.minutes||0,g.title])
 try{
  const response=await fetch('/profilestats?'+new URLSearchParams({games:JSON.stringify(games)}))
  p.profile=response.ok?(await response.json()).profile:null
 }catch{p.profile=null}
 if(chapter==='Stats'&&current()===p)renderChapter()
}

function statsView(p){
 if(p.profile===undefined&&sample){p.profile=false;sampleProfile(p)}
 if(p.profile===false)return block(panel,'Reading the catalog…','Comparing these games with GOG’s store.')
 const s=p.profile
 if(!s)return block(panel,'Stats aren’t ready yet','True GOG is still copying GOG’s catalog. Try again in a few minutes.')
 if(!s.matched)return block(panel,'None of these games is in GOG’s store today','They may have been delisted, renamed, or sold only in packs.')
 const head=block(panel,'Your library on GOG',
  'Your '+plural(s.matched,'game','games')+' read against GOG’s store today, US$ prices.'+(s.missing?' '+plural(s.missing,'game isn’t','games aren’t')+' sold on GOG today (delisted, renamed or only in packs).':''))
 metrics(head,[
  [usd(s.value),'at full price'+(s.free?' · '+plural(s.free,'free game','free games'):'')],
  [usd(s.today),'at today’s prices'],
  [num(Math.round(s.hours)),'hours played'],
  [num(s.unplayed),'never played · '+usd(s.unplayedValue)],
  [s.perHour!=null?usd(Math.round(s.perHour*100)):'—','per hour played, at full price'],
  [Math.round(s.linux)+'%','run on Linux · GOG '+Math.round(s.linuxAll)+'%'],
  [Math.round(s.mac)+'%','run on Mac · GOG '+Math.round(s.macAll)+'%'],
  [s.rating!=null?s.rating.toFixed(2):'—','average game rating · GOG '+(s.ratingAll??0).toFixed(2)],
 ])
 const notes=[]
 if(s.onlyOnGog)notes.push(plural(s.onlyOnGog,'game is','games are')+' tagged Only On GOG')
 if(s.goodOld)notes.push(s.onlyOnGog?plural(s.goodOld,'is','are')+' tagged Good Old Game':plural(s.goodOld,'game is','games are')+' tagged Good Old Game')
 notes.push(Math.round(s.achievements)+'% have achievements and '+Math.round(s.cloud)+'% cloud saves')
 if(s.oldest?.y)notes.push('your oldest is '+s.oldest.t+' ('+s.oldest.y+')')
 head.append(el('p',notes.join('; ').replace(/^./,c=>c.toUpperCase())+'.','profileNote'))

 const taste=el('div',null,'profileTwo')
 const t=block(taste,'Your taste','Genres in your library against GOG’s whole catalog.')
 t.append(versus(s.taste.map(([g,n,mine,all])=>[g,mine,all,plural(n,'game','games')])))
 const d=block(taste,'Your decades','When your games first came out.')
 d.append(versus(s.decades.map(([dec,n,mine,all])=>[dec,mine,all,plural(n,'game','games')])))
 const who=el('p',null,'profileNote')
 who.append('Most from: '+s.companies.developers.map(([n,c])=>n+' ('+c+')').join(', ')+'. Published by: '+s.companies.publishers.map(([n,c])=>n+' ('+c+')').join(', ')+'.')
 d.append(who)
 panel.append(taste)

 const lists=[['Most played',s.mostPlayed,'Your hours, as GOG records them.'],
  ['Best rated you haven’t played',s.bestUnplayed,'Your unplayed games with 100 or more ratings, by GOG player rating.'],
  ['Your highest rated',s.topRated,'By GOG player rating, games with 10 or more ratings.']]
 for(const [title,list,sub] of lists){
  if(!list.length)continue
  block(panel,title,sub).append(profileCards(list))
 }

 const check=block(panel,'Before you play','Games in your library with known gaps or DRM.')
 const lines=[]
 const loaded=s.loaded||{}
 lines.push(s.flagged?plural(s.flagged,'game is','games are')+' on the players’ list of GOG versions that lag behind'+(s.flaggedKinds.length?': '+s.flaggedKinds.slice(0,4).map(([k,n])=>k.toLowerCase()+' '+n).join(', '):'')+'.'
  :loaded.players?'None of your games is on the players’ list of GOG versions that lag behind.':'The players’ list hasn’t loaded yet.')
 lines.push(s.drm?plural(s.drm,'game is','games are')+' on the GOG forum’s list of games with DRM.'
  :loaded.forum?'None of your games is on the GOG forum’s list of games with DRM.':'The GOG forum’s DRM list hasn’t loaded yet.')
 if(s.scanned)lines.push(plural(s.shipped,'game ships','games ship')+' files from other stores or anti-cheat kits in GOG’s build ('+num(s.scanned)+' of your games checked so far); a file doesn’t prove DRM.')
 check.append(el('p',lines.join(' '),'profileNote'))
 if(s.flaggedGames.length)check.append(el('h4','On the players’ list'),profileCards(s.flaggedGames))
 if(s.drmGames.length)check.append(el('h4','DRM reported'),profileCards(s.drmGames))
 if(s.shippedGames.length)check.append(el('h4','Files from other stores'),profileCards(s.shippedGames))

 if(s.picks.length)block(panel,'Picks for you','Highly rated games in your top genres ('+s.pickGenres.join(', ')+') that you don’t own: 1,000 ratings or more.').append(profileCards(s.picks))
}
