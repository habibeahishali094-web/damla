// Damla — ana uygulama.
// Akış: giriş → boş tuval → niyet (yazı/ses) → widget önizlemesi → "Saklayayım mı?" → pin → taşı/boyutlandır/iyileştir/sil.
// Widget'lar arka planda birbirini besleyebilir; bir değer akınca ilgili widget'lar kısa bir ışıltıyla parlar.
import { applyOps, patchBoxProps, emptyState, sanitizeState } from './core/ops.js';
import { evaluate } from './core/engine.js';
import { renderBox, esc } from './render.js';
import { createStore } from './store.js';

const $ = (s) => document.querySelector(s);
// Hocanın ödev metnindeki örnek niyetler + birkaç ek örnek
const EXAMPLES = ['Final sınavıma geri sayım koy', 'Bugünkü yapılacaklarım', 'İstanbul hava durumu', 'Günde 8 bardak su sayacı', 'Tokyo saati'];
const SIZES = { S: { w: 2, h: 2 }, M: { w: 4, h: 2 }, L: { w: 4, h: 4 } };
const REQUEST_TIMEOUT = 60000;
// Telefonda widget'lar iOS ana ekranı gibi 4 sütunlu bir düzende alt alta akar (CSS); sürükleme masaüstünde.
const MOBILE = window.matchMedia('(max-width: 700px)');

const app = {
  config: null,
  store: null,
  user: null,
  state: emptyState(), // kaydedilmiş tuval
  draft: null, // önizleme: { state, created, changed, deleted, message, question }
  selectedId: null,
  runtime: {}, // dış veriler (hava durumu)
  grid: null,
  busy: false,
  saveTimer: null,
  lastSig: {}, // widget değer imzaları (ışıltı için)
  landed: new Set(), // yeni sabitlenen widget'lar (iniş animasyonu)
};

/* ================= Başlangıç ================= */

async function boot() {
  try {
    const res = await fetch('api/config', { cache: 'no-store' });
    app.config = res.ok ? await res.json() : {};
  } catch {
    app.config = {}; // API yoksa yerel mod
  }
  try {
    app.store = await createStore(app.config);
  } catch (e) {
    console.error(e);
    app.store = await createStore({});
    toast('Supabase yüklenemedi, yerel moda geçildi.', 'warn');
  }
  setupLogin();
  const u = await app.store.currentUser().catch(() => null);
  if (u) await enter(u);
  else showLogin();
}

function setupLogin() {
  const local = app.store.mode === 'local';
  $('#lbl-user span').textContent = local ? 'Kullanıcı adı' : 'E-posta';
  $('#in-user').type = local ? 'text' : 'email';
  $('#in-user').autocomplete = local ? 'username' : 'email';
  $('#in-user').placeholder = local ? 'Kullanıcı adın (ör. habibe)' : 'E-posta adresin';
  $('#lbl-pass').hidden = local;
  $('#in-pass').required = !local;
  $('#btn-signup').hidden = local;
  $('#login-mode').textContent = local
    ? 'Tuvalin bu tarayıcıda, kullanıcı adına özel saklanır.'
    : 'Tuvalin hesabına kaydedilir; başka cihazdan girince de yerinde durur.';

  const go = async (kind) => {
    $('#login-err').textContent = '';
    try {
      const u = kind === 'up' ? await app.store.signUp($('#in-user').value, $('#in-pass').value) : await app.store.signIn($('#in-user').value, $('#in-pass').value);
      await enter(u);
    } catch (e) {
      $('#login-err').textContent = e.message;
    }
  };
  $('#login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    go('in');
  });
  $('#btn-signup').addEventListener('click', () => go('up'));
}

function showLogin() {
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#in-user').focus();
}

async function enter(user) {
  app.user = user;
  try {
    app.state = await app.store.load(user);
  } catch (e) {
    app.state = emptyState();
    toast(e.message, 'err');
  }
  $('#login').hidden = true;
  $('#app').hidden = false;
  const name = user.name.split('@')[0];
  const cap = name.charAt(0).toLocaleUpperCase('tr-TR') + name.slice(1);
  $('#user-name').textContent = cap;
  $('#user-avatar').textContent = cap.charAt(0);
  $('#greet').textContent = `Merhaba ${cap}, suyun durgun.`;
  if (!app.grid) setupApp();
  if (!app.config.llm) toast('Sunucuda model anahtarı yok: widget önerileri çalışmayacak. README › Kurulum.', 'warn', 8000);
  app.lastSig = {};
  rebuild();
  refreshWeather();
  $('#in-chat').focus();
}

/* ================= Tuval ================= */

function setupApp() {
  // eslint-disable-next-line no-undef
  app.grid = GridStack.init(
    {
      column: 12,
      cellHeight: 'auto', // kare hücreler: S=2x2, M=4x2, L=4x4 (telefon widget'ları gibi)
      margin: 8,
      float: true,
      animate: true,
      minRow: 6,
      resizable: { handles: 'e, s, se, sw, w' }, // her kenardan / alt köşelerden serbest boyutlandırma
      draggable: { cancel: 'input,textarea,button,select,option,label,a,.no-drag' },
    },
    '#grid'
  );
  MOBILE.addEventListener('change', () => rebuild());
  app.grid.on('change', (_e, items) => {
    if (app.draft || !items || MOBILE.matches) return;
    let moved = false;
    for (const it of items) {
      const b = app.state.boxes.find((x) => x.id === it.id);
      if (b && (b.x !== it.x || b.y !== it.y || b.w !== it.w || b.h !== it.h)) {
        Object.assign(b, { x: it.x, y: it.y, w: it.w, h: it.h });
        moved = true;
      }
    }
    if (moved) {
      scheduleSave();
      updateSizeButtons();
    }
  });

  const gridEl = $('#grid');
  setupTilt(gridEl);
  gridEl.addEventListener('click', onBoxClick);
  gridEl.addEventListener('change', onBoxChange);
  gridEl.addEventListener('submit', onBoxSubmit);

  $('#chat').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = $('#in-chat').value.trim();
    if (t) handleText(t);
    else if (app.draft) commitDraft();
  });
  $('#btn-yes').addEventListener('click', commitDraft);
  $('#btn-no').addEventListener('click', () => discardDraft(true));
  $('#btn-unselect').addEventListener('click', () => select(null));
  $('#selected-chip').addEventListener('click', (e) => {
    const b = e.target.closest('[data-size]');
    if (b) resizeSelected(b.dataset.size);
  });
  $('#btn-logout').addEventListener('click', async () => {
    await flushSave();
    await app.store.signOut();
    app.user = null;
    app.state = emptyState();
    app.draft = null;
    select(null);
    rebuild();
    showLogin();
  });
  $('#examples').innerHTML = EXAMPLES.map((x) => `<button class="chip glass" type="button">${esc(x)}</button>`).join('');
  $('#examples').addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (c) handleText(c.textContent);
  });
  // Klavye: önizleme açıkken Enter = Evet, Esc = Hayır
  document.addEventListener('keydown', (e) => {
    if (!app.draft) {
      if (e.key === 'Escape' && app.selectedId) select(null);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      discardDraft(true);
    } else if (e.key === 'Enter' && !(document.activeElement?.id === 'in-chat' && $('#in-chat').value.trim())) {
      e.preventDefault();
      commitDraft();
    }
  });
  window.addEventListener('beforeunload', () => flushSave());
  setupVoice();

  setInterval(() => refreshContents(), 30000); // geri sayım, saat
  setInterval(() => refreshWeather(true), 15 * 60000);
}

// Ekranda gösterilecek widget'lar: önizleme varsa taslak + silinecek olanlar.
function viewModel() {
  if (!app.draft) return { state: app.state, marks: {} };
  const marks = {};
  app.draft.created.forEach((id) => (marks[id] = 'new'));
  app.draft.changed.forEach((id) => (marks[id] = 'changed'));
  const boxes = [...app.draft.state.boxes];
  for (const id of app.draft.deleted) {
    const old = app.state.boxes.find((b) => b.id === id);
    if (old) {
      boxes.push(old);
      marks[id] = 'deleted';
    }
  }
  return { state: { ...app.draft.state, boxes }, marks };
}

// Yapı değişince ızgarayı baştan kur.
function rebuild() {
  clearTimeout(app.meltTimer);
  const { state } = viewModel();
  const grid = app.grid;
  grid.removeAll(true);
  document.querySelectorAll('#grid > .grid-stack-item').forEach((e) => e.remove());
  grid.batchUpdate();
  // DOM sırası = yukarıdan aşağı, soldan sağa (telefonda widget'lar bu sırayla alt alta dizilir)
  const ordered = [...state.boxes].sort((a, b) => (a.y ?? 1e9) - (b.y ?? 1e9) || (a.x ?? 0) - (b.x ?? 0));
  for (const b of ordered) {
    const el = document.createElement('div');
    el.className = 'grid-stack-item';
    el.setAttribute('gs-id', b.id);
    el.setAttribute('gs-w', b.w);
    el.setAttribute('gs-h', b.h);
    el.setAttribute('gs-min-w', 2); // 1 hücre içerik için çok dar
    el.setAttribute('gs-min-h', 2);
    el.setAttribute('gs-max-h', 8);
    if (Number.isFinite(b.x) && Number.isFinite(b.y)) {
      el.setAttribute('gs-x', b.x);
      el.setAttribute('gs-y', b.y);
    } else el.setAttribute('gs-auto-position', 'true');
    el.innerHTML = '<div class="grid-stack-item-content"></div>';
    $('#grid').appendChild(el);
    grid.makeWidget(el);
  }
  grid.batchUpdate(false);
  // Otomatik yerleşen widget'ların konumunu duruma yaz (kaydedildiğinde aynı yerde kalsın).
  const target = app.draft ? app.draft.state : app.state;
  for (const n of grid.engine.nodes) {
    const b = target.boxes.find((x) => x.id === n.id);
    if (b) Object.assign(b, { x: n.x, y: n.y, w: n.w, h: n.h });
  }
  const locked = !!app.draft || MOBILE.matches;
  grid.enableMove(!locked);
  grid.enableResize(!locked);
  document.body.classList.toggle('previewing', !!app.draft);
  $('#empty').hidden = state.boxes.length > 0;
  refreshContents();
  if (app.draft?.created.length) {
    const first = document.querySelector(`.grid-stack-item[gs-id="${CSS.escape(app.draft.created[0])}"]`);
    first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

// Değerler değişince sadece widget içlerini yeniden çiz.
function refreshContents() {
  const vm = viewModel();
  const evalState = app.draft ? app.draft.state : app.state;
  const values = evaluate(evalState, { runtime: app.runtime });
  const titles = Object.fromEntries(vm.state.boxes.map((b) => [b.id, b.title]));
  const linked = new Set(vm.state.links.flatMap((l) => [l.from.slice(0, l.from.lastIndexOf('.')), l.to.slice(0, l.to.lastIndexOf('.'))]));
  for (const b of vm.state.boxes) {
    const item = document.querySelector(`.grid-stack-item[gs-id="${CSS.escape(b.id)}"]`);
    const el = item?.querySelector('.grid-stack-item-content');
    if (!el) continue;
    const active = document.activeElement;
    if (active && el.contains(active) && active.tagName === 'INPUT' && active.type === 'text') continue; // yazarken ezme
    el.innerHTML = renderBox(b, values[b.id], { links: vm.state.links, titles, runtime: app.runtime, mark: vm.marks[b.id] || null, selected: b.id === app.selectedId });

    // Arka plan bağlantısı: bağlı bir widget'ın değeri değiştiyse kısa bir ışıltı
    const inSig = JSON.stringify(values[b.id]?.inputs || {});
    const sig = inSig + '|' + JSON.stringify(values[b.id]?.outputs || {});
    const prev = app.lastSig[b.id];
    if (!app.draft && linked.has(b.id) && prev !== undefined && prev !== sig) {
      // girişi değişen widget dalgayı kaynaktan biraz sonra alır: değer suda yayılıyormuş gibi
      pulse(item, prev.split('|')[0] !== inSig ? 320 : 0);
    }
    if (!app.draft) app.lastSig[b.id] = sig;
    item.classList.toggle('landed', app.landed.has(b.id));
  }
}

// 3D cam hissi: imleç widget'ın üstünde gezerken widget hafifçe eğilir, ışık yansıması imleci izler.
function setupTilt(gridEl) {
  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
  let cur = null;
  const reset = (w) => ['--rx', '--ry', '--mx', '--my'].forEach((k) => w.style.removeProperty(k));
  gridEl.addEventListener('pointermove', (e) => {
    if (MOBILE.matches || REDUCED.matches || app.draft || document.body.classList.contains('dragging')) return;
    const w = e.target.closest('.w');
    if (cur && cur !== w) reset(cur);
    cur = w;
    if (!w) return;
    const r = w.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    w.style.setProperty('--ry', ((px - 0.5) * 7).toFixed(2) + 'deg');
    w.style.setProperty('--rx', ((0.5 - py) * 7).toFixed(2) + 'deg');
    w.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
    w.style.setProperty('--my', (py * 100).toFixed(1) + '%');
  });
  gridEl.addEventListener('pointerleave', () => cur && reset(cur));
  app.grid.on('dragstart resizestart', () => {
    document.body.classList.add('dragging');
    if (cur) reset(cur);
  });
  app.grid.on('dragstop resizestop', () => document.body.classList.remove('dragging'));

  // Boyutlandırırken kartın üstünde canlı "4 × 3" etiketi
  const sizeTag = (el) => {
    const n = el.gridstackNode;
    if (!n) return;
    let tag = el.querySelector(':scope > .size-tag');
    if (!tag) {
      tag = document.createElement('div');
      tag.className = 'size-tag';
      el.appendChild(tag);
    }
    const name = Object.entries(SIZES).find(([, z]) => z.w === n.w && z.h === n.h)?.[0];
    tag.textContent = `${n.w} × ${n.h}` + (name ? ` · ${name}` : '');
  };
  app.grid.on('resizestart resize', (_e, el) => {
    el.classList.add('sizing');
    sizeTag(el);
  });
  app.grid.on('resizestop', (_e, el) => {
    sizeTag(el);
    setTimeout(() => el.classList.remove('sizing'), 500);
  });
}

// Bağlı widget'larda değer akınca: widget'ın ortasından bir dalga halkası yayılır.
function pulse(item, delay = 0) {
  setTimeout(() => {
    item.classList.remove('pulse');
    void item.offsetWidth; // animasyonu yeniden başlat
    item.classList.add('pulse');
    item.insertAdjacentHTML('beforeend', '<i class="wave-ring" aria-hidden="true"></i>');
    const ring = item.lastElementChild;
    setTimeout(() => {
      item.classList.remove('pulse');
      ring.remove();
    }, 1400);
  }, delay);
}

// Yeni widget: yukarıdan bir damla düşer, suya değdiği yerde halkalar açılır, widget ortadan yükselir.
function splash(ids) {
  for (const id of ids) {
    const item = document.querySelector(`.grid-stack-item[gs-id="${CSS.escape(id)}"]`);
    if (!item) continue;
    item.insertAdjacentHTML(
      'beforeend',
      '<div class="splash" aria-hidden="true"><svg class="fall" viewBox="0 0 64 80"><use href="#drop3d"/></svg><i class="sring s1"></i><i class="sring s2"></i><i class="sring s3"></i></div>'
    );
    const el = item.lastElementChild;
    setTimeout(() => el.remove(), 2000);
  }
}

// Reddedilen ya da silinen widget suya geri erir; halkalar kapanır.
function melt(ids) {
  for (const id of ids) {
    const item = document.querySelector(`.grid-stack-item[gs-id="${CSS.escape(id)}"]`);
    if (!item) continue;
    item.classList.add('melting');
    item.insertAdjacentHTML('beforeend', '<div class="splash" aria-hidden="true"><i class="sring s1"></i><i class="sring s2"></i></div>');
  }
}
const MELT_MS = 480;

/* ================= Widget içi etkileşimler ================= */

const boxIdOf = (el) => el.closest('.w')?.dataset.id;

function onBoxClick(e) {
  if (app.draft) return;
  const btn = e.target.closest('[data-act]');
  if (!btn) {
    // widget'ın boş bir yerine tıklamak onu seçer (düzenleme modu)
    const id = boxIdOf(e.target);
    if (id && !e.target.closest('input,label,a,form')) select(app.selectedId === id ? null : id);
    return;
  }
  const id = boxIdOf(btn);
  const box = app.state.boxes.find((b) => b.id === id);
  if (!box) return;
  const act = btn.dataset.act;
  if (act === 'select') select(app.selectedId === id ? null : id);
  else if (act === 'delete') proposeOps([{ op: 'delete', id }], `"${box.title}" widget'ı tuvalden kaldırılacak.`);
  else if (act === 'sayac') {
    const d = Number(btn.dataset.d) * box.props.adim;
    app.state = patchBoxProps(app.state, id, { deger: Math.max(0, box.props.deger + d) });
    afterLocalEdit();
  }
}

function onBoxChange(e) {
  if (app.draft || !e.target.matches('[data-act="todo-toggle"]')) return;
  const id = boxIdOf(e.target);
  const box = app.state.boxes.find((b) => b.id === id);
  if (!box) return;
  const idx = Number(e.target.dataset.idx);
  const items = box.props.items.map((it, i) => (i === idx ? { ...it, done: e.target.checked } : it));
  app.state = patchBoxProps(app.state, id, { items });
  afterLocalEdit();
}

function onBoxSubmit(e) {
  if (!e.target.matches('[data-act="todo-add"]')) return;
  e.preventDefault();
  if (app.draft) return;
  const id = boxIdOf(e.target);
  const box = app.state.boxes.find((b) => b.id === id);
  const text = e.target.elements.t.value.trim();
  if (!box || !text) return;
  if (box.props.items.length >= 30) return toast('Bir listede en fazla 30 madde olabilir', 'warn');
  app.state = patchBoxProps(app.state, id, { items: [...box.props.items, { text, done: false }] });
  e.target.elements.t.value = '';
  e.target.elements.t.blur();
  afterLocalEdit();
}

function afterLocalEdit() {
  scheduleSave();
  refreshContents();
}

function select(id) {
  app.selectedId = id;
  const box = app.state.boxes.find((b) => b.id === id);
  $('#selected-chip').hidden = !box;
  $('#selected-title').textContent = box ? box.title : '';
  $('#in-chat').placeholder = box ? `"${box.title}" için ne yapayım? Ör: ilerleme çubuğu ekle, büyüt` : 'Bir niyet damlat… Ör: Final sınavıma geri sayım koy';
  document.body.classList.toggle('has-selection', !!box);
  updateSizeButtons();
  refreshContents();
  if (box) $('#in-chat').focus();
}

function currentSize(b) {
  return Object.entries(SIZES).find(([, s]) => s.w === b.w && s.h === b.h)?.[0];
}

function updateSizeButtons() {
  const b = app.state.boxes.find((x) => x.id === app.selectedId);
  document.querySelectorAll('.size-btn').forEach((btn) => btn.classList.toggle('on', !!b && currentSize(b) === btn.dataset.size));
}

// S / M / L: telefon widget boyutları gibi tek dokunuşla boyutlandırma
function resizeSelected(size) {
  const el = app.selectedId && document.querySelector(`.grid-stack-item[gs-id="${CSS.escape(app.selectedId)}"]`);
  if (!el || app.draft) return;
  app.grid.update(el, { w: SIZES[size].w, h: SIZES[size].h });
}

/* ================= Niyet → önizleme → onay ================= */

const YES = /^(evet|olur|tamam|sakla|kaydet|uygula|tamamdır|ok)\b/i;
const NO = /^(hayır|hayir|yok|vazgeç|vazgec|iptal|istemiyorum)\b/i;

async function handleText(text) {
  if (app.busy) return;
  // Önizleme açıkken "evet/hayır" yazılır (ya da söylenir) ise onay olarak kabul et.
  if (app.draft) {
    if (YES.test(text)) {
      $('#in-chat').value = '';
      return commitDraft();
    }
    if (NO.test(text)) {
      $('#in-chat').value = '';
      return discardDraft(true);
    }
    discardDraft(false);
  }
  setBusy(true);
  showReply('Düşünüyorum', 'thinking');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT);
  try {
    const res = await fetch('api/intent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, state: app.state, selectedId: app.selectedId }),
      signal: ctrl.signal,
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      throw new Error(res.status === 404 ? 'API bulunamadı. Site Vercel üzerinde mi çalışıyor?' : `Sunucu geçersiz yanıt döndü (${res.status})`);
    }
    if (!res.ok) throw new Error(data?.error || `Sunucu hatası (${res.status})`);
    $('#in-chat').value = '';
    if (!Array.isArray(data.ops) || data.ops.length === 0) {
      showReply(data.message || 'Bir şey önermedim.');
      return;
    }
    proposeOps(data.ops, data.message);
  } catch (e) {
    showReply('');
    toast(e.name === 'AbortError' ? 'İstek zaman aşımına uğradı. Tekrar dener misin?' : e.message || 'Bir şeyler ters gitti', 'err', 6000);
  } finally {
    clearTimeout(timer);
    setBusy(false);
  }
}

// İşlemleri kaydetmeden önizler. Kullanıcı "Evet" derse kaydedilir.
function proposeOps(ops, message) {
  let r;
  try {
    r = applyOps(app.state, ops);
  } catch (e) {
    return toast('Öneri uygulanamadı: ' + e.message, 'err');
  }
  if (r.errors.length) {
    console.warn(r.errors);
    return toast('Öneri uygulanamadı: ' + r.errors[0], 'err', 7000);
  }
  const question = r.created.length ? 'Saklayayım mı?' : r.deleted.length && !r.changed.length ? 'Sileyim mi?' : 'Uygulayayım mı?';
  app.draft = { ...r, message, question };
  showReply('');
  $('#proposal-msg').textContent = message || '';
  $('#proposal-q').textContent = question;
  $('#proposal').hidden = false;
  if (r.created.some((id) => r.state.boxes.find((b) => b.id === id)?.type === 'hava')) refreshWeather(false, r.state);
  rebuild();
  splash(r.created);
  $('#btn-yes').focus();
}

function commitDraft() {
  if (!app.draft) return;
  const { created, deleted } = app.draft;
  app.state = app.draft.state;
  app.draft = null;
  if (deleted.includes(app.selectedId)) select(null);
  created.forEach((id) => app.landed.add(id));
  setTimeout(() => created.forEach((id) => app.landed.delete(id)), 1200);
  $('#proposal').hidden = true;
  if (deleted.length) {
    melt(deleted);
    app.meltTimer = setTimeout(rebuild, MELT_MS);
  } else rebuild();
  scheduleSave(true);
  showReply(created.length ? 'Widget yerine oturdu ✓' : deleted.length ? 'Suya geri karıştı ✓' : 'Güncellendi ✓', 'ok');
  setTimeout(() => showReply(''), 2500);
  $('#in-chat').focus();
}

function discardDraft(say) {
  if (!app.draft) return;
  const created = app.draft.created;
  app.draft = null;
  created.forEach((id) => delete app.runtime[id]);
  $('#proposal').hidden = true;
  if (created.length) {
    melt(created);
    app.meltTimer = setTimeout(rebuild, MELT_MS);
  } else rebuild();
  if (say) {
    showReply('Peki, damla suya geri karıştı.');
    setTimeout(() => showReply(''), 2500);
  }
  $('#in-chat').focus();
}

/* ================= Hava durumu (Open-Meteo, anahtarsız) ================= */

async function refreshWeather(force = false, state = app.state) {
  for (const b of state.boxes.filter((x) => x.type === 'hava')) {
    const cur = app.runtime[b.id];
    if (cur && !force && cur.sehir === b.props.sehir && !cur.error) continue;
    if (!cur) app.runtime[b.id] = null;
    fetchWeather(b.props.sehir)
      .then((w) => (app.runtime[b.id] = { ...w, sehir: b.props.sehir }))
      .catch((e) => (app.runtime[b.id] = { error: e.message, sehir: b.props.sehir }))
      .finally(() => refreshContents());
  }
}

async function fetchWeather(city) {
  const get = async (url, what) => {
    let r;
    try {
      r = await fetch(url);
    } catch {
      throw new Error(`${what} servisine ulaşılamadı`);
    }
    if (!r.ok) throw new Error(`${what} servisi yanıt vermedi`);
    return r.json();
  };
  const geo = await get(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=${encodeURIComponent(city)}`, 'Konum');
  const g = geo.results?.[0];
  if (!g) throw new Error(`"${city}" bulunamadı`);
  const f = await get(
    `https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=1&timezone=auto`,
    'Hava'
  );
  return {
    sicaklik: f.current?.temperature_2m ?? null,
    kod: f.current?.weather_code ?? 3,
    gunduz: f.current?.is_day ?? 1,
    max: f.daily?.temperature_2m_max?.[0] ?? null,
    min: f.daily?.temperature_2m_min?.[0] ?? null,
    yagis: f.daily?.precipitation_probability_max?.[0] ?? null,
    yer: g.name,
  };
}

/* ================= Kayıt ================= */

function scheduleSave(now = false) {
  clearTimeout(app.saveTimer);
  setSaveStatus('saving');
  app.saveTimer = setTimeout(flushSave, now ? 0 : 600);
}

async function flushSave() {
  clearTimeout(app.saveTimer);
  if (!app.user) return;
  try {
    await app.store.save(app.user, sanitizeState(app.state));
    setSaveStatus('saved');
  } catch (e) {
    setSaveStatus('error');
    toast(e.message, 'err');
  }
}

function setSaveStatus(s) {
  const el = $('#save-status');
  el.className = 'save ' + s;
  el.textContent = { saving: 'Kaydediliyor…', saved: 'Kaydedildi', error: 'Kaydedilemedi' }[s];
}

/* ================= Ses (Web Speech API) ================= */

function setupVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;
  const mic = $('#btn-mic');
  mic.hidden = false;
  let rec = null;
  mic.addEventListener('click', () => {
    if (rec) return rec.stop();
    rec = new SR();
    rec.lang = 'tr-TR';
    rec.interimResults = true;
    mic.classList.add('on');
    $('#in-chat').placeholder = 'Dinliyorum…';
    rec.onresult = (ev) => {
      const t = Array.from(ev.results).map((r) => r[0].transcript).join('');
      $('#in-chat').value = t;
      if (ev.results[ev.results.length - 1].isFinal) handleText(t.trim());
    };
    rec.onerror = (ev) => toast(ev.error === 'not-allowed' ? 'Mikrofon izni verilmedi' : 'Ses tanınamadı', 'warn');
    rec.onend = () => {
      mic.classList.remove('on');
      rec = null;
      select(app.selectedId);
    };
    rec.start();
  });
}

/* ================= Arayüz yardımcıları ================= */

function setBusy(b) {
  app.busy = b;
  $('#btn-send').disabled = b;
  $('#in-chat').disabled = b;
  document.body.classList.toggle('busy', b);
  if (!b) $('#in-chat').focus();
}

function showReply(text, kind = '') {
  const el = $('#reply');
  el.hidden = !text;
  el.className = 'reply glass ' + kind;
  el.textContent = text;
}

let toastTimer;
function toast(msg, kind = 'info', ms = 4000) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast glass ' + kind;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}

// Beklenmeyen hatalar sayfayı çökertmesin (Z9).
window.addEventListener('error', (e) => toast('Beklenmeyen hata: ' + (e.message || 'bilinmiyor'), 'err'));
window.addEventListener('unhandledrejection', (e) => toast('Beklenmeyen hata: ' + (e.reason?.message || 'bilinmiyor'), 'err'));

window.__damla = app; // test ve hata ayıklama için

boot();
