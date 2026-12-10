/* Center expenses and refund ledger. Refunds are negative payment entries to preserve a single cash ledger. */
(() => {
 'use strict';
 let db=null, observer=null;
 const $=id=>document.getElementById(id);
 const req=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
 const txDone=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('ยกเลิกรายการ'));});
 const center=()=>window.getActiveCenterId?.();
 const all=(store)=>req(db.transaction(store,'readonly').objectStore(store).index('centerId').getAll(center()));
 const put=(store,row)=>req(db.transaction(store,'readwrite').objectStore(store).put(row));
 const money=n=>Number(n||0).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2});
 const today=()=>new Date().toISOString().slice(0,10);
 function msg(title,body){alert(title+'\n\n'+body);}
 async function audit(action,detail){try{await put('auditLogs',{id:crypto.randomUUID(),centerId:center(),action,detail,at:Date.now()});}catch(e){console.warn(e);}}
 function addPanel(){
  const screen=$('financeScreen');if(!screen||$('extraFinancePanel'))return;
  const panel=document.createElement('section');panel.id='extraFinancePanel';panel.style.cssText='margin-top:24px;border-top:1px solid #e7ebf0;padding-top:18px';
  panel.innerHTML='<div class="section-heading"><h2>ค่าใช้จ่ายของหัวศูนย์</h2><button type="button" class="primary-button" id="addExpenseBtn">＋ เพิ่มค่าใช้จ่าย</button></div><div id="expenseList" class="customer-list"></div><p class="customer-footnote">ค่าใช้จ่ายจะถูกนำไปหักในการคำนวณกำไรสุทธิของหัวศูนย์</p><div class="section-heading" style="margin-top:22px"><h2>รายการยกเลิกที่ยังมีเงินรับ</h2></div><div id="cancelledRefundList" class="customer-list"></div>';
  screen.append(panel);
  $('addExpenseBtn').onclick=async()=>{
   const title=prompt('ระบุรายการค่าใช้จ่าย');if(title===null)return;
   const amountText=prompt('จำนวนเงิน (บาท)');if(amountText===null)return;
   const amount=Number(amountText);
   if(!title.trim()||!Number.isFinite(amount)||amount<=0){msg('ข้อมูลไม่ถูกต้อง','กรุณาระบุชื่อรายการและจำนวนเงินมากกว่า 0');return;}
   const date=prompt('วันที่จ่าย (YYYY-MM-DD)',today());if(date===null)return;
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){msg('วันที่ไม่ถูกต้อง','ใช้รูปแบบ YYYY-MM-DD');return;}
   const row={id:crypto.randomUUID(),centerId:center(),title:title.trim(),amount,date,note:'',createdAt:Date.now()};
   try{await put('expenses',row);await audit('expense_add',title.trim()+' '+amount);await render();window.getActiveCenterId&&document.dispatchEvent(new Event('financeextrasupdated'));}
   catch(e){msg('บันทึกไม่สำเร็จ',e.message);}
  };
 }
 async function render(){
  if(!db||!center())return;addPanel();
  const rows=(await all('expenses')).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.createdAt||0)-(a.createdAt||0));
  const list=$('expenseList');if(!list)return;list.replaceChildren();
  if(!rows.length){const e=document.createElement('div');e.className='empty-state';e.textContent='ยังไม่มีค่าใช้จ่าย';list.append(e);}
  for(const row of rows){
   const card=document.createElement('article');card.className='customer-card';
   const info=document.createElement('div');info.className='customer-info';
   const name=document.createElement('strong');name.textContent=row.title+' · ฿'+money(row.amount);
   const date=document.createElement('small');date.textContent='วันที่ '+(row.date||'-');
   info.append(name,date);const del=document.createElement('button');del.className='text-button danger';del.textContent='ลบ';
   del.onclick=async()=>{if(!confirm('ลบค่าใช้จ่ายรายการนี้หรือไม่?'))return;const tx=db.transaction('expenses','readwrite');tx.objectStore('expenses').delete(row.id);await txDone(tx);await audit('expense_delete',row.title);await render();window.refreshDashboard?.();};
   card.append(info,del);list.append(card);
  }
  const allOrders=await all('orders');
  const cancelledList=$('cancelledRefundList');if(cancelledList){cancelledList.replaceChildren();const cancelled=allOrders.filter(o=>o.status==='cancelled');let found=0;for(const order of cancelled){const pays=(await all('payments')).filter(p=>p.orderId===order.id&&p.status!=='void');const net=pays.reduce((s,p)=>s+Number(p.amount||0),0);if(net<=0)continue;found++;const card=document.createElement('article');card.className='order-card';const title=document.createElement('strong');title.textContent=order.orderNo+' · '+order.customerName;const detail=document.createElement('p');detail.textContent='ยกเลิกแล้ว · เงินรับสุทธิ ฿'+money(net);const btn=document.createElement('button');btn.className='text-button danger';btn.textContent='บันทึกคืนเงิน';btn.onclick=()=>refund(order);card.append(title,detail,btn);cancelledList.append(card);}if(!found){const empty=document.createElement('div');empty.className='empty-state';empty.textContent='ไม่มีรายการยกเลิกที่มียอดรับเงินคงเหลือ';cancelledList.append(empty);}}
  const cards=[...$('financeOrderList').querySelectorAll('.order-card')];
  const orders=allOrders.filter(o=>o.status!=='cancelled');
  for(const card of cards){
   const label=card.querySelector('strong')?.textContent||'';
   const order=orders.find(o=>(o.orderNo+' · '+o.customerName)===label);
   if(!order||card.querySelector('[data-refund-order]'))continue;
   const actions=card.querySelector('.customer-actions');if(!actions)continue;
   const btn=document.createElement('button');btn.type='button';btn.className='text-button danger';btn.textContent='退款';btn.dataset.refundOrder=order.id;
   btn.onclick=()=>refund(order);
   actions.append(btn);
  }
 }
 async function refund(order){
  const payments=(await all('payments')).filter(p=>p.orderId===order.id&&p.status!=='void');
  const net=payments.reduce((s,p)=>s+Number(p.amount||0),0);
  if(net<=0){msg('ยังคืนเงินไม่ได้','รายการนี้ไม่มียอดรับเงินจริงคงเหลือ');return;}
  const text=prompt('ยอดคืนเงิน (ไม่เกิน ฿'+money(net)+')');
  if(text===null)return;const amount=Number(text);
  if(!Number.isFinite(amount)||amount<=0||amount>net){msg('ยอดคืนไม่ถูกต้อง','ระบุจำนวนมากกว่า 0 และไม่เกินยอดรับสุทธิ ฿'+money(net));return;}
  const reason=prompt('เหตุผล / หมายเหตุการคืนเงิน','คืนเงินลูกค้า');if(reason===null)return;
  const row={id:crypto.randomUUID(),centerId:center(),orderId:order.id,orderNo:order.orderNo,amount:-amount,paymentDate:today(),method:'refund',note:reason.trim(),status:'received',createdAt:Date.now()};
  try{await put('payments',row);await audit('refund_record',order.orderNo+' '+amount+' '+reason);await window.renderFinance?.();await window.refreshDashboard?.();await render();msg('บันทึกการคืนเงินแล้ว','บันทึกเป็นรายการเงินออก ฿'+money(amount)+' และยอดค้างจะคำนวณใหม่');}
  catch(e){msg('บันทึกคืนเงินไม่สำเร็จ',e.message);}
 }
 function init(){
  db=window.appDatabase;if(!db)return;
  addPanel();
  const screen=$('financeScreen');
  observer=new MutationObserver(()=>{if(!screen.classList.contains('hidden'))render().catch(console.error);});
  observer.observe(screen,{attributes:true,attributeFilter:['class']});
  document.addEventListener('financeextrasupdated',()=>window.refreshDashboard?.());
  document.querySelectorAll('[data-feature="finance"]').forEach(b=>b.addEventListener('click',()=>setTimeout(()=>render().catch(console.error),0)));
 }
 window.addEventListener('appdbready',init,{once:true});if(window.appDatabase)init();
})();