'use strict';
const panel=document.querySelector('#panel');

const labels={voc_id:'单词 ID',voc_spelling:'单词',id:'ID',spelling:'拼写',order:'顺序',first_response:'首次反馈',last_response:'最近反馈',is_new:'新词',is_finished:'已完成',add_date:'加入日期',first_study_date:'首次学习',last_study_date:'最近学习',next_study_date:'下次复习',study_count:'累计学习天数',tags:'标签',content:'内容',brief:'简介',title:'标题',status:'状态',type:'类型',created_time:'创建时间',updated_time:'更新时间',interpretation:'释义',phrase:'例句',translation:'翻译',note:'助记',origin:'来源',parsed:'词本条目'};
const responses={STUDY_RESPONSE_UNSPECIFIED:'暂未学习',FAMILIAR:'认识',VAGUE:'模糊',FORGET:'忘记',WELL_FAMILIAR:'熟知',CANCEL_WELL_FAMILIAR:'取消熟知',STICKING:'顽固词'};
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
function calendar(days, end) {
  const box=node('article'), heading=node('h2','学习日历');
  const frame=node('div',null,'calendar-scroll'), chart=node('div',null,'calendar-grid');
  const records=new Map(days.map(r=>[r.date,r.finished]));
  const ms=86400000, last=Date.parse(end), first=last-364*ms;
  const start=first-((new Date(first).getUTCDay()+6)%7)*ms;
  const col=(d)=>2+Math.floor((d-start)/ms/7);
  function place(el,x,y){el.style.gridColumn=x;el.style.gridRow=y;chart.append(el)}
  for(const [i,name] of ['一','二','三','四','五','六','日'].entries())place(node('small',name),1,i+2);
  for(let d=first;d<=last;d+=ms){
    const key=new Date(d).toISOString().slice(0,10), count=records.get(key);
    if(key.endsWith('-01'))place(node('small',Number(key.slice(5,7))+'月'),col(d),1);
    const cell=node('span',null,'cal-cell');
    cell.dataset.level=count==null?'missing':count===0?'0':count<50?'1':count<100?'2':count<200?'3':'4';
    cell.title=key+' · '+(count==null?'未采集':count+' 词');
    place(cell,col(d),2+((new Date(d).getUTCDay()+6)%7));
  }
  frame.append(chart);
  add(box,heading,frame,node('small','近 365 个学习日 · 颜色越深，完成词数越多。斜纹表示未采集。'));
  requestAnimationFrame(()=>{frame.scrollLeft=frame.scrollWidth});
  return box;
}
async function overview(){
  const host=document.querySelector('#overview');
  try{
    const {summary:s,days,offline}=await api('overview');
    document.querySelector('#stamp').textContent='学习日 '+s.date+' · 快照更新 '+stamp(s.updatedAt)+' · '+(offline?'离线续期已连接':'未取得刷新令牌');
    const stats=node('div',null,'stats');
    for(const [label,v] of [['完成 / 计划',s.today?s.today.finished+' / '+s.today.target:'—'],['学习分钟',s.today?.minutes],['本站连续记录（天）',s.streak]])add(stats,add(node('div',null,'card'),node('small',label),node('b',display(v))));
    const details=add(node('details'),node('summary','全部每日记录（'+days.length+'）'));
    add(details,grid([...days].reverse(),[['date','学习日'],['finished','完成'],['total','目标'],['minutes','分钟']],r=>({...r,minutes:r.studyTimeMs == null ? null : Math.round(r.studyTimeMs/6000)/10})));
    host.replaceChildren(stats,add(calendar(days,s.date),details));
  }catch(e){errorBox(host,e);document.querySelector('#stamp').textContent='概览暂不可用'}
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
        td.textContent=display(row[key]);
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
  function draw(){list.replaceChildren(grid(value.filter(x=>String(x.voc_spelling).toLowerCase().includes(filter.value.toLowerCase())),columns(['voc_spelling','is_new','is_finished','first_response']),r=>({...r,first_response:r.first_response||'STUDY_RESPONSE_UNSPECIFIED'})))}
  filter.oninput=draw;draw();
  host.replaceChildren(node('h2','今日单词'),node('small',studyDate+' · 读取于 '+stamp(readAt)+' · 返回 '+value.length+' 条'+(value.length===1000?'（已达接口上限）':'')),
    add(node('div',null,'columns'),meters('已完成构成',[['新词',finished.filter(x=>x.is_new).length],['复习',finished.filter(x=>x.is_new===false).length]]),meters('首次反馈（本批）',['FAMILIAR','VAGUE','FORGET'].map(k=>[display(k),value.filter(r=>r.first_response===k).length]))),filter,list);
}
overview();
today(panel).catch(e=>errorBox(panel,e));
