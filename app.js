const icons = {
  book: '<path d="M3 5c3-1 6-.5 9 2 3-2.5 6-3 9-2v14c-3-1-6-.5-9 2-3-2.5-6-3-9-2zM12 7v14"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
  spark: '<path d="M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  undo: '<path d="m8 6-5 5 5 5m-5-5h11a5 5 0 0 1 5 5v2"/>',
  edit: '<path d="m4 15 11-11 5 5L9 20H4zm9-9 5 5"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
const $ = id => document.getElementById(id);
document.querySelectorAll('[data-icon]').forEach(element => {
  element.innerHTML = icon(element.dataset.icon);
});

const STORAGE = 'aula-al-dia:works';
const PUSH_ID = 'aula-al-dia:push-id';
const LOCAL_ALERTS = 'aula-al-dia:local-alerts';
const LOCAL_SENT = 'aula-al-dia:local-sent';
const serverPush = document.documentElement.dataset.push === 'server' && 'PushManager' in window;
const days = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const shortDate = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short' });
const fullDate = new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric', month: 'short' });
const dialog = $('editor');
const form = $('work-form');
let editing = null;
let weekOffset = 0;
let statusTimer;
let registration;
let subscription;
let syncQueue = Promise.resolve();
let works = JSON.parse(localStorage.getItem(STORAGE) || '[]');

function dayKey(date) {
  const pad = number => String(number).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

function shiftDay(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

const dueMs = work => new Date(work.date + 'T' + work.time).getTime();

function node(tag, className, label) {
  const element = document.createElement(tag);
  element.className = className;
  if (label) element.textContent = label;
  return element;
}

function tell(message) {
  clearTimeout(statusTimer);
  $('status').textContent = message;
  $('status').hidden = false;
  statusTimer = setTimeout(() => { $('status').hidden = true; }, 6500);
}

function renderWeek() {
  const today = new Date();
  const start = shiftDay(today, weekOffset * 7 - (today.getDay() + 6) % 7);
  $('week-range').textContent = shortDate.format(start) + ' al ' + shortDate.format(shiftDay(start, 6));
  $('week').replaceChildren(...days.map((label, index) => {
    const date = shiftDay(start, index);
    const key = dayKey(date);
    const day = node('div', 'day' + (key === dayKey(today) ? ' today' : ''));
    if (key === dayKey(today)) day.setAttribute('aria-current', 'date');
    const heading = node('div', 'day-name', label + ' ');
    heading.append(node('strong', '', String(date.getDate())));
    day.append(heading);
    for (const work of works.filter(work => work.date === key).sort((a, b) => dueMs(a) - dueMs(b))) {
      const chip = node('button', 'day-work' + (work.ready ? ' done' : ''), work.title);
      chip.title = work.title;
      chip.addEventListener('click', () => openEditor(work));
      day.append(chip);
    }
    return day;
  }));
}

function workCard(work) {
  const card = node('article', 'card');
  const top = node('div', 'card-top');
  const edit = node('button', 'icon-button');
  edit.setAttribute('aria-label', 'Editar ' + work.title);
  edit.innerHTML = icon('edit');
  edit.addEventListener('click', () => openEditor(work));
  top.append(node('span', 'subject', work.subject), edit);
  const bottom = node('div', 'card-bottom');
  const time = node('time', '');
  time.dateTime = work.date + 'T' + work.time;
  time.innerHTML = icon('calendar');
  time.append(fullDate.format(dueMs(work)) + ' · ' + work.time);
  const move = node('button', 'move');
  move.innerHTML = icon(work.ready ? 'undo' : 'check');
  move.append(work.ready ? 'Volver a Por hacer' : 'Marcar listo');
  move.addEventListener('click', () => {
    work.ready = !work.ready;
    persist();
    tell(work.ready ? 'Trabajo listo para entregar.' : 'Trabajo movido a Por hacer.');
  });
  bottom.append(time, move);
  card.append(top, node('h4', '', work.title), bottom);
  return card;
}

function render() {
  renderWeek();
  $('total').textContent = works.length + (works.length === 1 ? ' trabajo' : ' trabajos');
  for (const [folder, ready, empty] of [
    ['todo', false, 'Agregá un trabajo para empezar.'],
    ['ready', true, 'Acá aparecen los trabajos que terminaste.'],
  ]) {
    const list = works.filter(work => work.ready === ready).sort((a, b) => dueMs(a) - dueMs(b));
    $(folder + '-count').textContent = list.length;
    $(folder + '-cards').replaceChildren(...(list.length ? list.map(workCard) : [node('p', 'empty', empty)]));
  }
}

function openEditor(work) {
  editing = work?.id || null;
  form.reset();
  form.elements.title.setCustomValidity('');
  form.elements.subject.setCustomValidity('');
  $('editor-title').textContent = work ? 'Editar trabajo' : 'Nuevo trabajo';
  $('remove').hidden = !work;
  form.elements.date.value = dayKey(new Date());
  if (work) {
    for (const field of ['title', 'subject', 'date', 'time', 'notes', 'reminder']) {
      form.elements[field].value = work[field];
    }
  }
  dialog.showModal();
}

function persist() {
  localStorage.setItem(STORAGE, JSON.stringify(works));
  render();
  if (subscription && localStorage.getItem(PUSH_ID)) {
    sync().catch(() => tell('El trabajo se guardó. Los avisos quedaron pendientes de sincronizar.'));
  }
}

$('add').addEventListener('click', () => openEditor());
$('close-editor').addEventListener('click', () => dialog.close());
$('prev-week').addEventListener('click', () => { weekOffset--; renderWeek(); });
$('next-week').addEventListener('click', () => { weekOffset++; renderWeek(); });

form.addEventListener('submit', event => {
  event.preventDefault();
  const work = Object.fromEntries(new FormData(form));
  for (const field of ['title', 'subject']) {
    work[field] = work[field].trim();
    if (work[field]) continue;
    form.elements[field].setCustomValidity('Completá este campo.');
    form.elements[field].reportValidity();
    return;
  }
  const previous = works.find(work => work.id === editing);
  work.id = previous?.id || Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  work.ready = previous?.ready || false;
  works = [...works.filter(item => item.id !== work.id), work];
  persist();
  dialog.close();
  tell('Trabajo guardado.');
});

for (const field of ['title', 'subject']) {
  form.elements[field].addEventListener('input', event => event.target.setCustomValidity(''));
}

$('remove').addEventListener('click', () => {
  if (!window.confirm('¿Eliminar este trabajo?')) return;
  works = works.filter(work => work.id !== editing);
  persist();
  dialog.close();
  tell('Trabajo eliminado.');
});

window.addEventListener('storage', event => {
  if (event.key !== STORAGE) return;
  works = JSON.parse(event.newValue || '[]');
  render();
});

function reminderJobs() {
  return works.filter(work => !work.ready && work.reminder).map(work => {
    const due = dueMs(work);
    const at = due - Number(work.reminder) * 60000;
    return { id: work.id + ':' + at, title: work.title, at, due };
  });
}

async function checkLocalAlerts() {
  if (!registration || !localStorage.getItem(LOCAL_ALERTS) || Notification.permission !== 'granted') return;
  const now = Date.now();
  const sent = JSON.parse(localStorage.getItem(LOCAL_SENT) || '{}');
  for (const id of Object.keys(sent)) {
    if (sent[id] <= now) delete sent[id];
  }
  for (const job of reminderJobs()) {
    if (job.at > now || job.due <= now || sent[job.id]) continue;
    await registration.showNotification('Aula al Día', {
      body: 'Próxima entrega: ' + job.title,
      tag: job.id,
      icon: new URL('icon.svg', registration.scope).href,
      data: { workId: job.id.split(':')[0] },
    });
    sent[job.id] = job.due;
  }
  localStorage.setItem(LOCAL_SENT, JSON.stringify(sent));
}

function sync(disable = false) {
  const result = syncQueue.then(async () => {
    const jobs = reminderJobs();
    const response = await fetch('/api/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: localStorage.getItem(PUSH_ID), subscription, jobs, disable }),
    });
    if (!response.ok) throw new Error('No se pudieron sincronizar los avisos');
    const { id } = await response.json();
    if (disable) localStorage.removeItem(PUSH_ID);
    else localStorage.setItem(PUSH_ID, id);
  });
  syncQueue = result.catch(() => {});
  return result;
}

function supported() {
  return window.isSecureContext && 'serviceWorker' in navigator && 'Notification' in window;
}

function renderNotifications() {
  const active = (subscription && localStorage.getItem(PUSH_ID)) || localStorage.getItem(LOCAL_ALERTS);
  $('notification-label').textContent = active ? 'Desactivar avisos' : 'Activar avisos';
}

async function prepareRegistration() {
  await navigator.serviceWorker.register('./sw.js');
  registration = await navigator.serviceWorker.ready;
  if (serverPush) subscription = await registration.pushManager.getSubscription();
  renderNotifications();
}

$('notifications').addEventListener('click', async () => {
  if (!supported()) {
    tell('Los avisos requieren HTTPS y un navegador compatible. En iPhone, agregá la app a la pantalla de inicio.');
    return;
  }
  $('notifications').disabled = true;
  try {
    if (localStorage.getItem(LOCAL_ALERTS)) {
      localStorage.removeItem(LOCAL_ALERTS);
      tell('Avisos desactivados.');
    } else if (subscription && localStorage.getItem(PUSH_ID)) {
      await sync(true);
      await subscription.unsubscribe();
      subscription = null;
      tell('Avisos desactivados.');
    } else {
      if (await Notification.requestPermission() !== 'granted') {
        tell('Permití las notificaciones de Aula al Día en los ajustes del navegador.');
        return;
      }
      if (!registration) await prepareRegistration();
      if (!serverPush) {
        localStorage.setItem(LOCAL_ALERTS, '1');
        tell('Avisos activados mientras la app esté abierta.');
        return;
      }
      if (!subscription) {
        const response = await fetch('/api/push/key');
        if (!response.ok) throw new Error('No se encontró la clave de avisos');
        const { key } = await response.json();
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
      await sync();
      tell('Avisos activados en este dispositivo.');
    }
  } catch {
    if (registration && Notification.permission === 'granted' && !localStorage.getItem(PUSH_ID)) {
      localStorage.setItem(LOCAL_ALERTS, '1');
      tell('Avisos activados mientras la app esté abierta. El navegador no pudo activar los avisos en segundo plano.');
    } else {
      tell('No se pudieron configurar los avisos. Probá de nuevo.');
    }
  } finally {
    renderNotifications();
    $('notifications').disabled = false;
  }
});

window.addEventListener('online', () => {
  if (subscription && localStorage.getItem(PUSH_ID)) sync().catch(() => {});
});

render();
const requested = new URLSearchParams(location.search).get('trabajo');
const requestedWork = works.find(work => work.id === requested);
if (requestedWork) openEditor(requestedWork);
if (supported()) {
  setInterval(() => checkLocalAlerts().catch(() => {}), 10000);
  prepareRegistration().then(() => {
    if (subscription && localStorage.getItem(PUSH_ID)) return sync();
  }).catch(() => {});
}
