'use strict';
// Independent adapter for ordinary public game/hint endpoints.
const wordSources = (() => {
  const labels = {contextno:'Контекстно.рф',wordgun:'Wordgun.ru',local:'Резервный словарь'};
  async function json(url, body, signal) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    signal?.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(abort,4500);
    try {
      const r=await fetch(url,{signal:controller.signal,headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
      if(!r.ok)throw Error('HTTP '+r.status);
      return await r.json();
    } finally {clearTimeout(timer);signal?.removeEventListener('abort',abort)}
  }
  async function get(id,signal) {
    if(id==='contextno'){
      const game=await json('https://api.contextno.com/random-challenge',null,signal);
      if(!game?.id)throw Error('Нет ID игры');
      const params=new URLSearchParams({challenge_id:game.id,last_word_rank:'100',challenge_type:'random'});
      const hint=await json('https://api.contextno.com/tip?'+params,null,signal);
      return hint?.word;
    }
    if(id==='wordgun'){
      const game=await json('https://api.wordgun.ru/v2/create_game',{model:'best'},signal);
      if(!game?.token)throw Error('Нет токена игры');
      const hint=await json('https://api.wordgun.ru/v2/hint',{token:game.token},signal);
      return hint?.word;
    }
    throw Error('Неизвестный источник');
  }
  const clean = value => typeof value==='string' && /^[а-яё]{3,16}$/iu.test(value.trim()) ? value.trim().toUpperCase() : '';
  async function choose(preference, recent, signal, local) {
    const ids=preference==='mix'?(Math.random()<0.5?['contextno','wordgun']:['wordgun','contextno']):[preference, preference==='contextno'?'wordgun':'contextno'];
    const errors=[];
    for(const id of ids){
      if(signal.aborted)throw new DOMException('Aborted','AbortError');
      try{
        const word=clean(await get(id,signal));
        if(signal.aborted)throw new DOMException('Aborted','AbortError');
        if(!word||recent.includes(word.replaceAll('Ё','Е')))throw Error('Неподходящее или недавнее слово');
        return {word, label:labels[id], source:id, errors};
      }catch(e){if(signal.aborted)throw e;errors.push(labels[id]+': '+e.message)}
    }
    const [category,word]=local();
    return {word,label:labels.local,source:'local',category,errors};
  }
  return {choose,clean,labels};
})();
if(typeof module!=='undefined')module.exports=wordSources;
