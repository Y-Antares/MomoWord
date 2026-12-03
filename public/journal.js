'use strict';
const panel=document.querySelector('#panel');
const tabs=[...document.querySelectorAll('[data-tab]')];
const labels={voc_id:'单词 ID',voc_spelling:'单词',id:'ID',spelling:'拼写',order:'顺序',first_response:'首次反馈',last_response:'最近反馈',is_new:'新词',is_finished:'已完成',add_date:'加入日期',first_study_date:'首次学习',last_study_date:'最近学习',next_study_date:'下次复习',study_count:'累计学习天数',tags:'标签',content:'内容',brief:'简介',title:'标题',status:'状态',type:'类型',created_time:'创建时间',updated_time:'更新时间',interpretation:'释义',phrase:'例句',translation:'翻译',note:'助记',origin:'来源',parsed:'词本条目'};
const responses={FAMILIAR:'认识',VAGUE:'模糊',FORGET:'忘记',WELL_FAMILIAR:'熟知',CANCEL_WELL_FAMILIAR:'取消熟知',STICKING:'顽固词'};
function node(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function add(parent,...children){parent.append(...children);return parent}
function display(x){if(x==null||x==='')return '—';if(Array.isArray(x))return x.map(display).join('、')||'—';if(typeof x==='boolean')return x?'是':'否';return Object.hasOwn(responses,x)?responses[x]:String(x)}
function record(obj){
  if(Array.isArray(obj)){const list=node('ul');for(const item of obj)add(list,add(node('li'),record(item)));return list}
  if(!obj||typeof obj!=='object')return node('span',display(obj));
  const dl=node('dl');
  for(const [key,value] of Object.entries(obj))add(dl,node('dt',labels[key]||key),add(node('dd'),record(value)));
  return dl;
}
function btn(label,fn,cls){const b=node('button',label,cls);b.type='button';b.onclick=fn;return b}
function input(type,placeholder){const x=node('input');x.type=type;x.placeholder=placeholder;x.setAttribute('aria-label',placeholder);return x}
function errorBox(host,error){host.replaceChildren(node('p',error.message,'error'))}
async function api(kind,params={}){
  const res=await fetch('/api/explore?'+new URLSearchParams({kind,...params}));
  if(!(res.headers.get('content-type')||'').includes('json'))throw Error('未能读取数据接口，请检查部署。');
  const result=await res.json();if(!res.ok)throw Error(result.error||'读取失败');return result;
}
function stamp(value){return value?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'暂无记录'}
function meters(title,entries){
  const box=add(node('article'),node('h3',title));const largest=Math.max(1,...entries.map(x=>x[1]));
  if(!entries.length)add(box,node('small','暂无数据'));
  for(const [k,v] of entries){const p=node('progress');p.max=largest;p.value=v;add(box,add(node('div',null,'meter'),node('span',k),p,node('span',v)))}return box;
}
function frequencies(rows,key){const counts=new Map();for(const r of rows){const name=display(r[key]);counts.set(name,(counts.get(name)||0)+1)}return [...counts]}
function weekly(week){
  const plot=node('div',null,'plot'),max=Math.max(1,...week.map(d=>d.finished||0));
  for(const d of week){const c=node('div',null,'day');const bar=node('i',null,d.finished==null?'bar missing':'bar');bar.style.setProperty('--h',(100*(d.finished||0)/max)+'%');c.title=d.date+' · '+(d.finished??'未采集');add(plot,add(c,node('small',display(d.finished)),bar,node('small',d.date.slice(5))))}return plot;
}
async function overview(){
  const host=document.querySelector('#overview');
  try{
    const {summary:s,days,offline}=await api('overview');
    document.querySelector('#stamp').textContent='学习日 '+s.date+' · 快照更新 '+stamp(s.updatedAt)+' · '+(offline?'离线续期已连接':'未取得刷新令牌');
    const stats=node('div',null,'stats');
    for(const [label,v] of [['完成 / 计划',s.today?s.today.finished+' / '+s.today.target:'—'],['学习分钟',s.today?.minutes],['本站连续记录（天）',s.streak]])add(stats,add(node('div',null,'card'),node('small',label),node('b',display(v))));
    const details=add(node('details'),node('summary','全部每日记录（'+days.length+'）'));
    add(details,grid([...days].reverse(),[['date','学习日'],['finished','完成'],['total','目标'],['minutes','分钟']],r=>({...r,minutes:Math.round(r.studyTimeMs/6000)/10})));
    host.replaceChildren(stats,add(node('article'),node('h2','最近七个学习日'),weekly(s.week),details));
  }catch(e){errorBox(host,e);document.querySelector('#stamp').textContent='概览暂不可用'}
}
function dueDates(rows) {
  const counts = new Map();
  for (const row of rows) {
    if (!row.next_study_date) continue;
    const raw = String(row.next_study_date);
    const time = new Date(raw);
    if (!Number.isFinite(time.getTime())) continue;
    const date = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Shanghai'}).format(time);
    counts.set(date,(counts.get(date)||0)+1);
  }
  return meters('下次复习分布（本批最早七个日期）',[...counts].sort(([a],[b])=>a.localeCompare(b)).slice(0,7));
}
function grid(rows,cols,convert=r=>r){
  const wrap=node('div',null,'scroll'),table=node('table'),head=node('tr'),body=node('tbody');
  for(const [,label] of cols)add(head,node('th',label));add(table,add(node('thead'),head),body);
  let shown=0;const more=btn('再显示 50 条',draw);
  function draw(){
    for(const raw of rows.slice(shown,shown+50)){
      const row=convert(raw),tr=node('tr');
      for(const [key] of cols){
        const td=node('td');
        if(key==='voc_spelling'&&row[key])add(td,btn(row[key],()=>openTab('word',row[key]),'link'));
        else td.textContent=display(row[key]);
        add(tr,td);
      }add(body,tr);
    }shown+=50;more.hidden=shown>=rows.length;
  }draw();add(wrap,table,more);if(!rows.length)add(wrap,node('small','暂无符合条件的记录'));return wrap;
}
const columns=keys=>keys.map(k=>[k,labels[k]]);
async function today(host){
  const {value,studyDate,readAt}=await api('today');
  const finished=value.filter(x=>x.is_finished);
  const filter=input('search','筛选今日单词'),list=node('div');
  function draw(){list.replaceChildren(grid(value.filter(x=>String(x.voc_spelling).toLowerCase().includes(filter.value.toLowerCase())),columns(['voc_spelling','order','is_new','is_finished','first_response','voc_id'])))}
  filter.oninput=draw;draw();
  host.replaceChildren(node('h2','今日单词'),node('small',studyDate+' · 读取于 '+stamp(readAt)+' · 返回 '+value.length+' 条'+(value.length===1000?'（已达接口上限）':'')),
    add(node('div',null,'columns'),meters('已完成构成',[['新词',finished.filter(x=>x.is_new).length],['复习',finished.filter(x=>x.is_new===false).length]]),meters('首次反馈（本批）',frequencies(value.filter(x=>x.first_response),'first_response'))),filter,list);
}
async function records(host){
  const word=input('search','精确拼写'),start=input('date','下次复习开始日期'),end=input('date','下次复习结束日期'),out=node('div'),total=node('small','正在读取总数…');
  host.replaceChildren(node('h2','学习档案'),total,node('p','按单词或下次复习日期查询。'),add(node('form',null,'tools'),word,start,end,node('button','查询')),out);
  api('count').then(x=>total.textContent='计划内记录共 '+x.value+' 条').catch(e=>total.textContent=e.message);
  let seq=0;async function run(){
    const n=++seq;out.textContent='读取中…';
    try{
      const params={};if(word.value.trim())params.word=word.value.trim();
      else if(start.value||end.value){if(!start.value||!end.value)throw Error('请填写完整日期范围');params.from=start.value;params.to=end.value}
      const {value}=await api('records',params);if(n!==seq)return;
      out.replaceChildren(node('p','本次返回 '+value.length+' 条'+(value.length===1000?'，已达单次上限，可缩小日期范围或按拼写查找。':'')),
        add(node('div',null,'columns'),meters('最近反馈（本批）',frequencies(value,'last_response')),meters('学习标签（本批）',['STICKING','WELL_FAMILIAR'].map(k=>[display(k),value.filter(x=>x.tags?.includes(k)).length]))),
        dueDates(value),grid(value,columns(['voc_spelling','study_count','add_date','first_study_date','last_study_date','next_study_date','last_response','tags','voc_id'])));
    }catch(e){if(n===seq)errorBox(out,e)}
  }host.querySelector('form').onsubmit=e=>{e.preventDefault();run()};await run();
}
async function words(host,initial){
  const field=input('search','输入单词拼写');field.value=initial||'';
  const out=node('div'),form=add(node('form',null,'tools'),field,node('button','查词'));
  host.replaceChildren(node('h2','词条内容'),form,out);
  async function run(){
    const body=node('div');out.replaceChildren(body);
    try{
      if(!field.value.trim())throw Error('请输入单词');
      const {value}=await api('word',{word:field.value.trim()});if(!value?.id)throw Error('未找到这个词');
      add(body,node('h3',value.spelling),node('small','单词 ID · '+value.id));
      await Promise.all([['interpretations','释义'],['phrases','例句'],['notes','助记']].map(async([k,title])=>{
        const section=add(node('article'),node('h3',title)),result=node('div','读取中…');add(body,section);add(section,result);
        try{const {value:items}=await api(k,{id:value.id});result.replaceChildren(items.length?record(items):node('small','暂无条目'))}catch(e){errorBox(result,e)}
      }));
    }catch(e){errorBox(body,e)}
  }form.onsubmit=e=>{e.preventDefault();run()};if(initial)await run();
}
async function books(host){
  let offset=0;const list=node('div'),detail=node('div');
  const prev=btn('上一页',()=>{offset-=20;run()}),next=btn('下一页',()=>{offset+=20;run()});
  const pager=add(node('div',null,'tools'),prev,next);
  host.replaceChildren(node('h2','云词本'),list,pager,detail);
  async function show(b){const box=node('article','读取中…');detail.replaceChildren(box);try{const {value}=await api('book',{id:b.id});box.replaceChildren(node('h3',value.title||'词本详情'),record(value));box.scrollIntoView({block:'nearest'})}catch(e){errorBox(box,e)}}
  async function run(){
    const pageOffset=offset;prev.disabled=true;next.disabled=true;list.textContent='读取中…';detail.replaceChildren();
    try{const {value}=await api('books',{offset});list.replaceChildren(node('small','第 '+(offset/20+1)+' 页 · '+value.length+' 本'));
      for(const b of value)add(list,add(node('article'),btn(b.title||b.id,()=>show(b),'link'),node('p',b.brief||''),node('small',display(b.tags))));
      next.disabled=value.length<20;
    }catch(e){errorBox(list,e)}finally{prev.disabled=pageOffset===0}
  }await run();
}
async function openTab(kind,initial){
  for(const b of tabs)b.setAttribute('aria-pressed',String(b.dataset.tab===kind));
  const slot=node('div','读取中…');panel.replaceChildren(slot);
  try{await ({today,records,word:words,books})[kind](slot,initial)}catch(e){errorBox(slot,e)}
}
tabs.forEach(b=>b.onclick=()=>openTab(b.dataset.tab));overview();openTab('today');
