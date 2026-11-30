const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '—').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

const labels = {
  REMINDING: 'Đang nhắc', ALERT: 'Đang cảnh báo', IDLE: 'Đang chờ',
  PENDING: 'Đang nhắc', ON_TIME: 'Đã lấy đúng giờ', LATE: 'Đã lấy trễ',
  MISSED: 'Chưa ghi nhận lấy', REMINDER_STARTED: 'Bắt đầu nhắc thuốc',
  TAKEN_ON_TIME: 'Xác nhận lấy đúng giờ', TAKEN_LATE: 'Xác nhận lấy trễ',
  WRONG_SLOT: 'Mở sai ngăn', UNSCHEDULED_OPEN: 'Mở ngăn ngoài lịch',
  AMBIGUOUS_OPEN: 'Cần xác định lịch', STORAGE_WARNING: 'Vượt ngưỡng',
  STORAGE_NORMAL: 'Đã về ngưỡng', SENSOR_ERROR: 'Lỗi cảm biến',
  VERIFIED: 'Mã thuốc phù hợp', CONFIRMED: 'Đã xác nhận nạp',
  MEDICATION_MISMATCH: 'Mã thuốc không khớp với ngăn đã chọn.',
  PATIENT_BOX_MISMATCH: 'Người dùng không khớp với hộp thuốc.',
  UNKNOWN_BOX_OR_SLOT: 'Không tìm thấy hộp hoặc ngăn thuốc.',
  ACTOR_MISMATCH: 'Tài khoản xác nhận không khớp.',
  VERIFICATION_EXPIRED: 'Xác minh đã hết hạn. Vui lòng xác minh lại.',
  VERIFICATION_REPLAY: 'Xác minh này đã được sử dụng. Vui lòng xác minh lại.',
  STALE_VERIFICATION: 'Thông tin ngăn đã thay đổi. Vui lòng xác minh lại.',
  APPLIED: 'Đã áp dụng', REJECTED: 'Đã từ chối', INVALID_ACK: 'Phản hồi không hợp lệ',
  PUBLISH_FAILED: 'Gửi không thành công',
  TIMEOUT: 'Hết thời gian chờ ACK',
  OPEN_SLOT: 'Mở ngăn từ mô hình', REQUEST_STATUS: 'Đọc trạng thái', CLEAR_ALERT: 'Tắt âm & đèn nhắc',
  UPDATE_SCHEDULE: 'Cập nhật lịch'
};
Object.assign(labels, {REFILL_OPEN:'Mở ngăn nạp thuốc', BEGIN_REFILL:'Bắt đầu phiên nạp', END_REFILL:'Kết thúc phiên nạp',
  REFILL_OPEN_REQUIRED:'Chưa ghi nhận mở đúng ngăn trong phiên nạp.', VERIFICATION_REQUIRED:'Vui lòng xác minh mã trước.',
  OPEN:'Cần xử lý', ACKNOWLEDGED:'Đã tiếp nhận', RESOLVED:'Đã xử lý'});
const roleLabels = { family: 'Gia đình', nurse: 'Người chăm sóc', admin: 'Quản trị' };
const mainMenuButtons = document.querySelectorAll('.main-nav [data-view]');
const submenus = document.querySelectorAll('.subnav[data-parent]');
const menuParents = new Map();
for (const button of mainMenuButtons) menuParents.set(button.dataset.view, button.dataset.view);
for (const menu of submenus) {
  for (const button of menu.querySelectorAll('[data-view]')) menuParents.set(button.dataset.view, menu.dataset.parent);
}
let verification = null, verificationContext = '', expiresAt = 0;
let loading = false, refreshQueued = false, caregiver = true, authPrompted = false;
let currentView = 'overview', knownDevices = [], currentSlots = [], lastCommandId = null;
let bootstrapReady = false, accessBlocked = false;
let loginInProgress = false, authVersion = 0;
let refillSessionId = null;
let historyKey = '', historyFetchedAt = 0, historyLoading = false;
let selectedSlot = 1, latestSnapshot = null;
const renderCache = new Map();
function renderChanged(name, value, render) {
  const fingerprint = JSON.stringify(value);
  if (renderCache.get(name) === fingerprint) return;
  render(); renderCache.set(name, fingerprint);
}
const listPages = { events: 1, occurrences: 1, audit: 1, commands: 1, alerts: 1 };
const pageSize = 8;

function selected() { return $('#device').value; }
function tone(value) {
  if (['ON_TIME', 'LATE', 'TAKEN_ON_TIME', 'TAKEN_LATE', 'CONFIRMED', 'VERIFIED', 'APPLIED', 'STORAGE_NORMAL'].includes(value)) return 'success';
  if (['MISSED', 'WRONG_SLOT', 'STORAGE_WARNING', 'AMBIGUOUS_OPEN', 'PENDING'].includes(value)) return 'warning';
  if (['SENSOR_ERROR', 'MEDICATION_MISMATCH', 'PATIENT_BOX_MISMATCH', 'REJECTED', 'PUBLISH_FAILED', 'STALE_VERIFICATION', 'VERIFICATION_EXPIRED', 'VERIFICATION_REPLAY', 'INVALID_ACK'].includes(value)) return 'danger';
  return 'neutral';
}
function badge(value, text) { return '<span class="tag ' + tone(value) + '">' + esc(text || labels[value] || value) + '</span>'; }
function clock(value) {
  if (!value || Number.isNaN(Date.parse(value))) return '—';
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));
}
function dateTime(value) {
  if (!value || Number.isNaN(Date.parse(value))) return 'Chưa đồng bộ';
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));
}
function number(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value) : '—';
}
function scheduleTime(schedule) { return String(schedule.hour).padStart(2, '0') + ':' + String(schedule.minute).padStart(2, '0'); }
function message(selector, text, kind = '') {
  const element = $(selector) || (selector === '#login-result' ? $('#session') : null);
  if (!element) return;
  element.textContent = text;
  element.hidden = !text;
  element.classList.remove('success', 'danger');
  if (kind) element.classList.add(kind);
}
function markCurrent(button, active) {
  button.classList.toggle('active', active);
  if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
}
function showView(view, updateHash = true) {
  if (menuParents.get(view) === 'refill' && !caregiver) {
    view = 'overview';
    history.replaceState(null, '', '#overview');
  }
  if (!menuParents.has(view)) view = 'overview';
  const parent = menuParents.get(view);
  if (view !== 'refill') stopScanner();
  const changed = currentView !== view;
  currentView = view;
  for (const panel of document.querySelectorAll('.view')) panel.hidden = panel.id !== 'view-' + view;
  for (const button of mainMenuButtons) markCurrent(button, button.dataset.view === parent);
  for (const menu of submenus) {
    menu.hidden = menu.dataset.parent !== parent;
    for (const button of menu.querySelectorAll('[data-view]')) markCurrent(button, button.dataset.view === view);
  }
  if (updateHash && location.hash !== '#' + view) history.pushState(null, '', '#' + view);
  if (changed) window.scrollTo(0, 0);
  if (view === 'storage' && bootstrapReady) loadHistory();
}
async function api(url, body) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      method: body ? 'POST' : 'GET', cache: 'no-store', signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const data = await response.json();
    if (!response.ok) {
      const error = new Error(labels[data.result] || ({
        'device offline': 'Hộp đang ngoại tuyến. Chưa ghi nhận mở ngăn.',
        'authentication required': 'Vui lòng đăng nhập.',
        'device not assigned to identity': 'Bạn chưa được phân quyền cho hộp này.',
        'caregiver role required': 'Chức năng dành cho người chăm sóc.',
        'MQTT broker unavailable': 'Chưa kết nối được thiết bị. Vui lòng thử lại.',
        'device must be online before refill': 'Hộp cần trực tuyến trước khi bắt đầu nạp.',
        'device must synchronize UTC before refill': 'Thử lại khi dòng thông tin ngăn hiển thị “UTC đã đồng bộ”.',
        'refill session already exists': 'Đã có phiên nạp. Kết thúc phiên hoặc chờ hết hạn rồi xác minh lại.',
        'valid verification required before confirm': 'Vui lòng xác minh lại trước khi nạp.'
      }[data.error]) || data.error || 'Không thể tải dữ liệu.');
      error.status = response.status;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Quá thời gian chờ. Kiểm tra trạng thái trước khi gửi lại.');
    throw error;
  } finally { clearTimeout(timeout); }
}
function resetVerification(edited = false, cancelSession = true) {
  const hadVerification = Boolean(verification);
  if (cancelSession && refillSessionId && verification) {
    const oldActor = verificationContext ? JSON.parse(verificationContext).actor_id : '';
    api('/api/refill/end', {verification_id:verification, actor_id:oldActor}).catch(() => {});
  }
  verification = null;
  refillSessionId = null;
  $('#confirm').disabled = true;
  $('#authorize-refill').disabled = true;
  $('#end-refill').disabled = true;
  message('#refill-session','');
  if (edited && hadVerification) message('#refill-result', 'Thông tin đã thay đổi. Vui lòng xác minh lại.');
}
function refillBody() {
  return {
    actor_id: $('#actor').value.trim(), box_id: selected(), patient_id: $('#patient').value.trim(),
    slot_id: Number($('#slot').value), medication_code: $('#medication').value.trim()
  };
}
function renderRefillContext() {
  const slot = Number($('#slot').value);
  const assignment = currentSlots.find(item => item.slot_id === slot);
  $('#refill-context').textContent = 'Hộp ' + selected() + ' · Ngăn ' + slot + ' · ' + (assignment ? (assignment.medication_name || assignment.medication_code) + ' (' + assignment.medication_code + ')' : 'Chưa gán');
  if (latestSnapshot && !latestSnapshot.session.local_simulation) {
    const board = latestSnapshot.device;
    $('#refill-context').textContent += ' · ' + (board.status !== 'online' ? 'Hộp ngoại tuyến' : board.utc_synced ? 'UTC đã đồng bộ' : 'Đang chờ UTC');
  }
}
function updateSelectedSlot() {
  const assignment = currentSlots.find(item => item.slot_id === selectedSlot);
  const schedules = (latestSnapshot?.schedules || []).filter(item => item.slot_id === selectedSlot && item.enabled);
  $('#selected-medication').textContent = 'Ngăn ' + selectedSlot + ' · ' + (assignment?.medication_name || assignment?.medication_code || 'Chưa gán thuốc');
  $('#selected-details').textContent = (assignment ? 'Mã ' + assignment.medication_code : 'Chưa có mã thuốc') + ' · ' +
    (schedules.length ? 'Lịch ' + schedules.map(scheduleTime).join(', ') : 'Chưa có lịch nhắc');
  $('#selected-status').textContent = assignment ? 'Đã gán' : 'Chưa gán';
  $('#selected-status').className = 'tag ' + (assignment ? 'success' : 'warning');
  const online=latestSnapshot?.device?.status==='online';
  $('#box-source').textContent=latestSnapshot ? (latestSnapshot.session.local_simulation ? 'Thiết bị mô phỏng phần mềm' : 'Thiết bị MQTT · '+selected()) : 'Chưa có dữ liệu';
  $('#box-live-state').textContent=online ? (labels[latestSnapshot?.device?.state]||'Chờ dữ liệu') : 'Ngoại tuyến';
  $('#box-record-open').hidden=!caregiver || !latestSnapshot?.session?.local_simulation;
  $('#box-lamps').innerHTML=[1,2,3].map(slot=>{
    const boardPanel = latestSnapshot?.panel;
    if (boardPanel) {
      const lit = Boolean(boardPanel.mask & (1 << (slot - 1)));
      const style = lit ? (latestSnapshot.device.state === 'ALERT' ? 'alarm' : 'remind') : 'off';
      return '<span><i class="console-led '+style+'"></i>Ngăn '+slot+' · '+(lit?'Sáng':'Tắt')+'</span>';
    }
    const alert=(latestSnapshot?.alerts?.items||[]).some(a=>a.device_id===selected() && a.slot_id===slot && a.status!=='RESOLVED');
    const remind=(latestSnapshot?.occurrences?.items||[]).some(o=>o.slot_id===slot && o.current_outcome==='PENDING');
    return '<span><i class="console-led '+(!online?'off':alert?'alarm':remind?'remind':'ready')+'"></i>Ngăn '+slot+' · '+(!online?'Tắt':alert?'Cảnh báo':remind?'Nhắc thuốc':'Chờ')+'</span>';
  }).join('');
  $('#virtual-lid').textContent=window.pillboxModel?.isLidOpen(selectedSlot)?'Đẩy ngăn vào':'Kéo ngăn ra';
  document.querySelectorAll('[data-select-slot]').forEach(button => {
    const active = Number(button.dataset.selectSlot) === selectedSlot;
    button.closest('.slot-card')?.classList.toggle('selected', active);
    button.setAttribute('aria-pressed', String(active));
  });
}
function selectSlot(slot, fromModel = false) {
  selectedSlot = Number(slot);
  if (!fromModel) window.pillboxModel?.select(selectedSlot);
  if (!verification && $('#slot').value !== String(selectedSlot)) {
    $('#slot').value = String(selectedSlot);
    renderRefillContext();
  }
  updateSelectedSlot();
}
function renderRefillSession(session) {
  if (!verification || session?.verification_id !== verification) return;
  refillSessionId = session.session_id;
  const fresh = Date.parse(session.expires_at)>Date.now();
  const awaitingClose = fresh && session.status==='CLOSED' && session.end_uptime_ms==null;
  $('#authorize-refill').disabled = true;
  $('#end-refill').disabled = !fresh || (!['PENDING','ACTIVE'].includes(session.status) && !awaitingClose);
  $('#confirm').disabled = !fresh || !['ACTIVE','CLOSED'].includes(session.status) || session.opened_count<1;
  const text = !fresh ? 'Phiên nạp đã hết hạn.' : session.status==='PENDING' ? 'Đang chờ thiết bị cho phép nạp…' :
    session.status==='ACTIVE' ? 'Được phép nạp ngăn '+session.slot_id+(session.opened_count ? ' · Đã ghi nhận mở ngăn.' : ' · Hãy mở đúng ngăn.') :
    awaitingClose ? 'Đang chờ thiết bị kết thúc phiên.' : session.status==='CLOSED' ? 'Thiết bị đã kết thúc phiên nạp.' :
    latestSnapshot?.device.utc_synced ? 'Thiết bị từ chối yêu cầu mở phiên. Bấm Xác minh mã để tạo yêu cầu mới.' :
    'Hãy chờ UTC đã đồng bộ, rồi bấm Xác minh mã để thử lại.';
  message('#refill-session',text,!fresh || session.status==='REJECTED' ? 'danger' : '');
}
function renderCareAlerts(result) {
  const entries=result?.items || [];
  $('#alerts-panel').hidden=!entries.length;
  $('#care-alerts').innerHTML=entries.map(item=>'<div class="care-alert-row '+esc(item.severity)+'"><div><strong>'+esc(item.device_id)+' · '+esc(labels[item.kind] || item.kind)+
    '</strong><small>'+(item.slot_id ? 'Ngăn '+item.slot_id+' · ' : '')+esc(dateTime(item.created_at))+(item.acknowledged_by ? ' · '+esc(item.acknowledged_by) : '')+'</small></div>'+
    (caregiver && item.status==='OPEN' ? '<button class="button secondary" onclick="acknowledgeAlert('+item.alert_id+',\''+
    (['WRONG_SLOT','UNSCHEDULED_OPEN','AMBIGUOUS_OPEN'].includes(item.kind) ? 'resolve' : 'acknowledge')+'\')">'+
    (['WRONG_SLOT','UNSCHEDULED_OPEN','AMBIGUOUS_OPEN'].includes(item.kind) ? 'Đã kiểm tra' : 'Tiếp nhận')+'</button>' : badge(item.status))+'</div>').join('');
}
async function acknowledgeAlert(id,action) {
  try { await api('/api/alerts/'+id+'/ack',{actor_id:$('#actor').value.trim(),action});load(); }
  catch(error) {message('#error',error.message);}
}
function renderDevices(devices, device) {
  $('#devices').innerHTML = devices.map(item => '<article class="surface device-card"><div class="section-heading"><h2>' +
    esc(item.device_id) + '</h2><span class="tag ' + (item.status === 'online' ? 'success' : 'neutral') + '">' +
    (item.status === 'online' ? 'Đã kết nối' : 'Ngoại tuyến') + '</span></div><div class="device-info"><div>Người dùng<strong>' +
    esc(item.patient_name || item.patient_id) + '</strong></div><div>Trạng thái<strong>' + esc(labels[item.state] || 'Chưa có dữ liệu') +
    '</strong></div><div>Giờ UTC<strong>' + (item.utc_synced ? 'Đã đồng bộ' : 'Đang chờ đồng bộ') + '</strong></div><div>Cập nhật lần cuối<strong>' + esc(dateTime(item.last_seen)) +
    '</strong></div><div>Hàng đợi<strong>' + esc(item.queue_depth || 0) + ' chờ · ' + esc(item.queue_dropped || 0) + ' bỏ do đầy</strong></div>' +
    (Number.isInteger(item.wifi_rssi) ? '<div>Wi-Fi<strong>' + esc(item.wifi_rssi) + ' dBm</strong></div>' : '') +
    (item.ip_address ? '<div>Địa chỉ IP<strong>' + esc(item.ip_address) + '</strong></div>' : '') + '</div></article>').join('');
  const online = device?.status === 'online';
  $('#connection').classList.toggle('online', online);
  $('#connection').replaceChildren(Object.assign(document.createElement('i'), { ariaHidden: 'true' }),
    document.createTextNode(selected() + ' · ' + (online ? 'Đã kết nối' : 'Ngoại tuyến')));
  $('#hero-device').textContent = selected();
  $('#hero-patient').textContent = device?.patient_name || device?.patient_id || 'Chưa gán người dùng';
  $('#hero-state').textContent = labels[device?.state] || 'Chưa có trạng thái';
  $('#control-device').textContent = selected();
}
function renderSchedules(schedules, slots, device) {
  const civil = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':').map(Number);
  const minute = Number.isInteger(device?.device_local_minute) ? device.device_local_minute : civil[0] * 60 + civil[1];
  const next = schedules.filter(schedule => schedule.enabled).sort((a, b) =>
    ((a.hour * 60 + a.minute - minute + 1440) % 1440) - ((b.hour * 60 + b.minute - minute + 1440) % 1440)
  )[0];
  $('#next-time').textContent = next ? scheduleTime(next) : '—';
  $('#next-reminder').textContent = next ? 'Ngăn ' + next.slot_id + ' · ' + (next.medication_name || next.medication_code) : 'Chưa có lịch nhắc';
  $('#assigned-count').innerHTML = '<span>' + slots.length + '</span><small>/ 3 ngăn</small>';
  $('#assignment-note').textContent = schedules.filter(schedule => schedule.enabled).length + ' lịch nhắc đang bật';
  $('#schedule-count').textContent = schedules.length + ' lịch';
  $('#slots').innerHTML = [1, 2, 3].map(slot => {
    const assignment = slots.find(item => item.slot_id === slot);
    const times = schedules.filter(schedule => schedule.slot_id === slot && schedule.enabled).sort((a, b) => a.hour * 60 + a.minute - b.hour * 60 - b.minute);
    return '<article class="slot-card' + (selectedSlot === slot ? ' selected' : '') + '"><button type="button" class="slot-select" data-select-slot="' + slot + '" aria-label="Xem ngăn ' + slot + ' trên mô hình"><div class="slot-top"><span class="slot-number">0' + slot + ' / NGĂN ' + slot +
      '</span><span class="tag ' + (assignment ? 'neutral' : 'warning') + '">' + (assignment ? 'Đã gán' : 'Trống') +
      '</span></div><h3>' + esc(assignment?.medication_name || assignment?.medication_code || 'Chưa gán') + '</h3><p>' +
      esc(assignment?.medication_code || '—') + '</p><div>' +
      times.map(schedule => '<span class="slot-time' + (schedule.schedule_id === next?.schedule_id ? ' next' : '') + '">' + scheduleTime(schedule) + '</span>').join('') + '</div></button></article>';
  }).join('');
  $('#schedules').innerHTML = schedules.map(schedule => '<tr><td><strong>' + esc(schedule.schedule_id) + '</strong></td><td>Ngăn ' +
    schedule.slot_id + '</td><td>' + esc(schedule.medication_name || schedule.medication_code) + '<small>' + esc(schedule.medication_code) + '</small></td><td><strong>' + scheduleTime(schedule) +
    '</strong></td><td>' + badge(schedule.enabled ? 'APPLIED' : 'IDLE', schedule.enabled ? 'Đang bật' : 'Đã tắt') + '</td></tr>').join('') ||
    '<tr><td colspan="5" class="empty">Chưa có lịch nhắc.</td></tr>';
}
function renderEvents(events, occurrences, recentEvents) {
  $('#recent-events').innerHTML = recentEvents.slice(0, 4).map(event => '<div class="activity-row"><div class="activity-copy"><strong>' +
    esc(labels[event.event] || event.event) + '</strong><small>' + (event.slot_id ? 'Ngăn ' + event.slot_id : 'Môi trường') +
    (event.schedule_id && !['NONE', 'ENV', 'AMBIGUOUS'].includes(event.schedule_id) ? ' · ' + esc(event.schedule_id) : '') +
    '</small></div>' + badge(event.event) + '<time>' + esc(dateTime(event.occurred_at || event.received_at)) + '</time></div>').join('') ||
    '<p class="empty">Chưa có hoạt động.</p>';
  $('#events').innerHTML = events.map(event => '<tr><td><strong>' + esc(clock(event.occurred_at || event.received_at)) +
    '</strong><small>' + esc(dateTime(event.occurred_at || event.received_at)) + '</small></td><td>' +
    badge(event.event) + '</td><td>' + (event.slot_id ? 'Ngăn ' + event.slot_id : 'Môi trường') +
    '<small>' + esc(event.schedule_id && !['NONE', 'ENV', 'AMBIGUOUS'].includes(event.schedule_id) ? event.schedule_id : '—') +
    '</small></td><td>' + (event.delay_minutes > 0 ? event.delay_minutes + ' phút' : '—') + '</td></tr>').join('') ||
    '<tr><td colspan="4" class="empty">Chưa có hoạt động.</td></tr>';
  $('#occurrences').innerHTML = occurrences.map(item => '<div class="result-row"><span class="result-time">' +
    esc(clock(item.scheduled_at)) + '</span><div class="result-main"><strong>' + esc(item.schedule_id) + ' · Ngăn ' + item.slot_id +
    '</strong><small>' + esc(item.confirmed_at ? 'Xác nhận lúc ' + clock(item.confirmed_at) +
      (item.delay_minutes > 0 ? ' · Trễ ' + item.delay_minutes + ' phút' : '') : dateTime(item.scheduled_at)) +
    '</small></div>' + badge(item.current_outcome) + '</div>').join('') || '<p class="empty">Chưa có kết quả nhắc thuốc.</p>';
}
function renderEnvironment(readings, device) {
  const latest = readings[0];
  const storage = device?.storage_status || 'PENDING';
  const alert = Boolean(latest && (!latest.sensor_ok || ['WARNING', 'STORAGE_WARNING', 'SENSOR_ERROR'].includes(storage)));
  const storageLabel = !latest ? 'Chưa có số đo' : !latest.sensor_ok || storage === 'SENSOR_ERROR' ? 'Lỗi cảm biến' : alert ? 'Vượt ngưỡng' : storage === 'PENDING' ? 'Đang đánh giá' : 'Cập nhật ' + clock(latest.sampled_at || latest.received_at);
  $('#environment-value').closest('.metric').classList.toggle('metric-alert', alert);
  $('#environment-value').innerHTML = latest?.sensor_ok
    ? esc(number(latest.temperature_c)) + '°<small>· ' + esc(number(latest.humidity_percent)) + '% RH</small>' : '—';
  $('#environment-status').textContent = storageLabel;
  $('#environment').innerHTML = '<div class="section-heading"><h2>Môi trường</h2>' +
    (latest ? badge(alert ? 'STORAGE_WARNING' : 'IDLE', storageLabel) : '') + '</div>' +
    (latest ? '<div class="environment-detail"><strong>' + (latest.sensor_ok ? esc(number(latest.temperature_c)) + ' °C' : '—') +
      '</strong><span>' + (latest.sensor_ok ? esc(number(latest.humidity_percent)) + '% RH' : 'Lỗi cảm biến') +
      '</span></div><details><summary>Số đo gần đây</summary>' + readings.slice(0, 5).map(item => '<p>' +
      esc(dateTime(item.sampled_at || item.received_at)) + ' · ' + (item.sensor_ok ?
        esc(number(item.temperature_c)) + ' °C / ' + esc(number(item.humidity_percent)) + '% RH' : 'Lỗi cảm biến') + '</p>').join('') + '</details>' :
      '<p class="empty">Chưa có số đo.</p>');
}
function renderAudit(audit, device) {
  $('#audit').innerHTML = audit.filter(item => item.box_id === device).slice(0, 8).map(item =>
    '<div class="activity-row"><div class="activity-copy"><strong>' + esc(labels[item.result] || item.result) +
    '</strong><small>' + esc(item.actor_id) + ' · ' + esc(item.patient_id) + ' · Ngăn ' + item.slot_id +
    '</small></div><time>' + esc(dateTime(item.timestamp)) + '</time></div>').join('') || '<p class="empty">Chưa có lần nạp thuốc nào.</p>';
}
function renderCommands(commands) {
  $('#commands').innerHTML = commands.map(command => '<div class="command-row"><span>' +
    esc(labels[command.command] || command.command) + (Number.isFinite(command.ack_latency_ms) ? '<small> · ACK ' + esc(command.ack_latency_ms) + ' ms</small>' : '') + '</span>' + badge(command.status, command.status === 'PENDING' ? 'Chờ phản hồi' : null) + '</div>').join('');
  const latest = commands.find(command => command.command_id === lastCommandId);
  if (latest?.command === 'OPEN_SLOT' && latest.status !== 'PENDING') {
    message('#model-open-result', latest.status === 'APPLIED' ? '' :
      'Hộp thuốc chưa xác nhận. Kiểm tra kết nối và phiên bản firmware.', latest.status === 'APPLIED' ? 'success' : 'danger');
  }
  if (latest && latest.status !== 'PENDING') message('#command-result',
    latest.status === 'APPLIED' ? 'Thiết bị đã phản hồi.' : labels[latest.status] || latest.status,
    latest.status === 'APPLIED' ? 'success' : 'danger');
}
function renderPagination(name, result) {
  const target = $('#' + name + '-pagination');
  listPages[name] = result.page;
  if (result.pages <= 1) { target.replaceChildren(); return; }
  const makeButton = (page, text, disabled = false, active = false) =>
    '<button type="button" class="page-button' + (active ? ' active' : '') + '" data-page-list="' +
    name + '" data-page="' + page + '"' + (disabled ? ' disabled' : '') +
    (active ? ' aria-current="page"' : '') + '>' + text + '</button>';
  const visible = [...new Set([1, result.page - 1, result.page, result.page + 1, result.pages])].filter(page => page >= 1 && page <= result.pages).sort((a, b) => a - b);
  let previous = 0;
  const buttons = visible.map(page => {
    const gap = previous && page > previous + 1 ? '<span aria-hidden="true">…</span>' : '';
    previous = page;
    return gap + makeButton(page, page, false, page === result.page);
  }).join('');
  target.innerHTML = '<span class="page-info">' + ((result.page - 1) * result.page_size + 1) + '–' +
    Math.min(result.page * result.page_size, result.total) + ' / ' + result.total + '</span>' +
    makeButton(result.page - 1, 'Trước', result.page === 1) + buttons +
    makeButton(result.page + 1, 'Sau', result.page === result.pages);
}

async function loadHistory(force = false) {
  if (currentView !== 'storage' || historyLoading || accessBlocked || loginInProgress) return;
  const device = selected(), version = authVersion, hours = $('#history-hours').value;
  const key = device + ':' + hours + ':' + version;
  if (!force && key === historyKey && Date.now() - historyFetchedAt < 10000) return;
  historyLoading = true;
  try {
    const result = await api('/api/devices/' + encodeURIComponent(device) + '/environment/history?hours=' + hours);
    if (device !== selected() || version !== authVersion || hours !== $('#history-hours').value) return;
    historyKey = key; historyFetchedAt = Date.now();
    const points = result.items;
    if (!points.length) { $('#environment-chart').innerHTML = '<p class="empty">Chưa có mẫu hợp lệ trong khoảng đã chọn.</p>'; return; }
    const plot = (field, title, color, minRange) => {
      const values = points.map(p => p[field]);
      const low = Math.floor(Math.min(...values) - minRange), high = Math.ceil(Math.max(...values) + minRange);
      const x = i => 50 + (points.length === 1 ? 320 : i * 640 / (points.length - 1));
      const y = v => 145 - (v - low) * 110 / (high - low);
      return '<svg viewBox="0 0 740 180" role="img" aria-label="' + title + '"><text x="50" y="18">' + title + '</text>' +
        '<path d="M50 30V145H700" fill="none" stroke="#aaa"/><text x="4" y="40">' + high + '</text><text x="4" y="145">' + low + '</text>' +
        '<polyline points="' + values.map((v,i) => x(i)+','+y(v)).join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2.5"/>' +
        values.map((v,i) => '<circle cx="'+x(i)+'" cy="'+y(v)+'" r="3" fill="'+color+'"><title>'+esc(number(v))+'</title></circle>').join('') +
        '<text x="50" y="170">' + esc(clock(points[0].received_at)) + '</text><text x="640" y="170">' + esc(clock(points.at(-1).received_at)) + '</text></svg>';
    };
    $('#environment-chart').innerHTML = plot('temperature_c','Nhiệt độ (°C)','#e05224',1) + plot('humidity_percent','Độ ẩm (% RH)','#0757ed',2);
  } catch (error) { $('#environment-chart').textContent = error.message; }
  finally { historyLoading = false; }
}
function renderSession(session) {
  $('#login-form').hidden = Boolean(session.identity);
  $('#logout').hidden = !session.identity;
  $('#settings-open').hidden=Boolean(session.demo_admin);
  if(session.demo_admin && $('#settings-dialog').open)$('#settings-dialog').close();
  const accountLabel = session.auth_enabled
    ? (session.identity.username || session.identity.actor_id) + ' · ' + roleLabels[session.identity.role] : '';
  $('#session').textContent = accountLabel || 'Không yêu cầu khóa truy cập.';
  caregiver = !session.auth_enabled || ['nurse', 'admin'].includes(session.identity.role);
  $('#settings-open').textContent = accountLabel || 'Tài khoản';
  $('#settings-open').title = $('#session').textContent;
  if ($('#simulator-panel')) $('#simulator-panel').hidden = !session.local_simulation || !caregiver;
  document.querySelectorAll('.caregiver-control').forEach(button => { button.hidden = !caregiver; });
  $('#refill-panel').hidden = !caregiver;
  for (const selector of ['.play-package', 'label[for="play-code"]', '#play-code', '.play-add']) {
    const element = document.querySelector(selector);
    if (element) element.hidden = !session.local_simulation;
  }
  for (const id of ['#play-scan', '#play-remind']) {
    const actions = $(id)?.closest?.('.play-actions');
    if (actions) actions.hidden = !session.local_simulation;
  }
  $('#play-camera').hidden = !caregiver;
  $('#actor-field').hidden = session.auth_enabled;
  if (session.auth_enabled) $('#actor').value = session.identity.actor_id;
  if (!caregiver && menuParents.get(currentView) === 'refill') showView(currentView, false);
}
async function load() {
  if (loginInProgress) { refreshQueued = true; return; }
  if (loading) { refreshQueued = true; return; }
  loading = true;
  const version = authVersion;
  let device = selected();
  try {
    if (!bootstrapReady) {
      const assigned = await api('/api/devices');
      if (version !== authVersion) return;
      if (!assigned.length) throw new Error('Chưa có hộp thuốc được phân công.');
      knownDevices = assigned;
      $('#device').replaceChildren(...assigned.map(item => new Option(item.device_id, item.device_id)));
      if (assigned.some(item => item.device_id === device)) $('#device').value = device;
      else {
        device = selected();
        $('#patient').value = assigned.find(item => item.device_id === device)?.patient_id || '';
        resetVerification();
      }
      bootstrapReady = true;
    }
    const query = new URLSearchParams({ page_size: String(pageSize) });
    query.set('actor_id',$('#actor').value.trim());
    for (const [name, page] of Object.entries(listPages)) query.set(name + '_page', String(page));
    const snapshot = await api('/api/devices/' + encodeURIComponent(device) + '/live?' + query);
    if (version !== authVersion) return;
    if (device !== selected()) { refreshQueued = true; return; }
    const { session, devices, events, readings, schedules, occurrences, slots, audit, commands, recent } = snapshot;
    renderSession(session);
    knownDevices = devices;
    const options = devices.map(item => item.device_id);
    if (JSON.stringify(options) !== JSON.stringify([...$('#device').options].map(option => option.value))) {
      $('#device').replaceChildren(...devices.map(item => new Option(item.device_id, item.device_id)));
      $('#device').value = device;
    }
    // A running local Gateway may still serve the previous live response format.
    if (snapshot.reminder_mask == null) {
      const board = snapshot.device;
      snapshot.reminder_mask = board.status === 'online' && board.state === 'REMINDING'
        ? board.led_mask ?? occurrences.items.reduce((mask, row) =>
          row.current_outcome === 'PENDING' ? mask | (1 << (row.slot_id - 1)) : mask, 0) : 0;
    }
    document.querySelectorAll('[data-play-drawer]').forEach(button => {
      const slot = Number(button.dataset.playDrawer);
      const due = Boolean(snapshot.reminder_mask & (1 << (slot - 1)));
      button.classList.toggle('reminder-on', due);
      button.setAttribute('aria-label', 'Ngăn ' + slot + (due ? ' · Đến giờ lấy thuốc' : ''));
    });
    currentSlots = slots;
    if (!session.local_simulation) {
      const board = snapshot.device;
      const online = board.status === 'online';
      const mask = online ? (board.led_mask | snapshot.reminder_mask) : 0;
      const minute = board.device_local_minute;
      const clock = online && Number.isInteger(minute)
        ? [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, '0')).join(':') : '--:--';
      const active = [1, 2, 3].filter(slot => mask & (1 << (slot - 1)));
      const state = online ? labels[board.state] || 'Chờ trạng thái' : 'Ngoại tuyến';
      snapshot.panel = {clock, mask, state: state + (active.length ? ' · Ngăn ' + active.join(', ') : '')};
      const last = snapshot.recent?.[0];
      const activity = last?.slot_id && last.boot_id === board.boot_id
        ? ' · ' + (labels[last.event] || last.event) + ' (ngăn ' + last.slot_id + ')' : '';
      $('.simulation-label').textContent = device + ' · ' + snapshot.panel.state + activity;
    }
    latestSnapshot = snapshot;
    if (stockDevice !== device) {
      stockDevice = device;
      simCount = [1, 2, 3].map(id => slots.find(slot => slot.slot_id === id)?.sample_quantity || 0);
      window.pillboxModel?.setCounts(simCount);
    }
    const deviceScan=snapshot.barcode_scan;
    $('#device-scan-status').textContent=deviceScan ? 'Mã từ mạch '+device+' · '+deviceScan.barcode+' · '+dateTime(deviceScan.received_at) : 'Chưa có mã quét từ mạch.';
    $('#use-device-scan').hidden=!deviceScan||!caregiver;
    updateSelectedSlot();
    window.pillboxModel?.update(snapshot);
    const current = snapshot.device;
    renderChanged('devices', devices, () => renderDevices(devices, current));
    renderChanged('schedules', [schedules, slots, current.device_local_minute, Math.floor(Date.now()/60000)], () => renderSchedules(schedules, slots, current));
    renderChanged('events', [events, occurrences, recent], () => renderEvents(events.items, occurrences.items, recent));
    renderChanged('events-page', events, () => renderPagination('events', events));
    renderChanged('occurrences-page', occurrences, () => renderPagination('occurrences', occurrences));
    renderChanged('environment', [readings, current.storage_status], () => renderEnvironment(readings, current));
    loadHistory();
    renderChanged('audit', audit, () => renderAudit(audit.items, device));
    renderChanged('audit-page', audit, () => renderPagination('audit', audit));
    renderChanged('commands', [commands, lastCommandId], () => renderCommands(commands.items));
    renderChanged('commands-page', commands, () => renderPagination('commands', commands));
    renderRefillContext();
    renderRefillSession(snapshot.refill_session);
    renderChanged('care-alerts',[snapshot.alerts,caregiver],()=>renderCareAlerts(snapshot.alerts));
    if (snapshot.alerts) renderChanged('alerts-page',snapshot.alerts,()=>renderPagination('alerts',snapshot.alerts));
    message('#error', '');
  } catch (error) {
    if (version !== authVersion) return;
    message('#error', error.message);
    $('#connection').classList.remove('online');
    $('#connection').textContent = error.status === 401 ? 'Cần đăng nhập' : 'Chưa kết nối';
    renderCache.clear();
    if (error.status === 403) bootstrapReady = false;
    if (error.status === 401) {
      if (!$('#logout').hidden) {
        location.reload();
        return;
      }
      $('#settings-open').textContent = 'Chưa đăng nhập';
      $('#session').textContent = 'Chưa đăng nhập';
      accessBlocked = true; bootstrapReady = false;
      if (!authPrompted) {
        authPrompted = true;
        if (!$('#settings-dialog').open) $('#settings-dialog').showModal();
      }
    }
  } finally {
    loading = false;
    if (refreshQueued && !accessBlocked) { refreshQueued = false; load(); }
  }
}
async function sendCommand(command) {
  try {
    const response = await api('/api/devices/' + encodeURIComponent(selected()) + '/commands', { command });
    lastCommandId = response.command_id;
    message('#command-result', 'Đã gửi yêu cầu. Đang chờ thiết bị phản hồi…');
    load();
  } catch (error) { message('#command-result', error.message, 'danger'); }
}
async function verifyRefill(event) {
  event.preventDefault();
  resetVerification();
  try {
    const body = refillBody();
    const response = await api('/api/refill/verify', body);
    if (JSON.stringify(body) !== JSON.stringify(refillBody())) return;
    if (response.result === 'VERIFIED') {
      verification = response.verification_id;
      verificationContext = JSON.stringify(body);
      expiresAt = Date.parse(response.expires_at);
      $('#authorize-refill').disabled = false;
      message('#refill-result', 'Mã thuốc phù hợp. Bắt đầu nạp để cho phép mở ngăn.', 'success');
    } else message('#refill-result', labels[response.result] || response.result, 'danger');
  } catch (error) { message('#refill-result', error.message, 'danger'); }
  load();
}
async function authorizeRefill() {
  if (!verification || Date.now()>=expiresAt) {resetVerification();return;}
  $('#authorize-refill').disabled=true;
  try {
    const result=await api('/api/refill/authorize',{verification_id:verification,actor_id:$('#actor').value.trim()});
    refillSessionId=result.session_id;
    $('#end-refill').disabled=false;
    message('#refill-session','Đang chờ thiết bị cho phép nạp…');
    load();
  } catch(error) {$('#authorize-refill').disabled=false;message('#refill-result',error.message,'danger');}
}
async function endRefill() {
  if (!verification) return;
  try {
    await api('/api/refill/end',{verification_id:verification,actor_id:$('#actor').value.trim()});
    message('#refill-session','Đã yêu cầu kết thúc phiên nạp.');load();
  } catch(error) {message('#refill-result',error.message,'danger');}
}
async function confirmRefill() {
  if (!verification || verificationContext !== JSON.stringify(refillBody()) || Date.now() >= expiresAt) {
    resetVerification();
    message('#refill-result', 'Vui lòng xác minh lại thông tin.', 'danger');
    return;
  }
  const id = verification;
  resetVerification(false,false);
  try {
    const response = await api('/api/refill/confirm', { actor_id: $('#actor').value, verification_id: id });
    message('#refill-result', labels[response.result] || response.result, response.result === 'CONFIRMED' ? 'success' : 'danger');
    if (response.session_close) message('#refill-session',response.session_close.status==='PUBLISH_FAILED' ?
      'Chưa gửi được lệnh kết thúc tới hộp. Phiên thiết bị sẽ tự hết hạn.' : 'Đã yêu cầu thiết bị kết thúc phiên. Theo dõi ACK ở mục Thiết bị.');
  } catch (error) { message('#refill-result', error.message, 'danger'); }
  load();
}

let simVerified='',simVersion=0,simCount=[0,0,0],stockDevice=null;
function simContext(){return JSON.stringify([selected(),selectedSlot,currentSlots.find(x=>x.slot_id===selectedSlot)?.medication_code,$('#play-code').value.trim()]);}
function refreshProductPlay(){
  const slot=currentSlots.find(x=>x.slot_id===selectedSlot);
  $('#play-title').textContent='Ngăn kéo '+selectedSlot;
  $('#play-assignment').textContent=slot ? (slot.medication_name||slot.medication_code)+' · '+slot.medication_code : 'Ngăn chưa được gán thuốc. Chọn một ngăn đã có thuốc để thử nạp.';
  $('#play-package-name').textContent=slot?.medication_name||'Bao bì thuốc';
  $('#play-drawer').textContent=window.pillboxModel?.isLidOpen(selectedSlot)?'Đẩy ngăn vào':'Kéo ngăn ra';
  $('#play-add').disabled=simVerified!==simContext()||!window.pillboxModel?.isLidOpen(selectedSlot);
  $('#play-inventory').textContent='Trong mô phỏng: '+simCount[selectedSlot-1]+' / 12 viên ở ngăn '+selectedSlot+'.';
}
function openProductPlay(action='help'){
  if (latestSnapshot?.panel && ['scan', 'refill', 'silence'].includes(action)) {
    if (caregiver) boxAction(action);
    else message('#error', 'Tài khoản gia đình chỉ được theo dõi hộp thuốc.');
    return;
  }
  if(action==='silence'){window.pillboxModel?.setScenario('muted');return;}
  simVersion++;simVerified='';
  $('#play-code').value=currentSlots.find(x=>x.slot_id===selectedSlot)?.medication_code||'';
  $('#play-result').textContent='';
  refreshProductPlay();if(!$('#product-play').open)$('#product-play').showModal();
}
$('#product-help').addEventListener('click',()=>openProductPlay());
$('#play-close').addEventListener('click',()=>$('#product-play').close());
$('#play-next').addEventListener('click',()=>{selectSlot(selectedSlot%3+1);openProductPlay();});
$('#play-drawer').addEventListener('click',()=>{window.pillboxModel?.toggleLid(selectedSlot);refreshProductPlay();updateSelectedSlot();});
$('#play-code').addEventListener('input',()=>{simVerified='';simVersion++;$('#play-add').disabled=true;});
$('#play-scan').addEventListener('click',async()=>{
  simVerified='';$('#play-add').disabled=true;
  const context=simContext(),version=++simVersion,code=$('#play-code').value.trim();
  if(!validBarcode(code)){$('#play-result').textContent='Mã chưa hợp lệ. Kiểm tra lại bao bì.';return;}
  window.pillboxModel?.scanPackage();$('#play-result').textContent='Đang đọc mã trên bao bì…';
  try {
    const medication=await api('/api/medications/barcodes/'+encodeURIComponent(code));
    if(version!==simVersion||context!==simContext())return;
    const slot=currentSlots.find(x=>x.slot_id===selectedSlot);
    if(!slot||slot.medication_code!==medication.medication_code){$('#play-result').textContent='Sai thuốc cho ngăn này. Chọn đúng ngăn hoặc kiểm tra mã bao bì.';window.pillboxModel?.setScenario('alert');return;}
    simVerified=context;$('#play-result').textContent='Đã nhận diện '+medication.medication_name+'. '+(window.pillboxModel?.isLidOpen(selectedSlot)?'Có thể thêm thuốc vào ngăn.':'Kéo ngăn ra trước khi thêm thuốc.');window.pillboxModel?.setBarcodeResult('Mã đúng • '+medication.medication_code);refreshProductPlay();
  }catch(error){if(version===simVersion)$('#play-result').textContent=error.status===404?'Không có mã này trong danh mục. Không thêm thuốc vào mô phỏng.':error.message;}
});
$('#play-add').addEventListener('click',()=>{
  if(simVerified!==simContext()||!window.pillboxModel?.isLidOpen(selectedSlot))return;
  const count=Number($('#play-quantity').value);
  if(!Number.isInteger(count)||count<1||count>12||simCount[selectedSlot-1]+count>12){$('#play-result').textContent='Nhập số nguyên từ 1 đến '+(12-simCount[selectedSlot-1])+', theo chỗ trống của ngăn mô phỏng.';return;}
  simCount[selectedSlot-1]=window.pillboxModel?.addPills(selectedSlot,count)||0;
  window.pillboxModel?.setBarcodeResult('Đã thêm • '+simCount[selectedSlot-1]+' viên mô phỏng');
  simVerified='';refreshProductPlay();$('#product-play').close();
});
$('#play-camera').addEventListener('click',()=>{$('#product-play').close();boxAction('scan');});
for(const [id,scenario] of [['play-remind','remind'],['play-alert','alert'],['play-mute','muted']])$('#'+id).addEventListener('click',()=>{window.pillboxModel?.setScenario(scenario);$('#product-play').close();});
document.querySelectorAll('[data-play-drawer]').forEach(button=>button.addEventListener('click',()=>{selectSlot(button.dataset.playDrawer);window.pillboxModel?.toggleLid(selectedSlot);updateSelectedSlot();}));
document.querySelectorAll('[data-play-action]').forEach(button=>button.addEventListener('click',()=>openProductPlay(button.dataset.playAction)));
let scannerStream = null, scannerFrame = 0, scannerVersion = 0;
function stopScanner() {
  scannerVersion++;
  if (scannerFrame) cancelAnimationFrame(scannerFrame);
  scannerFrame = 0;
  scannerStream?.getTracks().forEach(track => track.stop());
  scannerStream = null;
  $('#scanner-video').srcObject = null;
  $('#scanner-view').hidden = true;
  $('#scanner-stop').hidden = true;
  $('#scanner-start').disabled = false;
  $('#scanner-start').hidden = false;
}
async function createBarcodeReader() {
  const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
  if (window.BarcodeDetector) {
    try {
      const supported = await BarcodeDetector.getSupportedFormats();
      if (formats.every(format => supported.includes(format))) {
        const detector = new BarcodeDetector({formats});
        return async video => (await detector.detect(video))[0]?.rawValue;
      }
    } catch { /* Use the bundled decoder when native detection is unavailable. */ }
  }
  await import('/static/vendor/zxing-0.21.3.min.js');
  const {BrowserMultiFormatReader, BarcodeFormat, DecodeHintType, NotFoundException} = window.ZXing;
  const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, formats.map(format => BarcodeFormat[format.toUpperCase()])]]);
  const reader = new BrowserMultiFormatReader(hints);
  return video => {
    try { return reader.decode(video).getText(); }
    catch (error) { if (!(error instanceof NotFoundException)) throw error; }
  };
}
async function startScanner() {
  if (!caregiver || $('#scanner-start').disabled) return;
  const result = $('#scanner-result');
  if (!navigator.mediaDevices?.getUserMedia) {
    result.textContent = 'Để dùng camera, mở trang bằng localhost hoặc HTTPS. Bạn cũng có thể nhập mã.';
    return;
  }
  const version = ++scannerVersion;
  $('#scanner-start').disabled = true;
  $('#scanner-stop').hidden = false;
  result.textContent = 'Đang mở camera…';
  try {
    const read = await createBarcodeReader();
    if (version !== scannerVersion) return;
    const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false});
    if (version !== scannerVersion) { stream.getTracks().forEach(track => track.stop()); return; }
    scannerStream = stream;
    const video = $('#scanner-video');
    video.srcObject = stream;
    $('#scanner-view').hidden = false;
    await video.play();
    if (version !== scannerVersion) return;
    $('#scanner-start').hidden = true;
    result.textContent = 'Đưa mã vạch vào khung quét.';
    let lastFrame = 0;
    async function scan(now) {
      if (version !== scannerVersion) return;
      if (video.readyState >= 2 && now - lastFrame >= 250) {
        lastFrame = now;
        try {
          const code = await read(video);
          if (version !== scannerVersion) return;
          if (code) {
            $('#barcode').value = code.trim();
            stopScanner();
            await lookupBarcode();
            return;
          }
        } catch {
          if (version !== scannerVersion) return;
          result.textContent = 'Chưa đọc được mã. Hãy giữ bao bì ổn định hoặc nhập mã.';
        }
      }
      scannerFrame = requestAnimationFrame(scan);
    }
    scannerFrame = requestAnimationFrame(scan);
  } catch (error) {
    if (version !== scannerVersion) return;
    stopScanner();
    result.textContent = ({
      NotAllowedError:'Hãy cho phép trang sử dụng camera hoặc nhập mã.',
      NotFoundError:'Không tìm thấy camera. Hãy kết nối camera hoặc nhập mã.',
      NotReadableError:'Không mở được camera. Hãy đóng ứng dụng đang dùng camera và thử lại.'
    })[error.name] || 'Không khởi động được máy quét. Hãy tải lại trang hoặc nhập mã.';
    $('#barcode').focus();
  }
}
function validBarcode(value) {
  if (!/^[\x20-\x7e]{4,48}$/.test(value)) return false;
  if (!/^\d{8}$|^\d{12}$|^\d{13}$/.test(value)) return true;
  const checksum = number => {
    const digits = [...number].map(Number);
    const sum = digits.slice(0, -1).reverse().reduce((total, digit, index) => total + digit * (index % 2 ? 1 : 3), 0);
    return (10 - sum % 10) % 10 === digits.at(-1);
  };
  if (checksum(value)) return true;
  if (value.length !== 8 || !/^[01]/.test(value)) return false;
  const [ns, a, b, c, d, e, f, check] = value;
  const expanded = '012'.includes(f) ? ns + a + b + f + '00' + '00' + c + d + e + check :
    f === '3' ? ns + a + b + c + '00' + '000' + d + e + check :
    f === '4' ? ns + a + b + c + d + '0' + '0000' + e + check :
    ns + a + b + c + d + e + '0000' + f + check;
  return checksum(expanded);
}
let lookupVersion = 0;
async function lookupBarcode() {
  const version = ++lookupVersion;
  const box = selected(), slotId = Number($('#slot').value);
  resetVerification(true);
  $('#medication').value = '';
  const barcode = $('#barcode').value.trim();
  const current = () => version === lookupVersion && box === selected() &&
    slotId === Number($('#slot').value) && barcode === $('#barcode').value.trim();
  $('#barcode-info').hidden = true;
  $('#barcode-info').replaceChildren();
  if (!validBarcode(barcode)) {
    $('#scanner-result').textContent = 'Mã vạch không hợp lệ. Kiểm tra lại số hoặc ký tự trên bao bì.';
    window.pillboxModel?.setBarcodeResult('Mã không hợp lệ');
    return;
  }
  $('#scanner-result').textContent = 'Đang tra cứu mã vạch trong danh mục nội bộ…';
  try {
    const item = await api('/api/medications/barcodes/' + encodeURIComponent(barcode));
    if (!current()) return;
    const assignment = currentSlots.find(slot => slot.slot_id === slotId);
    const matched = assignment?.medication_code === item.medication_code;
    const rows = [
      ['Tên thuốc', item.medication_name], ['Mã thuốc', item.medication_code],
      ['Mã vạch', item.barcode], ['Hàm lượng', item.strength],
      ['Dạng bào chế', item.dosage_form], ['Nhà sản xuất', item.manufacturer],
      ['Mô tả', item.description]
    ].filter(([, value]) => value);
    $('#barcode-info').innerHTML = rows.map(([label, value]) => '<div><strong>' + esc(label) + '</strong><br>' + esc(value) + '</div>').join('');
    const use = document.createElement('button');
    use.type = 'button'; use.className = 'button secondary';
    use.disabled = !matched;
    use.textContent = 'Dùng mã thuốc này';
    use.addEventListener('click', () => {
      if (!current() || currentSlots.find(slot => slot.slot_id === slotId)?.medication_code !== item.medication_code) return;
      $('#medication').value = item.medication_code;
      $('#medication').dispatchEvent(new Event('input', { bubbles: true }));
      message('#refill-result', 'Đã điền mã thuốc. Kiểm tra thông tin rồi chọn Xác minh mã.');
    });
    $('#barcode-info').append(use);
    $('#barcode-info').hidden = false;
    $('#scanner-result').textContent = matched ? 'Thuốc khớp với ngăn đã chọn.' : 'Thuốc không khớp với ngăn đã chọn.';
    window.pillboxModel?.setBarcodeResult(matched ? 'Mã phù hợp' : 'Sai ngăn');
  } catch (error) {
    if (!current()) return;
    $('#scanner-result').textContent = error.status === 404 ? 'Không tìm thấy mã vạch trong danh mục nội bộ. Hãy nhập mã thuốc được gán cho ngăn để xác minh.' : error.message;
    window.pillboxModel?.setBarcodeResult(error.status === 404 ? 'Không nhận diện' : 'Lỗi tra cứu');
  }
}
$('#scanner-start').addEventListener('click', startScanner);
$('#scanner-stop').addEventListener('click', stopScanner);
$('#barcode-lookup').addEventListener('click', lookupBarcode);
$('#use-device-scan').addEventListener('click',()=>{
  if(!caregiver||!latestSnapshot?.barcode_scan)return;
  $('#barcode').value=latestSnapshot.barcode_scan.barcode;lookupBarcode();
});
$('#barcode').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); lookupBarcode(); } });
window.addEventListener('pagehide', stopScanner);
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') stopScanner(); });

document.addEventListener('click', event => {
  const slotButton = event.target.closest('[data-select-slot]');
  if (slotButton) { selectSlot(slotButton.dataset.selectSlot); return; }
  const button = event.target.closest('[data-page-list]');
  if (!button || button.disabled || !(button.dataset.pageList in listPages)) return;
  listPages[button.dataset.pageList] = Number(button.dataset.page);
  load();
});
$('#pillbox-3d').addEventListener('pillbox:select', event => selectSlot(event.detail.slot, true));
$('#pillbox-3d').addEventListener('pillbox:lid', async ({detail}) => {
  updateSelectedSlot();
  if (!detail.open || !latestSnapshot || !caregiver) return;
  const device = selected();
  try {
    const response = await api('/api/devices/' + encodeURIComponent(device) + '/commands',
      {command:'OPEN_SLOT', slot_id:detail.slot});
    if (selected() !== device) return;
    lastCommandId = response.command_id;
    message('#model-open-result', 'Đã gửi yêu cầu mở ngăn ' + detail.slot + '. Đang chờ hộp thuốc.');
    load();
  } catch (error) {
    if (selected() === device) message('#model-open-result', error.message, 'danger');
  }
});
function boxAction(action) {
  if(!caregiver) { $('#box-feedback').textContent='Tài khoản gia đình chỉ được theo dõi hộp thuốc.';return; }
  if(action==='scan'||action==='refill') {
    if(Number($('#slot').value)!==selectedSlot) {resetVerification(true);$('#slot').value=String(selectedSlot);renderRefillContext();}
    showView('refill');
    document.querySelector(action==='scan'?'#scanner-start':'#medication').focus();
    if(action==='scan') startScanner();
  } else if(action==='silence') {
    api('/api/devices/'+encodeURIComponent(selected())+'/commands',{command:'CLEAR_ALERT'}).then(()=>{$('#box-feedback').textContent='Đã gửi yêu cầu tắt âm và đèn. Chờ thiết bị phản hồi ở mục Thiết bị.';load();}).catch(error=>{$('#box-feedback').textContent=error.message;});
  }
}
$('#pillbox-3d').addEventListener('pillbox:action',event=>openProductPlay(event.detail.action));
$('#box-scan').addEventListener('click',()=>boxAction('scan'));
$('#box-refill').addEventListener('click',()=>boxAction('refill'));
$('#box-mute').addEventListener('click',()=>boxAction('silence'));
$('#box-record-open').addEventListener('click',async()=>{
  if(!latestSnapshot?.session.local_simulation||!caregiver)return;
  try{await api('/api/simulator/action',{box_id:selected(),action:'open'+selectedSlot});$('#box-feedback').textContent='Simulator đã ghi nhận mở ngăn '+selectedSlot+'. Kiểm tra trạng thái phiên nạp trước khi xác nhận.';load();}catch(error){$('#box-feedback').textContent=error.message;}
});
function updateBoxClock(){ $('#box-clock').textContent=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date()); }
updateBoxClock();setInterval(updateBoxClock,1000);
window.addEventListener('pillbox:model-ready', () => { window.pillboxModel.setCounts(simCount); if (latestSnapshot) window.pillboxModel.update(latestSnapshot); window.pillboxModel.select(selectedSlot); });
$('#model-reset').addEventListener('click', () => window.pillboxModel?.reset());
$('#virtual-lid').addEventListener('click', () => {
  if (!window.pillboxModel) { message('#error', 'Mô hình 3D chưa sẵn sàng.'); return; }
  const open = window.pillboxModel.toggleLid(selectedSlot);
  $('#virtual-lid').textContent = open ? 'Đẩy ngăn vào' : 'Kéo ngăn ra';
});
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
window.addEventListener('hashchange', () => showView(location.hash.slice(1), false));
$('#device').addEventListener('change', () => {
  stopScanner();
  resetVerification();
  message('#refill-result', '');
  message('#command-result', '');
  lastCommandId = null;
  message('#model-open-result', '');
  for (const name of Object.keys(listPages)) listPages[name] = 1;
  currentSlots = []; renderCache.clear();
  latestSnapshot = null; selectedSlot = 1;
  simVerified='';simCount=[0,0,0];stockDevice=null;simVersion++;
  $('#product-play').close();window.pillboxModel?.resetSimulation();
  window.pillboxModel?.closeAll();
  window.pillboxModel?.setBarcodeResult('');
  $('#patient').value = knownDevices.find(device => device.device_id === selected())?.patient_id || '';
  renderRefillContext();
  load();
});
$('#refill-form').addEventListener('input', () => { resetVerification(true); renderRefillContext(); });
$('#slot').addEventListener('change', () => { resetVerification(true); renderRefillContext(); });
$('#history-hours').addEventListener('change', () => loadHistory(true));
$('#settings-open').addEventListener('click', () => $('#settings-dialog').showModal());
$('#settings-close').addEventListener('click', () => $('#settings-dialog').close());
$('#login-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (loginInProgress) return;
  loginInProgress = true;
  authVersion++;
  $('#login').disabled = true;
  try {
    await api('/auth/login', {username: $('#username').value.trim(), password: $('#password').value});
    location.reload();
  } catch (error) {
    message('#login-result', error.status === 401 ? 'Sai tài khoản hoặc mật khẩu.' : error.message, 'danger');
  } finally {
    $('#password').value = '';
    loginInProgress = false;
    $('#login').disabled = false;
  }
});
$('#logout').addEventListener('click', async () => {
  try {
    await api('/auth/logout', {});
    location.reload();
  } catch (error) { message('#login-result', error.message, 'danger'); }
});
document.querySelectorAll('[data-simulator]').forEach(button => button.addEventListener('click', async () => {
  button.disabled = true;
  try {
    await api('/api/simulator/action', { box_id: selected(), action: button.dataset.simulator });
    message('#simulator-result', 'Đã thực hiện trên ' + selected() + '.', 'success');
    load();
  } catch (error) { message('#simulator-result', error.message, 'danger'); }
  finally { button.disabled = false; }
}));
$('#settings-dialog').addEventListener('click', event => {
  if (event.target === $('#settings-dialog')) {
    const rect = event.target.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.target.close();
  }
});
setInterval(() => {
  if (verification && Date.now() >= expiresAt) {
    resetVerification();
    message('#refill-result', 'Xác minh đã hết hạn. Vui lòng xác minh lại.');
  }
  if (document.visibilityState === 'visible' && !accessBlocked) load();
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !accessBlocked) load();
});
showView(location.hash.slice(1) || 'overview', false);
load();
