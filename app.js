"use strict";

const PRESETS = {
  new: { l1: 150, l2: 800, r1: 2.86, r2: 6.55, r3: 10.52 },
  old: { l1: 100, l2: 800, r1: 1.91, r2: 4.40, r3: 6.69 },
};
const DEFAULT = { preset: "new", days: 30, ...PRESETS.new };
const STORAGE_KEY = "lnr-meter";
const TARIFF_KEYS = ["l1", "l2", "r1", "r2", "r3"];
const QUICK = [
  ["Конвектор", 350, 8, "Вт"], ["Холодильник", 150, 8, "Вт"],
  ["Лампа LED", 10, 5, "Вт"], ["Чайник", 2000, 0.5, "Вт"],
  ["Бойлер", 1.5, 3, "кВт"], ["Компьютер", 250, 6, "Вт"],
  ["Телевизор", 100, 4, "Вт"], ["Стиральная машина", 2000, 1, "Вт"],
  ["Кондиционер", 1, 6, "кВт"],
];
const BANDS = ["one", "two", "three"];
const $ = (id) => document.getElementById(id);
const money = new Intl.NumberFormat("ru-RU", {minimumFractionDigits:2, maximumFractionDigits:2});
const measure = new Intl.NumberFormat("ru-RU", {maximumFractionDigits:3});
const of = (n) => measure.format(n);
const rub = (n) => money.format(n);
const between = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
const validItem = (it) => it && typeof it.name === "string" && it.name.trim() !== "" &&
  between(it.kw, 0.000001, 20000) && between(it.h, 0, 24) &&
  Number.isInteger(it.q) && between(it.q, 1, 1000) && between(it.duty, 0, 100);
const cleanItem = ({name, kw, h, q, duty}) => ({ name: name.trim().slice(0, 80), kw, h, q, duty });
const validTariff = (t) => t && ["new","old","custom"].includes(t.preset) &&
  Number.isInteger(t.days) && between(t.days,1,366) && between(t.l1,0,10000000) &&
  between(t.l2,t.l1,10000000) && [t.r1,t.r2,t.r3].every(x=>between(x,0,1000000));
const cleanTariff = (t) => ({ preset:t.preset, days:t.days,
  ...(t.preset === "custom" ? Object.fromEntries(TARIFF_KEYS.map(k=>[k,t[k]])) : PRESETS[t.preset]) });
function segmentCost(kwh, t) {
  const limits = [Math.min(kwh, t.l1), Math.max(0, Math.min(kwh,t.l2)-t.l1), Math.max(0,kwh-t.l2)];
  const rates = [t.r1, t.r2, t.r3];
  return limits.map((energy, i) => ({ energy, rate:rates[i], cost:energy*rates[i] }));
}
function evaluate(items, t) {
  const usage = items.map(it => ({ full:it.kw*it.q, daily:it.kw*it.q*it.h*it.duty/100 }));
  const full = usage.reduce((sum,it)=>sum+it.full,0);
  const daily = usage.reduce((sum,it)=>sum+it.daily,0);
  const energy = daily * t.days;
  const tiers = segmentCost(energy,t);
  const cost = tiers.reduce((sum,band)=>sum+band.cost,0);
  return { usage, full, daily, energy, tiers, cost };
}
let items = [], tariff = {...DEFAULT}, editing = -1;
try {
  const old = JSON.parse(localStorage.getItem(STORAGE_KEY));
  if (Array.isArray(old?.items)) items = old.items.filter(validItem).map(cleanItem);
  if (validTariff(old?.tariff)) tariff = cleanTariff(old.tariff);
} catch {}
function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({items, tariff})); return true; }
  catch { return false; }
}
function make(tag, label, cls) {
  const el = document.createElement(tag);
  if (label !== undefined) el.textContent = label;
  if (cls) el.className = cls;
  return el;
}
function makeButton(label, fn, ariaLabel) {
  const b = make("button",label);
  b.type="button";
  if (ariaLabel) b.setAttribute("aria-label",ariaLabel);
  b.addEventListener("click",fn);
  return b;
}
function render() {
  const e = evaluate(items,tariff);
  $("total").textContent=rub(e.cost);
  $("period-label").textContent=tariff.days+" ДН.";
  $("power").textContent=of(e.full);
  $("avg-power").textContent=of(e.daily/24);
  $("daily").textContent=of(e.daily);
  $("kwh").textContent=of(e.energy);
  $("perday").textContent=rub(e.cost/tariff.days);
  $("avg").textContent=rub(e.energy > 0 ? e.cost/e.energy : 0);
  $("item-count").textContent=items.length;
  $("demo").hidden=items.length>0;
  $("clear").disabled=!items.length;
  const nodes=items.map((it,i)=>{
    const row=make("article",undefined,"item"), info=make("div");
    const detail=(it.kw<1 ? of(it.kw*1000)+" Вт" : of(it.kw)+" кВт")+
      " × "+it.q+" шт. · "+of(it.h)+" ч/сут. · "+of(it.duty)+"%";
    info.append(make("h3",it.name),make("p",detail));
    const consumption=make("div",of(e.usage[i].daily*tariff.days)+" кВт·ч","consumed");
    consumption.append(make("small",of(e.usage[i].daily)+" кВт·ч/сут."));
    const actions=make("div",undefined,"buttons");
    actions.append(
      makeButton("Изменить",()=>edit(i),"Изменить: "+it.name),
      makeButton("Удалить",()=>remove(i),"Удалить: "+it.name)
    );
    row.append(info,consumption,actions);
    return row;
  });
  $("list").replaceChildren(...(nodes.length ? nodes : [make("p","Пока пусто. Добавь свои приборы или загрузи пример.","empty")]));
  const top=e.usage.reduce((best,d,i)=>best<0 || d.daily>e.usage[best].daily ? i : best,-1);
  $("insight").hidden=!(top>=0 && e.daily>0);
  $("insight").textContent=top>=0 && e.daily>0 ? "Больше всего расходует: "+items[top].name+" · "+Math.round(e.usage[top].daily/e.daily*100)+"% от общего расхода." : "";
  $("tiers").replaceChildren(...e.tiers.map((x,i)=>{
    const row=make("div",undefined,"tier");
    const qty=make("span", (i+1)+"-й · "+of(x.energy)+" × "+rub(x.rate)+" ₽");
    qty.prepend(make("i",undefined,"swatch "+BANDS[i]),document.createTextNode(" "));
    row.append(qty,make("b",rub(x.cost)+" ₽"));
    return row;
  }));
  $("bar").replaceChildren(...e.tiers.map((x,i)=>{
    const segment=make("i",undefined,"segment "+BANDS[i]);
    segment.style.width=(e.cost ? x.cost/e.cost*100 : 0)+"%";
    return segment;
  }));
  if (!save()) backupStatus("Браузер заблокировал автосохранение. Скачай копию, чтобы не потерять расчёт.");
}
function setError(text="", fields=[]) {
  $("tariff-error").textContent=text;
  $("tariff-error").hidden=!text;
  ["days",...TARIFF_KEYS].forEach(k=>fields.includes(k)?$(k).setAttribute("aria-invalid","true"):$(k).removeAttribute("aria-invalid"));
}
function syncTariff() {
  $("days").value=tariff.days;
  $("preset").value=tariff.preset;
  $("l2b").textContent=of(tariff.l2);
  for (const k of TARIFF_KEYS) {
    $(k).value=tariff[k];
    $(k).readOnly=tariff.preset!=="custom";
  }
  setError();
}
function readTariff() {
  const candidate={...tariff};
  for (const k of ["days",...TARIFF_KEYS]) candidate[k]=$(k).valueAsNumber;
  const bad=["days",...TARIFF_KEYS].filter(k=>!$(k).validity.valid);
  if (bad.length) return setError("Проверь поля: дни от 1 до 366, пороги и ставки неотрицательные. Пока показан предыдущий расчёт.",bad);
  if (candidate.l1>candidate.l2) return setError("Второй порог не может быть меньше первого. Пока показан предыдущий расчёт.",["l1","l2"]);
  if (!validTariff(candidate)) return setError("Проверь настройки. Пока показан предыдущий расчёт.");
  tariff=candidate;
  $("l2b").textContent=of(tariff.l2);
  setError();
  render();
}
$("days").addEventListener("input",readTariff);
TARIFF_KEYS.forEach(k=>$(k).addEventListener("input",readTariff));
$("preset").addEventListener("change",()=>{
  const preset=$("preset").value;
  tariff={...tariff,preset,...(PRESETS[preset]||{})};
  syncTariff();
  render();
});
function resetForm() {
  $("form").reset();
  editing=-1;
  $("form-title").textContent="Добавить прибор";
  $("add").textContent="Добавить прибор";
  $("cancel").hidden=true;
}
function edit(i) {
  const it=items[i];
  editing=i;
  $("name").value=it.name;
  $("pu").value=it.kw>=1 ? "кВт" : "Вт";
  $("pu").dispatchEvent(new Event("change"));
  $("pw").value=Number((it.kw>=1 ? it.kw : it.kw*1000).toPrecision(12));
  $("hrs").value=it.h;
  $("qty").value=it.q;
  $("duty").value=it.duty;
  $("form-title").textContent="Изменить прибор";
  $("add").textContent="Сохранить прибор";
  $("cancel").hidden=false;
  $("name").focus();
}
function remove(i) {
  items.splice(i,1);
  if(editing===i)resetForm();
  else if(editing>i)editing--;
  render();
  const next = $("list").querySelectorAll("button")[Math.min(i,items.length-1)*2];
  (next||$("demo")).focus();
}
$("form").addEventListener("submit",event=>{
  event.preventDefault();
  const it={name:$("name").value.trim()||"Прибор",kw:$("pw").valueAsNumber/($("pu").value==="Вт"?1000:1),
    h:$("hrs").valueAsNumber,q:$("qty").valueAsNumber,duty:$("duty").valueAsNumber};
  if(!validItem(it)) { $("pw").setCustomValidity("Укажи мощность от 0,001 Вт до 20 000 кВт."); $("pw").reportValidity(); return; }
  if(editing<0) items.push(it);
  else items[editing]=it;
  resetForm();
  render();
  $("name").focus();
});
$("pw").addEventListener("input",()=> $("pw").setCustomValidity(""));
$("pu").addEventListener("change",()=>{
  $("pw").setCustomValidity("");
  $("pw").min=$("pu").value==="Вт" ? "0.001" : "0.000001";
  $("pw").max=$("pu").value==="Вт" ? "20000000" : "20000";
});
$("cancel").addEventListener("click",()=>{resetForm();$("pu").dispatchEvent(new Event("change"));$("name").focus()});
$("form").addEventListener("reset",()=>{
  $("pw").min="0.001";$("pw").max="20000000";$("pw").setCustomValidity("");
});
const resetUnit=()=>$("pu").dispatchEvent(new Event("change"));
$("clear").addEventListener("click",()=>{
  if(items.length && confirm("Удалить все приборы из списка?")){items=[];resetForm();render();$("demo").focus()}
});
$("demo").addEventListener("click",()=>{
  if(items.length)return;
  items=[{name:"Конвекторы",kw:0.35,h:8,q:2,duty:100}];
  render();
  $("list").querySelector("button")?.focus();
});
for (const [name,power,h,unit] of QUICK) {
  $("chips").append(makeButton(name,()=>{
    resetForm();
    $("name").value=name;
    $("pu").value=unit;
    resetUnit();
    $("pw").value=power;
    $("hrs").value=h;
    $("hrs").focus();
  }));
}
function backupStatus(text,bad=false){
  const node=$("backup-status");
  node.hidden=false;
  node.className=bad?"error":"hint";
  node.textContent=text;
}
$("export").addEventListener("click",()=>{
  const blob=new Blob([JSON.stringify({version:1,items,tariff},null,2)],{type:"application/json"});
  const link=make("a");
  link.href=URL.createObjectURL(blob);
  link.download="energy-calc-"+new Date().toISOString().slice(0,10)+".json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
});
$("import").addEventListener("click",()=>$("backup").click());
$("backup").addEventListener("change",async()=>{
  const file=$("backup").files[0];
  $("backup").value="";
  if(!file)return;
  try {
    if(file.size>2_000_000) throw new Error();
    const data=JSON.parse(await file.text());
    if(!data || data.version!==1 || !Array.isArray(data.items) ||
      !data.items.every(validItem) || !validTariff(data.tariff)) throw new Error();
    if(!confirm("Заменить текущий список и тариф данными из копии?"))return;
    items=data.items.map(cleanItem);
    tariff=cleanTariff(data.tariff);
    resetForm();syncTariff();render();
    if(save())backupStatus("Копия загружена.");
  } catch { backupStatus("Не удалось прочитать копию. Выбери JSON, скачанный из Energy Calc. Текущий расчёт сохранён.",true); }
});
syncTariff();
render();
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
}
