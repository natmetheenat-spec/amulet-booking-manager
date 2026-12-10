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
  $('centerScreen').classList.add('hidden');
  $('dashboardScreen').classList.remove('hidden');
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
$('backToCenters').addEventListener('click', () => { activeCenterId = null; $('dashboardScreen').classList.add('hidden'); $('centerScreen').classList.remove('hidden'); renderCenters(); });
document.querySelectorAll('[data-feature]').forEach(button => button.addEventListener('click', () => {
  const names = { customers:'ทะเบียนลูกค้า', amulets:'ทะเบียนรุ่นพระ', campaigns:'ระบบเปิดจอง', orders:'รายการจอง', finance:'ระบบการเงิน', reports:'รายงาน' };
  showMessage(`กำลังเตรียม${names[button.dataset.feature]}`, 'เมนูนี้อยู่ในแผนพัฒนาระยะถัดไป ขณะนี้ต้นแบบรองรับการสร้างและเลือกหัวศูนย์ พร้อมแยกฐานข้อมูลตามหัวศูนย์แล้ว');
}));
window.addEventListener('online', updateConnection);
window.addEventListener('offline', updateConnection);
function updateConnection() { $('connectionText').textContent = navigator.onLine ? 'พร้อมใช้งาน' : 'ออฟไลน์'; }
updateConnection();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
