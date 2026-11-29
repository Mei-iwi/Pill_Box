// Lightweight perspective view for browsers that cannot initialize WebGL.
window.mountCssPillbox = function () {
  const host = document.getElementById('pillbox-3d');
  host.setAttribute('role', 'group');
  const box = document.createElement('div');
  box.className = 'css-pillbox';
  box.innerHTML = `<div class="css-pillbox-top"><output></output><div>
    <button data-action="scan">Quét mã</button>
    <button data-action="refill">Thêm thuốc</button>
    <button data-action="silence">Tắt báo</button></div></div>
    <div class="css-pillbox-front"></div>`;
  const panel = box.querySelector('.css-pillbox-front');
  const screen = box.querySelector('output');
  const counts = [0, 0, 0];
  const drawers = counts.map((_, index) => {
    const button = document.createElement('button');
    button.textContent = 'Ngăn ' + (index + 1);
    button.setAttribute('aria-expanded', 'false');
    panel.append(button);
    return button;
  });
  host.replaceChildren(box);
  document.getElementById('model-reset').hidden = true;
  document.getElementById('model-fallback').hidden = true;
  let selected = 1, snapshot, status = '', scanningUntil = 0;
  const emit = (name, detail) => host.dispatchEvent(new CustomEvent('pillbox:' + name, {detail}));
  function render() {
    drawers.forEach((drawer, i) => drawer.classList.toggle('board-led-on', Boolean(snapshot?.panel?.mask & (1 << i))));
    drawers.forEach((drawer, i) => drawer.classList.toggle('reminder-on', Boolean(snapshot?.reminder_mask & (1 << i))));
    const slot = snapshot?.slots?.find(item => item.slot_id === selected);
    screen.textContent = [slot?.medication_name || 'Ngăn ' + selected,
      snapshot?.panel ? snapshot.panel.clock + ' · ' + snapshot.panel.state : status || counts[selected - 1] + ' viên mô phỏng'].join('\n');
  }
  const model = {
    setCounts(values) { counts.splice(0, counts.length, ...values); render(); },
    select(slot) { selected = Number(slot); render(); emit('select', {slot:selected}); },
    toggleLid(slot) {
      const open = !this.isLidOpen(slot);
      drawers[slot - 1].setAttribute('aria-expanded', String(open));
      emit('lid', {slot, open});
      return open;
    },
    isLidOpen(slot) { return drawers[slot - 1].getAttribute('aria-expanded') === 'true'; },
    closeAll() { drawers.forEach(button => button.setAttribute('aria-expanded','false')); },
    reset() {}, // The CSS view has a fixed camera.
    update(data) { snapshot = data; render(); },
    setBarcodeResult(value) { status = value; render(); },
    scanPackage() { scanningUntil = performance.now() + 1100; this.setBarcodeResult('Đang quét mã'); },
    isScanning() { return performance.now() < scanningUntil; },
    setScenario(value) { this.setBarcodeResult(({muted:'Đã tắt báo', alert:'Cảnh báo', remind:'Đến giờ lấy thuốc'})[value] || ''); },
    addPills(slot, amount) { counts[slot - 1] = Math.min(12, counts[slot - 1] + amount); render(); return counts[slot - 1]; },
    resetSimulation() { counts.fill(0); scanningUntil = 0; this.closeAll(); this.setBarcodeResult(''); },
    destroy() { box.remove(); }
  };
  drawers.forEach((button, index) => button.onclick = () => {
    model.select(index + 1);
    model.toggleLid(selected);
  });
  box.querySelectorAll('[data-action]').forEach(button => {
    button.onclick = () => emit('action', {action:button.dataset.action});
  });
  window.pillboxModel = model;
  render();
  window.dispatchEvent(new Event('pillbox:model-ready'));
};
