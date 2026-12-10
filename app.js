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
  ['centerScreen','dashboardScreen','customerScreen'].forEach(screenId => $(screenId).classList.toggle('hidden', screenId !== id));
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
  const names = { amulets:'ทะเบียนรุ่นพระ', campaigns:'ระบบเปิดจอง', orders:'รายการจอง', finance:'ระบบการเงิน', reports:'รายงาน' };
  showMessage(`กำลังเตรียม${names[button.dataset.feature]}`, 'เมนูนี้ยังอยู่ในแผนพัฒนาระยะถัดไป ขณะนี้สามารถจัดการทะเบียนลูกค้าแยกตามหัวศูนย์ได้แล้ว');
}));
window.addEventListener('online', updateConnection);
window.addEventListener('offline', updateConnection);
function updateConnection() { $('connectionText').textContent = navigator.onLine ? 'พร้อมใช้งาน' : 'ออฟไลน์'; }
updateConnection();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
