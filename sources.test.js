const assert=require('node:assert/strict');
const {choose,clean}=require('./sources.js');
(async()=>{
 const signal=new AbortController().signal;
 const fallback=()=>['Еда','ПИЦЦА'];
 assert.equal(clean('рагу'),'РАГУ');
 assert.equal(clean('лёд'),'ЛЁД');
 assert.equal(clean('не слово'),'');
 let calls=[];
 global.fetch=async (url,options)=>{
   calls.push(url);
   if(url.includes('wordgun'))return {ok:false,status:403};
   return {ok:true,json:async()=>url.includes('random-challenge')?{id:'sample'}:{word:'рагу'}};
 };
 let r=await choose('wordgun',[],signal,fallback);
 assert.equal(r.source,'contextno');assert.equal(r.word,'РАГУ');assert.match(r.errors[0],/403/);
 assert.equal(calls.length,3);
 r=await choose('contextno',['РАГУ'],signal,fallback);
 assert.equal(r.source,'local');assert.equal(r.word,'ПИЦЦА');
 global.fetch=async(url)=>({ok:true,json:async()=>url.includes('create_game')?{token:'test'}:{word:'снег'}});
 r=await choose('wordgun',[],signal,fallback);
 assert.equal(r.source,'wordgun');assert.equal(r.word,'СНЕГ');
 const canceled=new AbortController();canceled.abort();
 await assert.rejects(choose('mix',[],canceled.signal,fallback),{name:'AbortError'});
 console.log('PASS: validation, API success, Wordgun 403 fallback, duplicate fallback, cancellation.');
})().catch(e=>{console.error(e);process.exit(1)});
