// Widget'ların HTML'i (Liquid Glass). LLM'den gelen hiçbir metin HTML olarak yorumlanmaz: hepsi esc() ile kaçırılır.
// Her widget bir "container" olduğu için boyutuna (S/M/L) göre CSS container query ile kendini düzenler.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmt = (v) => {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  if (typeof v === 'number') return v.toLocaleString('tr-TR', { maximumFractionDigits: 2 });
  return esc(v);
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Halka (ring) — geri sayım, sayaç ve yapılacaklar için
function ring(pct, { size = 100, stroke = 9, cls = '', inner = '' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = pct === null || pct === undefined ? null : clamp(pct, 0, 100);
  return `<div class="ring ${cls}" style="--size:${size}px">
    <svg viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle class="ring-bg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"/>
      ${p === null ? '' : `<circle class="ring-fg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p / 100)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`}
    </svg>
    <div class="ring-in">${inner}</div>
  </div>`;
}

// Open-Meteo hava kodu → { metin, ikon, tema }
export function weatherInfo(code, isDay = 1) {
  const night = isDay === 0;
  if (code === 0) return { metin: 'Açık', ikon: night ? '🌙' : '☀️', tema: night ? 'night' : 'sunny' };
  if (code <= 3) return { metin: code === 1 ? 'Az bulutlu' : code === 2 ? 'Parçalı bulutlu' : 'Bulutlu', ikon: night ? '☁️' : '⛅', tema: night ? 'night' : 'cloudy' };
  if (code <= 48) return { metin: 'Sisli', ikon: '🌫️', tema: 'fog' };
  if (code <= 57) return { metin: 'Çisenti', ikon: '🌦️', tema: 'rain' };
  if (code <= 67) return { metin: 'Yağmurlu', ikon: '🌧️', tema: 'rain' };
  if (code <= 77) return { metin: 'Karlı', ikon: '❄️', tema: 'snow' };
  if (code <= 82) return { metin: 'Sağanak', ikon: '🌧️', tema: 'rain' };
  if (code <= 86) return { metin: 'Kar sağanağı', ikon: '🌨️', tema: 'snow' };
  return { metin: 'Fırtına', ikon: '⛈️', tema: 'storm' };
}

function body(box, val, runtime) {
  const p = box.props;
  const o = val?.outputs || {};
  const i = val?.inputs || {};
  switch (box.type) {
    case 'todo': {
      const items = p.items
        .map(
          (it, idx) => `<li class="${it.done ? 'done' : ''}">
            <label><input type="checkbox" data-act="todo-toggle" data-idx="${idx}" ${it.done ? 'checked' : ''}><span class="tick" aria-hidden="true"></span><span class="txt">${esc(it.text)}</span></label></li>`
        )
        .join('');
      return `<div class="todo-head">${ring(o.ilerleme, { size: 40, stroke: 5, cls: 'mini' })}<div><div class="num">${o.tamamlanan}<small>/${o.toplam}</small></div><div class="sub">tamamlandı</div></div></div>
        <ul class="todo">${items || '<li class="sub">Liste boş</li>'}</ul>
        <form class="todo-add" data-act="todo-add"><input name="t" maxlength="140" placeholder="+ Madde ekle" autocomplete="off"></form>`;
    }
    case 'countdown': {
      const t = new Date(p.target);
      const dateStr = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }).format(t);
      const linked = typeof i.ilerleme === 'number';
      const pct = linked ? i.ilerleme : p.ilerlemeGoster ? o.gecenYuzde : null;
      const done = o.kalanSaat === 0 && o.kalanGun === 0;
      const big = done ? '0' : o.kalanGun > 1 ? o.kalanGun : o.kalanSaat;
      const unit = done ? 'bitti' : o.kalanGun > 1 ? 'gün' : 'saat';
      return `<div class="cd">
          ${ring(pct, { size: 112, stroke: 10, cls: linked ? 'linked' : '', inner: `<div class="num">${big}</div><div class="sub">${unit}</div>` })}
          <div class="cd-meta"><div class="sub">${esc(dateStr)}</div>${pct !== null ? `<div class="pct">%${fmt(Math.round(pct))} ${linked ? 'tamamlandı' : 'geçti'}</div>` : ''}</div>
        </div>`;
    }
    case 'hesap': {
      const a = typeof i.a === 'number' ? i.a : p.a;
      const b = typeof i.b === 'number' ? i.b : p.b;
      const sym = { topla: '+', fark: '−', carp: '×', bol: '÷', yuzde: '÷', enKucuk: 'min', enBuyuk: 'maks' }[p.islem];
      return `<div class="calc">
          <div class="num grad">${fmt(o.sonuc)}</div>
          <div class="unit">${esc(p.birim)}</div>
          <div class="sub formula">${p.aciklama ? esc(p.aciklama) : `${fmt(a)} ${sym} ${fmt(b)}`}</div>
        </div>`;
    }
    case 'sayac':
      return `<div class="counter">
          ${ring(p.hedef ? o.ilerleme : null, { size: 96, stroke: 9, inner: `<div class="num">${fmt(p.deger)}</div><div class="sub">${p.hedef ? '/ ' + fmt(p.hedef) + ' ' : ''}${esc(p.birim)}</div>` })}
          <div class="counter-btns">
            <button class="round" data-act="sayac" data-d="-1" aria-label="Azalt">−</button>
            <button class="round plus" data-act="sayac" data-d="1" aria-label="Artır">+</button>
          </div>
        </div>`;
    case 'not': {
      const txt = esc(p.metin).replace(/\{\{\s*(a|b)\s*\}\}/g, (_, k) => `<b class="slot">${fmt(i[k])}</b>`);
      return `<div class="note">${txt.replace(/\n/g, '<br>')}</div>`;
    }
    case 'link':
      return `<ul class="links">${p.linkler
        .map((l) => {
          let host = '';
          try {
            host = new URL(l.url).hostname.replace(/^www\./, '');
          } catch {
            /* yoksay */
          }
          const letter = (l.etiket || host || '?').trim().charAt(0).toLocaleUpperCase('tr-TR') || '?';
          return `<li><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer"><span class="fav">${esc(letter)}</span><span class="lt"><b>${esc(l.etiket)}</b><small>${esc(host)}</small></span><span class="go">↗</span></a></li>`;
        })
        .join('')}</ul>`;
    case 'saat': {
      const parts = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: 'numeric', hour12: false, timeZone: p.saatDilimi }).formatToParts(new Date());
      const h = Number(parts.find((x) => x.type === 'hour')?.value || 0) % 24;
      const m = Number(parts.find((x) => x.type === 'minute')?.value || 0);
      const ha = ((h % 12) + m / 60) * 30;
      const ma = m * 6;
      const ticks = Array.from({ length: 12 }, (_, k) => `<line x1="50" y1="7" x2="50" y2="${k % 3 === 0 ? 15 : 12}" transform="rotate(${k * 30} 50 50)"/>`).join('');
      const night = h < 6 || h >= 19;
      return `<div class="clock ${night ? 'night' : ''}">
          <svg viewBox="0 0 100 100" class="face" aria-hidden="true">
            <circle cx="50" cy="50" r="47" class="dial"/>
            <g class="ticks">${ticks}</g>
            <line class="hand h" x1="50" y1="50" x2="50" y2="28" transform="rotate(${ha} 50 50)"/>
            <line class="hand m" x1="50" y1="50" x2="50" y2="16" transform="rotate(${ma} 50 50)"/>
            <circle cx="50" cy="50" r="3.2" class="pin"/>
          </svg>
          <div class="clock-meta"><div class="num">${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}</div><div class="sub">${esc(p.sehirAdi || p.saatDilimi.split('/').pop().replace(/_/g, ' '))}</div></div>
        </div>`;
    }
    case 'grafik': {
      const vals = o._vals || [];
      const max = Math.max(1, ...vals.map((v) => Math.abs(v)));
      return `<div class="chart">${p.etiketler
        .map(
          (e, k) => `<div class="bar-row"><span class="lbl">${esc(e)}</span><span class="track"><i style="width:${(Math.abs(vals[k] || 0) / max) * 100}%"></i></span><span class="v">${fmt(vals[k])}${esc(p.birim ? ' ' + p.birim : '')}</span></div>`
        )
        .join('')}</div>`;
    }
    case 'hava': {
      const w = runtime?.[box.id];
      if (!w) return `<div class="wx loading"><div class="sub">${esc(p.sehir)}</div><div class="temp shimmer">··°</div></div>`;
      if (w.error) return `<div class="wx"><div class="place">${esc(p.sehir)}</div><div class="err">${esc(w.error)}</div></div>`;
      const info = weatherInfo(w.kod, w.gunduz);
      return `<div class="wx">
          <div class="wx-top"><span class="place">${esc(w.yer)}</span><span class="ico">${info.ikon}</span></div>
          <div class="temp">${fmt(Math.round(w.sicaklik))}°</div>
          <div class="wx-bottom"><div class="cond">${info.metin}</div><div class="sub">Y:${fmt(Math.round(w.max))}° D:${fmt(Math.round(w.min))}° · ☂ %${fmt(w.yagis)}</div></div>
        </div>`;
    }
    default:
      return `<div class="err">Bilinmeyen kutu</div>`;
  }
}

// Kutu, arka planda başka kutulardan besleniyorsa küçük bir etiket: "⚡ Konular · Final"
function feeds(box, links, titles) {
  const src = [...new Set(links.filter((l) => l.to.startsWith(box.id + '.')).map((l) => l.from.slice(0, l.from.lastIndexOf('.'))))];
  if (!src.length) return '';
  return `<div class="feed" title="Bu widget arka planda şu widget'lardan besleniyor">⚡ ${src.map((id) => esc(titles[id] || '?')).join(' · ')}</div>`;
}

function themeClass(box, runtime) {
  if (box.type !== 'hava') return '';
  const w = runtime?.[box.id];
  if (!w || w.error) return 'wx-cloudy';
  return 'wx-' + weatherInfo(w.kod, w.gunduz).tema;
}

export function renderBox(box, val, { links = [], titles = {}, runtime = {}, mark = null, selected = false } = {}) {
  const badge = mark ? `<span class="badge ${mark}">${{ new: 'Önizleme', changed: 'Değişecek', deleted: 'Silinecek' }[mark]}</span>` : '';
  return `<div class="w w-${esc(box.type)} ${themeClass(box, runtime)} ${mark ? 'mark-' + mark : ''} ${selected ? 'selected' : ''}" data-id="${esc(box.id)}">
    <div class="w-top">
      <span class="w-title">${esc(box.title)}</span>
      ${badge}
      ${mark ? '' : `<span class="w-acts"><button class="act" data-act="select" title="Bu widget'ı düzenle">✎</button><button class="act" data-act="delete" title="Sil">✕</button></span>`}
    </div>
    <div class="w-body">${body(box, val, runtime)}</div>
    ${val?.error && box.type !== 'hava' ? `<div class="w-err">${esc(val.error)}</div>` : ''}
    ${feeds(box, links, titles)}
  </div>`;
}
