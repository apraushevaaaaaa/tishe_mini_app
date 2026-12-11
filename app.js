function markTab(index){document.querySelectorAll('nav button').forEach((button,i)=>{if(i===index)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current')})}

const tg=window.Telegram?.WebApp;tg?.ready();tg?.expand();const $=id=>document.getElementById(id), main=$('main'), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const get=(k,d)=>{try{return JSON.parse(localStorage.getItem('tishe2_'+k))??d}catch{return d}},put=(k,v)=>localStorage.setItem('tishe2_'+k,JSON.stringify(v));
const official=[{id:101,name:'ГЭС-2',city:'Москва',address:'Болотная набережная, 15',kind:'Дом культуры',coords:[55.7447,37.6106],adapt:'Тихая комната, регулируемый свет в ней, сенсорные сумки и социальные истории.',url:'https://ges-2.org/accessibility'},{id:102,name:'ГМИИ им. А. С. Пушкина',city:'Москва',address:'Волхонка, 12',kind:'Музей',coords:[55.7473,37.6057],adapt:'Карта сенсорной безопасности для подготовки к визиту.',url:'https://pushkinmuseum.art/'},{id:103,name:'Галерея искусства стран Европы и Америки XIX–XX веков',city:'Москва',address:'Волхонка, 14',kind:'Галерея',coords:[55.7468,37.6054],adapt:'Сенсорная карта помещений.',url:'https://pushkinmuseum.art/'},{id:104,name:'Царицыно',city:'Москва',address:'Дольская улица, 1',kind:'Музей-заповедник',coords:[55.615,37.686],adapt:'Социальные истории для подготовки к посещению и программы доступности.',url:'https://tsaritsyno-museum.ru/'}];const places=[...window.PLACES,...official].filter(p=>!/школа/i.test(p.kind));const activities = [
  {label: 'Поесть', matches: p => /кафе|кофейн|ресторан|пиццер|пекарн/i.test(p.kind)},
  {label: 'Посидеть в тишине', matches: p => /^тихо/i.test(p.noise) || /^да/i.test(p.quiet)},
  {label: 'Почитать или поработать', matches: p => /библиотек|коворкинг|книжн/i.test(p.kind)},
  {label: 'Встретиться за кофе', matches: p => /кафе|кофейн|пекарн/i.test(p.kind)},
  {label: 'Погулять', matches: p => /улиц|парк|заповедник/i.test(p.kind)},
  {label: 'Сходить на выставку', matches: p => /музей|галере|дом культуры/i.test(p.kind)},
  {label: 'Пройтись по магазинам', matches: p => /магазин|торговый центр|книжн/i.test(p.kind)},
  {label: 'Инклюзивные места', matches: p => Boolean(p.adapt)},
  {label: 'Посетить котокафе', matches: p => /котокафе/i.test(p.name)},
  {label: 'Подготовиться к поездке', matches: p => /вокзал/i.test(p.kind)},
  {label: 'Сходить в клинику', matches: p => /стоматолог/i.test(p.kind)}
];
const cats = activities.map(activity => activity.label);
const prefs=['Без громкой музыки','Приглушённый свет','Немного людей','Без резких запахов','Есть тихая зона','Сенсорные адаптации'];let c=get('cats',[]),f=get('prefs',[]),city=get('city',''),saved=get('saved',[]),map=null,query='',onlyAdapt=false;const norm=s=>String(s||'').toLowerCase();function page(html,nav=true){if(map){map.remove();map=null}$('choose-activity').hidden=false;main.innerHTML=html;$('nav').hidden=!nav;main.querySelectorAll('label').forEach((label,index)=>{
  const field=label.nextElementSibling;
  if(field?.matches('input,select,textarea')){
    if(!field.id) field.id='field-'+index;
    label.htmlFor=field.id;
  }
});
const heading=main.querySelector('h1');
if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}
window.scrollTo(0,0)}

function toggle(a,i){a.includes(i)?a.splice(a.indexOf(i),1):a.push(i)}

function onboard() {
  const local = places.filter(place => !city || place.city === city);
  function buttons(indices) {
    return indices.filter(index => local.some(activities[index].matches))
      .map(index => `<button onclick="chooseActivity(${index})">${cats[index]}</button>`).join('');
  }
  const mainChoices = buttons([0,4,5,7,2,6]);
  const extraChoices = buttons([1,3,8,9,10]);
  const cities = ['', ...new Set(places.map(place => place.city))];
  page(`<section class="welcome"><h1>Куда пойдём сегодня?</h1>
    <label for="welcome-city">Город</label>
    <select id="welcome-city" onchange="city=this.value;put('city',city);onboard()">
      ${cities.map(value => `<option value="${esc(value)}" ${value===city?'selected':''}>${esc(value || 'Все города')}</option>`).join('')}
    </select>
    <div class="grid">${mainChoices}</div>
    ${extraChoices ? `<details><summary>Ещё варианты</summary><div class="grid">${extraChoices}</div></details>` : ''}
    <button class="full" onclick="chooseActivity(null)">Посмотреть все места</button></section>`, false);
  $('choose-activity').hidden=true;
}

function chooseActivity(index) {
  c = index === null ? [] : [index];
  query = '';
  onlyAdapt = false;
  // A new outing starts with its activity. Saved sensory preferences can be reapplied.
  f = [];
  put('cats',c);
  catalog(false);
}

function sensoryFilters() {
  const previous = get('prefs',[]);
  const selected = f.length ? f : previous;
  page(`<h1>Что важно для тебя?</h1><form onsubmit="applySensoryFilters(event)">
    ${prefs.map((label,i)=>`<label class="preference"><input type="checkbox" name="pref" value="${i}" ${selected.includes(i)?'checked':''}>${esc(label)}</label>`).join('')}
    <button class="primary full">Применить</button>
    <button class="full" type="button" onclick="catalog(false)">Отмена</button></form>`,false);
}

function applySensoryFilters(event) {
  event.preventDefault();
  f = new FormData(event.target).getAll('pref').map(Number);
  finish();
}

function finish(){put('cats',c);put('prefs',f);catalog(false)}
function matchCat(place,index){return activities[index]?.matches(place) ?? false}
function matchPref(p,i){return [/^тихо/.test(norm(p.noise))&&!/музыка/.test(norm(p.sounds)),/приглуш|мягк/.test(norm(p.light)),/мало/.test(norm(p.crowd)),/^не было|^нет/.test(norm(p.smell)),/^да/.test(norm(p.quiet))||p.id===101,!!p.adapt][i]}
function results(){return places.filter(p=>(!city||p.city===city)&&(!query||norm(p.name+' '+p.address).includes(norm(query)))&&(!onlyAdapt||p.adapt)&&(!c.length||c.some(i=>matchCat(p,i)))&&f.every(i=>matchPref(p,i)))}

function card(p){return `<article class="card"><div class="row"><h2>${esc(p.name)}</h2><button aria-label="Избранное" onclick="save(${p.id});this.textContent=saved.includes(${p.id})?'♥':'♡'">${saved.includes(p.id)?'♥':'♡'}</button></div><small>${esc(p.kind)} · ${esc(p.address)}</small>${p.adapt?'<span class="tag">Сенсорные адаптации</span>':''}${[p.noise,p.light,p.crowd].filter(Boolean).map(x=>`<span class="tag">${esc(x)}</span>`).join('')}<button class="full" onclick="detail(${p.id})">Подробнее</button></article>`}
function catalog(showMap){let ps=results();page(`<h1>${c.length===1?esc(cats[c[0]]):'Подборка мест'}</h1><button onclick="sensoryFilters()">Сенсорные фильтры</button><label>Город</label><select onchange="city=this.value;put('city',city);catalog(${showMap})">${['',...new Set(places.map(p=>p.city))].map(x=>`<option value="${esc(x)}" ${city===x?'selected':''}>${esc(x||'Все города')}</option>`).join('')}</select><label>Поиск</label><input value="${esc(query)}" onchange="query=this.value;catalog(${showMap})" placeholder="Название или адрес"><p><small>${[...c.map(i=>cats[i]),...f.map(i=>prefs[i])].map(esc).join(' · ')||'Все предпочтения'}</small></p><div class="row"><button class="${!showMap?'active':''}" onclick="catalog(false)">Список</button><button class="${showMap?'active':''}" onclick="catalog(true)">Карта</button><button onclick="onlyAdapt=!onlyAdapt;catalog(${showMap})" class="${onlyAdapt?'active':''}">Инклюзивные места</button><button onclick="c=[];f=[];onlyAdapt=false;query='';city='';put('city',city);finish()">Сбросить</button></div><p>${ps.length} мест</p>${showMap?'<div id="map"></div><small>Метки с известными координатами. Адреса некоторых мест требуют уточнения.</small>':''}${ps.length?ps.map(card).join(''):'<p>Нет точных совпадений. Попробуй изменить параметры.</p><button onclick="add()">Добавить место</button>'}`);markTab(showMap?1:0);if(showMap){if(!window.L){$('map').textContent='Карта недоступна. Все найденные места доступны в списке ниже.';return}map=L.map('map').setView([55.75,37.62],11);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:19}).addTo(map);let pts=ps.filter(p=>p.coords);pts.forEach(p=>L.marker(p.coords).addTo(map).bindTooltip(esc(p.name)).on('click',()=>detail(p.id)));if(pts.length)map.fitBounds(pts.map(p=>p.coords),{padding:[25,25],maxZoom:15})}}
function save(id){toggle(saved,id);put('saved',saved)}

function favorites(){markTab(2);page('<h1>Избранное</h1>'+ (saved.length?places.filter(p=>saved.includes(p.id)).map(card).join(''):'<p>Сохраняй места сердечком.</p>')+'<h2>Запланированные визиты</h2>'+get('visits',[]).map(v=>`<div class="card">${esc(places.find(p=>p.id===v.id)?.name)}<small>${esc(v.date)} · ${v.remind?'Напоминание запрошено':'Визит в календаре приложения'}</small><button onclick="review(${v.id})">Оценить визит</button></div>`).join(''))}
function log(type,data){let a=get('events',[]);a.push({type,at:new Date().toISOString(),...data});put('events',a)}

function detail(id){let p=places.find(x=>x.id===id);if(!p)return;page(`<button onclick="catalog(false)">← Подборка</button><h1>${esc(p.name)}</h1><p>${esc(p.address)}</p><div class="card"><h2>Сенсорный паспорт</h2>${[['Шум',p.noise],['Освещение',p.light],['Людность',p.crowd],['Запахи',p.smell],['Тихая зона',p.quiet],['Мерцание',p.flicker]].map(([k,v])=>`<p><strong>${k}</strong><small>${esc(v||'Нет наблюдений')}</small></p>`).join('')}<small>${p.adapt?'Официальные меры, не оценка всего здания.':'Наблюдение посетителя: '+esc(p.date||'дата неизвестна')+' · '+esc(p.time||'')}</small>${p.locationNote?`<small>${esc(p.locationNote)}</small>`:''}</div>${p.adapt?`<div class="card"><h2>Сенсорная доступность</h2><p>${esc(p.adapt)}</p><a href="${esc(p.url)}" target="_blank" rel="noopener">Официальный сайт</a><small>Уточни действующие условия перед визитом.</small></div>`:''}<button class="full" onclick="if(!saved.includes(${id}))save(${id});plan(${id})">♡ Сохранить и запланировать</button><div class="card"><strong>Помогла ли информация принять решение?</strong>${['Да, хочу посетить','Да, место не подходит','Нет, информации мало'].map((x,i)=>`<button class="full" onclick="log('decision',{id:${id},answer:${i}});this.parentElement.querySelectorAll('button').forEach(b=>b.classList.remove('active'));this.classList.add('active')">${x}</button>`).join('')}</div><button class="full" onclick="review(${id})">Дополнить информацию / оценить визит</button>`)}
function plan(id){page(`<h1>Место сохранено</h1><p>Когда планируешь сходить?</p><label>Дата (необязательно)</label><input id="date" type="date"><p class="note">В этой версии план хранится на устройстве. Автоматическая отправка сообщений пока не подключена.</p><button class="primary full" onclick="let a=get('visits',[]);if($('date').value){a.push({id:${id},date:$('date').value,remind:false});put('visits',a)}favorites()">Готово</button>`)}
function fields(){return [['noise','Шум',['Тихо','Умеренно','Громко']],['light','Свет',['Приглушённый','Умеренный','Яркий']],['crowd','Людность',['Мало','Умеренно','Много']],['smell','Запахи',['Нет','Небольшие','Сильные']],['quiet','Тихая зона',['Есть','Нет','Не знаю']]].map(([k,t,o])=>`<label>${t}</label><select name="${k}"><option value="">Нет наблюдения</option>${o.map(x=>`<option>${x}</option>`).join('')}</select>`).join('')}

function review(id){page(`<h1>Как прошёл визит?</h1><form onsubmit="submitForm(event,'review',${id})"><label>Дата посещения</label><input type="date" name="date" required><label>Время</label><input type="time" name="time">${fields()}<label>Совпали ли ожидания?</label><select name="accuracy"><option>Не знаю</option><option>Да</option><option>Частично</option><option>Нет</option></select><label>Комментарий</label><textarea name="comment"></textarea><button class="primary full">Сохранить наблюдение</button></form>`)}

function add(){markTab(3);page(`<h1>Добавить место</h1><form onsubmit="submitForm(event,'new_place',null)"><label>Название</label><input name="name" required><label>Город</label><input name="city" required value="${esc(city)}"><label>Адрес</label><input name="address" required><label>Ссылка на место</label><input name="url" type="url"><label>Дата посещения</label><input name="date" type="date">${fields()}<label>Сенсорные адаптации и комментарий</label><textarea name="comment"></textarea><button class="primary full">Сохранить предложение</button></form><small>Предложение хранится локально до подключения общей модерации. Не указывай персональные данные.</small>`)}

function submitForm(e,type,id){e.preventDefault();let data=Object.fromEntries(new FormData(e.target));if(type==='new_place'){let p=places.find(p=>norm(p.name)===norm(data.name)&&norm(p.city)===norm(data.city)&&norm(p.address)===norm(data.address));if(p){review(p.id);return}}log(type,{id,data});page('<h1>Спасибо!</h1><p>Данные сохранены на этом устройстве, но ещё не отправлены в общую базу.</p><button onclick="catalog(false)">К подборке</button>')}
onboard();
