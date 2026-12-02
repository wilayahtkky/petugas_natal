const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyK2eQdrPuTF2kPt5IVXwaHP2vcwEFZnzkxc2xILx93at6rJXp-7AMCsCf4_LV1jislSg/exec';

let appState = {
  records: [],
  kelompokList: [],
  jadwalList: [],
  meta: {},
  auth: {
    loggedIn: false,
    user: '',
    pass: ''
  }
};

document.addEventListener('DOMContentLoaded', () => {
  initTabs();
  initEventListeners();
  fetchData(false);
});

function initTabs() {
  const tabBtns = document.querySelectorAll('.tab-btn');
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      tabBtns.forEach(b => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      document.getElementById(btn.dataset.tab).classList.add('active');
    });
  });
}

function initEventListeners() {
  document.getElementById('filter-event').addEventListener('change', onEventFilterChange);
  document.getElementById('filter-waktu').addEventListener('change', renderAll);
  document.getElementById('filter-kelompok').addEventListener('change', renderAll);
  document.getElementById('filter-search').addEventListener('input', renderAll);

  document.getElementById('btn-reset-filter').addEventListener('click', () => {
    document.getElementById('filter-event').value = '';
    populateWaktuDropdown('');
    document.getElementById('filter-waktu').value = '';
    document.getElementById('filter-kelompok').value = '';
    document.getElementById('filter-search').value = '';
    renderAll();
  });

  document.getElementById('btn-sync').addEventListener('click', () => {
    fetchData(true);
  });

  // Auth Modal
  const modal = document.getElementById('modal-login');
  document.getElementById('btn-auth').addEventListener('click', () => {
    if (appState.auth.loggedIn) {
      appState.auth = { loggedIn: false, user: '', pass: '' };
      document.getElementById('btn-auth').textContent = '🔒 Login PIC/Admin';
      showToast('Logout berhasil. Nomor HP kembali disembunyikan.');
      fetchData(false);
    } else {
      document.getElementById('login-error').classList.add('hidden');
      modal.classList.remove('hidden');
    }
  });

  document.getElementById('btn-close-modal').addEventListener('click', () => {
    modal.classList.add('hidden');
  });

  document.getElementById('form-login').addEventListener('submit', e => {
    e.preventDefault();
    const user = document.getElementById('login-user').value.trim();
    const pass = document.getElementById('login-pass').value.trim();
    verifyLogin(user, pass);
  });
}

function jsonpRequest(params) {
  return new Promise((resolve, reject) => {
    const cbName = 'cb_natal_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    const url = new URL(APPS_SCRIPT_URL);
    Object.keys(params).forEach(k => url.searchParams.set(k, params[k]));
    url.searchParams.set('callback', cbName);

    const script = document.createElement('script');
    window[cbName] = data => {
      delete window[cbName];
      script.remove();
      resolve(data);
    };
    script.onerror = () => {
      delete window[cbName];
      script.remove();
      reject(new Error('Gagal terhubung ke server Google Apps Script.'));
    };
    script.src = url.toString();
    document.body.appendChild(script);
  });
}

async function verifyLogin(user, pass) {
  try {
    const res = await jsonpRequest({ action: 'login', user, pass });
    if (res.authorized) {
      appState.auth = { loggedIn: true, user, pass };
      document.getElementById('modal-login').classList.add('hidden');
      document.getElementById('btn-auth').textContent = '🔓 Logout (' + user + ')';
      showToast('Login berhasil! Nomor HP PIC ditampilkan.');
      fetchData(false);
    } else {
      document.getElementById('login-error').classList.remove('hidden');
    }
  } catch (err) {
    showToast(err.message);
  }
}

async function fetchData(forceRefresh) {
  const syncBar = document.getElementById('sync-status');
  syncBar.textContent = forceRefresh ? 'Menyinkronkan ke GSheet sumber...' : 'Memuat data jadwal...';

  try {
    const params = { action: 'getData' };
    if (forceRefresh) params.refresh = '1';
    if (appState.auth.loggedIn) {
      params.user = appState.auth.user;
      params.pass = appState.auth.pass;
    }

    const res = await jsonpRequest(params);
    if (res.status === 'success') {
      appState.records = res.records || [];
      appState.kelompokList = res.kelompokList || [];
      appState.jadwalList = res.jadwalList || [];
      appState.meta = res.meta || {};

      populateFilters();
      renderAll();

      const note = appState.meta.note ? ` | ⚠️ ${appState.meta.note}` : '';
      syncBar.textContent = `Update terakhir: ${appState.meta.lastSync || '-'} • Kuota baca sumber hari ini: ${appState.meta.sourceReadsToday || 0}/${appState.meta.maxReadsPerDay || 10}x${note}`;
    } else {
      syncBar.textContent = 'Data belum tersedia. Jalankan syncDanRapikanData() di Apps Script.';
    }
  } catch (err) {
    syncBar.textContent = err.message;
  }
}

function populateFilters() {
  const selEvent = document.getElementById('filter-event');
  const currentEvent = selEvent.value;
  const uniqueEvents = [...new Set(appState.jadwalList.map(j => j.event))];

  selEvent.innerHTML = '<option value="">Semua Event</option>';
  uniqueEvents.forEach(ev => {
    const opt = document.createElement('option');
    opt.value = ev;
    opt.textContent = ev;
    selEvent.appendChild(opt);
  });
  selEvent.value = currentEvent;

  populateWaktuDropdown(selEvent.value);

  const selKel = document.getElementById('filter-kelompok');
  const currentKel = selKel.value;
  selKel.innerHTML = '<option value="">Semua Kelompok (18 Tim)</option>';
  appState.kelompokList.forEach(kel => {
    const opt = document.createElement('option');
    opt.value = kel;
    opt.textContent = kel;
    selKel.appendChild(opt);
  });
  selKel.value = currentKel;
}

function onEventFilterChange() {
  const selectedEv = document.getElementById('filter-event').value;
  populateWaktuDropdown(selectedEv);
  renderAll();
}

function populateWaktuDropdown(selectedEvent) {
  const selWaktu = document.getElementById('filter-waktu');
  const prevWaktu = selWaktu.value;
  const filteredJadwal = selectedEvent
    ? appState.jadwalList.filter(j => j.event === selectedEvent)
    : appState.jadwalList;

  selWaktu.innerHTML = '<option value="">Semua Hari &amp; Jam</option>';
  filteredJadwal.forEach(j => {
    const opt = document.createElement('option');
    opt.value = j.waktu;
    opt.textContent = j.waktu;
    selWaktu.appendChild(opt);
  });

  if ([...selWaktu.options].some(o => o.value === prevWaktu)) {
    selWaktu.value = prevWaktu;
  } else {
    selWaktu.value = '';
  }
}

function getFilteredRecords() {
  const fEvent = document.getElementById('filter-event').value;
  const fWaktu = document.getElementById('filter-waktu').value;
  const fKel = document.getElementById('filter-kelompok').value;
  const fSearch = document.getElementById('filter-search').value.trim().toLowerCase();

  return appState.records.filter(r => {
    if (fEvent && r.event !== fEvent) return false;
    if (fWaktu && r.waktu !== fWaktu) return false;
    if (fKel) {
      const matchDirect = r.kelompok === fKel;
      const matchGabungan = r.kelompok === 'SORAK / SIE Liturgi' && (fKel === 'SORAK' || fKel === 'SIE Liturgi');
      if (!matchDirect && !matchGabungan) return false;
    }
    if (fSearch) {
      const hay = `${r.nama} ${r.pic} ${r.kelompok} ${r.keterangan}`.toLowerCase();
      if (!hay.includes(fSearch)) return false;
    }
    return true;
  });
}

function renderAll() {
  const filtered = getFilteredRecords();
  updateKPIs(filtered);
  renderMatrixTable(filtered);
  renderDetailAccordion(filtered);
}

function updateKPIs(filtered) {
  const totalOrang = filtered.reduce((sum, r) => sum + (Number(r.jumlah) || 1), 0);
  const activeKel = new Set(filtered.map(r => r.kelompok)).size;
  const activeJadwal = new Set(filtered.map(r => r.waktu)).size;

  document.getElementById('kpi-total-orang').textContent = totalOrang.toLocaleString('id-ID');
  document.getElementById('kpi-total-baris').textContent = `${filtered.length} baris entri`;
  document.getElementById('kpi-kelompok-aktif').textContent = `${activeKel} / ${appState.kelompokList.length}`;
  document.getElementById('kpi-jadwal-aktif').textContent = `${activeJadwal} / ${appState.jadwalList.length}`;
  document.getElementById('detail-count-badge').textContent = `${totalOrang} orang`;
}

function renderMatrixTable(filtered) {
  const fEvent = document.getElementById('filter-event').value;
  const fWaktu = document.getElementById('filter-waktu').value;
  const fKel = document.getElementById('filter-kelompok').value;

  const activeCols = appState.jadwalList.filter(j => {
    if (fEvent && j.event !== fEvent) return false;
    if (fWaktu && j.waktu !== fWaktu) return false;
    return true;
  });

  const activeRows = fKel
    ? appState.kelompokList.filter(k => k === fKel)
    : appState.kelompokList;

  const thead = document.querySelector('#table-matriks thead');
  const tbody = document.querySelector('#table-matriks tbody');
  const tfoot = document.querySelector('#table-matriks tfoot');

  // Header
  let headHtml = '<tr><th>Kelompok / Tim</th>';
  activeCols.forEach(c => {
    const shortEvent = c.event.replace(/^\d+\.\s*/, '');
    headHtml += `<th><small>${shortEvent}</small><br/>${c.waktu}</th>`;
  });
  headHtml += '<th class="col-total">TOTAL</th></tr>';
  thead.innerHTML = headHtml;

  // Body
  const colSums = new Array(activeCols.length).fill(0);
  let grandTotal = 0;
  let bodyHtml = '';

  activeRows.forEach(kel => {
    let rowSum = 0;
    let rowHtml = `<tr><td>${kel}</td>`;

    activeCols.forEach((col, cIdx) => {
      const count = filtered
        .filter(r => {
          if (r.waktu !== col.waktu) return false;
          if (r.kelompok === kel) return true;
          if (r.kelompok === 'SORAK / SIE Liturgi' && (kel === 'SORAK' || kel === 'SIE Liturgi')) {
            return r.keterangan.toLowerCase().includes(kel.toLowerCase());
          }
          return false;
        })
        .reduce((acc, cur) => acc + (Number(cur.jumlah) || 1), 0);

      rowSum += count;
      colSums[cIdx] += count;
      const cls = count > 0 ? 'num-filled' : 'num-zero';
      rowHtml += `<td class="${cls}">${count}</td>`;
    });

    grandTotal += rowSum;
    rowHtml += `<td class="col-total">${rowSum}</td></tr>`;
    bodyHtml += rowHtml;
  });
  tbody.innerHTML = bodyHtml;

  // Footer
  let footHtml = '<tr><td>TOTAL PER SESI</td>';
  colSums.forEach(s => {
    footHtml += `<td>${s}</td>`;
  });
  footHtml += `<td>${grandTotal}</td></tr>`;
  tfoot.innerHTML = footHtml;
}

function renderDetailAccordion(filtered) {
  const container = document.getElementById('detail-accordion-list');
  if (filtered.length === 0) {
    container.innerHTML = '<p style="color:#6b7280;font-size:0.88rem;">Tidak ada data petugas untuk kombinasi filter ini.</p>';
    return;
  }

  // Group by Kelompok -> Waktu
  const groups = {};
  filtered.forEach(r => {
    const key = `${r.kelompok}|||${r.event}|||${r.waktu}`;
    if (!groups[key]) {
      groups[key] = {
        kelompok: r.kelompok,
        event: r.event,
        waktu: r.waktu,
        pic: r.pic,
        hpPic: r.hpPic,
        totalOrang: 0,
        items: []
      };
    }
    groups[key].totalOrang += (Number(r.jumlah) || 1);
    groups[key].items.push(r);
  });

  let html = '';
  Object.values(groups).forEach((g, idx) => {
    const picInfo = g.pic ? `PIC: <strong>${g.pic}</strong> ${g.hpPic ? '(' + g.hpPic + ')' : ''}` : 'PIC belum diisi';
    const listItems = g.items.map((item, i) => {
      const labelJumlah = item.jumlah > 1 ? ` (${item.jumlah} org)` : '';
      const badge = item.keterangan ? `<span class="person-ket">${item.keterangan}</span>` : '';
      return `<li><span>${i + 1}. ${item.nama}${labelJumlah}</span>${badge}</li>`;
    }).join('');

    html += `
      <div class="accordion-item ${idx === 0 ? 'open' : ''}">
        <button class="accordion-header" type="button" onclick="this.parentElement.classList.toggle('open')">
          <span>${g.kelompok} — <small style="font-weight:500;color:#4b5563;">${g.waktu}</small></span>
          <span class="meta-tag">${g.totalOrang} org</span>
        </button>
        <div class="accordion-body">
          <div class="pic-banner">${picInfo}</div>
          <ul class="person-list">${listItems}</ul>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 3500);
}