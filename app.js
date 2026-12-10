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
async function refreshDashboard() {
  if (!db || !activeCenterId) return;
  try {
    const orders = (await getOrdersForCenter()).filter(order => order.status !== 'cancelled');
    const orderIds = new Set(orders.map(order => order.id));
    const payments = await new Promise((resolve, reject) => {
      const request = paymentStore().index('centerId').getAll(activeCenterId);
      request.onsuccess = () => resolve(request.result.filter(payment =>
        payment.status === 'received' && orderIds.has(payment.orderId)
      ));
      request.onerror = () => reject(request.error);
    });
    const bookingTotal = orders.reduce((sum, order) => sum + Number(order.total || 0), 0);
    const receivedTotal = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const outstandingTotal = orders.reduce((sum, order) => {
      const receivedForOrder = payments
        .filter(payment => payment.orderId === order.id)
        .reduce((amount, payment) => amount + Number(payment.amount || 0), 0);
      return sum + Math.max(0, Number(order.total || 0) - receivedForOrder);
    }, 0);
    $('bookingTotal').textContent = '฿' + money(bookingTotal);
    $('receivedTotal').textContent = '฿' + money(receivedTotal);
    $('outstandingTotal').textContent = '฿' + money(outstandingTotal);
    // Net profit is intentionally not estimated until expense and delivery-cost
    // allocation workflows exist; showing zero would incorrectly imply no profit.
    $('profitTotal').textContent = '—';
  } catch (error) {
    console.error('Dashboard refresh failed', error);
    showMessage('โหลดภาพรวมไม่สำเร็จ', 'ไม่สามารถคำนวณยอดของหัวศูนย์นี้ได้ กรุณาลองเปิดหน้าภาพรวมอีกครั้ง');
  }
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
  ['centerScreen','dashboardScreen','customerScreen','amuletScreen','campaignScreen','orderScreen','financeScreen','reportScreen'].forEach(screenId => $(screenId).classList.toggle('hidden', screenId !== id));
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
  if (button.dataset.feature === 'campaigns') {
    $('campaignCenterLabel').textContent = `หัวศูนย์: ${$('activeCenterName').textContent}`;
    $('campaignSearch').value = '';
    showScreen('campaignScreen');
    await renderCampaigns();
    return;
  }
  if (button.dataset.feature === 'orders') {
    $('orderCenterLabel').textContent = `หัวศูนย์: ${$('activeCenterName').textContent}`;
    $('orderSearch').value = ''; showScreen('orderScreen'); await renderOrders(); return;
  }
  if (button.dataset.feature === 'finance') {
    $('financeCenterLabel').textContent = `หัวศูนย์: ${$('activeCenterName').textContent}`;
    showScreen('financeScreen'); await renderFinance(); return;
  }
  if (button.dataset.feature === 'reports') {
    $('reportCenterLabel').textContent = `หัวศูนย์: ${$('activeCenterName').textContent}`;
    showScreen('reportScreen'); await renderSettlementReport(); return;
  }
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
  const batchCost = document.createElement('input'); batchCost.className = 'variant-batch-cost'; batchCost.type = 'number'; batchCost.min = '0'; batchCost.step = '0.01'; batchCost.inputMode = 'decimal'; batchCost.placeholder = 'ต้นทุนรวมทั้งรุ่น (บาท)';
  const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'text-button danger remove-variant'; remove.textContent = 'ลบเนื้อ';
  name.value = variant.name || ''; qty.value = variant.quantity ?? ''; price.value = variant.bookingPrice ?? '';
  cost.value = variant.costBasis === 'batch_total' ? '' : (variant.unitCost ?? '');
  batchCost.value = variant.batchTotalCost ?? '';
  const preview = document.createElement('small'); preview.className = 'variant-cost-preview';
  const updateCostPreview = () => {
    const count = Number(qty.value || 0), unit = Number(cost.value || 0), batch = Number(batchCost.value || 0);
    if (batch > 0) {
      cost.readOnly = true;
      cost.placeholder = 'คำนวณอัตโนมัติ';
      cost.value = count > 0 ? (batch / count).toFixed(2).replace(/[.]00$/, '') : '';
      preview.textContent = count > 0
        ? 'คำนวณแล้ว: ' + money(batch / count) + ' บาท/องค์ (ต้นทุนรวม ' + money(batch) + ' บาท)'
        : 'กรอกจำนวนสร้างเพื่อคำนวณต้นทุนต่อองค์';
    } else {
      cost.readOnly = false;
      cost.placeholder = 'ต้นทุน/องค์ (บาท)';
      preview.textContent = unit > 0 ? 'ต้นทุนต่อองค์ ' + money(unit) + ' บาท' : 'กรอกต้นทุนต่อองค์ หรือกรอกต้นทุนรวมทั้งรุ่น';
    }
  };
  cost.addEventListener('input', () => { if (!cost.readOnly && Number(cost.value) > 0) batchCost.value = ''; updateCostPreview(); });
  batchCost.addEventListener('input', updateCostPreview);
  qty.addEventListener('input', updateCostPreview);
  updateCostPreview();
  remove.addEventListener('click', () => { if ($('variantRows').children.length > 1) row.remove(); });
  row.append(name, qty, price, cost, batchCost, preview, remove); $('variantRows').append(row);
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
      const unitCost = Number(variant.unitCost || 0);
      const costText = unitCost > 0 ? ` · ต้นทุน ${money(unitCost)} บาท/องค์` : '';
      line.textContent = `${variant.name} · สร้าง ${variant.quantity || 0} · จอง ฿${price}${costText}`;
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
  const variants = [...$('variantRows').querySelectorAll('.variant-row')].map(row => {
    const quantity=Number(row.querySelector('.variant-quantity').value||0);
    const unitInput=Number(row.querySelector('.variant-cost').value||0);
    const batchInput=Number(row.querySelector('.variant-batch-cost').value||0);
    const usesBatch=batchInput>0;
    return {
      name:row.querySelector('.variant-name').value.trim(),quantity,
      bookingPrice:Number(row.querySelector('.variant-price').value||0),
      costBasis:usesBatch?'batch_total':'per_unit',
      batchTotalCost:usesBatch?batchInput:0,
      unitCost:usesBatch&&quantity>0?Number((batchInput/quantity).toFixed(2)):unitInput
    };
  }).filter(variant=>variant.name);
  if (!variants.length) { showMessage('กรุณาระบุเนื้อพระ','เพิ่มเนื้อพระอย่างน้อย 1 รายการก่อนบันทึก'); return; }
  const invalidCost=variants.find(v=>v.costBasis==='batch_total'&&v.quantity<=0);
  if(invalidCost){showMessage('ระบุจำนวนสร้างก่อน','การกรอกต้นทุนรวมทั้งรุ่นต้องระบุจำนวนสร้างมากกว่า 0 องค์ เพื่อคำนวณต้นทุนต่อองค์');return;}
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


let editingCampaignId = null;
function campaignStore(mode = 'readonly') { return transaction('campaigns', mode); }
function getCampaignsForCenter() {
  return new Promise((resolve,reject) => {
    const req = campaignStore().index('centerId').getAll(activeCenterId);
    req.onsuccess = () => resolve(req.result.sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0)));
    req.onerror = () => reject(req.error);
  });
}
async function getAmuletVariantOptions() {
  const amulets = await getAmuletsForCenter();
  return amulets.flatMap(amulet => (amulet.variants || []).map(variant => ({
    amuletId: amulet.id, amuletName: amulet.name, temple: amulet.temple || '',
    variantName: variant.name, bookingPrice: Number(variant.bookingPrice || 0),
    quantity: Number(variant.quantity || 0), unitCost: Number(variant.unitCost || 0)
  })));
}
async function populateCampaignVariants(selectedKey = '') {
  const select = $('campaignVariant');
  select.replaceChildren();
  const options = await getAmuletVariantOptions();
  window.campaignVariantOptions = options;
  const placeholder = document.createElement('option'); placeholder.value = ''; placeholder.textContent = options.length ? 'เลือกพระและเนื้อพระ' : 'ยังไม่มีรุ่นพระ กรุณาเพิ่มทะเบียนรุ่นพระก่อน'; select.append(placeholder);
  options.forEach((item,index) => {
    const option = document.createElement('option'); option.value = String(index);
    option.textContent = `${item.amuletName} — ${item.variantName} (จอง ฿${item.bookingPrice.toLocaleString('th-TH')})`;
    if (`${item.amuletId}::${item.variantName}` === selectedKey) option.selected = true;
    select.append(option);
  });
  select.disabled = options.length === 0;
  updateCampaignVariantInfo();
}
function updateCampaignVariantInfo() {
  const item = window.campaignVariantOptions?.[Number($('campaignVariant').value)];
  $('campaignVariantInfo').textContent = item ? `จำนวนสร้าง ${item.quantity.toLocaleString('th-TH')} องค์ · ต้นทุน/องค์ ฿${item.unitCost.toLocaleString('th-TH')} · ราคาจองแนะนำ ฿${item.bookingPrice.toLocaleString('th-TH')}` : '';
  if (item && !$('campaignPrice').dataset.userEdited) $('campaignPrice').value = item.bookingPrice;
}
async function openCampaignDialog(campaign = null) {
  editingCampaignId = campaign?.id || null;
  $('campaignForm').reset();
  $('campaignDialogTitle').textContent = campaign ? 'แก้ไขรอบเปิดจอง' : 'สร้างรอบเปิดจอง';
  $('campaignPrice').dataset.userEdited = '';
  await populateCampaignVariants(campaign ? `${campaign.amuletId}::${campaign.variantName}` : '');
  if (campaign) {
    const idx = (window.campaignVariantOptions || []).findIndex(x => x.amuletId === campaign.amuletId && x.variantName === campaign.variantName);
    if (idx >= 0) $('campaignVariant').value = String(idx);
    $('campaignName').value = campaign.name || '';
    $('campaignOpenDate').value = campaign.openDate || '';
    $('campaignCloseDate').value = campaign.closeDate || '';
    $('campaignPrice').value = campaign.bookingPrice ?? '';
    $('campaignSharePercent').value = campaign.sharePercent ?? 0;
    $('campaignPrice').dataset.userEdited = '1';
    $('campaignLimit').value = campaign.limit ?? '';
    $('campaignStatus').value = campaign.status || 'draft';
    $('campaignNote').value = campaign.note || '';
    updateCampaignVariantInfo();
  }
  $('campaignDialog').showModal();
}
function campaignStatusLabel(campaign) {
  if (campaign.status === 'closed') return 'ปิดจอง';
  if (campaign.status === 'draft') return 'ฉบับร่าง';
  const today = new Date().toISOString().slice(0,10);
  if (campaign.openDate && today < campaign.openDate) return 'รอเปิดจอง';
  if (campaign.closeDate && today > campaign.closeDate) return 'หมดเขต';
  return 'เปิดจอง';
}
async function renderCampaigns() {
  if (!db || !activeCenterId) return;
  const query = $('campaignSearch').value.trim().toLocaleLowerCase('th');
  const campaigns = await getCampaignsForCenter();
  const filtered = campaigns.filter(c => [c.name,c.amuletName,c.variantName,c.note,campaignStatusLabel(c)].some(v => String(v || '').toLocaleLowerCase('th').includes(query)));
  $('campaignCount').textContent = `${filtered.length} รอบ`;
  const list = $('campaignList'); list.replaceChildren();
  if (!filtered.length) {
    const empty = document.createElement('div'); empty.className = 'empty-state';
    const strong = document.createElement('strong'); strong.textContent = query ? 'ไม่พบรอบเปิดจองที่ค้นหา' : 'ยังไม่มีรอบเปิดจอง';
    const p = document.createElement('p'); p.textContent = 'กด “สร้างรอบเปิดจอง” เพื่อกำหนดวันและราคาจอง';
    empty.append(strong,p); list.append(empty); return;
  }
  filtered.forEach(c => {
    const card = document.createElement('article'); card.className = 'campaign-card';
    const top = document.createElement('div'); top.className = 'campaign-card-top';
    const title = document.createElement('strong'); title.textContent = c.name;
    const status = document.createElement('span'); status.className = 'campaign-status'; status.textContent = campaignStatusLabel(c);
    top.append(title,status);
    const details = document.createElement('p'); details.textContent = `${c.amuletName} · ${c.variantName}`;
    const dates = document.createElement('small'); dates.textContent = `เปิด ${c.openDate || '-'} ถึง ${c.closeDate || '-'} · ราคาจอง ฿${Number(c.bookingPrice || 0).toLocaleString('th-TH')} · ส่วนแบ่ง ${Number(c.sharePercent || 0).toLocaleString('th-TH')}%${c.limit ? ` · จำกัด ${c.limit} องค์` : ''}`;
    card.append(top,details,dates);
    if (c.note) { const note=document.createElement('p'); note.className='campaign-note'; note.textContent=c.note; card.append(note); }
    const actions=document.createElement('div'); actions.className='customer-actions';
    const edit=document.createElement('button'); edit.className='text-button'; edit.textContent='แก้ไข'; edit.addEventListener('click',()=>openCampaignDialog(c));
    const del=document.createElement('button'); del.className='text-button danger'; del.textContent='ลบ';
    del.addEventListener('click',async()=>{if(!confirm(`ต้องการลบรอบ “${c.name}” หรือไม่?`))return;try{await new Promise((resolve,reject)=>{const req=campaignStore('readwrite').delete(c.id);req.onsuccess=resolve;req.onerror=()=>reject(req.error);});await renderCampaigns();}catch{showMessage('ลบไม่สำเร็จ','กรุณาลองอีกครั้ง');}});
    actions.append(edit,del); card.append(actions); list.append(card);
  });
}
$('backToCampaignDashboard').addEventListener('click',()=>showScreen('dashboardScreen'));
$('addCampaignBtn').addEventListener('click',()=>openCampaignDialog());
$('closeCampaignDialog').addEventListener('click',()=>$('campaignDialog').close());
$('cancelCampaignDialog').addEventListener('click',()=>$('campaignDialog').close());
$('campaignSearch').addEventListener('input',renderCampaigns);
$('campaignVariant').addEventListener('change',()=>{ $('campaignPrice').dataset.userEdited=''; updateCampaignVariantInfo(); });
$('campaignPrice').addEventListener('input',()=>{ $('campaignPrice').dataset.userEdited='1'; });
$('campaignForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const option=window.campaignVariantOptions?.[Number($('campaignVariant').value)];
  if(!option){showMessage('กรุณาเลือกรุ่นพระ','ต้องเลือกพระและเนื้อพระจากทะเบียนก่อนสร้างรอบจอง');return;}
  const openDate=$('campaignOpenDate').value,closeDate=$('campaignCloseDate').value;
  if(closeDate<openDate){showMessage('วันที่ไม่ถูกต้อง','วันปิดจองต้องไม่อยู่ก่อนวันเปิดจอง');return;}
  const existing=editingCampaignId?(await getCampaignsForCenter()).find(c=>c.id===editingCampaignId):null;
  const campaign={
    id:editingCampaignId||crypto.randomUUID(),centerId:activeCenterId,
    name:$('campaignName').value.trim(),amuletId:option.amuletId,amuletName:option.amuletName,
    variantName:option.variantName,bookingPrice:Number($('campaignPrice').value||0),
    sharePercent:Number($('campaignSharePercent').value||0),
    openDate,closeDate,limit:$('campaignLimit').value===''?null:Number($('campaignLimit').value),
    status:$('campaignStatus').value,note:$('campaignNote').value.trim(),
    createdAt:existing?.createdAt||Date.now(),updatedAt:Date.now()
  };
  if(!campaign.name){showMessage('กรุณาระบุชื่อรอบ','ใส่ชื่อรอบเปิดจองก่อนบันทึก');return;}
  if(!Number.isFinite(campaign.sharePercent)||campaign.sharePercent<0||campaign.sharePercent>100){showMessage('เปอร์เซ็นต์ไม่ถูกต้อง','ส่วนแบ่งต้องอยู่ระหว่าง 0 ถึง 100 เปอร์เซ็นต์');return;}
  try{await new Promise((resolve,reject)=>{const req=campaignStore('readwrite').put(campaign);req.onsuccess=resolve;req.onerror=()=>reject(req.error);});$('campaignDialog').close();await renderCampaigns();}
  catch{showMessage('บันทึกไม่สำเร็จ','ไม่สามารถบันทึกรอบเปิดจองได้ กรุณาลองอีกครั้ง');}
});


let editingOrderId=null;
function orderStore(mode='readonly'){return transaction('orders',mode);}
function paymentStore(mode='readonly'){return transaction('payments',mode);}
function getOrdersForCenter(){return new Promise((resolve,reject)=>{const r=orderStore().index('centerId').getAll(activeCenterId);r.onsuccess=()=>resolve(r.result.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)));r.onerror=()=>reject(r.error);});}
function getPaymentsForOrder(id){return new Promise((resolve,reject)=>{const r=paymentStore().index('centerId').getAll(activeCenterId);r.onsuccess=()=>resolve(r.result.filter(p=>p.orderId===id&&p.status!=='void'));r.onerror=()=>reject(r.error);});}
function putRecord(name,value){return new Promise((resolve,reject)=>{const r=transaction(name,'readwrite').put(value);r.onsuccess=resolve;r.onerror=()=>reject(r.error);});}
async function getOpenCampaigns(){const today=new Date().toISOString().slice(0,10);return (await getCampaignsForCenter()).filter(c=>c.status==='open'&&(!c.openDate||today>=c.openDate)&&(!c.closeDate||today<=c.closeDate));}
async function populateOrderOptions(campaignId='',customerId=''){
 const [campaigns,customers]=await Promise.all([getOpenCampaigns(),getCustomersForCenter()]);window.orderCampaignOptions=campaigns;
 const cs=$('orderCampaign');cs.replaceChildren();const cp=document.createElement('option');cp.value='';cp.textContent=campaigns.length?'เลือกรอบเปิดจอง':'ไม่มีรอบที่เปิดรับจอง';cs.append(cp);
 campaigns.forEach(c=>{const o=document.createElement('option');o.value=c.id;o.textContent=`${c.name} — ${c.amuletName} / ${c.variantName}`;cs.append(o);});cs.value=campaignId;
 const us=$('orderCustomer');us.replaceChildren();const up=document.createElement('option');up.value='';up.textContent=customers.length?'เลือกลูกค้า':'ยังไม่มีลูกค้า กรุณาเพิ่มทะเบียนลูกค้าก่อน';us.append(up);
 customers.forEach(c=>{const o=document.createElement('option');o.value=c.id;o.textContent=c.phone?`${c.name} · ${c.phone}`:c.name;us.append(o);});us.value=customerId;
 cs.disabled=!campaigns.length;us.disabled=!customers.length;updateOrderCampaignInfo();
}
function updateOrderCampaignInfo(){const c=(window.orderCampaignOptions||[]).find(x=>x.id===$('orderCampaign').value);$('orderCampaignInfo').textContent=c?`${c.amuletName} · ${c.variantName} · ราคาจอง ฿${Number(c.bookingPrice||0).toLocaleString('th-TH')}`:'';if(c&&!$('orderPrice').dataset.edited)$('orderPrice').value=c.bookingPrice;}
async function openOrderDialog(order=null){
 editingOrderId=order?.id||null;$('orderForm').reset();$('orderDialogTitle').textContent=order?'แก้ไขรายการจอง':'เพิ่มรายการจอง';$('orderPrice').dataset.edited='';
 await populateOrderOptions(order?.campaignId||'',order?.customerId||'');
 if(order){$('orderCampaign').value=order.campaignId;$('orderCustomer').value=order.customerId;$('orderQuantity').value=order.quantity;$('orderPrice').value=order.unitPrice;$('orderPrice').dataset.edited='1';$('orderDeposit').value=0;$('orderDeposit').disabled=true;$('orderDepositHint').textContent='การแก้ไขไม่เปลี่ยนประวัติรับเงิน';$('orderStatus').value=order.status;$('orderNote').value=order.note||'';updateOrderCampaignInfo();}
 else{$('orderDeposit').disabled=false;$('orderDepositHint').textContent='เงินมัดจำจะถูกบันทึกเป็นรายการรับเงินจริงทันที';$('orderStatus').value='reserved';}
 $('orderDialog').showModal();
}
async function renderOrders(){
 if(!db||!activeCenterId)return;const q=$('orderSearch').value.trim().toLocaleLowerCase('th');
 const [orders,customers]=await Promise.all([getOrdersForCenter(),getCustomersForCenter()]);const names=new Map(customers.map(c=>[c.id,c]));
 const rows=orders.filter(o=>[o.orderNo,o.customerName,o.campaignName,o.amuletName,o.variantName].some(v=>String(v||'').toLocaleLowerCase('th').includes(q)));
 $('orderCount').textContent=`${rows.length} รายการ`;const list=$('orderList');list.replaceChildren();
 if(!rows.length){const e=document.createElement('div');e.className='empty-state';const b=document.createElement('strong');b.textContent=q?'ไม่พบรายการจอง':'ยังไม่มีรายการจอง';const p=document.createElement('p');p.textContent='กด “เพิ่มรายการจอง” เพื่อบันทึกการจองของลูกค้า';e.append(b,p);list.append(e);return;}
 for(const o of rows){const pays=await getPaymentsForOrder(o.id);const received=pays.reduce((s,p)=>s+Number(p.amount||0),0);const due=Math.max(0,Number(o.total||0)-received);
 const card=document.createElement('article');card.className='order-card';const top=document.createElement('div');top.className='campaign-card-top';const title=document.createElement('strong');title.textContent=`${o.orderNo} · ${o.customerName}`;const badge=document.createElement('span');badge.className='campaign-status';badge.textContent=o.status==='cancelled'?'ยกเลิก':o.status==='delivered'?'ส่งมอบแล้ว':'จองแล้ว';top.append(title,badge);
 const desc=document.createElement('p');desc.textContent=`${o.campaignName} · ${o.amuletName} / ${o.variantName}`;const sums=document.createElement('p');sums.className='order-amounts';sums.textContent=`${o.quantity} องค์ · ยอดจอง ฿${Number(o.total).toLocaleString('th-TH')} · รับแล้ว ฿${received.toLocaleString('th-TH')} · ค้าง ฿${due.toLocaleString('th-TH')}`;const meta=document.createElement('small');meta.textContent=`วันที่ ${o.orderDate} · ${names.get(o.customerId)?.phone||'ไม่มีเบอร์โทร'}`;card.append(top,desc,sums,meta);
 if(o.note){const n=document.createElement('p');n.className='campaign-note';n.textContent=o.note;card.append(n);}
 const actions=document.createElement('div');actions.className='customer-actions';const edit=document.createElement('button');edit.className='text-button';edit.textContent='แก้ไข';edit.disabled=o.status==='cancelled';edit.addEventListener('click',()=>openOrderDialog(o));
 const cancel=document.createElement('button');cancel.className='text-button danger';cancel.textContent=o.status==='cancelled'?'ยกเลิกแล้ว':'ยกเลิกรายการ';cancel.disabled=o.status==='cancelled';cancel.addEventListener('click',async()=>{if(!confirm('ยืนยันยกเลิกรายการนี้? ประวัติรับเงินจะยังอยู่และต้องจัดการคืนเงินแยกต่างหาก'))return;o.status='cancelled';o.updatedAt=Date.now();await putRecord('orders',o);await renderOrders();await refreshDashboard();});actions.append(edit,cancel);card.append(actions);list.append(card);
 }
}
$('backToOrdersDashboard').addEventListener('click',()=>showScreen('dashboardScreen'));
$('addOrderBtn').addEventListener('click',()=>openOrderDialog());
$('closeOrderDialog').addEventListener('click',()=>$('orderDialog').close());
$('cancelOrderDialog').addEventListener('click',()=>$('orderDialog').close());
$('orderSearch').addEventListener('input',renderOrders);
$('orderCampaign').addEventListener('change',()=>{$('orderPrice').dataset.edited='';updateOrderCampaignInfo();});
$('orderPrice').addEventListener('input',()=>{$('orderPrice').dataset.edited='1';});
$('orderForm').addEventListener('submit',async e=>{
 e.preventDefault();const campaign=(window.orderCampaignOptions||[]).find(c=>c.id===$('orderCampaign').value);const customer=(await getCustomersForCenter()).find(c=>c.id===$('orderCustomer').value);
 if(!campaign||!customer){showMessage('ข้อมูลไม่ครบ','กรุณาเลือกรอบเปิดจองและลูกค้า');return;}
 const quantity=Number($('orderQuantity').value),unitPrice=Number($('orderPrice').value),deposit=Number($('orderDeposit').value||0),total=quantity*unitPrice;
 if(!Number.isInteger(quantity)||quantity<1||unitPrice<0||deposit<0||deposit>total){showMessage('ตัวเลขไม่ถูกต้อง','ตรวจสอบจำนวน ราคา และเงินมัดจำ');return;}
 const all=await getOrdersForCenter();const booked=all.filter(o=>o.campaignId===campaign.id&&o.status!=='cancelled'&&o.id!==editingOrderId).reduce((s,o)=>s+Number(o.quantity||0),0);
 if(campaign.limit&&booked+quantity>campaign.limit){showMessage('จำนวนจองเกินกำหนด',`รอบนี้จำกัด ${campaign.limit} องค์ จองแล้ว ${booked} องค์`);return;}
 const old=all.find(o=>o.id===editingOrderId);const order={id:editingOrderId||crypto.randomUUID(),centerId:activeCenterId,orderNo:old?.orderNo||`BK-${new Date().getFullYear()+543}-${String(Date.now()).slice(-6)}`,campaignId:campaign.id,campaignName:campaign.name,amuletId:campaign.amuletId,amuletName:campaign.amuletName,variantName:campaign.variantName,customerId:customer.id,customerName:customer.name,customerPhone:customer.phone||'',quantity,unitPrice,total,sharePercent:old?.sharePercent??Number(campaign.sharePercent||0),shareAmount:Number((total*(old?.sharePercent??Number(campaign.sharePercent||0))/100).toFixed(2)),orderDate:old?.orderDate||new Date().toISOString().slice(0,10),status:$('orderStatus').value,note:$('orderNote').value.trim(),createdAt:old?.createdAt||Date.now(),updatedAt:Date.now()};
 try{
  const payment=(!old&&deposit>0)?{id:crypto.randomUUID(),centerId:activeCenterId,orderId:order.id,orderNo:order.orderNo,amount:deposit,paymentDate:new Date().toISOString().slice(0,10),method:'deposit',note:'มัดจำตอนสร้างรายการจอง',status:'received',createdAt:Date.now()}:null;
  await new Promise((resolve,reject)=>{
   const names=payment?['orders','payments']:['orders'];
   const tx=db.transaction(names,'readwrite');
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Order transaction aborted'));
   tx.objectStore('orders').put(order);
   if(payment)tx.objectStore('payments').put(payment);
  });
  $('orderDialog').close();await renderOrders();await refreshDashboard();
 }catch{showMessage('บันทึกไม่สำเร็จ','ไม่สามารถบันทึกรายการจองและเงินมัดจำได้ กรุณาลองอีกครั้ง');}
});


let payingOrderId = null;
function money(value){return Number(value||0).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2});}
async function renderFinance(){
 if(!db||!activeCenterId)return;
 const orders=(await getOrdersForCenter()).filter(o=>o.status!=='cancelled');
 const allPayments=await new Promise((resolve,reject)=>{const r=paymentStore().index('centerId').getAll(activeCenterId);r.onsuccess=()=>resolve(r.result.filter(p=>p.status!=='void'));r.onerror=()=>reject(r.error);});
 const paidByOrder=new Map();
 allPayments.forEach(p=>paidByOrder.set(p.orderId,(paidByOrder.get(p.orderId)||0)+Number(p.amount||0)));
 const total=orders.reduce((s,o)=>s+Number(o.total||0),0);
 const received=allPayments.filter(p=>orders.some(o=>o.id===p.orderId)).reduce((s,p)=>s+Number(p.amount||0),0);
 const outstanding=Math.max(0,total-received);
 $('financeBookingTotal').textContent='฿'+money(total);
 $('financeReceivedTotal').textContent='฿'+money(received);
 $('financeOutstandingTotal').textContent='฿'+money(outstanding);
 const list=$('financeOrderList');list.replaceChildren();
 if(!orders.length){const e=document.createElement('div');e.className='empty-state';e.textContent='ยังไม่มีรายการจองที่ใช้งานได้';list.append(e);}
 for(const o of orders){
  const got=paidByOrder.get(o.id)||0,due=Math.max(0,Number(o.total||0)-got);
  const card=document.createElement('article');card.className='order-card';
  const top=document.createElement('div');top.className='campaign-card-top';
  const title=document.createElement('strong');title.textContent=o.orderNo+' · '+o.customerName;
  const badge=document.createElement('span');badge.className='campaign-status';badge.textContent=due<=0?'ชำระครบ':'ค้างชำระ';
  top.append(title,badge);
  const detail=document.createElement('p');detail.textContent=o.campaignName+' · '+o.quantity+' องค์';
  const amounts=document.createElement('p');amounts.className='order-amounts';amounts.textContent='ยอดจอง ฿'+money(o.total)+' · รับแล้ว ฿'+money(got)+' · ค้าง ฿'+money(due);
  card.append(top,detail,amounts);
  const actions=document.createElement('div');actions.className='customer-actions';
  const history=document.createElement('button');history.type='button';history.className='text-button';history.textContent='ดูประวัติรับเงิน';history.addEventListener('click',()=>showPaymentHistory(o));
  const add=document.createElement('button');add.type='button';add.className='text-button';add.textContent='＋ รับชำระ';add.disabled=due<=0;add.addEventListener('click',()=>openPaymentDialog(o,due));
  actions.append(history,add);card.append(actions);list.append(card);
 }
 const recent=$('paymentHistoryList');recent.replaceChildren();
 const recentRows=allPayments.sort((x,y)=>(y.createdAt||0)-(x.createdAt||0)).slice(0,20);
 if(!recentRows.length){const e=document.createElement('div');e.className='empty-state';e.textContent='ยังไม่มีประวัติรับชำระเงิน';recent.append(e);}
 for(const p of recentRows){
  const card=document.createElement('article');card.className='customer-card';
  const info=document.createElement('div');info.className='customer-info';
  const name=document.createElement('strong');name.textContent=(p.orderNo||'รายการจอง')+' · รับเงิน ฿'+money(p.amount);
  const meta=document.createElement('small');meta.textContent=(p.paymentDate||'ไม่ระบุวันที่')+' · '+({cash:'เงินสด',transfer:'โอนเงิน',other:'อื่น ๆ',deposit:'มัดจำ'}[p.method]||p.method||'ไม่ระบุช่องทาง');
  info.append(name,meta);if(p.note){const note=document.createElement('p');note.textContent=p.note;info.append(note);}card.append(info);recent.append(card);
 }
}
async function showPaymentHistory(order){
 const payments=await getPaymentsForOrder(order.id);
 const lines=payments.sort((a,b)=>(a.createdAt||0)-(b.createdAt||0)).map(p=>`${p.paymentDate||'-'} · ฿${money(p.amount)} · ${({cash:'เงินสด',transfer:'โอนเงิน',other:'อื่น ๆ',deposit:'มัดจำ'}[p.method]||p.method||'-')}${p.note?' · '+p.note:''}`);
 showMessage('ประวัติรับเงิน '+order.orderNo,lines.length?lines.join('\n'):'ยังไม่มีรายการรับเงิน');
}
function openPaymentDialog(order,due){
 payingOrderId=order.id;$('paymentForm').reset();
 $('paymentOrderLabel').textContent=order.orderNo+' · '+order.customerName;
 $('paymentDueLabel').textContent='ยอดค้างชำระ ฿'+money(due);
 $('paymentAmount').max=String(due);$('paymentAmount').value=String(due);
 $('paymentDate').value=new Date().toISOString().slice(0,10);
 $('paymentDialog').showModal();
}
$('backToFinanceDashboard').addEventListener('click',()=>showScreen('dashboardScreen'));
$('closePaymentDialog').addEventListener('click',()=>$('paymentDialog').close());
$('cancelPaymentDialog').addEventListener('click',()=>$('paymentDialog').close());
$('paymentForm').addEventListener('submit',async e=>{
 e.preventDefault();
 const order=(await getOrdersForCenter()).find(o=>o.id===payingOrderId);
 if(!order||order.status==='cancelled'){showMessage('ไม่พบรายการจอง','รายการนี้อาจถูกยกเลิกแล้ว');return;}
 const payments=await getPaymentsForOrder(order.id);
 const received=payments.reduce((s,p)=>s+Number(p.amount||0),0);
 const due=Math.max(0,Number(order.total||0)-received);
 const amount=Number($('paymentAmount').value);
 if(!Number.isFinite(amount)||amount<=0||amount>due){showMessage('จำนวนเงินไม่ถูกต้อง','กรุณาระบุยอดรับชำระมากกว่า 0 และไม่เกินยอดค้าง ฿'+money(due));return;}
 const record={id:crypto.randomUUID(),centerId:activeCenterId,orderId:order.id,orderNo:order.orderNo,amount,paymentDate:$('paymentDate').value,method:$('paymentMethod').value,note:$('paymentNote').value.trim(),status:'received',createdAt:Date.now()};
 try{await putRecord('payments',record);$('paymentDialog').close();await renderFinance();await renderOrders();await refreshDashboard();showMessage('บันทึกรับเงินสำเร็จ','รับชำระ ฿'+money(amount)+' แล้ว');}
 catch{showMessage('บันทึกไม่สำเร็จ','ไม่สามารถบันทึกรายการรับเงินได้ กรุณาลองอีกครั้ง');}
});


async function renderSettlementReport(){
 if(!db||!activeCenterId)return;
 const [orders,allPayments]=await Promise.all([
  getOrdersForCenter(),
  new Promise((resolve,reject)=>{const r=paymentStore().index('centerId').getAll(activeCenterId);r.onsuccess=()=>resolve(r.result.filter(p=>p.status==='received'));r.onerror=()=>reject(r.error);})
 ]);
 const validOrders=orders.filter(o=>o.status!=='cancelled');
 const orderIds=new Set(validOrders.map(o=>o.id));
 const payments=allPayments.filter(p=>orderIds.has(p.orderId));
 const paidByOrder=new Map();
 for(const p of payments)paidByOrder.set(p.orderId,(paidByOrder.get(p.orderId)||0)+Number(p.amount||0));
 const gross=validOrders.reduce((sum,o)=>sum+Number(o.total||0),0);
 const share=validOrders.reduce((sum,o)=>sum+Number(o.shareAmount??(Number(o.total||0)*Number(o.sharePercent||0)/100)),0);
 const received=payments.reduce((sum,p)=>sum+Number(p.amount||0),0);
 const customerDue=validOrders.reduce((sum,o)=>sum+Math.max(0,Number(o.total||0)-(paidByOrder.get(o.id)||0)),0);
 const collectedShare=validOrders.reduce((sum,o)=>{
  const orderTotal=Number(o.total||0),got=paidByOrder.get(o.id)||0;
  const rate=orderTotal>0?Number(o.shareAmount??(orderTotal*Number(o.sharePercent||0)/100))/orderTotal:0;
  return sum+got*rate;
 },0);
 $('reportGrossTotal').textContent='฿'+money(gross);
 $('reportShareTotal').textContent='฿'+money(share);
 $('reportCenterDue').textContent='฿'+money(Math.max(0,received-collectedShare));
 $('reportCustomerDue').textContent='฿'+money(customerDue);
 $('reportReceivedTotal').textContent='฿'+money(received);
 const grouped=new Map();
 for(const o of validOrders){
  const key=[o.campaignId||o.campaignName||'unknown',o.variantName||'ไม่ระบุเนื้อพระ'].join('::');
  if(!grouped.has(key))grouped.set(key,{name:o.campaignName||'ไม่ระบุรอบ',amuletName:o.amuletName||'',variantName:o.variantName||'ไม่ระบุเนื้อพระ',quantity:0,gross:0,share:0,received:0,customerDue:0,centerDue:0,sharePercent:Number(o.sharePercent||0)});
  const row=grouped.get(key),total=Number(o.total||0),got=paidByOrder.get(o.id)||0;
  const orderShare=Number(o.shareAmount??(total*Number(o.sharePercent||0)/100));
  const ratio=total>0?orderShare/total:0;
  row.quantity+=Number(o.quantity||0);row.gross+=total;row.share+=orderShare;
  row.received+=got;row.customerDue+=Math.max(0,total-got);row.centerDue+=Math.max(0,got-got*ratio);
 }
 const rows=[...grouped.values()].sort((a,b)=>(a.name+' '+a.variantName).localeCompare(b.name+' '+b.variantName,'th'));
 $('reportRowCount').textContent=rows.length+' รายการ';
 const list=$('reportList');list.replaceChildren();
 if(!rows.length){const empty=document.createElement('div');empty.className='empty-state';empty.textContent='ยังไม่มีรายการจองสำหรับสรุปยอด';list.append(empty);return;}
 for(const row of rows){
  const card=document.createElement('article');card.className='report-card';
  const title=document.createElement('strong');title.textContent=row.name;
  const detail=document.createElement('small');detail.textContent=[row.amuletName,row.variantName].filter(Boolean).join(' · ');
  const qty=document.createElement('p');qty.textContent='ขายได้ '+row.quantity.toLocaleString('th-TH')+' องค์ · ส่วนแบ่งเรา '+row.sharePercent.toLocaleString('th-TH')+'%';
  const grossLine=document.createElement('p');grossLine.textContent='ยอดตามใบจอง ฿'+money(row.gross)+' · ส่วนแบ่งรวม ฿'+money(row.share);
  const receivedLine=document.createElement('p');receivedLine.textContent='รับเงินจริง ฿'+money(row.received)+' · ลูกค้าค้าง ฿'+money(row.customerDue);
  const centerLine=document.createElement('p');centerLine.className='report-center-amount';centerLine.textContent='ยอดส่งหัวศูนย์จากเงินที่รับแล้ว ฿'+money(row.centerDue);
  card.append(title,detail,qty,grossLine,receivedLine,centerLine);list.append(card);
 }
}
$('backToReportDashboard').addEventListener('click',()=>showScreen('dashboardScreen'));

const BACKUP_STORE_NAMES = ['centers','customers','amulets','campaigns','orders','payments','expenses'];
function readAllFromStore(storeName) {
  return new Promise((resolve, reject) => {
    const request = transaction(storeName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function exportBackup() {
  if (!db) return;
  try {
    const stores = {};
    for (const name of BACKUP_STORE_NAMES) stores[name] = await readAllFromStore(name);
    const backup = {
      format: 'amulet-booking-manager-backup',
      schemaVersion: DB_VERSION,
      exportedAt: new Date().toISOString(),
      stores
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'amulet-booking-backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showMessage('สำรองข้อมูลแล้ว', 'ดาวน์โหลดไฟล์สำรองข้อมูลครบทุกหัวศูนย์แล้ว กรุณาเก็บไฟล์ไว้ในที่ปลอดภัยและอย่าเก็บไว้ในโทรศัพท์เพียงแห่งเดียว');
  } catch (error) {
    console.error('Backup export failed', error);
    showMessage('สำรองข้อมูลไม่สำเร็จ', 'ไม่สามารถอ่านข้อมูลทั้งหมดได้ กรุณาลองอีกครั้ง');
  }
}
function validateBackup(backup) {
  if (!backup || backup.format !== 'amulet-booking-manager-backup' || backup.schemaVersion !== DB_VERSION || !backup.stores) {
    throw new Error('รูปแบบไฟล์หรือเวอร์ชันฐานข้อมูลไม่รองรับ');
  }
  for (const name of BACKUP_STORE_NAMES) {
    if (!Array.isArray(backup.stores[name])) throw new Error('ไฟล์สำรองขาดข้อมูลส่วน ' + name);
    const ids = new Set();
    for (const record of backup.stores[name]) {
      if (!record || typeof record !== 'object' || typeof record.id !== 'string' || !record.id) {
        throw new Error('พบรายการข้อมูลที่ไม่มีรหัสในส่วน ' + name);
      }
      if (ids.has(record.id)) throw new Error('พบรหัสข้อมูลซ้ำในส่วน ' + name);
      ids.add(record.id);
    }
  }
  const centerIds = new Set(backup.stores.centers.map(center => center.id));
  for (const name of BACKUP_STORE_NAMES.filter(name => name !== 'centers')) {
    for (const record of backup.stores[name]) {
      if (typeof record.centerId !== 'string' || !centerIds.has(record.centerId)) {
        throw new Error('พบข้อมูลที่อ้างอิงหัวศูนย์ไม่ถูกต้องในส่วน ' + name);
      }
    }
  }
}
async function importBackup(file) {
  if (!db || !file) return;
  if (file.size > 50 * 1024 * 1024) {
    showMessage('ไฟล์มีขนาดใหญ่เกินไป', 'ไฟล์สำรองต้องมีขนาดไม่เกิน 50 MB');
    return;
  }
  try {
    const backup = JSON.parse(await file.text());
    validateBackup(backup);
    const count = BACKUP_STORE_NAMES.reduce((sum, name) => sum + backup.stores[name].length, 0);
    if (!confirm('การกู้คืนจะแทนที่ข้อมูลทั้งหมดในแอปทุกหัวศูนย์ด้วยข้อมูลจากไฟล์นี้ (' + count + ' รายการ) ควรดาวน์โหลดไฟล์สำรองปัจจุบันก่อนดำเนินการ ต้องการกู้คืนหรือไม่?')) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(BACKUP_STORE_NAMES, 'readwrite');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Restore transaction aborted'));
      for (const name of BACKUP_STORE_NAMES) {
        const store = tx.objectStore(name);
        store.clear();
        for (const record of backup.stores[name]) store.put(record);
      }
    });
    activeCenterId = null;
    showScreen('centerScreen');
    await renderCenters();
    showMessage('กู้คืนข้อมูลสำเร็จ', 'นำเข้าข้อมูล ' + count + ' รายการแล้ว กรุณาตรวจสอบหัวศูนย์และยอดสำคัญให้ครบถ้วน');
  } catch (error) {
    console.error('Backup restore failed', error);
    showMessage('กู้คืนข้อมูลไม่สำเร็จ', error.message || 'ไฟล์ไม่ถูกต้องหรือเบราว์เซอร์ไม่สามารถกู้คืนข้อมูลได้');
  } finally {
    $('backupFileInput').value = '';
  }
}
$('exportBackupBtn').addEventListener('click', exportBackup);
$('importBackupBtn').addEventListener('click', () => $('backupFileInput').click());
$('backupFileInput').addEventListener('change', event => importBackup(event.target.files?.[0]));

window.addEventListener('online', updateConnection);
window.addEventListener('offline', updateConnection);
function updateConnection() { $('connectionText').textContent = navigator.onLine ? 'พร้อมใช้งาน' : 'ออฟไลน์'; }
updateConnection();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
