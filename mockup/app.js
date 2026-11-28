/* Prototyp mEmerytura — port 1:1 animacji z mobywatel-ai (.sheet, .qrx, .lmenu, .todo, .auth)
   + 5 person, pełnoekranowe powiadomienie o filarach, przekierowanie do firmy z sukcesem i błędem */

const STATE = {
  persony: {},
  katalog: { II: [], III: [] },
  stala: { min_brutto: 1978.49, min_netto: 1800.43 },
  staticMode: false,
  activePersonaId: 'marta',
  consented: {},
  alerts: {},
  promoSeen: {},
  customOfe: {},
  removedOfe: {},       // personaId -> true (gdy usunięto domyślne OFE)
  customFilar3: {},
  removedFilar3: {},    // personaId -> Set/Array usuniętych id produktów
  scaCallback: null,
  pinBuffer: '',
  addFlow: { step: 1, filar: null, produkt: null, firma: null },
  chatHistory: []
};

/* Produkty ograniczone ustawowo do 1 aktywnego konta na osobę (PPK i PPE mogą mieć wiele rachunków, np. po zmianie pracy) */
const SINGLE_ACCOUNT_PRODUCTS = new Set(['OFE', 'IKE', 'IKZE', 'OIPE']);

/* --- Uniwersalny kalkulator I, II i III filaru (zgodny 1:1 z serwer/persony.py) --- */
const ROK_BIEZACY = 2026;
const EMERYTURA_MIN_BRUTTO = 1978.49;
const EMERYTURA_PODSTAWOWA_KRUS = Math.round(EMERYTURA_MIN_BRUTTO * 0.90 * 100) / 100;
const STAWKA_SKLADKI = 0.1952;
const REALNA_WALORYZACJA = 0.015;
const REALNY_ZWROT_FILARY = 0.025;
const WIEK_EMERYTALNY = { K: 60, M: 65 };

function dzielnikGusDlaWieku(wiek) {
  return Math.round(Math.max(120, 264.2 + (60 - Number(wiek)) * 9.06) * 10) / 10;
}

function bruttoNaNetto(brutto) {
  const zdrowotna = brutto * 0.09;
  const pit = Math.max(0, brutto - 2500) * 0.12;
  return Math.max(0, Math.round((brutto - zdrowotna - pit) * 100) / 100);
}

function obliczEmeryture(p, plecCalc, ofe, f3, ignoreOverride = false) {
  const plec = (plecCalc === 'K' || plecCalc === 'M') ? plecCalc : (p.plec || 'K');
  const system = p.system_filar1 || (p.poza_zus ? 'mundurowy' : 'zus');
  const wiekTeraz = Number(p.wiek || 30);
  const stazTeraz = Number(p.staz_ogolny_lat || 0);
  const pensja = Number(p.wynagrodzenie_brutto || 6500);

  let wiekDocelowy = WIEK_EMERYTALNY[plec];
  if (!ignoreOverride && p.wiek_emerytalny_override != null) {
    wiekDocelowy = Number(p.wiek_emerytalny_override);
  } else if (!ignoreOverride && system === 'mundurowy') {
    wiekDocelowy = wiekTeraz + Math.max(0, Math.round(25 - stazTeraz));
  }

  const lataDo = Math.max(0, wiekDocelowy - wiekTeraz);
  const dzielnik = dzielnikGusDlaWieku(wiekDocelowy);

  let bruttoF1 = 0;
  if (system === 'mundurowy') {
    const stazKoncowy = stazTeraz + lataDo;
    const procent = Math.min(0.75, Math.max(0.40, 0.60 + (stazKoncowy - 25) * 0.03));
    bruttoF1 = Math.round(pensja * procent * 100) / 100;
  } else if (system === 'krus') {
    const lataSkladkowe = stazTeraz + lataDo;
    const czescSkladkowa = EMERYTURA_PODSTAWOWA_KRUS * 0.01 * lataSkladkowe;
    const wspUzup = Math.max(0.85, 0.95 - Math.max(0, lataSkladkowe - 20) * 0.005);
    const czescUzup = EMERYTURA_PODSTAWOWA_KRUS * wspUzup;
    bruttoF1 = Math.round((czescSkladkowa + czescUzup) * 100) / 100;
    if (lataSkladkowe >= 25 && bruttoF1 < EMERYTURA_MIN_BRUTTO) {
      bruttoF1 = EMERYTURA_MIN_BRUTTO;
    }
  } else if (system === 'stan_spoczynku') {
    bruttoF1 = Math.round(pensja * 0.75 * 100) / 100;
  } else if (p.tryb_zus === 'gorniczy') {
    const kwotaBazowa2026 = 7140;
    const lataKoncowe = stazTeraz + lataDo;
    const przelicznik = Number(p.przelicznik || 1.5);
    bruttoF1 = Math.round((0.24 * kwotaBazowa2026 + 0.013 * pensja * lataKoncowe * przelicznik) * 100) / 100;
  } else {
    const z = p.zus || {};
    const k0 = Number(z.konto_glowne || 0) + Number(z.subkonto || 0);
    const przelicznik = Number(p.przelicznik || 1.0);
    const skladkaRoczna = pensja * STAWKA_SKLADKI * 12 * przelicznik;
    const r = REALNA_WALORYZACJA;
    const fvK0 = lataDo > 0 ? k0 * Math.pow(1 + r, lataDo) : k0;
    const fvSkladki = lataDo > 0 ? skladkaRoczna * ((Math.pow(1 + r, lataDo) - 1) / r) : 0;
    bruttoF1 = Math.round(((fvK0 + fvSkladki) / dzielnik) * 100) / 100;
  }

  const wzrostDod = Math.pow(1 + REALNY_ZWROT_FILARY, lataDo);
  let dodatkoweBrutto = 0;
  let dodatkoweNetto = 0;
  if (ofe && Number(ofe.saldo || 0) > 0) {
    const mOfe = (Number(ofe.saldo) * wzrostDod) / dzielnik;
    dodatkoweBrutto += mOfe;
    dodatkoweNetto += mOfe * 0.91;
  }
  (f3 || []).forEach((item) => {
    const s = Number(item.saldo || 0);
    if (s <= 0) return;
    const mProd = (s * wzrostDod) / dzielnik;
    dodatkoweBrutto += mProd;
    dodatkoweNetto += mProd * (item.typ === 'IKZE' ? 0.90 : 1.0);
  });

  dodatkoweBrutto = Math.round(dodatkoweBrutto * 100) / 100;
  dodatkoweNetto = Math.round(dodatkoweNetto * 100) / 100;
  const nettoF1 = bruttoNaNetto(bruttoF1);

  return {
    systemFilar1: system,
    plec,
    wiekDocelowy,
    lataDo,
    rokPrzejscia: ROK_BIEZACY + lataDo,
    bruttoF1,
    nettoF1,
    dodatkoweBrutto,
    dodatkoweMies: dodatkoweNetto,
    brutto: Math.round((bruttoF1 + dodatkoweBrutto) * 100) / 100,
    netto: Math.round((nettoF1 + dodatkoweNetto) * 100) / 100
  };
}

const $ = (s) => document.querySelector(s);
const app = $('#app');

const ICONS = {
  bell: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5zM10 20.5a2 2 0 0 0 4 0"/></svg>`,
  bellCheck: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5zM10 20.5a2 2 0 0 0 4 0"/><path d="m9.5 11.5 1.8 1.8 3.4-3.6"/></svg>`,
  okBig: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 5 5 9-10"/></svg>`,
  errBig: `<svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/></svg>`
};

function fmtZl(v) {
  return Number(v || 0).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' zł';
}

function initials(p) {
  return (p.imie[0] + p.nazwisko[0]).toUpperCase();
}

function showToast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}

function tickClock() {
  $('#clock').textContent = new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
}
tickClock();
setInterval(tickClock, 15000);

/* --- Sheets (1:1 .sheet z mobywatel-ai) --- */
function closeAllSheets() {
  ['sheet-consent', 'sheet-emerytura', 'sheet-error'].forEach((id) => {
    const el = $(`#${id}`);
    el.classList.remove('on');
    el.setAttribute('aria-hidden', 'true');
  });
}

function openSheet(id) {
  ['sheet-consent', 'sheet-emerytura', 'sheet-error'].forEach((sid) => {
    const el = $(`#${sid}`);
    const on = sid === id;
    el.classList.toggle('on', on);
    el.setAttribute('aria-hidden', String(!on));
  });
}

function switchTab(tab) {
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-view').forEach((t) => t.classList.remove('active'));
  if (tab === 'uslugi' || tab === 'dokumenty') {
    $(`#tab-${tab}`).classList.add('active');
    $('#screenTitle').textContent = tab === 'uslugi' ? 'Usługi' : 'Dokumenty';
  } else {
    $('#tab-inne').classList.add('active');
    const names = { qr: 'Kod QR', szukaj: 'Szukaj', wiecej: 'Więcej' };
    $('#screenTitle').textContent = names[tab] || 'mObywatel';
    $('#otherTabTitle').textContent = names[tab] || 'Zakładka';
  }
}

/* --- Persony i menu .lmenu (1:1 z mobywatel-ai) --- */
function currentPersona() {
  return STATE.persony[STATE.activePersonaId];
}

function getPersonaFilar3(p) {
  const removed = new Set(STATE.removedFilar3[p.id] || []);
  const all = [...(p.filar3 || []), ...(STATE.customFilar3[p.id] || [])];
  return all.filter((x) => !removed.has(x.id));
}

function getPersonaOfe(p) {
  if (STATE.customOfe[p.id]) return STATE.customOfe[p.id];
  if (STATE.removedOfe[p.id]) return null;
  return p.ofe || null;
}

function findExistingSingleProduct(p, typ) {
  if (!SINGLE_ACCOUNT_PRODUCTS.has(typ)) return null;
  if (typ === 'OFE') {
    const ofe = getPersonaOfe(p);
    return ofe ? ofe.firma : null;
  }
  const found = getPersonaFilar3(p).find((x) => x.typ === typ);
  return found ? found.firma : null;
}

function renderPersonaChrome() {
  const p = currentPersona();
  if (!p) return;
  $('#docPhoto').textContent = initials(p);
  $('#docName').textContent = `${p.imie.toUpperCase()} ${p.nazwisko.toUpperCase()}`;
  $('#docPesel').textContent = `PESEL: ${p.pesel.slice(0, 6)}•••••`;
  $('#notifDot').hidden = false;
}

function openPersonaMenu() {
  const list = $('#personaList');
  list.innerHTML = '';
  Object.values(STATE.persony).forEach((p) => {
    const on = p.id === STATE.activePersonaId;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = on ? 'on' : '';
    btn.innerHTML = `
      <span class="oav">${initials(p)}</span>
      <b>${p.imie}</b>
      <small>${p.rola_krotka}</small>
    `;
    btn.onclick = () => {
      STATE.activePersonaId = p.id;
      STATE.chatHistory = [];
      renderPersonaChrome();
      closePersonaMenu();

      const anySheetOpen = document.querySelector('.sheet.on');
      if (anySheetOpen) {
        openEmeryturaForPersona(p);
      } else if (p.pokaz_promo && !STATE.promoSeen[p.id]) {
        STATE.promoSeen[p.id] = true;
        setTimeout(() => openPromo(), 240);
      }
      showToast(`Osoba: ${p.imie} ${p.nazwisko} (${p.rola_opis})`);
    };
    list.appendChild(btn);
  });
  app.classList.add('menu');
}

function closePersonaMenu() {
  app.classList.remove('menu');
}

function updateConsentScreen(p) {
  const organ = p.organ || 'ZUS';
  const organPelny = p.organ_pelny || 'Zakład Ubezpieczeń Społecznych (ZUS)';
  $('#consentHeading').textContent = `Udostępnij dane z ${organ}`;
  $('#consentLead').textContent = `Aby wyświetlić symulację przyszłej emerytury oraz informacje o Twoich świadczeniach, mObywatel potrzebuje Twojej zgody na pobranie danych z instytucji: ${organPelny}.`;
  $('#consentSourceTitle').textContent = `Źródło danych: ${organ}`;
  $('#consentSourceDesc').textContent = `Dane potwierdzone oficjalną pieczęcią elektroniczną (${organ}).`;
}

function openEmeryturaForPersona(p) {
  if (!STATE.consented[p.id]) {
    updateConsentScreen(p);
    openSheet('sheet-consent');
    return;
  }
  if (p.typ === 'brak_danych') {
    $('#errorReasonText').textContent = p.powod_bledu;
    openSheet('sheet-error');
    return;
  }
  renderEmeryturaDashboard();
  openSheet('sheet-emerytura');
}

/* --- Pełnoekranowe powiadomienie (zachęta do II i III filaru) --- */
function openPromo() {
  const el = $('#qrx-promo');
  el.classList.add('on');
  el.setAttribute('aria-hidden', 'false');
}

function closePromo() {
  const el = $('#qrx-promo');
  el.classList.remove('on');
  el.setAttribute('aria-hidden', 'true');
}

/* --- SCA: Face ID (oryginalna nakładka .auth z mobywatel-ai) lub PIN --- */
function openSca(contextText, onSuccess) {
  STATE.scaCallback = onSuccess;
  STATE.pinBuffer = '';
  $('#scaContext').textContent = contextText;
  setScaMode('bio');
  updatePinDots();
  const s = $('#scaSheet');
  s.classList.add('on');
  s.setAttribute('aria-hidden', 'false');
}

function cancelSca() {
  const s = $('#scaSheet');
  s.classList.remove('on');
  s.setAttribute('aria-hidden', 'true');
  STATE.scaCallback = null;
}

function setScaMode(mode) {
  const isBio = mode === 'bio';
  $('#scaTabBio').classList.toggle('active', isBio);
  $('#scaTabPin').classList.toggle('active', !isBio);
  $('#scaBioView').hidden = !isBio;
  $('#scaPinView').hidden = isBio;
}

function triggerFaceIdOverlay() {
  const cb = STATE.scaCallback;
  const s = $('#scaSheet');
  s.classList.remove('on');
  s.setAttribute('aria-hidden', 'true');
  STATE.scaCallback = null;

  const f = $('#faceid');
  $('#faceLabel').textContent = 'Face ID';
  f.classList.add('on');
  f.setAttribute('aria-hidden', 'false');
  setTimeout(() => {
    f.classList.add('done');
    $('#faceLabel').textContent = 'Potwierdzono';
  }, 850);
  setTimeout(() => {
    f.classList.remove('on', 'done');
    f.setAttribute('aria-hidden', 'true');
    if (cb) cb();
  }, 1350);
}

function updatePinDots() {
  document.querySelectorAll('#pinDots i').forEach((d, idx) => d.classList.toggle('filled', idx < STATE.pinBuffer.length));
}

function pinPress(digit) {
  if (STATE.pinBuffer.length >= 4) return;
  STATE.pinBuffer += digit;
  updatePinDots();
  if (STATE.pinBuffer.length === 4) {
    setTimeout(() => {
      const cb = STATE.scaCallback;
      const s = $('#scaSheet');
      s.classList.remove('on');
      s.setAttribute('aria-hidden', 'true');
      STATE.scaCallback = null;
      if (cb) cb();
    }, 220);
  }
}

function pinBack() {
  STATE.pinBuffer = STATE.pinBuffer.slice(0, -1);
  updatePinDots();
}

/* --- Dashboard mEmerytura (minimalistyczny podział „dziel i pisz”) --- */
function renderEmeryturaDashboard() {
  const p = currentPersona();
  const box = $('#emeryturaContent');
  const ofe = getPersonaOfe(p);
  const f3 = getPersonaFilar3(p);

  if (p.typ === 'emeryt') {
    const e = p.emerytura_biezaca;
    const alertOn = !!STATE.alerts[p.id];
    box.innerHTML = `
      <div class="hero-card retiree">
        <div class="hero-kicker">Aktualna emerytura • ${p.imie} ${p.nazwisko}</div>
        <div class="hero-val">${fmtZl(e.kwota_netto)}</div>
        <div class="hero-sub">na rękę (netto) • ${fmtZl(e.kwota_brutto)} brutto</div>

        <div class="payout-strip">
          <div>
            <small>Kolejna wypłata z ZUS</small>
            <strong>${e.nastepna_wyplata}</strong>
          </div>
          <small>${e.numer_swiadczenia}</small>
        </div>

        <button class="alert-btn ${alertOn ? 'active' : ''}" type="button" onclick="togglePayoutAlert()">
          ${alertOn ? ICONS.bellCheck : ICONS.bell}
          <span>${alertOn ? 'Alert o wypłacie włączony' : 'Dodaj alert o wypłacie'}</span>
        </button>
      </div>
      ${renderExtraProductsHtml(ofe, f3, p)}
    `;
    return;
  }

  // Uniwersalny widok dla pracujących z automatyczną kalkulacją pierwszej emerytury (wg wieku i płci z mObywatela)
  const z = p.zus || {};
  const estActive = obliczEmeryture(p, p.plec || 'K', ofe, f3);

  const sumaDodatkowych = (ofe ? Number(ofe.saldo || 0) : 0) + (f3 || []).reduce((acc, x) => acc + Number(x.saldo || 0), 0);
  const sumaKapitalu = Number(z.konto_glowne || 0) + Number(z.subkonto || 0) + sumaDodatkowych;
  const sys = estActive.systemFilar1;
  let lewaEtykieta = 'Zgromadzone środki';
  let lewaWartosc = fmtZl(sumaKapitalu);
  if (sys === 'mundurowy' || sys === 'stan_spoczynku') {
    lewaEtykieta = 'Podstawa uposażenia';
    lewaWartosc = fmtZl(p.wynagrodzenie_brutto);
  } else if (sys === 'krus') {
    lewaEtykieta = 'Lata składkowe KRUS';
    lewaWartosc = `${Number(p.staz_ogolny_lat || 0) + estActive.lataDo} lat`;
  }

  const infoRows = [
    ['Twój wiek', `${p.wiek} lat`, false],
    ['Wiek emerytalny', `${estActive.wiekDocelowy} lat (za ${estActive.lataDo} lat)`, false],
    ['Planowany rok', `${estActive.rokPrzejscia} r.`, false],
    ['Staż', p.staz_etykieta || `${p.staz_ogolny_lat} lat`, false]
  ];
  if (p.uprzywilejowana_uwaga) {
    infoRows.push(['Uprawnienie szczególne', p.uprzywilejowana_uwaga, true]);
  }

  const extraPillHtml = estActive.dodatkoweMies > 0
    ? `<span class="hero-extra-pill">w tym +${fmtZl(estActive.dodatkoweMies)} / mies. z II i III filaru</span>`
    : '';

  const infoIconBtn = `<button class="info-i-btn" type="button" onclick="openSpecialInfoModal()" aria-label="Informacja o uprawnieniu szczególnym"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7.5" r=".7" fill="currentColor" stroke="none"/><path d="M12 11.5v5.5"/></svg></button>`;

  box.innerHTML = `
    <div class="hero-card">
      <div class="hero-kicker">Szacowana pierwsza emerytura • ${p.imie} ${p.nazwisko}</div>
      <div class="hero-val">${fmtZl(estActive.netto)}</div>
      <div class="hero-sub">netto / mies. (${fmtZl(estActive.brutto)} brutto)</div>
      ${extraPillHtml}
      <div class="hero-meta-row">
        <div>
          <small>${lewaEtykieta}</small>
          <strong>${lewaWartosc}</strong>
        </div>
        <div>
          <small>Organ</small>
          <strong>${p.organ}</strong>
        </div>
      </div>
    </div>

    <div class="ui">
      <div class="rows">
        ${infoRows.map(([k, v, hasInfo]) => `
          <div class="row">
            ${hasInfo ? `<span class="row-label-info">${k}${infoIconBtn}</span>` : `<span>${k}</span>`}
            <b>${v}</b>
          </div>
        `).join('')}
      </div>
    </div>

    ${renderExtraProductsHtml(ofe, f3, p)}
  `;
}

function renderExtraProductsHtml(ofe, f3, p) {
  let html = '';
  if (ofe) {
    html += `
      <div class="group-hd"><span>Filar II — OFE</span></div>
      <div class="prod-list">
        <div class="prod-card">
          <span class="code-sq" style="background:${ofe.kolor}">${ofe.kod}</span>
          <div class="prod-mid">
            <strong>${ofe.firma}</strong>
            <small>Otwarty Fundusz Emerytalny</small>
          </div>
          <div class="prod-right">
            <strong>${fmtZl(ofe.saldo)}</strong>
          </div>
        </div>
      </div>
    `;
  }

  if (f3 && f3.length > 0) {
    const suma = f3.reduce((acc, x) => acc + Number(x.saldo || 0), 0);
    html += `<div class="group-hd"><span>Filar III</span><span>${fmtZl(suma)}</span></div><div class="prod-list">`;
    f3.forEach((item) => {
      html += `
        <div class="prod-card">
          <span class="code-sq" style="background:${item.kolor}">${item.kod}</span>
          <div class="prod-mid">
            <strong>${item.firma}</strong>
            <small>${item.typ} • Filar III</small>
          </div>
          <div class="prod-right">
            <strong>${fmtZl(item.saldo)}</strong>
            <small>${item.zysk_pct || '+12,4%'}</small>
          </div>
        </div>
      `;
    });
    html += '</div>';
  }

  if (!ofe && (!f3 || f3.length === 0) && p.typ === 'pracujacy') {
    html += `
      <div class="group-hd"><span>Dodatkowe filary</span></div>
      <div class="only-zus-note">
        <strong>Tylko I filar (${p.organ})</strong>
        Nie masz jeszcze podpiętych kont OFE ani produktów z III filaru. Użyj przycisku „Dodaj produkt”, aby połączyć swoje oszczędności.
      </div>
    `;
  }

  if (ofe || (f3 && f3.length > 0)) {
    html += `
      <div class="manage-link-wrap">
        <button class="manage-link" type="button" onclick="openManageModal()">Zarządzaj</button>
      </div>
    `;
  }
  return html;
}

function togglePayoutAlert() {
  const p = currentPersona();
  STATE.alerts[p.id] = !STATE.alerts[p.id];
  renderPersonaChrome();
  renderEmeryturaDashboard();
  showToast(STATE.alerts[p.id]
    ? `Dodano alert o wypłacie (${p.emerytura_biezaca.nastepna_wyplata})`
    : 'Usunięto alert o wypłacie');
}

/* --- Informacja o uprawnieniu szczególnym (ikona 'i') --- */
function openSpecialInfoModal() {
  const p = currentPersona();
  const opis = p.uprzywilejowana_opis || (
    'Uprawnienie szczególne oznacza możliwość przejścia na emeryturę na odrębnych zasadach (np. po osiągnięciu wymaganego stażu służby lub pracy w szczególnych warunkach), wcześniej niż w powszechnym wieku 60 lat (kobiety) i 65 lat (mężczyźni).'
  );
  $('#infoModalTitle').textContent = 'Uprawnienie szczególne';
  $('#infoModalBody').innerHTML = `
    <p><strong>Co to oznacza?</strong><br>Wybrane grupy zawodowe i służby korzystają w Polsce z odrębnych zasad emerytalnych — wcześniejszego wieku lub wymaganego stażu służby albo pracy w szczególnych warunkach.</p>
    <p><strong>Twoja sytuacja (${p.organ}):</strong><br>${opis}</p>
  `;
  const s = $('#infoSheet');
  s.classList.add('on');
  s.setAttribute('aria-hidden', 'false');
}

function closeInfoModal() {
  const s = $('#infoSheet');
  s.classList.remove('on');
  s.setAttribute('aria-hidden', 'true');
}

/* --- Flow: + Dodaj produkt -> Wybór firmy -> Face ID/PIN -> Ekran przejścia na stronę firmy -> Sukces / Błąd --- */
function openAddModal() {
  STATE.addFlow = { step: 1, filar: null, produkt: null, firma: null };
  renderAddModal();
  const s = $('#addSheet');
  s.classList.add('on');
  s.setAttribute('aria-hidden', 'false');
}

function closeAddModal() {
  const s = $('#addSheet');
  s.classList.remove('on');
  s.setAttribute('aria-hidden', 'true');
}

function addStepBack() {
  STATE.addFlow = { step: 1, filar: null, produkt: null, firma: null };
  renderAddModal();
}

function renderAddModal() {
  const body = $('#addModalBody');
  const backBtn = $('#addBackBtn');
  if (STATE.addFlow.step === 1) {
    backBtn.hidden = true;
    $('#addModalTitle').textContent = 'Dodaj produkt';
    let html = '<div class="cat-hd">Filar II</div>';
    STATE.katalog.II.forEach((prod, idx) => {
      html += `
        <button class="add-row" type="button" onclick="selectAddProduct('II', ${idx})">
          <span class="code-sq" style="background:#0052A5">${prod.typ}</span>
          <span class="add-txt">
            <strong>${prod.nazwa}</strong>
            <small>${prod.opis}</small>
          </span>
        </button>
      `;
    });
    html += '<div class="cat-hd">Filar III</div>';
    STATE.katalog.III.forEach((prod, idx) => {
      html += `
        <button class="add-row" type="button" onclick="selectAddProduct('III', ${idx})">
          <span class="code-sq" style="background:#0F766E">${prod.typ}</span>
          <span class="add-txt">
            <strong>${prod.nazwa}</strong>
            <small>${prod.opis}</small>
          </span>
        </button>
      `;
    });
    body.innerHTML = html;
  } else {
    backBtn.hidden = false;
    const prod = STATE.addFlow.produkt;
    $('#addModalTitle').textContent = `Wybierz firmę (${prod.typ})`;
    let html = `<div class="cat-hd">Filar ${STATE.addFlow.filar} • ${prod.typ}</div>`;
    prod.firmy.forEach((f, idx) => {
      html += `
        <button class="add-row" type="button" onclick="selectAddCompany(${idx})">
          <span class="code-sq" style="background:${f.kolor}">${f.kod}</span>
          <span class="add-txt">
            <strong>${f.nazwa}</strong>
            <small>Wymaga potwierdzenia tożsamości i autoryzacji w serwisie firmy</small>
          </span>
        </button>
      `;
    });
    body.innerHTML = html;
  }
}

function selectAddProduct(filar, idx) {
  const prod = STATE.katalog[filar][idx];
  const p = currentPersona();
  const existingFirm = findExistingSingleProduct(p, prod.typ);

  if (existingFirm) {
    closeAddModal();
    setTimeout(() => openDuplicateProductError(prod.typ, existingFirm), 200);
    return;
  }

  STATE.addFlow = { step: 2, filar, produkt: prod, firma: null };
  renderAddModal();
}

function openDuplicateProductError(typ, existingFirm) {
  const qrx = $('#qrx-ext');
  $('#extTitle').textContent = 'Limit kont produktu';
  $('#extBody').innerHTML = `
    <div class="qdone">
      <div class="bigerr" aria-hidden="true">${ICONS.errBig}</div>
      <h2>Nie można dodać kolejnego konta ${typ}</h2>
      <p>Nie można mieć przypisanego więcej niż jednego konta dla produktu <strong>${typ}</strong>. Masz już połączone konto w instytucji <strong>${existingFirm}</strong>. Aby dodać inne, usuń obecne w opcji <strong>Zarządzaj</strong>.</p>
    </div>
    <div class="ext-foot">
      <button class="qbtn blue wide" type="button" id="extDupBackBtn">Wróć do panelu</button>
    </div>
  `;
  $('#extDupBackBtn').onclick = () => closeExtScreen();
  qrx.classList.add('on');
  qrx.setAttribute('aria-hidden', 'false');
}

/* --- Zarządzaj produktami (usuwanie II i III filaru) --- */
function openManageModal() {
  renderManageModal();
  const s = $('#manageSheet');
  s.classList.add('on');
  s.setAttribute('aria-hidden', 'false');
}

function closeManageModal() {
  const s = $('#manageSheet');
  s.classList.remove('on');
  s.setAttribute('aria-hidden', 'true');
}

function renderManageModal() {
  const p = currentPersona();
  const ofe = getPersonaOfe(p);
  const f3 = getPersonaFilar3(p);
  const body = $('#manageModalBody');

  if (!ofe && f3.length === 0) {
    body.innerHTML = `<div class="manage-empty">Brak połączonych produktów II i III filaru.</div>`;
    return;
  }

  let html = '';
  if (ofe) {
    html += `<div class="cat-hd">Filar II</div>`;
    html += `
      <div class="manage-row">
        <span class="code-sq" style="background:${ofe.kolor}">${ofe.kod}</span>
        <div class="prod-mid">
          <strong>${ofe.firma}</strong>
          <small>OFE • ${fmtZl(ofe.saldo)}</small>
        </div>
        <button class="manage-del" type="button" onclick="removeOfeProduct()" aria-label="Usuń OFE">${ICONS.trash}</button>
      </div>
    `;
  }

  if (f3.length > 0) {
    html += `<div class="cat-hd">Filar III</div>`;
    f3.forEach((item) => {
      html += `
        <div class="manage-row">
          <span class="code-sq" style="background:${item.kolor}">${item.kod}</span>
          <div class="prod-mid">
            <strong>${item.firma}</strong>
            <small>${item.typ} • ${fmtZl(item.saldo)}</small>
          </div>
          <button class="manage-del" type="button" onclick="removeFilar3Product('${item.id}')" aria-label="Usuń ${item.typ}">${ICONS.trash}</button>
        </div>
      `;
    });
  }
  body.innerHTML = html;
}

function removeOfeProduct() {
  const p = currentPersona();
  const ofe = getPersonaOfe(p);
  delete STATE.customOfe[p.id];
  STATE.removedOfe[p.id] = true;
  renderManageModal();
  renderEmeryturaDashboard();
  showToast(ofe ? `Usunięto OFE — ${ofe.firma}` : 'Usunięto OFE');
}

function removeFilar3Product(prodId) {
  const p = currentPersona();
  const item = getPersonaFilar3(p).find((x) => x.id === prodId);
  STATE.removedFilar3[p.id] = STATE.removedFilar3[p.id] || [];
  STATE.removedFilar3[p.id].push(prodId);
  renderManageModal();
  renderEmeryturaDashboard();
  showToast(item ? `Usunięto ${item.typ} — ${item.firma}` : 'Usunięto produkt');
}

function selectAddCompany(companyIdx) {
  const { filar, produkt } = STATE.addFlow;
  const firma = produkt.firmy[companyIdx];
  STATE.addFlow.firma = firma;
  closeAddModal();

  setTimeout(() => {
    openSca(`Potwierdź tożsamość, aby dodać ${produkt.typ} (${firma.nazwa})`, () => {
      openExternalAuthScreen(filar, produkt, firma);
    });
  }, 220);
}

/* --- Ekran przekierowania na stronę firmy -> Sukces lub Wyjątek błędu (5. obywatel Michał) --- */
function openExternalAuthScreen(filar, produkt, firma) {
  const qrx = $('#qrx-ext');
  $('#extTitle').textContent = 'Udostępnienie danych';
  $('#extBody').innerHTML = `
    <div class="who">
      <span class="code-sq" style="background:${firma.kolor}">${firma.kod}</span>
      <div>
        <small>Filar ${filar} • ${produkt.typ}</small>
        <b>${firma.nazwa}</b>
      </div>
    </div>

    <p class="qlead">Aby połączyć produkt <strong>${produkt.typ}</strong> z aplikacją mObywatel, przejdź na stronę firmy <strong>${firma.nazwa}</strong>, zaloguj się na swoje konto i potwierdź zgodę na udostępnienie stanu rachunku.</p>

    <div class="ui">
      <div class="rows">
        <div class="row"><span>Produkt</span><b>${produkt.typ} (Filar ${filar})</b></div>
        <div class="row"><span>Instytucja</span><b>${firma.nazwa}</b></div>
        <div class="row"><span>Zakres</span><b>Aktualne saldo rachunku</b></div>
      </div>
    </div>

    <div class="ext-foot">
      <button class="qbtn blue wide" type="button" id="extProceedBtn">Przejdź</button>
      <button class="qbtn ghost wide" type="button" id="extCancelBtn">Anuluj</button>
    </div>
  `;

  $('#extProceedBtn').onclick = () => runExternalAuthResult(filar, produkt, firma);
  $('#extCancelBtn').onclick = () => closeExtScreen();

  qrx.classList.add('on');
  qrx.setAttribute('aria-hidden', 'false');
}

function runExternalAuthResult(filar, produkt, firma) {
  const p = currentPersona();
  $('#extTitle').textContent = 'Oczekiwanie';
  $('#extBody').innerHTML = `
    <div class="qdone">
      <div class="waitbig"><span class="spin"></span></div>
      <h2>Łączenie z ${firma.nazwa}</h2>
      <p>Sprawdzanie statusu autoryzacji udostępnienia danych…</p>
    </div>
  `;

  setTimeout(() => {
    // Dla 5. obywatela (Michał — pierwsza praca, tylko ZUS): wyjątek powrotu bez ukończonej autoryzacji
    if (p.symuluj_blad_autoryzacji) {
      $('#extTitle').textContent = 'Błąd autoryzacji';
      $('#extBody').innerHTML = `
        <div class="qdone">
          <div class="bigerr" aria-hidden="true">${ICONS.errBig}</div>
          <h2>Nie udało się połączyć konta</h2>
          <p>Wróciłeś do mObywatela bez ukończenia autoryzacji udostępnienia danych na stronie <strong>${firma.nazwa}</strong>. Produkt nie został dodany.</p>
        </div>
        <div class="ext-foot">
          <button class="qbtn blue wide" type="button" id="extBackDashBtn">Wróć do panelu</button>
        </div>
      `;
      $('#extBackDashBtn').onclick = () => closeExtScreen();
      return;
    }

    // Standardowa ścieżka sukcesu: dodajemy produkt i pokazujemy zielony ptaszek + "Wróć do panelu"
    const demoSaldo = filar === 'II' ? 18650.00 : (produkt.typ === 'OIPE' ? 14200.00 : 12450.00);
    if (filar === 'II') {
      STATE.removedOfe[p.id] = false;
      STATE.customOfe[p.id] = { firma: firma.nazwa, kod: firma.kod, kolor: firma.kolor, saldo: demoSaldo };
    } else {
      STATE.customFilar3[p.id] = STATE.customFilar3[p.id] || [];
      STATE.customFilar3[p.id].push({
        id: `${produkt.typ.toLowerCase()}-${Date.now()}`,
        typ: produkt.typ,
        filar: 'III',
        firma: firma.nazwa,
        kod: firma.kod,
        kolor: firma.kolor,
        saldo: demoSaldo,
        zysk_pct: '+11,8%'
      });
    }
    renderEmeryturaDashboard();

    $('#extTitle').textContent = 'Gotowe';
    $('#extBody').innerHTML = `
      <div class="qdone">
        <div class="bigok" aria-hidden="true">${ICONS.okBig}</div>
        <h2>Połączono konto</h2>
        <p>Dane rachunku <strong>${produkt.typ}</strong> z instytucji <strong>${firma.nazwa}</strong> zostały bezpiecznie udostępnione w mEmeryturze.</p>
      </div>
      <div class="ext-foot">
        <button class="qbtn blue wide" type="button" id="extBackDashBtn">Wróć do panelu</button>
      </div>
    `;
    $('#extBackDashBtn').onclick = () => closeExtScreen();
  }, 850);
}

function closeExtScreen() {
  const qrx = $('#qrx-ext');
  qrx.classList.remove('on');
  qrx.setAttribute('aria-hidden', 'true');
}

/* --- Asystent AI --- */
function mdSimple(txt) {
  return String(txt || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>');
}

function openAiModal() {
  const s = $('#aiSheet');
  s.classList.add('on');
  s.setAttribute('aria-hidden', 'false');
  if (STATE.chatHistory.length === 0) {
    sendAiMessage('Podsumuj moją sytuację emerytalną', true);
  }
}

function closeAiModal() {
  const s = $('#aiSheet');
  s.classList.remove('on');
  s.setAttribute('aria-hidden', 'true');
}

function renderChat(chips = [], loading = false) {
  const box = $('#aiMsgs');
  box.innerHTML = '';
  STATE.chatHistory.forEach((m) => {
    if (m.hidden) return;
    const div = document.createElement('div');
    div.className = `msg ${m.role === 'user' ? 'user' : 'bot'}`;
    div.innerHTML = mdSimple(m.content);
    box.appendChild(div);
  });
  if (loading) {
    const ty = document.createElement('div');
    ty.className = 'typing';
    ty.innerHTML = '<i></i><i></i><i></i>';
    box.appendChild(ty);
  }
  box.scrollTop = box.scrollHeight;

  const chipBox = $('#aiChips');
  chipBox.innerHTML = '';
  chips.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = c;
    b.onclick = () => sendAiMessage(c, false);
    chipBox.appendChild(b);
  });
}

/* Lokalny tryb Asystenta (port 1:1 z serwer/agent.py -> odpowiedz_demo) dla hostingu statycznego np. GitHub Pages */
function odpowiedzDemoLocal(userText, p, ofe, produktyDodane, alertAktywny) {
  const q = String(userText || '').toLowerCase();
  const hasAny = (keys) => keys.some((k) => q.includes(k));
  const typ = p.typ;

  if (hasAny(['krus', 'rolnik', 'rolnic'])) {
    return {
      reply: 'Rolnicy, ich małżonkowie i domownicy podlegają pod **KRUS** (Kasa Rolniczego Ubezpieczenia Społecznego), odrębny od ZUS fundusz emerytalno-rentowy dotowany z budżetu państwa.',
      chips: ['Jakie organy działają poza ZUS?', 'Kto ma emeryturę pomostową?']
    };
  }

  if (hasAny(['sędz', 'sedz', 'prokurat', 'spoczynk'])) {
    return {
      reply: 'Sędziowie i prokuratorzy przechodzą w tzw. **stan spoczynku** (poza ZUS), zachowując uposażenie wynoszące standardowo **75%** ostatniego wynagrodzenia zasadniczego i dodatku za wysługę lat.',
      chips: ['Jakie służby obsługuje ZER MSWiA?', 'Jak działa WBE (MON)?']
    };
  }

  if (hasAny(['wojsk', 'żołnierz', 'zolnierz', 'wbe', 'mon', 'więzien', 'wiezien', 'besw', 'policj', 'zer', 'mswia', 'mundur', 'straż', 'straz'])) {
    return {
      reply: 'Służby mundurowe korzystają z zaopatrzenia emerytalnego z budżetu państwa poza ZUS: **ZER MSWiA** obsługuje Policję, PSP, SG, SOP, ABW, AW, CBA, Służbę Celno-Skarbową i Straż Marszałkowską; **WBE (MON)** — żołnierzy zawodowych, SKW i SWW; **BESW** — Służbę Więzienną.',
      chips: ['Jakie grupy są uprzywilejowane w ZUS?', 'Jak działa KRUS i stan spoczynku?']
    };
  }

  if (hasAny(['górni', 'gorni', 'kopalni', 'pod ziemi'])) {
    return {
      reply: 'Emerytury górnicze obsługują wyspecjalizowane wydziały **ZUS**. Praca górnicza pod ziemią daje prawo do emerytury **bez względu na wiek** po **25 latach** takiej pracy (lub w wieku 50/55 lat przy odpowiednim stażu) oraz korzystne przeliczniki.',
      chips: ['Kto ma emeryturę pomostową?', 'Jak działają świadczenia nauczycieli?']
    };
  }

  if (hasAny(['pomostow', 'nauczyc', 'kompensac', 'mama 4', 'twórc', 'tworc', 'artyst', 'uprzywilej', 'wcześniejsz', 'wczesniejsz', 'organy', 'poza zus'])) {
    return {
      reply: 'W ramach **ZUS** wcześniejsze ścieżki mają: **górnicy** (25 lat pod ziemią), zawody z **emeryturą pomostową** (55 K / 60 M), **nauczyciele** (świadczenie kompensacyjne po 30 latach, w tym 20 przy tablicy), twórcy i program **Mama 4+**. Poza ZUS działają **ZER MSWiA**, **WBE (MON)**, **BESW**, **KRUS** oraz **stan spoczynku** sędziów i prokuratorów.',
      chips: ['Porównaj kalkulację 60 i 65 lat', 'Jak działają filary II i III?']
    };
  }

  if (hasAny(['kobiet', 'mężczyzn', 'mezczyzn', 'porówn', 'porown', '60', '65', 'kalkul', 'estym', 'szacow', 'wiek', 'kiedy', 'ile'])) {
    if (typ === 'pracujacy') {
      const k = obliczEmeryture(p, 'K', ofe, produktyDodane, true);
      const m = obliczEmeryture(p, 'M', ofe, produktyDodane, true);
      const uwaga = p.uprzywilejowana_uwaga ? ` Dodatkowo uwzględniono uprawnienie szczególne: **${p.uprzywilejowana_uwaga}**.` : '';
      return {
        reply:
          `Dla Twojego obecnego wieku (**${p.wiek} lat**) szacowana pierwsza emerytura wynosi:\n` +
          `• **Kobieta (60 lat, rok ${k.rokPrzejscia})**: **${fmtZl(k.netto)} netto** (${fmtZl(k.brutto)} brutto)\n` +
          `• **Mężczyzna (65 lat, rok ${m.rokPrzejscia})**: **${fmtZl(m.netto)} netto** (${fmtZl(m.brutto)} brutto).${uwaga}`,
        chips: ['Kto ma wcześniejszą emeryturę?', 'Jak działają filary II i III?', 'Zasady emerytury minimalnej']
      };
    }
    if (typ === 'emeryt') {
      return {
        reply: 'Powszechny wiek emerytalny w Polsce to **60 lat dla kobiet** i **65 lat dla mężczyzn**. Osiągnęłaś już wiek emerytalny i pobierasz świadczenie z ZUS.',
        chips: ['Kiedy kolejna wypłata?', 'Jakie są filary II i III?']
      };
    }
    return {
      reply: `Masz obecnie **${p.wiek} lat** i nie odnotowano jeszcze składek w ZUS. Powszechny wiek emerytalny to **60 lat (kobiety)** oraz **65 lat (mężczyźni)**.`,
      chips: ['Kto ma wcześniejszą emeryturę?', 'Czym jest emerytura minimalna?']
    };
  }

  if (hasAny(['wypłat', 'wyplat', 'alert', 'powiadom'])) {
    if (typ === 'emeryt') {
      const e = p.emerytura_biezaca;
      const stanA = alertAktywny ? 'Alert o przelewie jest już włączony.' : 'Możesz jednym kliknięciem włączyć alert na głównym kafelku.';
      return {
        reply: `Twoja aktualna emerytura wynosi **${fmtZl(e.kwota_netto)} netto** (${fmtZl(e.kwota_brutto)} brutto). Najbliższa wypłata z ZUS wpłynie **${e.nastepna_wyplata}**. ${stanA}`,
        chips: ['Jak dodać produkt z III filaru?', 'Zasady emerytury minimalnej']
      };
    }
    return {
      reply: 'Alerty terminu wypłaty emerytury są dostępne dla osób pobierających świadczenie.',
      chips: ['Porównaj kalkulację 60 i 65 lat', 'Jak działają filary II i III?']
    };
  }

  if (hasAny(['filar', 'ike', 'ikze', 'oipe', 'ppk', 'ppe', 'ofe', 'produkt', 'dodać', 'dodac'])) {
    if (!produktyDodane || produktyDodane.length === 0) {
      return {
        reply: 'Obecnie w mEmeryturze widoczny jest wyłącznie I filar. Możesz dodać produkty z **II filaru (OFE)** oraz **III filaru (IKE, IKZE, OIPE, PPK, PPE)** przyciskiem **Dodaj produkt**, aby mieć pełny podgląd oszczędności.',
        chips: ['Porównaj kalkulację 60 i 65 lat', 'Czym jest OIPE?']
      };
    }
    const sumaF3 = produktyDodane.reduce((acc, x) => acc + Number(x.saldo || 0), 0);
    return {
      reply: `W mEmeryturze możesz połączyć **Filar II (OFE)** oraz **Filar III (IKE, IKZE, OIPE, PPK, PPE)** przyciskiem **Dodaj produkt**. Aktualnie w III filarze masz **${produktyDodane.length}** produkty o łącznym saldzie **${fmtZl(sumaF3)}**.`,
      chips: ['Porównaj kalkulację 60 i 65 lat', 'Czym jest OIPE?']
    };
  }

  if (hasAny(['minimaln', 'najniższ', 'najnizsz', '2026'])) {
    return {
      reply: `Od 1 marca 2026 r. emerytura minimalna wynosi **${fmtZl(STATE.stala.min_brutto)} brutto** (ok. **${fmtZl(STATE.stala.min_netto)} netto**). Wymaga wieku emerytalnego (60 K / 65 M) oraz stażu **20 lat (kobiety)** lub **25 lat (mężczyźni)**.`,
      chips: ['Kto ma wcześniejszą emeryturę?', 'Jak działają filary II i III?']
    };
  }

  if (typ === 'pracujacy') {
    const w = obliczEmeryture(p, p.plec || 'K', ofe, produktyDodane, false);
    return {
      reply: `Cześć ${p.imie}. Przy obecnym wieku **${p.wiek} lat** Twoja szacowana pierwsza emerytura (${p.organ}, wiek przejścia: ${w.wiekDocelowy} lat) to **${fmtZl(w.netto)} netto** (${fmtZl(w.brutto)} brutto). W czym mogę pomóc?`,
      chips: ['Sprawdź mój wiek emerytalny', 'Kto ma wcześniejszą emeryturę?', 'Jak działają filary II i III?']
    };
  }
  if (typ === 'emeryt') {
    const e = p.emerytura_biezaca;
    return {
      reply: `Dzień dobry ${p.imie}. Twoja aktualna emerytura to **${fmtZl(e.kwota_netto)} netto**, a najbliższy przelew z ZUS zaplanowano na **${e.nastepna_wyplata}**.`,
      chips: ['Kiedy kolejna wypłata?', 'Jak dodać produkt z III filaru?']
    };
  }
  return {
    reply: `Cześć ${p.imie}. Nie odnotowano jeszcze składek na Twoim koncie ZUS. Mogę wyjaśnić zasady wieku emerytalnego, organy poza ZUS oraz dodatkowe filary.`,
    chips: ['Jaki jest wiek emerytalny w Polsce?', 'Kto ma wcześniejszą emeryturę?']
  };
}

async function sendAiMessage(text, hiddenUser = false) {
  const p = currentPersona();
  const ofe = getPersonaOfe(p);
  const produkty = getPersonaFilar3(p);
  const alertAktywny = !!STATE.alerts[p.id];
  STATE.chatHistory.push({ role: 'user', content: text, hidden: hiddenUser });
  renderChat([], true);

  if (STATE.staticMode) {
    setTimeout(() => {
      const data = odpowiedzDemoLocal(text, p, ofe, produkty, alertAktywny);
      STATE.chatHistory.push({ role: 'assistant', content: data.reply });
      renderChat(data.chips || [], false);
    }, 220);
    return;
  }

  try {
    const res = await fetch('/api/agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        persona: p.id,
        messages: STATE.chatHistory.map((m) => ({ role: m.role, content: m.content })),
        produkty,
        alert_aktywny: alertAktywny
      })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    STATE.chatHistory.push({ role: 'assistant', content: data.reply });
    renderChat(data.chips || [], false);
  } catch (err) {
    const data = odpowiedzDemoLocal(text, p, ofe, produkty, alertAktywny);
    STATE.chatHistory.push({ role: 'assistant', content: data.reply });
    renderChat(data.chips || [], false);
  }
}

async function loadBootstrapData() {
  const preferStatic = window.location.hostname.endsWith('.github.io') || window.location.protocol === 'file:';
  if (!preferStatic) {
    try {
      const res = await fetch('/api/bootstrap');
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && ct.includes('application/json')) {
        STATE.staticMode = false;
        return await res.json();
      }
    } catch (_) {}
  }

  STATE.staticMode = true;
  const res = await fetch('bootstrap.json');
  if (!res.ok) throw new Error('Nie udało się załadować danych demonstracyjnych.');
  return await res.json();
}

/* --- Inicjalizacja --- */
async function init() {
  const data = await loadBootstrapData();
  STATE.persony = data.persony;
  STATE.katalog = data.katalog;
  STATE.stala = data.stala;
  renderPersonaChrome();

  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.addEventListener('click', () => switchTab(b.dataset.tab));
  });

  $('#personaMenuBtn').addEventListener('click', () => {
    if (app.classList.contains('menu')) closePersonaMenu();
    else openPersonaMenu();
  });
  $('#emeryturaPersonaBtn').addEventListener('click', openPersonaMenu);
  $('#errorPersonaBtn').addEventListener('click', openPersonaMenu);

  $('#showPromoMenuBtn').addEventListener('click', () => {
    closePersonaMenu();
    openPromo();
  });

  $('#resetConsentBtn').addEventListener('click', () => {
    const p = currentPersona();
    STATE.consented[p.id] = false;
    closePersonaMenu();
    updateConsentScreen(p);
    openSheet('sheet-consent');
    showToast(`Zresetowano zgodę (${p.organ})`);
  });

  $('#openEmeryturaBtn').addEventListener('click', () => openEmeryturaForPersona(currentPersona()));
  $('#bannerOpenEmerytura').addEventListener('click', () => openEmeryturaForPersona(currentPersona()));

  $('#consentBackBtn').addEventListener('click', closeAllSheets);
  $('#emeryturaBackBtn').addEventListener('click', closeAllSheets);
  $('#errorBackBtn').addEventListener('click', closeAllSheets);
  $('#errorReturnBtn').addEventListener('click', closeAllSheets);

  $('#consentShareBtn').addEventListener('click', () => {
    const p = currentPersona();
    openSca(`Udostępnienie danych z ${p.organ} do mObywatela`, () => {
      STATE.consented[p.id] = true;
      openEmeryturaForPersona(p);
    });
  });

  $('#fabAddProduct').addEventListener('click', openAddModal);
  $('#openAiBtn').addEventListener('click', openAiModal);
  $('#extCloseBtn').addEventListener('click', closeExtScreen);

  // Dzwonek powiadomień otwiera pełnoekranowe powiadomienie zachęcające do II i III filaru
  $('#notifBtn').addEventListener('click', openPromo);
  $('#promoGoBtn').addEventListener('click', () => {
    closePromo();
    openEmeryturaForPersona(currentPersona());
  });
  $('#promoCloseBtn').addEventListener('click', closePromo);

  $('#aiForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('#aiInput');
    const val = inp.value.trim();
    if (!val) return;
    inp.value = '';
    sendAiMessage(val, false);
  });

  enableDragScroll();
}

/* Przeciąganie myszą w pionie jak na ekranie dotykowym iPhone'a (obok zwykłego scrolla kółkiem) */
function enableDragScroll() {
  const SEL = '.tab-view, .sheet .body, .qbody, .add-scroll, .ai-msgs, .promo-wrap';
  let activeEl = null, startY = 0, startTop = 0, dragged = false;

  app.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target.closest('input, textarea')) return;
    const sc = e.target.closest(SEL);
    if (!sc || sc.scrollHeight <= sc.clientHeight) return;
    activeEl = sc;
    startY = e.clientY;
    startTop = sc.scrollTop;
    dragged = false;
  });

  window.addEventListener('mousemove', (e) => {
    if (!activeEl) return;
    const dy = e.clientY - startY;
    if (Math.abs(dy) > 6) dragged = true;
    if (dragged) activeEl.scrollTop = startTop - dy;
  });

  window.addEventListener('mouseup', () => {
    if (activeEl && dragged) {
      const blockClick = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
      app.addEventListener('click', blockClick, { capture: true, once: true });
      setTimeout(() => app.removeEventListener('click', blockClick, { capture: true }), 50);
    }
    activeEl = null;
    dragged = false;
  });
}

init();
