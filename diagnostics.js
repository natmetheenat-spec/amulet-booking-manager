/* Read-only local database diagnostics. This file never writes or deletes records. */
(() => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary-button full';
  button.id = 'databaseCheckBtn';
  button.textContent = 'ตรวจสอบข้อมูลเดิมในเครื่อง';
  button.style.marginTop = '14px';

  const panel = document.createElement('section');
  panel.id = 'databaseCheckPanel';
  panel.className = 'privacy-note';
  panel.style.display = 'none';
  panel.style.marginTop = '12px';
  panel.setAttribute('aria-live', 'polite');

  const centerScreen = document.getElementById('centerScreen');
  const addButton = document.getElementById('addCenterBtn');
  if (!centerScreen || !addButton) return;
  addButton.insertAdjacentElement('afterend', button);
  button.insertAdjacentElement('afterend', panel);

  const line = (label, value) => {
    const p = document.createElement('p');
    p.style.margin = '6px 0';
    const strong = document.createElement('strong');
    strong.textContent = label + ': ';
    p.append(strong, document.createTextNode(String(value)));
    return p;
  };

  button.addEventListener('click', async () => {
    panel.replaceChildren();
    panel.style.display = 'block';
    const heading = document.createElement('strong');
    heading.textContent = 'ผลตรวจฐานข้อมูล (อ่านอย่างเดียว)';
    panel.append(heading, line('สถานะ', 'กำลังตรวจสอบฐานข้อมูลเดิมโดยตรง…'));
    button.disabled = true;
    let database = null;
    try {
      database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('amulet-booking-manager');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('เปิดฐานข้อมูลเดิมไม่สำเร็จ'));
        request.onblocked = () => reject(new Error('มีแท็บอื่นกำลังใช้งานฐานข้อมูล กรุณาปิดแท็บเว็บนี้ที่เปิดซ้ำ แล้วลองอีกครั้ง'));
      });
      panel.replaceChildren(heading);
      panel.append(
        line('ชื่อฐานข้อมูล', database.name),
        line('เวอร์ชันฐานข้อมูล', database.version),
        line('ตารางที่พบ', Array.from(database.objectStoreNames).join(', ') || 'ไม่พบตาราง')
      );
      const names = Array.from(database.objectStoreNames);
      if (!names.length) {
        panel.append(line('ผลตรวจ', 'พบฐานข้อมูล แต่ไม่มีตารางข้อมูล'));
      } else {
        const counts = await Promise.all(names.map(name => new Promise((resolve, reject) => {
          const tx = database.transaction(name, 'readonly');
          const request = tx.objectStore(name).count();
          request.onsuccess = () => resolve({ name, count: request.result });
          request.onerror = () => reject(request.error || new Error('อ่านตาราง ' + name + ' ไม่สำเร็จ'));
        })));
        counts.forEach(item => panel.append(line('จำนวน ' + item.name, item.count + ' รายการ')));
        if (names.includes('centers')) {
          const tx = database.transaction('centers', 'readonly');
          const request = tx.objectStore('centers').getAll();
          const centers = await new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result || []);
            request.onerror = () => reject(request.error || new Error('อ่านรายชื่อหัวศูนย์ไม่สำเร็จ'));
          });
          panel.append(line('หัวศูนย์ที่พบ', centers.length ? centers.map(c => c.name || '(ไม่มีชื่อ)').join(' / ') : 'ตาราง centers ว่าง'));
        } else {
          panel.append(line('หัวศูนย์ที่พบ', 'ไม่มีตาราง centers ในฐานข้อมูลนี้'));
        }
      }
      if (navigator.storage && navigator.storage.estimate) {
        const estimate = await navigator.storage.estimate();
        panel.append(line('พื้นที่จัดเก็บรวมของเว็บไซต์', Math.round((estimate.usage || 0) / 1024) + ' kB'));
      }
      panel.append(line('ข้อควรทราบ', 'ตรวจด้วยโหมดอ่านอย่างเดียว ไม่มีการแก้ไขหรือลบข้อมูล'));
    } catch (error) {
      panel.replaceChildren(heading, line('เกิดข้อผิดพลาด', error && error.message ? error.message : String(error)));
    } finally {
      if (database) database.close();
      button.disabled = false;
    }
  });
})();