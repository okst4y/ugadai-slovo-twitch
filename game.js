'use strict';
// Independent Twitch game with public word-source adapters and local fallback.
const WORDS = [
 ['Животные','КОШКА'],['Животные','СОБАКА'],['Животные','КОРОВА'],['Животные','ЛИСИЦА'],['Животные','ОБЕЗЬЯНА'],['Животные','ПИНГВИН'],['Животные','КЕНГУРУ'],['Животные','ДЕЛЬФИН'],['Животные','ЧЕРЕПАХА'],['Животные','ПОПУГАЙ'],
 ['Еда','ПЕЛЬМЕНИ'],['Еда','МАКАРОНЫ'],['Еда','КАРТОФЕЛЬ'],['Еда','МАНДАРИН'],['Еда','СЫРНИКИ'],['Еда','ШОКОЛАД'],['Еда','БЛИНЧИК'],['Еда','ЯБЛОКО'],['Еда','МОРОЖЕНОЕ'],['Еда','ПИЦЦА'],
 ['Предметы','КОМПЬЮТЕР'],['Предметы','ТЕЛЕФОН'],['Предметы','КЛАВИАТУРА'],['Предметы','ТЕЛЕВИЗОР'],['Предметы','ХОЛОДИЛЬНИК'],['Предметы','МИКРОФОН'],['Предметы','ВЕЛОСИПЕД'],['Предметы','ЧЕМОДАН'],['Предметы','ЗОНТИК'],['Предметы','НАУШНИКИ'],
 ['Природа','СОЛНЦЕ'],['Природа','ОКЕАН'],['Природа','РАДУГА'],['Природа','ВУЛКАН'],['Природа','ЛАВИНА'],['Природа','ПУСТЫНЯ'],['Природа','ДЖУНГЛИ'],['Природа','УРАГАН'],['Природа','ОБЛАКО'],['Природа','СНЕЖИНКА'],
 ['Путешествия','САМОЛЕТ'],['Путешествия','АЭРОПОРТ'],['Путешествия','ПАСПОРТ'],['Путешествия','ПЛЯЖ'],['Путешествия','ОТЕЛЬ'],['Путешествия','ТУРИСТ'],['Путешествия','ТАКСИ'],['Путешествия','ВОКЗАЛ'],['Путешествия','ПОЕЗД'],['Путешествия','ОСТРОВ']
];
const $=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
const overlay=query.get('overlay')==='1';
if(overlay)document.body.classList.add('overlay');
let channel=(query.get('channel')||localStorage.getItem('wordgame-channel')||'mushketzabey').replace(/^#/, '').trim().toLowerCase();
let sourcePreference=query.get('source')||localStorage.getItem('wordgame-source')||'mix';
if(!['mix','contextno','wordgun'].includes(sourcePreference))sourcePreference='mix';
$('source').value=sourcePreference;
// Team hint votes: one vote per participant per hint, at least half the round's players.
const HINT_COOLDOWN=60000;
let participants=new Set(), hintVotes=new Set(), hintReadyAt=0;
function hintRequired(){return Math.max(1,Math.ceil(participants.size/2))}
function renderHint(){
  const p=$('info');
  if(loading||!secret){p.textContent='Загружаем слово…';return}
  if(winner){p.textContent='Следующий раунд скоро';return}
  const seconds=Math.max(0,Math.ceil((hintReadyAt-Date.now())/1000));
  p.textContent='💡 !подсказка: '+hintVotes.size+' / '+hintRequired()+' голосов · Игроков: '+participants.size+(seconds?' · Доступна через '+seconds+' с':' · Голосование открыто');
}
function voteHint(user){
  if(winner||loading||!secret||!user)return;
  participants.add(user.toLowerCase());
  if(Date.now()<hintReadyAt){renderHint();return}
  hintVotes.add(user.toLowerCase());
  if(hintVotes.size>=hintRequired())showHint();
  else renderHint();
}
setInterval(renderHint,1000);
let loading=false, roundRequest=null, sourceLabel='', sourceErrors=[];
let socket=null, retry=null, retryCount=0, generation=0;
let secret='', category='', round=0, revealed=new Set(), guesses=new Set(), feed=[], winner='', nextTimer=null, hintCount=0, recent=[], stats={};
try{stats=JSON.parse(localStorage.getItem('wordgame-leaders-'+channel)||'{}')||{}}catch{stats={}}
let recentWinners=readRecentWinners();
function readRecentWinners(){try{const list=JSON.parse(localStorage.getItem('wordgame-recent-winners-'+channel)||'[]');return Array.isArray(list)?[...new Set(list.filter(u=>typeof u==='string'&&Object.hasOwn(stats,u)))].slice(0,5):[]}catch{return[]}}
function recordWin(user){
  stats[user]=(Object.hasOwn(stats,user)?stats[user]:0)+1;
  recentWinners=[user,...recentWinners.filter(u=>u!==user)].slice(0,5);
  try{localStorage.setItem('wordgame-leaders-'+channel,JSON.stringify(stats));localStorage.setItem('wordgame-recent-winners-'+channel,JSON.stringify(recentWinners))}catch{}
}
function winnerEntries(){return overlay&&recentWinners.length?recentWinners.map(u=>[u,stats[u]]):Object.entries(stats).sort((a,b)=>b[1]-a[1]).slice(0,overlay?5:8)}
$('channel').value=channel;
function normalize(v){return String(v||'').trim().toLocaleUpperCase('ru-RU').replaceAll('Ё','Е')}
function pick(){const options=WORDS.filter(([,w])=>!recent.includes(w));const src=options.length?options:WORDS;const [c,w]=src[Math.floor(Math.random()*src.length)];return[c,w]}
async function startRound(){
  clearTimeout(nextTimer);nextTimer=null;
  roundRequest?.abort();
  const controller=new AbortController();roundRequest=controller;
  loading=true;secret='';category='';sourceLabel='';sourceErrors=[];winner='';revealed=new Set();guesses=new Set();feed=[];hintCount=0;participants.clear();hintVotes.clear();hintReadyAt=0;render();
  try{
    const result=await wordSources.choose(sourcePreference,recent,controller.signal,pick);
    if(controller.signal.aborted||roundRequest!==controller)return;
    secret=result.word;category=result.category||'';sourceLabel=result.label;sourceErrors=result.errors;
    recent.push(normalize(secret));if(recent.length>30)recent.shift();
    round++;loading=false;hintReadyAt=Date.now()+HINT_COOLDOWN;render();
  }catch(e){if(controller.signal.aborted||roundRequest!==controller)return;
    [category,secret]=pick();sourceLabel=wordSources.labels.local;sourceErrors=[String(e.message||e)];
    recent.push(normalize(secret));if(recent.length>30)recent.shift();round++;loading=false;hintReadyAt=Date.now()+HINT_COOLDOWN;render();
  }
}
function render(){ renderHint(); $('round').textContent='Раунд '+(loading?round+1:round); $('category').textContent=loading?'Получаем случайное слово…':sourceLabel+' · '+secret.length+' букв'+(category?' · '+category:'');$('category').title=sourceErrors.join(' / ');$('hint').disabled=loading;$('error').textContent=sourceErrors.length?'Источник: '+sourceErrors.join(' / '):'';$('letters').replaceChildren();for(const ch of secret){const cell=document.createElement('span');if(revealed.has(normalize(ch))||winner){cell.textContent=ch;cell.classList.add('open')}else cell.textContent='_';$('letters').append(cell)}$('winner').hidden=!winner;$('winner').textContent=winner?'🏆 '+winner+' угадал слово: '+secret:'';$('feed').replaceChildren();for(const item of feed.slice(0,overlay?5:14)){const e=document.createElement('div');e.className='entry';const a=document.createElement('strong');a.textContent=item.user;const b=document.createElement('span');b.textContent=item.guess+' — '+item.status;e.append(a,b);$('feed').append(e)}$('leaders').replaceChildren();for(const [user,count] of winnerEntries()){const e=document.createElement('div');e.className='entry';const a=document.createElement('strong');a.textContent=user;const b=document.createElement('em');b.textContent=count+' побед';e.append(a,b);$('leaders').append(e)}}
function addGuess(user,guess,status){feed.unshift({user,guess,status});render()}
function showHint(){if(winner||loading||!secret)return;const hidden=[...new Set(normalize(secret))].filter(c=>!revealed.has(c));if(!hidden.length)return;const letter=hidden[Math.floor(Math.random()*hidden.length)];revealed.add(letter);hintCount++;hintVotes.clear();hintReadyAt=Date.now()+HINT_COOLDOWN;addGuess('ИГРА','!подсказка','открыта '+letter);if([...normalize(secret)].every(c=>revealed.has(c))){winner='Подсказки';nextTimer=setTimeout(startRound,12000);render()}}
function processChat(user,text,isMod=false){if(!secret||loading)return;const command=String(text||'').trim().toLocaleLowerCase('ru-RU');if(command==='!подсказка'){voteHint(user);return}if(isMod&&['!новоеслово','!следслово'].includes(command)){startRound();return}if(winner||command.startsWith('!'))return;const guess=normalize(text);if(!/^[А-Я]+$/.test(guess)||guess.length>30)return;participants.add(user.toLowerCase());renderHint();if(guesses.has(guess))return;guesses.add(guess);if(guess===normalize(secret)){winner=user;recordWin(user);addGuess(user,guess,'ПОБЕДА!');nextTimer=setTimeout(startRound,12000);return}if(guess.length===1){if(normalize(secret).includes(guess)){revealed.add(guess);addGuess(user,guess,'есть буква');if([...normalize(secret)].every(c=>revealed.has(c))){winner=user;recordWin(user);nextTimer=setTimeout(startRound,12000);render()}}else addGuess(user,guess,'нет буквы')}else addGuess(user,guess,'неверно')}
function setStatus(s){$('status').textContent=s}
function connect(){clearTimeout(retry);if(socket){socket.onclose=null;socket.close();socket=null}const gen=++generation;if(!channel){setStatus('Укажи название канала');return}const url='wss://irc-ws.chat.twitch.tv:443';setStatus('Чат: подключение…');try{socket=new WebSocket(url)}catch(e){setStatus('Ошибка WebSocket');scheduleReconnect(gen);return}socket.onopen=()=>{if(gen!==generation)return;retryCount=0;socket.send('CAP REQ :twitch.tv/tags twitch.tv/commands');socket.send('PASS SCHMOOPIIE');socket.send('NICK justinfan'+Math.floor(10000+Math.random()*80000));socket.send('JOIN #'+channel);setStatus('Чат: подключён — #'+channel)};socket.onmessage=e=>{if(gen!==generation)return;for(const line of String(e.data).split('\r\n')){if(!line)continue;if(line.startsWith('PING ')){socket.send(line.replace('PING','PONG'));continue}if(/ NOTICE /.test(line)&&(/Login authentication failed|Improperly formatted auth/i.test(line))){setStatus('Чат: ошибка авторизации');continue}const m=line.match(/^(?:@([^ ]+) )?:([^! ]+)![^ ]+ PRIVMSG #[^ ]+ :(.+)$/);if(!m)continue;const tags=m[1]||'';const isMod=/(?:^|;)mod=1(?:;|$)/.test(tags)||/(?:^|;)badges=[^;]*broadcaster/.test(tags);processChat(m[2],m[3],isMod)}};socket.onerror=()=>{if(gen===generation)setStatus('Чат: ошибка сети')};socket.onclose=()=>{if(gen!==generation)return;setStatus('Чат: нет связи, переподключение…');scheduleReconnect(gen)}}
function scheduleReconnect(gen){if(gen!==generation)return;clearTimeout(retry);retry=setTimeout(()=>{if(gen===generation)connect()},Math.min(30000,2000*Math.pow(1.7,retryCount++)))}
function obsLink(){const u=new URL(location.href);u.search='';u.searchParams.set('overlay','1');u.searchParams.set('channel',channel);u.searchParams.set('source',sourcePreference);$('obsLink').value=u.href}
function setChannel(){const name=$('channel').value.trim().replace(/^#|^https?:\/\/www\.twitch\.tv\//ig,'').toLowerCase();if(!/^[a-z0-9_]{3,25}$/.test(name)){$('error').textContent='Введи корректный Twitch-логин (латиница, цифры и _)';return}$('error').textContent='';channel=name;participants.clear();hintVotes.clear();sourcePreference=$('source').value;try{localStorage.setItem('wordgame-source',sourcePreference);localStorage.setItem('wordgame-channel',channel);stats=JSON.parse(localStorage.getItem('wordgame-leaders-'+channel)||'{}')}catch{stats={}}recentWinners=readRecentWinners();obsLink();startRound();connect()}
$('source').addEventListener('change',()=>{sourcePreference=$('source').value;try{localStorage.setItem('wordgame-source',sourcePreference)}catch{}obsLink();startRound()});$('connect').addEventListener('click',setChannel);$('next').addEventListener('click',startRound);$('hint').addEventListener('click',showHint);$('copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('obsLink').value);$('copy').textContent='Скопировано!';setTimeout(()=>$('copy').textContent='Скопировать ссылку для OBS',1500)}catch{$('obsLink').select()}});obsLink();startRound();connect();
