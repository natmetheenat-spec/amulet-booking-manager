/* Local data protection and backup utilities. No data leaves this device. */
(() => {
  'use strict';
  const STORE_NAMES = ['centers','customers','amulets','campaigns','orders','payments','expenses','refunds','auditLogs','settings'];
  let dbRef = null;
  let idleTimer = null;
  let lockLayer = null;
  const $x = id => document.getElementById(id);
  const reqPromise = req => new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const txDone = tx => new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Transaction aborted'));});
  const getAll = name => reqPromise(dbRef.transaction(name,'readonly').objectStore(name).getAll());
  const put = (name,value) => reqPromise(dbRef.transaction(name,'readwrite').objectStore(name).put(value));
  const get = (name,key) => reqPromise(dbRef.transaction(name,'readonly').objectStore(name).get(key));
  const esc = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function notice(title,body){const d=document.createElement('dialog');d.className='modal';d.innerHTML='<div class="message-content"><h2>'+esc(title)+'</h2><p style="white-space:pre-wrap">'+esc(body)+'</p><button class="primary-button full">รับทราบ</button></div>';document.body.append(d);d.querySelector('button').onclick=()=>{d.close();d.remove();};d.showModal();}
  async function audit(action,detail=''){try{await put('auditLogs',{id:crypto.randomUUID(),action,detail,at:Date.now()});}catch(e){console.warn('audit log failed',e);}}
  async function backup(){
    const data={}; for(const name of STORE_NAMES)data[name]=await getAll(name);
    const payload={format:'amulet-booking-manager-backup',version:2,exportedAt:new Date().toISOString(),data};
    const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='amulet-booking-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
    await audit('backup_export','ส่งออกข้อมูลสำรอง');
    notice('สำรองข้อมูลแล้ว','ไฟล์สำรองถูกดาวน์โหลดลงในโทรศัพท์\nเก็บไฟล์นี้ไว้ในที่ปลอดภัย และทำสำรองเป็นประจำ');
  }
  async function restore(file){
    let parsed;try{parsed=JSON.parse(await file.text());}catch{throw new Error('ไฟล์ไม่ใช่ JSON ที่อ่านได้');}
    if(parsed?.format!=='amulet-booking-manager-backup'||!parsed.data||!Array.isArray(parsed.data.centers))throw new Error('รูปแบบไฟล์สำรองไม่ถูกต้อง');
    const currentCenters=await getAll('centers');const knownCenters=new Set(currentCenters.map(x=>x.id));
    const incomingCenters=parsed.data.centers;const incomingIds=new Set(incomingCenters.map(x=>x.id));
    const counts={};
    for(const name of STORE_NAMES){
      if(name==='settings')continue; // Never overwrite device PIN/security settings from a backup.
      const rows=Array.isArray(parsed.data[name])?parsed.data[name]:[];
      const safe=rows.filter(row=>row&&typeof row==='object'&&typeof row.id==='string'&&
        (name==='centers'||(name==='auditLogs'&&!row.centerId)||(typeof row.centerId==='string'&&(knownCenters.has(row.centerId)||incomingIds.has(row.centerId)))));
      const tx=dbRef.transaction(name,'readwrite');const store=tx.objectStore(name);let inserted=0;
      for(const row of safe){
        const check=store.get(row.id);
        check.onsuccess=()=>{if(check.result===undefined){store.add(row);inserted++;}};
      }
      await txDone(tx);counts[name]=inserted;
    }
    await audit('backup_restore',JSON.stringify(counts));
    return counts;
  }
  function bytesToHex(bytes){return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');}
  async function derive(pin,salt){
    const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
    return bytesToHex(await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:180000,hash:'SHA-256'},material,256));
  }
  function makeLockLayer(){
    if(lockLayer)return lockLayer;
    lockLayer=document.createElement('div');lockLayer.id='appLockLayer';
    lockLayer.style.cssText='position:fixed;inset:0;z-index:99999;background:#132b46;display:none;align-items:center;justify-content:center;padding:24px;color:white;font-family:system-ui';
    lockLayer.innerHTML='<form style="width:100%;max-width:340px;background:white;color:#18283a;border-radius:18px;padding:24px"><h2 style="margin:0 0 8px;color:#132b46">ปลดล็อกแอป</h2><p style="font-size:13px;color:#718096">กรอกรหัส PIN เพื่อเข้าใช้งานข้อมูล</p><input id="unlockPin" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="current-password" placeholder="PIN 6 หลัก" required style="width:100%;padding:14px;border:1px solid #dce2e9;border-radius:10px;font-size:20px;letter-spacing:8px;text-align:center"><p id="unlockError" style="color:#b44;font-size:12px;min-height:18px"></p><button class="primary-button full" type="submit">ปลดล็อก</button></form>';
    document.body.append(lockLayer);
    lockLayer.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();const pin=$x('unlockPin').value;const cfg=await get('settings','security.pin.v1');if(!cfg)return;const digest=await derive(pin,Uint8Array.from(cfg.salt.match(/.{2}/g),x=>parseInt(x,16)));if(digest===cfg.hash){lockLayer.style.display='none';$x('unlockPin').value='';$x('unlockError').textContent='';armIdle();await audit('app_unlock','ปลดล็อกแอป');}else{$x('unlockError').textContent='PIN ไม่ถูกต้อง';$x('unlockPin').value='';}});
    return lockLayer;
  }
  async function lock(){
    const cfg=await get('settings','security.pin.v1');if(!cfg)return;
    clearTimeout(idleTimer);makeLockLayer().style.display='flex';$x('unlockPin').focus();
  }
  function armIdle(){clearTimeout(idleTimer);idleTimer=setTimeout(lock,5*60*1000);}
  async function setupPin(){
    const current=await get('settings','security.pin.v1');
    const first=prompt(current?'ตั้ง PIN ใหม่ 6 หลัก (ยกเลิกเพื่อไม่เปลี่ยน)':'ตั้ง PIN 6 หลักสำหรับล็อกแอป');
    if(first===null)return;
    if(!/^\d{6}$/.test(first)){notice('PIN ไม่ถูกต้อง','กรุณากำหนดตัวเลข 6 หลัก');return;}
    const confirmPin=prompt('กรอก PIN 6 หลักอีกครั้ง');
    if(confirmPin!==first){notice('PIN ไม่ตรงกัน','ยังไม่ได้เปลี่ยน PIN');return;}
    const salt=crypto.getRandomValues(new Uint8Array(16));const hash=await derive(first,salt);
    await put('settings',{id:'security.pin.v1',salt:bytesToHex(salt),hash,updatedAt:Date.now()});
    await audit(current?'pin_change':'pin_enable','ตั้งค่า PIN');
    notice('บันทึก PIN แล้ว','ระบบจะล็อกอัตโนมัติเมื่อไม่มีการใช้งาน 5 นาที และเมื่อเปิดแอปใหม่');
    await lock();
  }
  async function disablePin(){
    const cfg=await get('settings','security.pin.v1');if(!cfg){notice('ยังไม่ได้เปิด PIN','');return;}
    const pin=prompt('กรอก PIN ปัจจุบันเพื่อปิดระบบล็อก');
    if(pin===null)return;
    if(await derive(pin,Uint8Array.from(cfg.salt.match(/.{2}/g),x=>parseInt(x,16)))!==cfg.hash){notice('PIN ไม่ถูกต้อง','ไม่สามารถปิดระบบล็อกได้');return;}
    const tx=dbRef.transaction('settings','readwrite');tx.objectStore('settings').delete('security.pin.v1');await txDone(tx);
    await audit('pin_disable','ปิด PIN');notice('ปิด PIN แล้ว','ข้อมูลยังคงอยู่ใน IndexedDB และไม่ได้ถูกเข้ารหัสด้วย PIN');
  }
  function addTools(){
    const dashboard=$x('dashboardScreen');if(!dashboard||$x('dataSafetyTools'))return;
    const section=document.createElement('section');section.id='dataSafetyTools';section.style.cssText='margin-top:22px;border:1px solid #e7ebf0;border-radius:14px;padding:14px';
    section.innerHTML='<div class="section-heading"><h2>ความปลอดภัยและข้อมูล</h2><span class="count">ในเครื่องนี้</span></div><p style="font-size:11px;color:#718096;line-height:1.6">ข้อมูลเก็บอยู่ในเบราว์เซอร์เครื่องนี้ สำรองไฟล์ไว้ก่อนเปลี่ยนเครื่องหรือล้างข้อมูลเว็บไซต์</p><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button type="button" class="secondary-button" id="exportBackupBtn">สำรองข้อมูล</button><button type="button" class="secondary-button" id="importBackupBtn">กู้คืน / รวมข้อมูล</button><button type="button" class="secondary-button" id="pinSetupBtn">ตั้ง / เปลี่ยน PIN</button><button type="button" class="secondary-button" id="pinDisableBtn">ปิด PIN</button></div><input id="backupFileInput" type="file" accept="application/json,.json" hidden><p style="font-size:10px;color:#9aa4af;margin:10px 0 0">การกู้คืนจะรวมรายการด้วยรหัสเดิม ไม่ลบข้อมูลในเครื่อง และไม่ทับค่าความปลอดภัยของเครื่องนี้</p>';
    dashboard.append(section);
    $x('exportBackupBtn').onclick=()=>backup().catch(e=>notice('สำรองข้อมูลไม่สำเร็จ',e.message));
    $x('importBackupBtn').onclick=()=>$x('backupFileInput').click();
    $x('backupFileInput').onchange=async e=>{const file=e.target.files?.[0];if(!file)return;if(!confirm('ระบบจะรวมรายการจากไฟล์สำรองเข้ากับข้อมูลในเครื่อง โดยไม่ลบข้อมูลเดิม ดำเนินการหรือไม่?'))return;try{const result=await restore(file);notice('กู้คืนข้อมูลเสร็จแล้ว',Object.entries(result).map(([k,v])=>k+': '+v+' รายการ').join('\n')+'\nกรุณากลับไปหน้ารายการหัวศูนย์เพื่อตรวจสอบ');}catch(err){notice('กู้คืนไม่สำเร็จ',err.message);}finally{e.target.value='';}};
    $x('pinSetupBtn').onclick=()=>setupPin().catch(e=>notice('ตั้ง PIN ไม่สำเร็จ',e.message));
    $x('pinDisableBtn').onclick=()=>disablePin().catch(e=>notice('ปิด PIN ไม่สำเร็จ',e.message));
  }
  async function init(){
    dbRef=window.appDatabase;if(!dbRef)return;
    addTools();makeLockLayer();
    const cfg=await get('settings','security.pin.v1');if(cfg)await lock();
    ['pointerdown','keydown','touchstart'].forEach(evt=>document.addEventListener(evt,()=>{if(lockLayer?.style.display!=='flex')armIdle();},{passive:true}));
  }
  window.addEventListener('appdbready',init,{once:true});
  if(window.appDatabase)init();
})();