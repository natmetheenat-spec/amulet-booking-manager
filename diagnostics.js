/* Read-only diagnostics for existing Amulet Booking Manager databases.
   Never opens an unlisted database, never upgrades a database, and never reads customer records. */
(() => {
  'use strict';

  const EXPECTED_DATABASES = ['amulet-booking-manager', 'amulet-booking-manager-v2'];

  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const addLine = (parent, label, value) => {
    const p = element('p', 'muted');
    const strong = element('strong', '', label + ': ');
    p.append(strong, document.createTextNode(String(value)));
    parent.append(p);
  };

  // Open only a database returned by indexedDB.databases(). If it disappears
  // between listing and opening, abort the upgrade event so no empty DB is created.
  const openExistingDatabase = (name, version) => new Promise((resolve, reject) => {
    const request = version
      ? indexedDB.open(name, version)
      : indexedDB.open(name);
    let vanished = false;
    request.onupgradeneeded = () => {
      vanished = true;
      try { request.transaction && request.transaction.abort(); } catch (_) {}
    };
    request.onsuccess = () => {
      if (vanished) {
        request.result.close();
        reject(new Error('ฐานข้อมูลเปลี่ยนแปลงระหว่างตรวจสอบ จึงหยุดเพื่อป้องกันการสร้างฐานข้อมูลใหม่'));
        return;
      }
      resolve(request.result);
    };
    request.onerror = () => reject(vanished
      ? new Error('ฐานข้อมูลเดิมไม่อยู่แล้ว จึงไม่ได้สร้างฐานข้อมูลใหม่')
      : (request.error || new Error('เปิดฐานข้อมูลเพื่ออ่านไม่สำเร็จ')));
    request.onblocked = () => reject(new Error('มีแท็บอื่นกำลังใช้งานฐานข้อมูล กรุณาปิดแท็บซ้ำแล้วลองอีกครั้ง'));
  });

  const countStore = (database, name) => new Promise((resolve, reject) => {
    let request;
    try {
      request = database.transaction(name, 'readonly').objectStore(name).count();
    } catch (error) {
      reject(error);
      return;
    }
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('นับรายการในตาราง ' + name + ' ไม่สำเร็จ'));
  });

  const runCheck = async (output, button) => {
    output.replaceChildren(element('p', 'muted', 'กำลังตรวจสอบรายชื่อฐานข้อมูลที่มีอยู่ โดยไม่สร้างฐานข้อมูลใหม่…'));
    button.disabled = true;
    try {
      if (!indexedDB || typeof indexedDB.databases !== 'function') {
        throw new Error('เบราว์เซอร์นี้ไม่รองรับการตรวจรายชื่อฐานข้อมูลอย่างปลอดภัย จึงไม่ได้เปิดฐานข้อมูลใด ๆ');
      }

      const listed = await indexedDB.databases();
      const existing = listed.filter(info => info && EXPECTED_DATABASES.includes(info.name));
      if (!existing.length) {
        output.replaceChildren(element('p', 'muted', 'ไม่พบฐานข้อมูลเดิมตามชื่อที่ระบบรู้จัก จึงไม่ได้สร้างฐานข้อมูลใหม่หรือแก้ไขข้อมูลใด ๆ'));
        return;
      }

      output.replaceChildren();
      for (const info of existing) {
        let database;
        try {
          database = await openExistingDatabase(info.name, info.version);
          const names = Array.from(database.objectStoreNames);
          const section = element('div', 'panel');
          section.append(element('h3', '', 'ฐานข้อมูลที่พบ'));
          addLine(section, 'ชื่อฐานข้อมูล', database.name);
          addLine(section, 'เวอร์ชัน', database.version);
          addLine(section, 'ตาราง', names.length ? names.join(', ') : 'ไม่พบตาราง');

          if (names.length) {
            const counts = await Promise.all(names.map(async name => ({
              name,
              count: await countStore(database, name)
            })));
            counts.forEach(item => addLine(section, 'จำนวน ' + item.name, item.count + ' รายการ'));
          }
          section.append(element('p', 'muted', 'อ่านเฉพาะโครงสร้างและจำนวนรายการ ไม่อ่านชื่อ เบอร์โทร หรือรายละเอียดลูกค้า'));
          output.append(section);
        } catch (error) {
          const section = element('div', 'panel');
          section.append(element('p', 'muted', (info.name || 'ฐานข้อมูล') + ': ' + (error && error.message ? error.message : String(error))));
          output.append(section);
        } finally {
          if (database) database.close();
        }
      }
      output.append(element('p', 'muted', 'เสร็จสิ้น: ใช้ธุรกรรม readonly เท่านั้น ไม่มีการแก้ไขหรือลบข้อมูล'));
    } catch (error) {
      output.replaceChildren(element('p', 'muted', error && error.message ? error.message : String(error)));
    } finally {
      button.disabled = false;
    }
  };

  const mount = () => {
    const view = document.getElementById('view');
    const welcome = view && view.querySelector('.welcome');
    if (!welcome || view.querySelector('[data-database-diagnostics]')) return;

    const host = element('section', 'panel');
    host.dataset.databaseDiagnostics = 'true';
    host.append(
      element('h3', '', 'ตรวจสอบฐานข้อมูลเดิม'),
      element('p', 'muted', 'ตรวจสอบฐานข้อมูลที่มีอยู่ในโทรศัพท์ โดยไม่เปลี่ยนแปลงข้อมูล'),
    );
    const button = element('button', 'btn light block', 'ตรวจสอบข้อมูลเดิมในเครื่อง');
    button.type = 'button';
    const output = element('div', '');
    output.setAttribute('aria-live', 'polite');
    button.addEventListener('click', () => runCheck(output, button));
    host.append(button, output);
    welcome.insertAdjacentElement('afterend', host);
  };

  const observer = new MutationObserver(mount);
  observer.observe(document.body, { childList: true, subtree: true });
  mount();
})();