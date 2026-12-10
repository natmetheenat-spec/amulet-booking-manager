const DB_NAME = 'amulet-booking-manager';
const DB_VERSION = 1;
let db;
let activeCenterId = null;

const $ = (id) => document.getElementById(id);
const openRequest = indexedDB.open(DB_NAME, DB_VERSION);
openRequest.onupgradeneeded = (event) => {
  const database = event.target.result;
  if (!database.objectStoreNames.contains('centers')) {
    const store = database.createObjectStore('centers', { keyPath: 'id' });
    store.createIndex('createdAt', 'createdAt');
  }
  // These stores are reserved for the next development stages.
  for (const name of ['customers', 'amulets', 'campaigns', 'orders', 'payments', 'expenses']) {
    if (!database.objectStoreNames.contains(name)) {
      const store = database.createObjectStore(name, { keyPath: 'id' });
      store.createIndex('centerId', 'centerId');
    }
  }
};
openRequest.onsuccess = (event) => { db = event.target.result; renderCenters(); };
openRequest.onerror = () => showMessage('เปิดฐานข้อมูลไม่ได้', 'เบราว์เซอร์ไม่อนุญาตให้สร้างฐานข้อมูลภายในเครื่อง กรุณาลองเปิดด้วย Chrome รุ่นปัจจุบัน');

function transaction(storeName, mode = 'readonly') {
  return db.transaction(storeName, mode).objectStore(storeName);
}
function getAllCenters() {
  return new Promise((resolve, reject) => {
    const req = transaction('centers').getAll();
    req.onsuccess = () => resolve(req.result.sort((a,b) => a.name.localeCompare(b.name, 'th')));
    req.onerror = () => reject(req.error);
  });
}
function saveCenter(center) {
  return new Promise((resolve, reject) => {
    const req = transaction('centers', 'readwrite').put(center);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}
async function renderCenters() {
  if (!db) return;
  const centers = await getAllCenters();
  $('centerCount').textContent = `${centers.length} ศูนย์`;
  const list = $('centerList');
  list.replaceChildren();
  if (!centers.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = '<div class="empty-icon">◈</div><strong>ยังไม่มีหัวศูนย์จอง</strong><p>เริ่มต้นโดยกดปุ่ม “เพิ่มหัวศูนย์จอง” ด้านล่าง</p>';
    list.append(empty);
    return;
  }
  centers.forEach((center) => {
    const card = document.createElement('article');
    card.className = 'center-card';
    const symbol = document.createElement('div'); symbol.className = 'center-symbol'; symbol.textContent = 'ศ';
    const info = document.createElement('div'); info.className = 'center-info';
    const name = document.createElement('strong'); name.textContent = center.name;
    const note = document.createElement('small'); note.textContent = center.note || 'หัวศูนย์จองส่วนตัว';
    info.append(name, note);
    const button = document.createElement('button'); button.className = 'open-center'; button.textContent = 'เข้าใช้งาน';
    button.addEventListener('click', () => openCenter(center));
    card.append(symbol, info, button); list.append(card);
  });
}
function openCenter(center) {
  activeCenterId = center.id;
  $('activeCenterName').textContent = center.name;
  $('todayLabel').textContent = new Intl.DateTimeFormat('th-TH', { dateStyle: 'full' }).format(new Date());
  showScreen('dashboardScreen');
  refreshDashboard();
}
function refreshDashboard() {
  // Booking and accounting totals remain zero until their transaction screens are implemented.
  ['bookingTotal','receivedTotal','outstandingTotal','profitTotal'].forEach(id => $(id).textContent = '฿0');
}
function showMessage(title, body) {
  $('messageTitle').textContent = title; $('messageBody').textContent = body;
  $('messageDialog').showModal();
}
$('addCenterBtn').addEventListener('click', () => { $('centerForm').reset(); $('centerDialog').showModal(); $('centerName').focus(); });
$('closeDialog').addEventListener('click', () => $('centerDialog').close());
$('cancelDialog').addEventListener('click', () => $('centerDialog').close());
$('messageOk').addEventListener('click', () => $('messageDialog').close());
$('centerForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = $('centerName').value.trim();
  if (!name) return;
  const center = { id: crypto.randomUUID(), name, note: $('centerNote').value.trim(), createdAt: Date.now() };
  try { await saveCenter(center); $('centerDialog').close(); await renderCenters(); }
  catch { showMessage('บันทึกไม่สำเร็จ', 'ไม่สามารถบันทึกหัวศูนย์ได้ กรุณาลองอีกครั้ง'); }
});
$('backToCenters').addEventListener('click', () => { activeCenterId = null; showScreen('centerScreen'); renderCenters(); });
let editingCustomerId = null;
function customerStore(mode = 'readonly') { return transaction('customers', mode); }
function getCustomersForCenter() {
  return new Promise((resolve, reject) => {
    const req = customerStore().index('centerId').getAll(activeCenterId);
    req.onsuccess = () => resolve(req.result.sort((a,b) => a.name.localeCompare(b.name, 'th')));
    req.onerror = () => reject(req.error);
  });
}
function saveCustomer(customer) {
  return new Promise((resolve, reject) => {
    const req = customerStore('readwrite').put(customer);
    req.onsuccess = () => resolve(); req.onerror = () => reject(req.error);
  });
}
function deleteCustomer(id) {
  return new Promise((resolve, reject) => {
    const req = customerStore('readwrite').delete(id);
    req.onsuccess = () => resolve(); req.onerror = () => reject(req.error);
  });
}
function showScreen(id) {
  ['centerScreen','dashboardScreen','customerScreen','amuletScreen'].forEach(screenId => $(screenId).classList.toggle('hidden', screenId !== id));
}
async function renderCustomers() {
  if (!db || !activeCenterId) return;
  const query = $('customerSearch').value.trim().toLocaleLowerCase('th');
  const customers = await getCustomersForCenter();
  const filtered = customers.filter(c => [c.name,c.phone,c.lineId,c.note].some(v => String(v || '').toLocaleLowerCase('th').includes(query)));
  $('customerCount').textContent = `${filtered.length} ราย`;
  const list = $('customerList'); list.replaceChildren();
  if (!filtered.length) {
    const empty = document.createElement('div'); empty.className = 'empty-state';
    const strong = document.createElement('strong'); strong.textContent = query ? 'ไม่พบข้อมูลที่ค้นหา' : 'ยังไม่มีรายชื่อลูกค้า';
    const p = document.createElement('p'); p.textContent = query ? 'ลองค้นหาด้วยชื่อหรือเบอร์โทรศัพท์อีกครั้ง' : 'กด “เพิ่มลูกค้า” เพื่อเริ่มบันทึกทะเบียนลูกค้า';
    empty.append(strong,p); list.append(empty); return;
  }
  filtered.forEach(customer => {
    const card = document.createElement('article'); card.className = 'customer-card';
    const info = document.createElement('div'); info.className = 'customer-info';
    const name = document.createElement('strong'); name.textContent = customer.name;
    const details = document.createElement('small'); details.textContent = [customer.phone, customer.lineId ? `LINE: ${customer.lineId}` : ''].filter(Boolean).join(' · ') || 'ยังไม่ได้ระบุช่องทางติดต่อ';
    info.append(name,details);
    if (customer.note) { const note = document.createElement('p'); note.textContent = customer.note; info.append(note); }
    const actions = document.createElement('div'); actions.className = 'customer-actions';
    const edit = document.createElement('button'); edit.className = 'text-button'; edit.textContent = 'แก้ไข'; edit.addEventListener('click', () => openCustomerDialog(customer));
    const remove = document.createElement('button'); remove.className = 'text-button danger'; remove.textContent = 'ลบ'; remove.addEventListener('click', async () => {
      if (!confirm(`ต้องการลบข้อมูลลูกค้า “${customer.name}” หรือไม่?`)) return;
      try { await deleteCustomer(customer.id); await renderCustomers(); }
      catch { showMessage('ลบข้อมูลไม่สำเร็จ', 'กรุณาลองอีกครั้ง'); }
    });
    actions.append(edit,remove); card.append(info,actions); list.append(card);
  });
}
function openCustomerDialog(customer = null) {
  editingCustomerId = customer?.id || null;
  $('customerForm').reset();
  $('customerDialogTitle').textContent = customer ? 'แก้ไขข้อมูลลูกค้า' : 'เพิ่มลูกค้า';
  if (customer) {
    $('customerName').value = customer.name || ''; $('customerPhone').value = customer.phone || '';
    $('customerLine').value = customer.lineId || ''; $('customerNote').value = customer.note || '';
  }
  $('customerDialog').showModal();
}
$('backToDashboard').addEventListener('click', () => showScreen('dashboardScreen'));
$('addCustomerBtn').addEventListener('click', () => openCustomerDialog());
$('closeCustomerDialog').addEventListener('click', () => $('customerDialog').close());
$('cancelCustomerDialog').addEventListener('click', () => $('customerDialog').close());
$('customerSearch').addEventListener('input', renderCustomers);
$('customerForm').addEventListener('submit', async event => {
  event.preventDefault();
  const name = $('customerName').value.trim();
  if (!name || !activeCenterId) return;
  const customer = { id: editingCustomerId || crypto.randomUUID(), centerId: activeCenterId, name,
    phone: $('customerPhone').value.trim(), lineId: $('customerLine').value.trim(), note: $('customerNote').value.trim(),
    createdAt: editingCustomerId ? undefined : Date.now(), updatedAt: Date.now() };
  if (editingCustomerId) {
    const existing = (await getCustomersForCenter()).find(c => c.id === editingCustomerId);
    customer.createdAt = existing?.createdAt || Date.now();
  }
  try { await saveCustomer(customer); $('customerDialog').close(); await renderCustomers(); }
  catch { showMessage('บันทึกไม่สำเร็จ', 'ไม่สามารถบันทึกข้อมูลลูกค้าได้ กรุณาลองอีกครั้ง'); }
});
document.querySelectorAll('[data-feature]').forEach(button => button.addEventListener('click', async () => {
  if (button.dataset.feature === 'customers') {
    $('customerCenterLabel').textContent = `หัวศูนย์: ${$('activeCenterName').textContent}`;
    $('customerSearch').value = ''; showScreen('customerScreen'); await renderCustomers(); return;
  }
  if (button.dataset.feature === 'amulets') {
    $('amuletCenterLabel').textContent = `หัวศูนย์: ${$('activeCenterName').textContent}`;
    $('amuletSearch').value = '';
    showScreen('amuletScreen');
    await renderAmulets();
    return;
  }
  const names = { campaigns:'ระบบเปิดจอง', orders:'รายการจอง', finance:'ระบบการเงิน', reports:'รายงาน' };
  showMessage(`กำลังเตรียม${names[button.dataset.feature]}`, 'เมนูนี้ยังอยู่ในแผนพัฒนาระยะถัดไป');
}));

let editingAmuletId = null;
function amuletStore(mode = 'readonly') { return transaction('amulets', mode); }
function getAmuletsForCenter() {
  return new Promise((resolve, reject) => {
    const req = amuletStore().index('centerId').getAll(activeCenterId);
    req.onsuccess = () => resolve(req.result.sort((a,b) => a.name.localeCompare(b.name, 'th')));
    req.onerror = () => reject(req.error);
  });
}
function addVariantRow(variant = {}) {
  const row = document.createElement('div');
  row.className = 'variant-row';
  const name = document.createElement('input'); name.className = 'variant-name'; name.maxLength = 80; name.placeholder = 'ชื่อเนื้อพระ เช่น เนื้อทองแดง'; name.required = true;
  const qty = document.createElement('input'); qty.className = 'variant-quantity'; qty.type = 'number'; qty.min = '0'; qty.step = '1'; qty.inputMode = 'numeric'; qty.placeholder = 'จำนวนสร้าง';
  const price = document.createElement('input'); price.className = 'variant-price'; price.type = 'number'; price.min = '0'; price.step = '0.01'; price.inputMode = 'decimal'; price.placeholder = 'ราคาจอง (บาท)';
  const cost = document.createElement('input'); cost.className = 'variant-cost'; cost.type = 'number'; cost.min = '0'; cost.step = '0.01'; cost.inputMode = 'decimal'; cost.placeholder = 'ต้นทุน/องค์ (บาท)';
  const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'text-button danger remove-variant'; remove.textContent = 'ลบเนื้อ';
  name.value = variant.name || ''; qty.value = variant.quantity ?? ''; price.value = variant.bookingPrice ?? ''; cost.value = variant.unitCost ?? '';
  remove.addEventListener('click', () => { if ($('variantRows').children.length > 1) row.remove(); });
  row.append(name, qty, price, cost, remove); $('variantRows').append(row);
}
function openAmuletDialog(item = null) {
  editingAmuletId = item?.id || null;
  $('amuletForm').reset();
  $('amuletDialogTitle').textContent = item ? 'แก้ไขข้อมูลรุ่นพระ' : 'เพิ่มรุ่นพระ';
  $('amuletName').value = item?.name || '';
  $('amuletTemple').value = item?.temple || '';
  $('amuletMonk').value = item?.monk || '';
  $('amuletYear').value = item?.year || '';
  $('amuletDescription').value = item?.description || '';
  $('variantRows').replaceChildren();
  (item?.variants?.length ? item.variants : [{}]).forEach(addVariantRow);
  $('amuletDialog').showModal();
}
async function renderAmulets() {
  if (!db || !activeCenterId) return;
  const query = $('amuletSearch').value.trim().toLocaleLowerCase('th');
  const items = await getAmuletsForCenter();
  const filtered = items.filter(item =>
    [item.name,item.temple,item.monk,item.year,item.description,...(item.variants || []).map(v => v.name)]
      .some(value => String(value || '').toLocaleLowerCase('th').includes(query))
  );
  $('amuletCount').textContent = `${filtered.length} รุ่น`;
  const list = $('amuletList'); list.replaceChildren();
  if (!filtered.length) {
    const empty = document.createElement('div'); empty.className = 'empty-state';
    const strong = document.createElement('strong'); strong.textContent = query ? 'ไม่พบรุ่นพระที่ค้นหา' : 'ยังไม่มีทะเบียนรุ่นพระ';
    const p = document.createElement('p'); p.textContent = 'กด “เพิ่มรุ่นพระ” เพื่อเริ่มบันทึกข้อมูล';
    empty.append(strong,p); list.append(empty); return;
  }
  filtered.forEach(item => {
    const card = document.createElement('article'); card.className = 'amulet-card';
    const info = document.createElement('div'); info.className = 'amulet-info';
    const name = document.createElement('strong'); name.textContent = item.name;
    const meta = document.createElement('small'); meta.textContent = [item.temple,item.monk,item.year].filter(Boolean).join(' · ') || 'ยังไม่ได้ระบุวัด พระเกจิ หรือปีที่สร้าง';
    info.append(name,meta);
    (item.variants || []).forEach(variant => {
      const line = document.createElement('p'); line.className = 'variant-summary';
      const price = Number(variant.bookingPrice || 0).toLocaleString('th-TH', {minimumFractionDigits:2,maximumFractionDigits:2});
      line.textContent = `${variant.name} · สร้าง ${variant.quantity || 0} · จอง ฿${price}`;
      info.append(line);
    });
    if (item.description) { const desc = document.createElement('p'); desc.className = 'amulet-description'; desc.textContent = item.description; info.append(desc); }
    const actions = document.createElement('div'); actions.className = 'customer-actions';
    const edit = document.createElement('button'); edit.className = 'text-button'; edit.textContent = 'แก้ไข'; edit.addEventListener('click', () => openAmuletDialog(item));
    const remove = document.createElement('button'); remove.className = 'text-button danger'; remove.textContent = 'ลบ';
    remove.addEventListener('click', async () => {
      if (!confirm(`ต้องการลบรุ่น “${item.name}” หรือไม่?`)) return;
      try {
        await new Promise((resolve,reject) => { const req = amuletStore('readwrite').delete(item.id); req.onsuccess = resolve; req.onerror = () => reject(req.error); });
        await renderAmulets();
      } catch { showMessage('ลบข้อมูลไม่สำเร็จ','กรุณาลองอีกครั้ง'); }
    });
    actions.append(edit,remove); card.append(info,actions); list.append(card);
  });
}
$('backToAmuletDashboard').addEventListener('click', () => showScreen('dashboardScreen'));
$('addAmuletBtn').addEventListener('click', () => openAmuletDialog());
$('closeAmuletDialog').addEventListener('click', () => $('amuletDialog').close());
$('cancelAmuletDialog').addEventListener('click', () => $('amuletDialog').close());
$('addVariantBtn').addEventListener('click', () => addVariantRow());
$('amuletSearch').addEventListener('input', renderAmulets);
$('amuletForm').addEventListener('submit', async event => {
  event.preventDefault();
  const name = $('amuletName').value.trim();
  if (!name || !activeCenterId) return;
  const variants = [...$('variantRows').querySelectorAll('.variant-row')].map(row => ({
    name: row.querySelector('.variant-name').value.trim(),
    quantity: Number(row.querySelector('.variant-quantity').value || 0),
    bookingPrice: Number(row.querySelector('.variant-price').value || 0),
    unitCost: Number(row.querySelector('.variant-cost').value || 0)
  })).filter(variant => variant.name);
  if (!variants.length) { showMessage('กรุณาระบุเนื้อพระ','เพิ่มเนื้อพระอย่างน้อย 1 รายการก่อนบันทึก'); return; }
  const existing = editingAmuletId ? (await getAmuletsForCenter()).find(item => item.id === editingAmuletId) : null;
  const item = {
    id: editingAmuletId || crypto.randomUUID(), centerId: activeCenterId, name,
    temple: $('amuletTemple').value.trim(), monk: $('amuletMonk').value.trim(),
    year: $('amuletYear').value.trim(), description: $('amuletDescription').value.trim(),
    variants, createdAt: existing?.createdAt || Date.now(), updatedAt: Date.now()
  };
  try {
    await new Promise((resolve,reject) => { const req = amuletStore('readwrite').put(item); req.onsuccess = resolve; req.onerror = () => reject(req.error); });
    $('amuletDialog').close(); await renderAmulets();
  } catch { showMessage('บันทึกไม่สำเร็จ','ไม่สามารถบันทึกทะเบียนรุ่นพระได้ กรุณาลองอีกครั้ง'); }
});

window.addEventListener('online', updateConnection);
window.addEventListener('offline', updateConnection);
function updateConnection() { $('connectionText').textContent = navigator.onLine ? 'พร้อมใช้งาน' : 'ออฟไลน์'; }
updateConnection();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
