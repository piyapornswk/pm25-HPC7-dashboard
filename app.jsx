// Root app + sidebar nav
const { useState: useStateApp, useEffect: useEffectApp, useCallback: useCallbackApp, useRef: useRefApp } = React;

const GAS_URL = 'https://script.google.com/macros/s/AKfycbyccHuGkiGErQZo4Ww52d8z9sg0acKfhVexnqZeQOfMkCtty_bQgD5YTNsntRNRR3b8QA/exec';
const AIR4THAI_URL = 'https://script.google.com/macros/s/AKfycbwTpLBY-CsiSIBwVLA_Upj0PG3M42y--2CSXt_G99Z2d9Tfpd_6jevCAkjffFLbw4xk/exec';
const DUSTBOY_URL = 'https://script.google.com/macros/s/AKfycbzL_2gmIeABukeHPFg5T6groMvEfiGGy27_MK2JiORQOWseE1Y7ssjfjt6v-Lh3vcW0/exec';
// อัตราป่วยรายสัปดาห์ (HDC กระทรวงสาธารณสุข) — API เปิด CORS ให้ดึงตรงจากเบราว์เซอร์ได้
// (HDC ไม่ได้ถูกเรียกจากเบราว์เซอร์แล้ว — update_disease.ps1 ดึงรายสัปดาห์แล้วเขียนลง data.js)
// ห้องปลอดฝุ่น (podfoon อนามัย) — ดึงแยกรายจังหวัดด้วย PROVINCE_ID (CORS เปิด *)
// ค่าคาดการณ์ PM2.5 ล่วงหน้า 3 ชั่วโมง (GISTDA) — เรียกครั้งเดียวได้ครบ 77 จังหวัด
// CORS เปิด (access-control-allow-origin: *) จึงดึงตรงจากเบราว์เซอร์ได้ ไม่ต้องผ่าน GAS
// แต่ละแถว: { pv_tn, pv_idn, pm25, pm25Avg24hr, pred1, pred2, pred3, dt }
// pred1/2/3 = ค่าคาดการณ์ของชั่วโมงที่ +1 / +2 / +3 นับจาก dt
const PM25_PRED_URL = 'https://pm25.gistda.or.th/rest/getPm25byProvincePred3';
// ค่าฝุ่นรายชั่วโมงย้อนหลัง 24 ชม. (GISTDA) — CORS เปิด * ดึงตรงจากเบราว์เซอร์ได้
// ต.ค. 2569: เปลี่ยนมาดึงสดแทนการอ่านจาก pm-hourly.js ที่สคริปต์ในเครื่องสร้างไว้
//   เหตุผล: ไฟล์นั้นขึ้นกับเครื่อง dev ต้องเปิดอยู่ + GISTDA ลงข้อมูลช้า ~12 ชม.
//           ทำให้กราฟค้างได้หลายวัน (เคยค้าง 3 วัน) · ดึงสดได้ข้อมูลถึงชั่วโมงล่าสุดเสมอ
//   หมายเหตุ: เป็นหน้าต่างเลื่อน 24 ชม.ล่าสุด (ไม่ใช่ 00:00-23:00 ของวันใดวันหนึ่ง)
const PM25_HOURLY_URL = 'https://pm25.gistda.or.th/rest/getPM25byProvince24hrs?pv_idn=';
const PM25_PROV_IDN = { KKN: 40, KSN: 46, MKM: 44, RET: 45 };
const CLEANROOM_URL = 'https://podfoon.anamai.moph.go.th/api/cleanroom/province/';
const CLEANROOM_PROV = { '28': 'KKN', '34': 'KSN', '32': 'MKM', '33': 'RET' }; // PROVINCE_ID เขตสุขภาพที่ 7

// ====== ดึงค่าฝุ่นจากต้นทางตรง (ธ.ค. 2569) ======
// เดิมทุกตัวผ่าน Google Apps Script พอโควตา urlfetch รายวันของบัญชีเต็ม
// ชีตขึ้น #ERROR! แล้วส่ง stations:[] กลับมาพร้อม HTTP 200 หน้าแรกเลยว่างทั้งที่ต้นทางปกติดี
// (เกิดจริง 14 ธ.ค. 2569 วันที่ฝุ่นเกินมาตรฐาน 3 จังหวัด)
// ต้นทางทั้ง 3 แห่งเปิด CORS (*) จึงดึงตรงจากเบราว์เซอร์ได้ · GAS เก็บไว้เป็นตัวสำรอง
const GISTDA_REST = 'https://pm25.gistda.or.th/rest/';
// ใช้ air4thai.com เพราะ air4thai.pcd.go.th ส่งข้อมูลชุดเดียวกันแต่ไม่เปิด CORS
const AIR4THAI_DIRECT = 'https://air4thai.com/forweb/getAQI_JSON.php';
const DUSTBOY_DIRECT = 'https://www.cmuccdc.org/api/ccdc/province/';
const R7_PROVS = [
  { name: 'ขอนแก่น',   en: 'Khon Kaen',     idn: 40, dustboy: 28 },
  { name: 'กาฬสินธุ์',  en: 'Kalasin',       idn: 46, dustboy: 34 },
  { name: 'มหาสารคาม', en: 'Maha Sarakham', idn: 44, dustboy: 32 },
  { name: 'ร้อยเอ็ด',   en: 'Roi Et',        idn: 45, dustboy: 33 },
];
const isPm = (v) => v !== null && v !== '' && Number.isFinite(+v) && +v >= 0;

const fetchOk = (url, ms = 25000) => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  return fetch(url, { cache: 'no-store', signal: ctl.signal })
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .finally(() => clearTimeout(t));
};
const fetchJson = (url, ms) => fetchOk(url, ms).then(t => JSON.parse(t));

// CSV รายตำบลของ GISTDA มีทุกชั่วโมงของวัน -> เอาเฉพาะชั่วโมงล่าสุดที่ลงครบ
const parseTambonCsv = (text) => {
  const rows = text.replace(/^﻿/, '').split(/\r?\n/).slice(1)
    .map(l => l.split(',').map(s => s.trim()))
    .filter(c => c.length >= 6 && isPm(c[3]));
  const count = {};
  rows.forEach(c => { count[c[5]] = (count[c[5]] || 0) + 1; });
  const full = Math.max(0, ...Object.values(count)) * 0.9;
  const last = Object.keys(count).filter(h => count[h] >= full).sort().pop();
  return rows.filter(c => c[5] === last)
    .map(c => ({ province: c[0], district: c[1], tambon: c[2], pm25: c[3] }));
};
const loadTambons = (idn) => {
  const day = (back) => new Date(Date.now() + 7 * 3600e3 - back * 864e5).toISOString().slice(0, 10);
  const get = (back) => fetchOk(GISTDA_REST + 'getPM25by24hrsTambonAsCSV?dt1=' + day(back) + '&id=' + idn).then(parseTambonCsv);
  // หลังเที่ยงคืนใหม่ๆ ไฟล์ของวันนี้ยังว่าง -> ใช้ชั่วโมงสุดท้ายของเมื่อวาน
  return get(0).then(t => t.length ? t : get(1));
};
const loadGistdaDirect = () => Promise.all(R7_PROVS.map(p => Promise.all([
  fetchJson(GISTDA_REST + 'getPM25byAmphoe?pv_idn=' + p.idn),
  // รายตำบลล้มได้โดยไม่พารายอำเภอล้มไปด้วย
  loadTambons(p.idn).catch(e => { console.warn('GISTDA รายตำบลดึงไม่ได้:', p.name, e); return []; }),
]).then(([amp, tambons]) => ({
  districts: (amp.data || []).filter(a => isPm(a.pm25))
    .map(a => ({ province: p.name, district: a.ap_tn, pm25: a.pm25 })),
  tambons,
})))).then(list => ({
  provinces: [],
  districts: list.flatMap(x => x.districts),
  tambons: list.flatMap(x => x.tambons),
  lastUpdated: new Date().toISOString(),
}));
// ต้องมีค่าจริงครบทั้ง 4 จังหวัด ไม่งั้นหน้ารายอำเภอจะโชว์บางจังหวัดเป็น "0 อำเภอ"
const gistdaComplete = (d) => R7_PROVS.every(p =>
  (d.districts || []).some(x => x.province === p.name && isPm(x.pm25)));

const loadAir4ThaiDirect = () => fetchJson(AIR4THAI_DIRECT).then(j => ({
  stations: (j.stations || []).map(s => {
    const p = R7_PROVS.find(x => String(s.areaEN || '').trim().endsWith(x.en));
    const pm = s.AQILast && s.AQILast.PM25;
    return p && { name: s.nameTH, province: p.name, lat: s.lat, lng: s.long,
                  pm25: pm && isPm(pm.value) ? pm.value : -1 };   // -1 = สถานีไม่ส่งข้อมูล
  }).filter(Boolean),
}));

const loadDustboyDirect = () => Promise.all(R7_PROVS.map(p =>
  fetchJson(DUSTBOY_DIRECT + p.dustboy).then(list => (Array.isArray(list) ? list : [])
    .filter(s => isPm(s.pm25))
    .map(s => ({ name: s.dustboy_name, province: p.name, pm25: s.pm25 })))
)).then(list => ({ stations: list.flat() }));

const loadDirectOr = (label, direct, gasUrl, ok) =>
  direct().then(d => { if (!ok(d)) throw new Error('ข้อมูลไม่ครบ'); return d; })
    .catch(e => {
      console.warn(label + ' ดึงตรงไม่สำเร็จ ลองตัวสำรอง GAS:', e);
      return fetchJson(gasUrl, 60000).then(d => { if (!ok(d)) throw new Error('GAS ไม่มีข้อมูล'); return d; });
    })
    .catch(e => { console.error(label + ' ดึงไม่สำเร็จทั้งสองทาง:', e); return null; });

// ====== แปลงวันที่เป็นภาษาไทย ======
const THAI_MONTHS = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const formatThaiDateTime = (d) => {
  const day = d.getDate();
  const mon = THAI_MONTHS[d.getMonth()];
  const yr = (d.getFullYear() + 543).toString().slice(-2);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${mon} ${yr} · ${hh}:${mm} น.`;
};

// กล่องวันที่บนหัวแถบ — เขียนเดือนเต็มแบบรายงานราชการ "4 พฤศจิกายน 2569"
const THAI_MONTHS_FULL = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน',
                          'กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const thaiDateFull = (d) => `${d.getDate()} ${THAI_MONTHS_FULL[d.getMonth()]} ${d.getFullYear() + 543}`;
const thaiClock = (d) => `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')} น.`;
// บอกเป็น "รอบข้อมูล" เต็มชั่วโมง ไม่ใช่นาทีที่ผู้ใช้บังเอิญเปิดดู
// (ข้อมูลดึงรอบละ 1 ชั่วโมง เปิดดู 08.06 น. ก็ยังเป็นข้อมูลของรอบ 08.00 น.)
const thaiHourRound = (d) => `${String(d.getHours()).padStart(2, '0')}.00 น.`;
const thaiDateShort = (d) => `${d.getDate()} ${THAI_MONTHS[d.getMonth()]} ${(d.getFullYear() + 543).toString().slice(-2)}`;

// ====== Export DISTRICTS เป็นไฟล์ Excel ======
window.exportToExcel = () => {
  if (typeof XLSX === 'undefined') {
    alert('XLSX library ยังโหลดไม่เสร็จ ลองอีกครั้งใน 2-3 วินาที');
    return;
  }
  const wb = XLSX.utils.book_new();
  const provNames = { KKN: 'ขอนแก่น', KSN: 'กาฬสินธุ์', MKM: 'มหาสารคาม', RET: 'ร้อยเอ็ด' };

  // Sheet 1: จังหวัด
  const provRows = [['จังหวัด', 'PM2.5 เฉลี่ย (μg/m³)', 'ระดับ']];
  Object.entries(window.DISTRICTS).forEach(([code, ds]) => {
    const avg = ds.length ? window.fmt1(ds.reduce((a,b)=>a+b.pm,0)/ds.length) : '0.0';
    provRows.push([provNames[code], avg, window.bandOf(avg).label]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(provRows), 'จังหวัด');

  // Sheet 2: อำเภอ
  const distRows = [['จังหวัด', 'อำเภอ', 'PM2.5 (μg/m³)', 'จำนวนตำบล', 'ระดับ']];
  Object.entries(window.DISTRICTS).forEach(([code, ds]) => {
    ds.forEach(d => distRows.push([provNames[code], d.name, d.pm, d.tambons.length, window.bandOf(d.pm).label]));
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(distRows), 'อำเภอ');

  // Sheet 3: ตำบล
  const tbRows = [['จังหวัด', 'อำเภอ', 'ตำบล', 'PM2.5 (μg/m³)', 'ระดับ']];
  Object.entries(window.DISTRICTS).forEach(([code, ds]) => {
    ds.forEach(d => d.tambons.forEach(t =>
      tbRows.push([provNames[code], d.name, t.name, t.pm, window.bandOf(t.pm).label])
    ));
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(tbRows), 'ตำบล');

  const stamp = new Date().toISOString().slice(0,16).replace(/[:T]/g,'-');
  XLSX.writeFile(wb, `PM25_GISDA_${stamp}.xlsx`);
};

// multi = true -> ปล่อยให้ไหลได้หลายแผ่น (ใช้กับหน้ารายอำเภอที่มี 77 อำเภอ)
window.exportOnePage = (multi) => {
  const root = document.documentElement;
  const body = document.body;

  const cleanup = () => {
    body.classList.remove('export-one-page', 'export-multi');
    root.classList.remove('export-multi');
    root.style.removeProperty('--export-scale');
    window.removeEventListener('afterprint', cleanup);
  };

  body.classList.add('export-one-page');
  if (multi) { body.classList.add('export-multi'); root.classList.add('export-multi'); }
  requestAnimationFrame(() => {
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => window.print(), 80);
    setTimeout(cleanup, 3000);
  });
};

const PrintOnePageSheet = ({ page, pageMeta, now, status }) => {
  const provName = { KKN:'ขอนแก่น', KSN:'กาฬสินธุ์', MKM:'มหาสารคาม', RET:'ร้อยเอ็ด' };
  const CODES = ['KKN','KSN','MKM','RET'];
  const fmt = window.fmt1 || ((v) => (Math.round((+v || 0) * 10) / 10).toFixed(1));
  const intTh = (v) => Math.round(+v || 0).toLocaleString('th-TH');
  const avg = (arr, key) => {
    const vals = (arr || []).map(x => key ? x[key] : x).filter(v => Number.isFinite(+v) && +v > 0).map(Number);
    return vals.length ? vals.reduce((a,b) => a + b, 0) / vals.length : 0;
  };
  const sum = (arr) => (arr || []).reduce((a,b) => a + (+b || 0), 0);
  const band = (v) => window.bandOf ? window.bandOf(+v || 0) : { label:'-', color:'#DDE2EC', text:'#50556B' };
  // สถานีที่ส่ง -1 = ไม่มีข้อมูล (ห้ามคิดเฉลี่ย / ห้ามติดป้าย "ดีมาก")
  const okPM = (v) => (window.hasPM ? window.hasPM(v) : Number.isFinite(+v) && +v >= 0);
  const bandPM = (v) => (window.bandOfPM ? window.bandOfPM(v) : band(v));
  const latest = window.LATEST || {};

  // ===== รายอำเภอ / รายจังหวัด (GISTDA) =====
  const districtRows = Object.entries(window.DISTRICTS || {}).flatMap(([code, ds]) =>
    (ds || []).map(d => ({ code, province: provName[code] || code, name: d.name, pm: +d.pm || 0, tambons: (d.tambons || []).length }))
  ).sort((a,b) => b.pm - a.pm);
  const provinceRows = CODES.map(code => {
    const ds = (window.DISTRICTS && window.DISTRICTS[code]) || [];
    return { code, province: provName[code], pm: avg(ds, 'pm'), count: ds.length };
  });

  // ===== แหล่งข้อมูล =====
  const airAvg = latest.Air4Thai?.region_avg || avg(window.STATIONS || [], 'pm25');
  const gisdaAvg = latest.GISDA?.region_avg || avg(districtRows, 'pm');
  const dustAvg = latest.Dustboy?.region_avg || avg(window.DUSTBOY || [], 'pm25');
  const provAvgOf = (list, code) => avg((list || []).filter(s => s.prov === code), 'pm25');

  // ===== ห้องปลอดฝุ่น =====
  const rooms = window.CLEAN_ROOMS || [];
  const roomTypes = window.CLEAN_ROOM_TYPES || [];
  const cleanTotal = sum(rooms.map(r => r.total));
  // เกณฑ์ทางการ (อาคารสาธารณะ · ประเมินตนเองผ่าน · อายุไม่เกิน 1 ปี) — ให้ตรงกับหน้าเว็บ
  const roomQ = rooms.length && rooms.every(r => Number.isFinite(r.qualified));
  const cleanQ = roomQ ? sum(rooms.map(r => r.qualified)) : null;
  const roomCell = (r, key) => roomQ ? ((r.qByType && r.qByType[key]) || 0) : (r[key] || 0);

  // ===== อัตราป่วย (สะสมรายสัปดาห์ HDC) =====
  const dw = window.DISEASE_WEEKLY || {};
  const nWeeks = (dw.KKN?.resp || []).length;
  const diseaseList = (window.DISEASES || []).map(d => ({
    key: d.key, name: d.name, color: d.color,
    total: CODES.reduce((s, c) => s + sum(dw[c]?.[d.key]), 0),
  })).sort((a,b) => b.total - a.total);
  const diseaseTotal = sum(diseaseList.map(d => d.total));

  // ===== ค่าคาดการณ์ 3 ชม. (GISTDA) =====
  const fc = window.PM_FORECAST || {};
  const fcLive = window.PM_FORECAST_LIVE === true && Object.keys(fc).length > 0;
  // dt ของ GISTDA ลงท้าย Z แต่เป็นเวลาไทยอยู่แล้ว — อ่านชั่วโมงจากสตริงตรงๆ ห้ามแปลงเขตเวลา
  const fcBaseHour = fcLive
    ? parseInt(String(fc[CODES.find(c => fc[c])].dt).substring(11, 13), 10)
    : null;

  // ===== พฤติกรรม =====
  const beh = (window.BEHAVIOR_BY_PROV && window.BEHAVIOR_BY_PROV.ALL) || null;

  // ===== ฝุ่นย้อนหลัง =====
  const wkAll = (window.PM_WEEKLY && window.PM_WEEKLY.ALL) || [];
  const hourly = window.PM_HOURLY || null;

  // ===== Heat =====
  // เอาเฉพาะข้อมูลที่ดึงสดสำเร็จ (HEAT_LIVE) — ไม่งั้น One Page จะพิมพ์พยากรณ์เก่า
  // จาก heat-data.js (หยุดอัปเดตตั้งแต่ มิ.ย. 2569) ออกไปเป็นรายงานผู้บริหาร
  const heatProvs = (window.HEAT_LIVE === true && window.HEAT && window.HEAT.provinces) || [];
  const heatIndex = (f) => {
    if (Number.isFinite(+f?.hi)) return +f.hi;
    const T = (+f?.tcMax || 0) * 1.8 + 32;
    const R = +f?.rh || 0;
    const hiF = -42.379 + 2.04901523*T + 10.14333127*R - 0.22475541*T*R - 0.00683783*T*T - 0.05481717*R*R + 0.00122874*T*T*R + 0.00085282*T*R*R - 0.00000199*T*T*R*R;
    return Math.round(((hiF - 32) / 1.8) * 10) / 10;
  };
  const hBand = (v) => window.heatBandOf ? window.heatBandOf(+v || 0) : { label:'-', color:'#F5C84A', text:'#6B4A00' };
  const heatToday = heatProvs.map(p => ({ code:p.code, name:p.name, t:p.forecasts?.[0] })).filter(x => x.t);
  const dayLabel = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '-' : `${d.getDate()}/${d.getMonth()+1}`; };

  // ===== KPI ต่อหน้า =====
  const kpisByPage = {
    overview: [
      { label:'PM2.5 เฉลี่ยทั้งเขต', value: fmt(gisdaAvg), unit:'µg/m³', color: band(gisdaAvg).color },
      { label:'สถานีตรวจวัด Air4Thai', value: (window.STATIONS || []).length, unit:'สถานี', color: '#3B9FD6' },
      roomQ
        ? { label:'ห้องปลอดฝุ่นผ่านเกณฑ์', value: intTh(cleanQ), unit:'ห้อง', color: '#DFF3E7' }
        : { label:'ห้องปลอดฝุ่นที่ขึ้นทะเบียน', value: intTh(cleanTotal), unit:'แห่ง', color: '#DFF3E7' },
      { label:`ผู้ป่วยสะสม W1–W${nWeeks}`, value: intTh(diseaseTotal), unit:'ราย', color: '#FCE0E5' },
    ],
    compare: [
      { label:'Air4Thai', value: fmt(airAvg), unit:'µg/m³', color: '#3B9FD6' },
      { label:'GISTDA', value: fmt(gisdaAvg), unit:'µg/m³', color: '#3FAE6B' },
      { label:'Dustboy', value: fmt(dustAvg), unit:'µg/m³', color: '#F5C84A' },
      { label:'ส่วนต่างสูงสุด–ต่ำสุด', value: fmt(Math.max(airAvg,gisdaAvg,dustAvg) - Math.min(airAvg,gisdaAvg,dustAvg)), unit:'µg/m³', color: '#FCE0E5' },
    ],
    districts: [
      { label:'ค่าเฉลี่ยทั้งเขต', value: fmt(gisdaAvg), unit:'µg/m³', color: band(gisdaAvg).color },
      { label:'จำนวนอำเภอ', value: districtRows.length, unit:`อำเภอ · ${sum(districtRows.map(d=>d.tambons))} ตำบล`, color: '#E1ECFB' },
      { label:'อำเภอสูงสุด', value: fmt(districtRows[0]?.pm || 0), unit: districtRows[0]?.name || '-', color: '#FCE0E5' },
      { label:'อำเภอต่ำสุด', value: fmt(districtRows[districtRows.length-1]?.pm || 0), unit: districtRows[districtRows.length-1]?.name || '-', color: '#DFF3E7' },
    ],
    heat: heatToday.slice(0,4).map(h => ({
      label: h.name, value: fmt(heatIndex(h.t)), unit: `°C HI · ${hBand(heatIndex(h.t)).label}`, color: hBand(heatIndex(h.t)).color,
    })),
  };
  const printKpis = kpisByPage[page] || kpisByPage.overview;

  // ===== ชิ้นส่วนที่ใช้ซ้ำ =====
  const ProvinceBars = ({ title }) => (
    <>
      <h4>{title || 'ค่าฝุ่น PM2.5 รายจังหวัด'}</h4>
      {provinceRows.map(r => {
        const b = band(r.pm);
        return (
          <div className="print-bar" key={r.code}>
            <span>{r.province}</span>
            <i><em style={{ width: Math.min(100, r.pm / 75 * 100) + '%', background:b.color }}/></i>
            <b style={{ color:b.text }}>{fmt(r.pm)}</b>
          </div>
        );
      })}
      <div className="print-bands">
        {(window.PM_BANDS || []).map((b, i) => <span key={i} style={{ background:b.color, color:b.text }}>{b.label}</span>)}
      </div>
    </>
  );

  const Sparkline = ({ values, standard }) => {
    const vals = (values || []).map(v => +v || 0);
    if (!vals.length) return null;
    const max = Math.max(...vals, standard || 0) * 1.1 || 1;
    const pts = vals.map((v, i) => `${(i / Math.max(1, vals.length - 1)) * 100},${100 - (v / max) * 100}`).join(' ');
    const stdY = standard ? 100 - (standard / max) * 100 : null;
    return (
      <svg className="print-spark" viewBox="0 0 100 100" preserveAspectRatio="none">
        {stdY !== null && <line x1="0" y1={stdY} x2="100" y2={stdY} stroke="#1B1E2C" strokeWidth="0.8" strokeDasharray="3 2" opacity="0.55"/>}
        <polyline points={pts} fill="none" stroke="#3B9FD6" strokeWidth="1.6" vectorEffect="non-scaling-stroke"/>
      </svg>
    );
  };

  // ===== เนื้อหาต่อหน้า =====
  let body = null;

  if (page === 'overview') {
    body = (
      <div className="print-grid">
        <div className="print-panel">
          <ProvinceBars/>

          {/* ค่าคาดการณ์ 3 ชม. (ให้ตรงกับการ์ดบนหน้าเว็บ)
              พื้นที่ panel มีจำกัด — ถ้ามีค่าคาดการณ์จะแสดงแทนรายชื่อสถานี
              (ค่าของสถานีสะท้อนอยู่ในค่าเฉลี่ยรายจังหวัดด้านบนแล้ว) */}
          {fcLive ? (
            <>
              <h4 className="mt">ค่าคาดการณ์ 3 ชม. · GISTDA</h4>
              <table className="print-table tight">
                <thead>
                  <tr>
                    <th>จังหวัด</th><th className="num">ตอนนี้</th>
                    {[1,2,3].map(n => <th key={n} className="num">{String((fcBaseHour + n) % 24).padStart(2,'0')}:00</th>)}
                  </tr>
                </thead>
                <tbody>
                  {CODES.filter(c => fc[c]).map(c => (
                    <tr key={c}>
                      <td>{fc[c].name}</td>
                      <td className="num">{fmt(fc[c].now)}</td>
                      {fc[c].preds.map((v, i) => {
                        const b = bandPM(v);
                        return <td key={i} className="num"><span className="print-pill" style={{ background:b.color, color:b.text }}>{fmt(v)}</span></td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="print-note">ฐาน {String(fcBaseHour).padStart(2,'0')}:00 น. · ค่าประมาณจากแบบจำลอง</div>
            </>
          ) : (
            <>
              <h4 className="mt">สถานีตรวจวัด Air4Thai ({(window.STATIONS || []).length})</h4>
              <div className="print-list">
                {(window.STATIONS || []).slice(0, 8).map((s, i) => {
                  const b = bandPM(s.pm25);
                  return (
                    <div className="print-li" key={i}>
                      <b style={{ background:b.color, color:b.text }}>{okPM(s.pm25) ? fmt(s.pm25) : '–'}</b>
                      <span>{s.name}</span>
                      <small>{okPM(s.pm25) ? (provName[s.prov] || s.prov) : 'ยังไม่มีข้อมูล'}</small>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="print-panel">
          <h4>{roomQ
            ? <>สถานการณ์ห้องปลอดฝุ่น · ผ่านเกณฑ์ {intTh(cleanQ)} ห้อง</>
            : <>ห้องปลอดฝุ่น (Clean Room) · รวม {intTh(cleanTotal)} แห่ง</>}</h4>
          {roomQ && <div className="print-note" style={{ marginTop: '-1mm', marginBottom: '1mm' }}>
            อาคารสาธารณะ · ประเมินตนเองผ่าน อายุไม่เกิน 1 ปี · จากทะเบียนทั้งหมด {intTh(cleanTotal)} แห่ง
          </div>}
          <table className="print-table">
            <thead>
              <tr><th>จังหวัด</th>{roomTypes.map(t => <th key={t.key} className="num">{t.short}</th>)}<th className="num">รวม</th></tr>
            </thead>
            <tbody>
              {rooms.map(r => (
                <tr key={r.prov}>
                  <td>{provName[r.prov] || r.prov}</td>
                  {roomTypes.map(t => <td key={t.key} className="num">{intTh(roomCell(r, t.key))}</td>)}
                  <td className="num strong">{intTh(roomQ ? r.qualified : r.total)}</td>
                </tr>
              ))}
              <tr className="total">
                <td>รวมทั้งเขต</td>
                {roomTypes.map(t => <td key={t.key} className="num">{intTh(sum(rooms.map(r => roomCell(r, t.key))))}</td>)}
                <td className="num strong">{intTh(roomQ ? cleanQ : cleanTotal)}</td>
              </tr>
            </tbody>
          </table>

          <h4 className="mt">ผู้ป่วยด้วยโรคจากมลพิษทางอากาศ · สะสม W1–W{nWeeks}</h4>
          {diseaseList.map(d => (
            <div className="print-bar" key={d.key}>
              <span>{d.name}</span>
              <i><em style={{ width: Math.min(100, (d.total / (diseaseList[0]?.total || 1)) * 100) + '%', background:d.color }}/></i>
              <b>{intTh(d.total)}</b>
            </div>
          ))}
          <div className="print-note">รวมทั้งสิ้น <strong>{intTh(diseaseTotal)}</strong> ราย · แหล่งข้อมูล HDC กระทรวงสาธารณสุข</div>
        </div>

        <div className="print-panel">
          <h4>พฤติกรรมการป้องกันตนเอง{beh && beh.n ? ` · n = ${intTh(beh.n)}` : ''}</h4>
          {beh && beh.levels && (
            <div className="print-levels">
              {beh.levels.map((l, i) => (
                <div className="print-level" key={i}>
                  <span style={{ background:l.color }}/>
                  <div><strong>{fmt(l.pct)}%</strong><small>{l.label}</small></div>
                </div>
              ))}
            </div>
          )}
          {beh && beh.details && (
            <table className="print-table mt">
              <thead><tr><th>พฤติกรรม</th><th className="num">ไม่เคย</th><th className="num">บางครั้ง</th><th className="num">ประจำ</th></tr></thead>
              <tbody>
                {beh.details.map((d, i) => {
                  const tot = d.never + d.sometimes + d.regular || 1;
                  return (
                    <tr key={i}>
                      <td>{d.short || d.name}</td>
                      <td className="num">{Math.round(d.never / tot * 100)}%</td>
                      <td className="num">{Math.round(d.sometimes / tot * 100)}%</td>
                      <td className="num strong">{Math.round(d.regular / tot * 100)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <div className="print-note">ค่าฝุ่นย้อนหลังรายสัปดาห์ (W1–W{wkAll.length}) · เส้นประ = ค่ามาตรฐาน 37.5</div>
          <Sparkline values={wkAll} standard={37.5}/>
        </div>
      </div>
    );
  } else if (page === 'compare') {
    const rank = provinceRows.map(r => ({
      ...r,
      air: provAvgOf(window.STATIONS, r.code),
      dust: provAvgOf(window.DUSTBOY, r.code),
    })).sort((a,b) => a.pm - b.pm);
    const medal = ['🥇','🥈','🥉','4'];
    body = (
      <div className="print-grid">
        <div className="print-panel">
          <h4>อันดับคุณภาพอากาศรายจังหวัด (ดีที่สุด → แย่ที่สุด)</h4>
          {rank.map((r, i) => {
            const b = band(r.pm);
            return (
              <div className="print-rank" key={r.code}>
                <span>{medal[i] || i+1}</span>
                <strong>{r.province}</strong>
                <small>{r.count} อำเภอ</small>
                <b style={{ background:b.color, color:b.text }}>{fmt(r.pm)}</b>
              </div>
            );
          })}
          <h4 className="mt">เทียบค่าเฉลี่ยแต่ละแหล่ง</h4>
          {[
            { name:'Air4Thai', value:airAvg, note:`${(window.STATIONS||[]).length} สถานีภาคพื้น`, color:'#3B9FD6' },
            { name:'GISTDA', value:gisdaAvg, note:`${districtRows.length} อำเภอ · ดาวเทียม`, color:'#3FAE6B' },
            { name:'Dustboy', value:dustAvg, note:`${(window.DUSTBOY||[]).length} สถานีชุมชน`, color:'#F5C84A' },
          ].map((s, i) => (
            <div className="print-bar" key={i}>
              <span>{s.name}</span>
              <i><em style={{ width: Math.min(100, s.value / 75 * 100) + '%', background:s.color }}/></i>
              <b>{fmt(s.value)}</b>
            </div>
          ))}
        </div>

        <div className="print-panel">
          <h4>เปรียบเทียบรายจังหวัด × 3 แหล่งข้อมูล (µg/m³)</h4>
          <table className="print-table">
            <thead><tr><th>จังหวัด</th><th className="num">Air4Thai</th><th className="num">GISTDA</th><th className="num">Dustboy</th><th className="num">ส่วนต่าง</th></tr></thead>
            <tbody>
              {provinceRows.map(r => {
                const a = provAvgOf(window.STATIONS, r.code), g = r.pm, d = provAvgOf(window.DUSTBOY, r.code);
                const vals = [a,g,d].filter(v => v > 0);
                const diff = vals.length > 1 ? Math.max(...vals) - Math.min(...vals) : 0;
                return (
                  <tr key={r.code}>
                    <td>{r.province}</td>
                    <td className="num">{a ? fmt(a) : '–'}</td>
                    <td className="num">{fmt(g)}</td>
                    <td className="num">{d ? fmt(d) : '–'}</td>
                    <td className="num strong">{fmt(diff)}</td>
                  </tr>
                );
              })}
              <tr className="total">
                <td>ทั้งเขต</td>
                <td className="num">{fmt(airAvg)}</td>
                <td className="num">{fmt(gisdaAvg)}</td>
                <td className="num">{fmt(dustAvg)}</td>
                <td className="num strong">{fmt(Math.max(airAvg,gisdaAvg,dustAvg) - Math.min(airAvg,gisdaAvg,dustAvg))}</td>
              </tr>
            </tbody>
          </table>
          <div className="print-note">
            ส่วนต่างเกิดจากวิธีตรวจวัดต่างกัน — Air4Thai/Dustboy วัดที่จุดติดตั้ง ส่วน GISTDA ประมาณค่าจากดาวเทียมครอบคลุมทั้งพื้นที่
          </div>
          <div className="print-bands mt">
            {(window.PM_BANDS || []).map((b, i) => <span key={i} style={{ background:b.color, color:b.text }}>{b.label}</span>)}
          </div>
        </div>

        <div className="print-panel">
          <h4>รายงานข้อมูลรายสถานี</h4>
          <table className="print-table">
            <thead><tr><th>สถานี</th><th>จังหวัด</th><th className="num">PM2.5</th><th>ระดับ</th></tr></thead>
            <tbody>
              {[...(window.STATIONS || []).map(s => ({ ...s, src:'Air4Thai' })), ...(window.DUSTBOY || []).map(s => ({ ...s, src:'Dustboy' }))]
                .sort((a,b) => (okPM(b.pm25) ? +b.pm25 : -Infinity) - (okPM(a.pm25) ? +a.pm25 : -Infinity)).slice(0, 13).map((s, i) => {
                const b = bandPM(s.pm25);
                return (
                  <tr key={i}>
                    <td className="ell">{s.name}</td>
                    <td>{provName[s.prov] || s.prov}</td>
                    <td className="num strong">{okPM(s.pm25) ? fmt(s.pm25) : '–'}</td>
                    <td><span className="print-pill" style={{ background:b.color, color:b.text }}>{b.label}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  } else if (page === 'districts') {
    const byProv = CODES.map(code => ({
      code, name: provName[code],
      list: ((window.DISTRICTS && window.DISTRICTS[code]) || []).slice().sort((a,b) => (+b.pm||0) - (+a.pm||0)),
    }));
    const hourlyProv = hourly?.provinces || {};
    body = (
      <>
        {/* ---- แผ่นที่ 1 : สรุปสำหรับผู้บริหาร ---- */}
        <div className="print-grid">
          <div className="print-panel">
            <ProvinceBars title="ค่าเฉลี่ยรายจังหวัด (GISTDA)"/>
          </div>

          <div className="print-panel">
            <h4>10 อำเภอค่าฝุ่นสูงสุด</h4>
            {districtRows.slice(0, 10).map((d, i) => {
              const b = band(d.pm);
              return (
                <div className="print-rank tight" key={i}>
                  <span>{i+1}</span>
                  <strong>{d.name}</strong>
                  <small>{d.province}</small>
                  <b style={{ background:b.color, color:b.text }}>{fmt(d.pm)}</b>
                </div>
              );
            })}
          </div>

          <div className="print-panel">
            <h4>ค่าฝุ่นย้อนหลังรายสัปดาห์ (W1–W{wkAll.length})</h4>
            <Sparkline values={wkAll} standard={37.5}/>
            <div className="print-note">เส้นประ = ค่ามาตรฐาน 37.5 µg/m³ · เฉลี่ยทั้งเขต</div>
            {hourly && (
              <>
                <h4 className="mt">รายชั่วโมง 24 ชม. · {hourly.date || ''}</h4>
                <table className="print-table">
                  <thead><tr><th>จังหวัด</th><th className="num">ต่ำสุด</th><th className="num">เฉลี่ย</th><th className="num">สูงสุด</th></tr></thead>
                  <tbody>
                    {CODES.map(c => {
                      const arr = (hourlyProv[c] || []).map(Number).filter(v => v > 0);
                      if (!arr.length) return null;
                      return (
                        <tr key={c}>
                          <td>{provName[c]}</td>
                          <td className="num">{fmt(Math.min(...arr))}</td>
                          <td className="num">{fmt(avg(arr))}</td>
                          <td className="num strong">{fmt(Math.max(...arr))}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </div>

        {/* ---- แผ่นที่ 2 : ตารางครบทุกอำเภอ ---- */}
        <div className="print-page2">
          <h4 className="print-page2-title">ค่าฝุ่น PM2.5 รายอำเภอ ครบทั้ง {districtRows.length} อำเภอ · หน่วย µg/m³</h4>
          <div className="print-dcols">
            {byProv.map(p => (
              <div className="print-dcol" key={p.code}>
                <div className="print-dhead">{p.name} <em>{p.list.length} อำเภอ</em></div>
                {p.list.map((d, i) => {
                  const b = band(d.pm);
                  return (
                    <div className="print-drow" key={i}>
                      <span>{d.name}</span>
                      <b style={{ background:b.color, color:b.text }}>{fmt(d.pm)}</b>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="print-bands mt">
            {(window.PM_BANDS || []).map((b, i) => <span key={i} style={{ background:b.color, color:b.text }}>{b.label} <em>{window.bandRange ? window.bandRange(i) : ''}</em></span>)}
          </div>
        </div>
      </>
    );
  } else if (page === 'heat') {
    const days = (heatProvs[0]?.forecasts || []).slice(0, 7);
    body = (
      <div className="print-grid">
        <div className="print-panel wide">
          <h4>พยากรณ์ดัชนีความร้อน (Heat Index) {days.length} วันข้างหน้า · °C</h4>
          <table className="print-table heat">
            <thead>
              <tr><th>จังหวัด</th>{days.map((f, i) => <th key={i} className="num">{dayLabel(f.date)}</th>)}</tr>
            </thead>
            <tbody>
              {heatProvs.map(p => (
                <tr key={p.code}>
                  <td>{p.name}</td>
                  {(p.forecasts || []).slice(0, 7).map((f, i) => {
                    const hi = heatIndex(f);
                    const b = hBand(hi);
                    return <td key={i} className="num"><span className="print-pill" style={{ background:b.color, color:b.text }}>{fmt(hi)}</span></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          <h4 className="mt">อุณหภูมิสูงสุด–ต่ำสุด และความชื้นสัมพัทธ์ (วันนี้)</h4>
          <table className="print-table">
            <thead><tr><th>จังหวัด</th><th className="num">สูงสุด</th><th className="num">ต่ำสุด</th><th className="num">ความชื้น</th><th className="num">HI</th><th>เวลาที่ร้อนสุด</th></tr></thead>
            <tbody>
              {heatToday.map(h => (
                <tr key={h.code}>
                  <td>{h.name}</td>
                  <td className="num">{fmt(h.t.tcMax)}°C</td>
                  <td className="num">{fmt(h.t.tcMin)}°C</td>
                  <td className="num">{h.t.hiRh || h.t.rh}%</td>
                  <td className="num strong">{fmt(heatIndex(h.t))}</td>
                  <td>{h.t.hiTime ? String(h.t.hiTime).substring(11,16) + ' น.' : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="print-panel">
          <h4>เกณฑ์ระดับดัชนีความร้อน</h4>
          <div className="print-list">
            {(window.HEAT_BANDS || []).map((b, i) => (
              <div className="print-li" key={i}>
                <b style={{ background:b.color, color:b.text }}>{b.range}</b>
                <span>{b.emoji} {b.label}</span>
              </div>
            ))}
          </div>
          <h4 className="mt">คำแนะนำการปฏิบัติตัว</h4>
          {(window.HEAT_ADVICE?.general?.levels || []).slice(1).map((l, i) => (
            <div className="print-advice" key={i}>
              <strong style={{ color:l.color }}>● {l.level}</strong>
              <p>{(l.items || []).join(' · ')}</p>
            </div>
          ))}
          <div className="print-note">Heat Index คำนวณด้วยสมการ Rothfusz จากอุณหภูมิและความชื้นสัมพัทธ์รายชั่วโมงของกรมอุตุนิยมวิทยา (TMD)</div>
        </div>
      </div>
    );
  }

  return (
    <section className="print-sheet" aria-hidden="true">
      <div className="print-head">
        <div className="print-logo"><img src="images/logo.png" alt=""/></div>
        <div>
          <div className="print-title">{pageMeta.title}</div>
          <div className="print-sub">{pageMeta.sub}</div>
          <div className="print-meta">ศูนย์อนามัยที่ 7 ขอนแก่น · ข้อมูลรอบ {thaiDateShort(now)} · {thaiHourRound(now)}</div>
        </div>
      </div>

      <div className="print-kpis">
        {printKpis.map((k, i) => (
          <div className="print-kpi" key={i}>
            <span className="print-kpi-glow" style={{ background:k.color }}/>
            <div className="print-kpi-label">{k.label}</div>
            <div className="print-kpi-value">{k.value}<span>{k.unit}</span></div>
          </div>
        ))}
      </div>

      {body}

      <div className="print-foot">
        แหล่งข้อมูล: Air4Thai (คพ.) · GISTDA · Dustboy · HDC กระทรวงสาธารณสุข · ห้องปลอดฝุ่น กรมอนามัย · TMD
        <span>งานข้อมูลและติดตามประเมินผล กลุ่มขับเคลื่อนยุทธศาสตร์และพัฒนากำลังคน · ศูนย์อนามัยที่ 7 ขอนแก่น</span>
      </div>
    </section>
  );
};

const App = () => {
  const [page, setPage] = useStateApp('overview');
  const [dataKey, setDataKey] = useStateApp(0);
  const [lastUpdate, setLastUpdate] = useStateApp(null);
  const [fetchStatus, setFetchStatus] = useStateApp('loading'); // loading | success | error
  const [diseaseReady, setDiseaseReady] = useStateApp(false);   // โหลดข้อมูลโรคจริงเสร็จหรือยัง
  const [roomReady, setRoomReady] = useStateApp(false);         // โหลดข้อมูลห้องปลอดฝุ่นจริงเสร็จหรือยัง
  const [now, setNow] = useStateApp(new Date());
  const [sideOpen, setSideOpen] = useStateApp(false);
  const lastAirFetch = useRefApp(0);   // เวลาที่ดึงข้อมูลอากาศล่าสุด (กัน timer ค้างตอนแท็บพื้นหลัง/เครื่อง sleep)
  // ปิด sidebar เมื่อเปลี่ยนหน้า (mobile UX)
  const navigate = (p) => { setPage(p); setSideOpen(false); };

  // นาฬิกาแสดงเวลา realtime (อัปเดตทุก 30 วินาที)
  useEffectApp(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  // ====== ดึงข้อมูล realtime จาก Google Apps Script (GISDA + Air4Thai + Dustboy พร้อมกัน) ======
  const fetchGISDA = useCallbackApp(() => {
    lastAirFetch.current = Date.now();
    setFetchStatus('loading');
    // ต้นทางตรงก่อน ถ้าไม่ได้ค่อยใช้ GAS สำรอง (ดูเหตุผลที่หัวข้อ "ดึงค่าฝุ่นจากต้นทางตรง")
    Promise.all([
      loadDirectOr('GISTDA',   loadGistdaDirect,   GAS_URL,      gistdaComplete),
      loadDirectOr('Air4Thai', loadAir4ThaiDirect, AIR4THAI_URL, d => !!d.stations && d.stations.length > 0),
      loadDirectOr('Dustboy',  loadDustboyDirect,  DUSTBOY_URL,  d => !!d.stations && d.stations.length > 0)
    ])
      .then(([gisda, air4thai, dustboy]) => {
        const data = gisda || { provinces:[], districts:[], tambons:[] };
        if (air4thai && air4thai.stations) {
          data.stations = air4thai.stations;
          console.log('Air4Thai stations received:', air4thai.stations.length);
        }
        if (dustboy && dustboy.stations) {
          data.dustboy = dustboy.stations;
          console.log('Dustboy stations received:', dustboy.stations.length);
        }
        return data;
      })
      .then(data => {
        console.log('GISDA data received:', data);

        const PV_MAP = {
          'ขอนแก่น': 'KKN',
          'กาฬสินธุ์': 'KSN',
          'มหาสารคาม': 'MKM',
          'ร้อยเอ็ด': 'RET'
        };

        const newDistricts = { KKN: [], KSN: [], MKM: [], RET: [] };

        // ฟังก์ชันช่วย: ตรวจว่าชื่อใช้ได้ไหม
        const isValid = (v) => v && v !== '#N/A' && String(v).trim() !== '';

        // 1) เก็บ PM2.5 ของอำเภอจากชีท "ชีต1"
        const districtPmMap = {};
        if (data.districts && Array.isArray(data.districts)) {
          data.districts.forEach(d => {
            const code = PV_MAP[d.province];
            if (code && isValid(d.district)) {
              const key = code + '|' + d.district;
              districtPmMap[key] = Math.round((parseFloat(d.pm25) || 0) * 10) / 10;
            }
          });
        }

        // 2) จัดกลุ่มตำบลตามอำเภอ
        if (data.tambons && Array.isArray(data.tambons)) {
          data.tambons.forEach(tb => {
            const code = PV_MAP[tb.province];
            if (!code) return;
            if (!isValid(tb.district) || !isValid(tb.tambon)) return;

            const tambonObj = {
              name: tb.tambon,
              pm: Math.round((parseFloat(tb.pm25) || 0) * 10) / 10
            };

            let existingDist = newDistricts[code].find(d => d.name === tb.district);
            if (existingDist) {
              existingDist.tambons.push(tambonObj);
            } else {
              const districtKey = code + '|' + tb.district;
              newDistricts[code].push({
                name: tb.district,
                pm: districtPmMap[districtKey] || tambonObj.pm,
                tambons: [tambonObj]
              });
            }
          });
        }

        // 3) เพิ่มอำเภอที่มีในชีท1 แต่ยังไม่ปรากฏ (ไม่มีข้อมูลตำบล)
        Object.keys(districtPmMap).forEach(k => {
          const [code, distName] = k.split('|');
          if (!newDistricts[code].find(d => d.name === distName)) {
            newDistricts[code].push({
              name: distName,
              pm: districtPmMap[k],
              tambons: []
            });
          }
        });

        // 4) คำนวณ PM อำเภอจากค่าเฉลี่ยตำบล ถ้าไม่มีจากชีท1
        Object.keys(newDistricts).forEach(code => {
          newDistricts[code].forEach(d => {
            if (!d.pm && d.tambons.length > 0) {
              d.pm = Math.round(d.tambons.reduce((a, t) => a + t.pm, 0) / d.tambons.length * 10) / 10;
            }
          });
        });

        // 5) อัปเดต PM_MONTHLY (เดือนล่าสุด) จากชีท "จังหวัด"
        if (data.provinces && Array.isArray(data.provinces)) {
          data.provinces.forEach(p => {
            const code = PV_MAP[p.name];
            if (code && window.PM_MONTHLY[code]) {
              const pm = Math.round((parseFloat(p.pm25) || 0) * 10) / 10;
              window.PM_MONTHLY[code][window.PM_MONTHLY[code].length - 1] = pm;
            }
          });
        }

        // 6) เขียนทับ DISTRICTS เดิม (เฉพาะเมื่อมีข้อมูลจริง)
        const hasData = Object.values(newDistricts).some(arr => arr.length > 0);
        if (hasData) {
          window.DISTRICTS = newDistricts;
          // ธงบอกว่าข้อมูลรายอำเภอเป็น "ของจริงจาก GISTDA" แล้ว (ไม่ใช่ค่าตั้งต้นใน data.js)
          // หน้าเว็บใช้ธงนี้ตัดสินใจว่าจะโชว์ตัวเลข หรือโชว์ "กำลังเชื่อมต่อ…"
          window.GISDA_LIVE = true;
          console.log('DISTRICTS updated:',
            Object.entries(newDistricts).map(([k,v]) => k+': '+v.length+' อำเภอ').join(', '));
        }

        // 7) อัปเดต STATIONS จากข้อมูล Air4Thai จริง (ใช้พิกัดจริงจาก sheet)
        if (data.stations && Array.isArray(data.stations) && data.stations.length > 0) {
          const PROV_MAP = {
            'ขอนแก่น':  { lat: 16.43, lng: 102.83, code: 'KKN' },
            'กาฬสินธุ์': { lat: 16.43, lng: 103.51, code: 'KSN' },
            'มหาสารคาม': { lat: 16.18, lng: 103.30, code: 'MKM' },
            'ร้อยเอ็ด':  { lat: 16.05, lng: 103.65, code: 'RET' },
          };
          const provCount = {};
          const newStations = data.stations
            .filter(s => PROV_MAP[s.province])
            .map((s, idx) => {
              const center = PROV_MAP[s.province];
              const hasRealCoords = s.lat && s.lng && !isNaN(s.lat) && !isNaN(s.lng);
              let lat, lng;
              if (hasRealCoords) {
                lat = parseFloat(s.lat);
                lng = parseFloat(s.lng);
              } else {
                // fallback: กระจายรอบศูนย์กลางจังหวัด
                const ci = provCount[s.province] = (provCount[s.province] || 0) + 1;
                const angle = (ci * 137.5) * Math.PI / 180;
                const r = 0.05 + (ci % 3) * 0.04;
                lat = center.lat + Math.sin(angle) * r;
                lng = center.lng + Math.cos(angle) * r;
              }
              return {
                id: 'air4thai_' + idx,
                name: s.name,
                prov: center.code,
                amphoe: '',
                lat: lat,
                lng: lng,
                pm25: Math.round((parseFloat(s.pm25) || 0) * 10) / 10,
                pm10: 0,
                o3: 0,
                source: 'Air4Thai'
              };
            });
          if (newStations.length > 0) {
            window.STATIONS = newStations;
            // ธงบอกว่าสถานีเป็นข้อมูลจริงจาก Air4Thai แล้ว (ไม่ใช่ค่าตั้งต้นใน data.js)
            // หน้าเว็บใช้ธงนี้ตัดสินใจว่าจะโชว์ตัวเลข หรือโชว์ "กำลังเชื่อมต่อ/เชื่อมต่อไม่สำเร็จ"
            window.AIR_LIVE = true;
            console.log('STATIONS updated: ' + newStations.length + ' สถานี Air4Thai (พิกัดจริง)');
          }
        }

        // 8) เก็บข้อมูล Dustboy
        const PROV_CODE = { 'ขอนแก่น':'KKN', 'กาฬสินธุ์':'KSN', 'มหาสารคาม':'MKM', 'ร้อยเอ็ด':'RET' };
        if (data.dustboy && Array.isArray(data.dustboy)) {
          window.DUSTBOY = data.dustboy
            .filter(s => PROV_CODE[s.province])
            .map((s, idx) => ({
              id: 'dustboy_' + idx,
              name: s.name,
              prov: PROV_CODE[s.province],
              pm25: Math.round((parseFloat(s.pm25) || 0) * 10) / 10,
              source: 'Dustboy'
            }));
          console.log('DUSTBOY updated: ' + window.DUSTBOY.length + ' สถานี');
        }

        // 9) คำนวณค่าเฉลี่ยปัจจุบันของแต่ละแหล่ง (ใช้ในหน้าเปรียบเทียบ)
        //    ข้ามค่า -1 (สถานีไม่ส่งข้อมูล) · ถ้าไม่มีข้อมูลที่ใช้ได้เลย -> คืน null (ไม่ใช่ 0)
        //    สำคัญ: ห้ามคืน 0 เพราะจังหวัดที่ "ไม่มีข้อมูล" จะดูเหมือน "อากาศบริสุทธิ์ที่สุด"
        const avgOf = (arr, key) => {
          const vals = arr.map(x => key ? x[key] : x).filter(v => window.hasPM(v));
          return vals.length ? Math.round(vals.reduce((a,b)=>a+ +b,0) / vals.length * 10) / 10 : null;
        };
        const byProv = (arr, key) => {
          const out = { KKN:[], KSN:[], MKM:[], RET:[] };
          arr.forEach(x => { if (out[x.prov]) out[x.prov].push(key ? x[key] : x); });
          return Object.fromEntries(Object.entries(out).map(([k,v]) => [k, avgOf(v)]));
        };

        window.LATEST = {
          Air4Thai: {
            region_avg: avgOf(window.STATIONS, 'pm25'),
            by_prov: byProv(window.STATIONS, 'pm25'),
            count: window.STATIONS.length
          },
          GISDA: {
            region_avg: avgOf(Object.values(window.DISTRICTS).flat(), 'pm'),
            by_prov: Object.fromEntries(Object.entries(window.DISTRICTS).map(([k,ds]) =>
              [k, avgOf(ds, 'pm')])),
            count: Object.values(window.DISTRICTS).reduce((a,b)=>a+b.length,0)
          },
          Dustboy: (window.DUSTBOY && window.DUSTBOY.length) ? {
            region_avg: avgOf(window.DUSTBOY, 'pm25'),
            by_prov: byProv(window.DUSTBOY, 'pm25'),
            count: window.DUSTBOY.length
          } : { region_avg: null, by_prov:{KKN:null,KSN:null,MKM:null,RET:null}, count: 0 }
        };
        console.log('LATEST averages:', window.LATEST);

        // อัปเดตค่าเดือนล่าสุดใน COMPARE จากค่าจริง
        if (window.LATEST.Air4Thai.region_avg) window.COMPARE.Air4Thai[11] = window.LATEST.Air4Thai.region_avg;
        if (window.LATEST.GISDA.region_avg)    window.COMPARE.GISDA[11]    = window.LATEST.GISDA.region_avg;
        if (window.LATEST.Dustboy.region_avg)  window.COMPARE.Dustboy[11]  = window.LATEST.Dustboy.region_avg;

        // อัปเดต count ใน SOURCE_META
        window.SOURCE_META.Air4Thai.count = window.LATEST.Air4Thai.count;
        window.SOURCE_META.GISDA.count    = window.LATEST.GISDA.count;
        window.SOURCE_META.Dustboy.count  = window.LATEST.Dustboy.count;

        window.GISDA_DATA = data;
        setLastUpdate(data.lastUpdated || new Date().toISOString());
        setFetchStatus('success');
        setDataKey(k => k + 1);
      })
      .catch(err => {
        console.error('Error fetching GISDA data:', err);
        setFetchStatus('error');
      });
  }, []);

  // ====== อัตราป่วยรายสัปดาห์ (HDC) ======
  // ก.ย. 2569: เลิกให้เบราว์เซอร์ดึงเอง — ย้ายไปให้ update_disease.ps1 ดึงรายสัปดาห์
  // แล้วเขียนค่าลง data.js แทน (บล็อก DISEASE_WEEKLY_AUTO)
  // เหตุผล: HDC ส่งข้อมูลหนัก ~22 MB ต่อการเปิดเว็บ 1 ครั้ง, มี throttle (HTTP 429)
  //         และเปลี่ยนรูปแบบมาห่อเป็นซอง { data:[...], total, limit, offset } แบบแบ่งหน้า
  //         ทำให้โค้ดเดิมอ่านไม่ออกแล้วเงียบๆ ตกไปใช้ค่าตั้งต้นตลอด
  // ข้อมูลอยู่ใน data.js พร้อมใช้ตั้งแต่โหลดหน้าเว็บ จึงถือว่าพร้อมทันที
  const fetchDiseaseWeekly = useCallbackApp(() => { setDiseaseReady(true); }, []);

  // ====== ค่าคาดการณ์ PM2.5 ล่วงหน้า 3 ชั่วโมง จาก GISTDA ======
  const fetchForecast = useCallbackApp(() => {
    fetch(PM25_PRED_URL, { cache: 'no-store' })
      .then(r => r.json())
      .then(j => {
        const rows = (j && j.data) || [];
        const NAME2CODE = { 'ขอนแก่น':'KKN', 'กาฬสินธุ์':'KSN', 'มหาสารคาม':'MKM', 'ร้อยเอ็ด':'RET' };
        const out = {};
        rows.forEach(r => {
          const code = NAME2CODE[r.pv_tn];
          if (!code) return;
          out[code] = {
            name: r.pv_tn,
            now: +r.pm25,
            avg24: +r.pm25Avg24hr,
            preds: [+r.pred1, +r.pred2, +r.pred3],
            dt: r.dt,                       // เวลาฐานของค่าคาดการณ์ (UTC)
          };
        });
        if (Object.keys(out).length === 0) throw new Error('ไม่พบจังหวัดเขตสุขภาพที่ 7 ในผลลัพธ์');
        window.PM_FORECAST = out;
        window.PM_FORECAST_META = { updated: (j.datetimeThai || {}), source: 'GISTDA' };
        window.PM_FORECAST_LIVE = true;     // ธงบอกว่าได้ข้อมูลจริงแล้ว (หน้าเว็บใช้ตัดสินใจแสดงผล)
        console.log('PM_FORECAST updated:', Object.keys(out).join(', '));
        setDataKey(k => k + 1);
      })
      .catch(e => {
        console.error('PM25 forecast fetch failed:', e);
        window.PM_FORECAST_LIVE = false;
        setDataKey(k => k + 1);             // ให้หน้าเว็บรู้ว่าพยายามแล้วไม่สำเร็จ จะได้ไม่ค้างที่ "กำลังโหลด"
      });
  }, []);

  // ====== ค่าฝุ่นรายชั่วโมง 24 ชม.ล่าสุด จาก GISTDA (ดึงสด) ======
  const fetchHourly = useCallbackApp(() => {
    const codes = Object.keys(PM25_PROV_IDN);
    Promise.all(codes.map(code =>
      fetch(PM25_HOURLY_URL + PM25_PROV_IDN[code], { cache: 'no-store' })
        .then(r => r.json())
        .then(j => ({ code, points: (j && j.graphHistory24hrs) || [] }))
        .catch(e => { console.error('hourly fetch failed', code, e); return null; })
    )).then(results => {
      const valid = results.filter(x => x && x.points.length);
      if (valid.length !== codes.length) throw new Error('ได้ข้อมูลไม่ครบ 4 จังหวัด');

      // ใช้แกนเวลาของจังหวัดแรกเป็นหลัก (ทุกจังหวัดส่งช่วงเวลาเดียวกัน)
      // GISTDA ใส่ Z ต่อท้ายแต่ค่าเป็นเวลาไทยอยู่แล้ว -> อ่านชั่วโมงจากสตริงตรงๆ ห้ามแปลงเขตเวลา
      const base = valid[0].points;
      const hours = base.map(p => String(p[1]).substring(11, 16) + ' น.');
      const provinces = {};
      valid.forEach(v => { provinces[v.code] = v.points.map(p => Math.round((+p[0] || 0) * 10) / 10); });

      const firstDay = String(base[0][1]).substring(0, 10);
      const lastDay  = String(base[base.length - 1][1]).substring(0, 10);
      const lastHour = String(base[base.length - 1][1]).substring(11, 16);

      window.PM_HOURLY = {
        updated: `${lastDay} ${lastHour}`,
        date: firstDay === lastDay ? firstDay : `${firstDay} ถึง ${lastDay}`,
        rolling: true,                 // บอกหน้าเว็บว่าเป็นหน้าต่างเลื่อน ไม่ใช่ 00:00-23:00
        hours,
        provinces,
      };
      window.PM_HOURLY_LIVE = true;
      console.log('PM_HOURLY (live) updated:', window.PM_HOURLY.date, lastHour);
      setDataKey(k => k + 1);
    }).catch(e => {
      // ดึงสดไม่ได้ -> ใช้ค่าจาก pm-hourly.js ที่สคริปต์ในเครื่องสร้างไว้เป็นตัวสำรอง
      console.warn('ใช้ pm-hourly.js สำรองแทน:', e.message);
      window.PM_HOURLY_LIVE = false;
      setDataKey(k => k + 1);
    });
  }, []);

  // ====== ดึงห้องปลอดฝุ่นสดจาก podfoon (4 จังหวัดเขต 7) มาอัปเดตทับ snapshot ======
  const fetchCleanRooms = useCallbackApp(() => {
    const typeMap = {
      'สถานบริการสาธารณสุข': 'health',
      'อาคารสำนักงาน': 'office',
      'อาคารสถานพัฒนาเด็กปฐมวัย': 'childDev',
      'อาคารสถานศึกษา': 'school',
      'ศูนย์ประชุม หอประชุม ห้องประชุม ศูนย์แสดงสินค้า': 'convention',
    };
    Promise.all(Object.keys(CLEANROOM_PROV).map(id =>
      fetch(CLEANROOM_URL + id).then(r => r.json()).then(rooms => ({ id, rooms }))
        .catch(e => { console.error('CleanRoom fetch failed', id, e); return null; })
    )).then(results => {
      setRoomReady(true); // ความพยายามดึงเสร็จแล้ว → แสดงค่า (จริงถ้าได้ / snapshot สำรองถ้าไม่ได้)
      const valid = results.filter(x => x && Array.isArray(x.rooms));
      if (!valid.length) return; // ดึงไม่ได้ → ใช้ snapshot เดิม

      // ===== เกณฑ์นับทางการของงานห้องปลอดฝุ่น (ธ.ค. 2569) =====
      // "อาคารสาธารณะ · ประเมินตนเองผ่าน · อายุไม่เกิน 1 ปี"
      //   - อาคารสาธารณะ = ทุกประเภทยกเว้นที่พักอาศัย
      //   - ผ่าน        = EvaluationResult เป็น "ผ่าน"
      //   - ไม่เกิน 1 ปี = SelfAssessment ไม่เก่ากว่า 365 วันนับจากวันนี้
      // ทะเบียนทั้งหมดยังเก็บไว้ (total) เพราะใช้ดูภาพรวมการขึ้นทะเบียน
      const oneYearAgo = new Date();
      oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
      // เทียบเป็น "วัน" ไม่ใช่ "เวลา" — ที่ประเมินตรงวันครบ 1 ปีพอดียังนับว่าไม่เกิน 1 ปี
      // (เคยพลาด: เทียบรวมเวลาของวัน ขอนแก่น 5 แห่งที่ประเมิน 8 ธ.ค. 68 หายไปตั้งแต่ช่วงสาย
      //  ตัวเลขบนเว็บเลยขยับไปตามชั่วโมงที่เปิดดู และไม่ตรงกับที่คำนวณด้วยวันที่ล้วน)
      oneYearAgo.setHours(0, 0, 0, 0);
      const qualifies = (rm) => {
        if (String(rm.Type || '').trim() === 'ที่พักอาศัย') return false;
        if (String(rm.EvaluationResult || '').trim() !== 'ผ่าน') return false;
        const s = String(rm.SelfAssessment || '').slice(0, 10);
        if (s.length !== 10) return false;
        const d = new Date(s + 'T00:00:00');
        return !isNaN(d) && d >= oneYearAgo;
      };

      const map = {};
      const points = [];
      let dropped = 0;
      valid.forEach(({ id, rooms }) => {
        const code = CLEANROOM_PROV[id];
        const c = { prov: code, health: 0, office: 0, childDev: 0, school: 0, convention: 0, other: 0,
                    total: rooms.length, qualified: 0,
                    qByType: { health: 0, office: 0, childDev: 0, school: 0, convention: 0, other: 0 } };
        rooms.forEach(rm => {
          const k = typeMap[rm.Type]; if (k) c[k]++; else c.other++;
          const ok = qualifies(rm);
          if (ok) { c.qualified++; c.qByType[k || 'other']++; }
          // เก็บพิกัดรายแห่งไว้ลงหมุดบนแผนที่
          // ⚠️ ข้อมูลต้นทางมีพิกัดเพี้ยนราว 2% (ลาตินจูดพิมพ์ 16 เป็น 10 ไปตกอ่าวไทย,
          //    ใส่ค่าเดียวกันทั้งสองช่อง, พิกัดเชียงใหม่) ต้องกรองด้วยกรอบเขต 7 ก่อน
          const la = parseFloat(rm.Latitude), ln = parseFloat(rm.Longitude);
          if (Number.isFinite(la) && Number.isFinite(ln) &&
              la >= 15.0 && la <= 17.6 && ln >= 101.5 && ln <= 104.5) {
            points.push({
              lat: la, lng: ln, prov: code,
              name: rm.LocationName || '(ไม่ระบุชื่อ)',
              district: rm.District || '', subdistrict: rm.Subdistrict || '',
              type: rm.Type || '(ไม่ระบุ)', key: k || 'other',
              result: rm.EvaluationResult || '',
              assessed: String(rm.SelfAssessment || '').slice(0, 10),
              qualified: ok,
            });
          } else { dropped++; }
        });
        map[code] = c;
      });
      // คงลำดับ KKN,KSN,MKM,RET — จังหวัดที่ดึงไม่ได้ใช้ค่าเดิม
      window.CLEAN_ROOMS = ['KKN', 'KSN', 'MKM', 'RET'].map(code =>
        map[code] || window.CLEAN_ROOMS.find(x => x.prov === code));
      window.CLEAN_ROOM_POINTS = points;
      window.CLEAN_ROOM_DROPPED = dropped;
      console.log('CLEAN_ROOMS updated from podfoon API · ลงหมุดได้ ' + points.length +
                  ' แห่ง · พิกัดเพี้ยนถูกกรองออก ' + dropped + ' แห่ง');
      setDataKey(k => k + 1);
    });
  }, []);

  // เรียกครั้งแรก + รีเฟรชอัตโนมัติ
  useEffectApp(() => {
    fetchGISDA();
    fetchDiseaseWeekly();
    fetchCleanRooms();
    fetchForecast();
    fetchHourly();
    // อากาศ (Air4Thai/GISDA/Dustboy) + ค่าคาดการณ์ = ค่า realtime → ดึงทุก 1 ชั่วโมง
    const tAir = setInterval(() => { fetchGISDA(); fetchForecast(); fetchHourly(); }, 60 * 60 * 1000);
    // ห้องปลอดฝุ่น (podfoon) = เปลี่ยนช้า → ดึงทุก 12 ชั่วโมง (ประหยัดเน็ต)
    // (อัตราป่วย HDC ไม่ได้ดึงจากเบราว์เซอร์แล้ว — update_disease.ps1 ทำรายสัปดาห์
    //  fetchDiseaseWeekly() เหลือไว้แค่ตั้งสถานะว่าพร้อมแสดงผล)
    const tSlow = setInterval(fetchCleanRooms, 12 * 60 * 60 * 1000);
    // กันอาการ "ค้าง": เบราว์เซอร์หยุด setInterval ตอนแท็บพื้นหลัง/เครื่อง sleep
    // → พอกลับมาดูแท็บอีกครั้ง ถ้าข้อมูลค้างเกิน 10 นาที ให้ดึงอากาศใหม่ทันที
    const refreshIfStale = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastAirFetch.current > 10 * 60 * 1000) {
        fetchGISDA();
      }
    };
    document.addEventListener('visibilitychange', refreshIfStale);
    window.addEventListener('focus', refreshIfStale);
    return () => {
      clearInterval(tAir); clearInterval(tSlow);
      document.removeEventListener('visibilitychange', refreshIfStale);
      window.removeEventListener('focus', refreshIfStale);
    };
  }, [fetchGISDA, fetchDiseaseWeekly, fetchCleanRooms, fetchForecast, fetchHourly]);

  const pageMeta = {
    overview: {
      title: 'รายงานสถานการณ์ฝุ่นละอองขนาดไม่เกิน 2.5 ไมครอน เขตสุขภาพที่ 7',
      sub: 'พื้นที่ที่รับผิดชอบ ได้แก่ จังหวัดขอนแก่น มหาสารคาม ร้อยเอ็ด และกาฬสินธุ์'
    },
    compare: {
      title: 'เปรียบเทียบแหล่งข้อมูลฝุ่น PM2.5 เขตสุขภาพที่ 7 จากแหล่งข้อมูลต่างๆ',
      sub: 'Air4Thai · GISDA · Dustboy'
    },
    districts: {
      title: 'ค่าฝุ่น PM2.5 รายอำเภอ–ตำบล เขตสุขภาพที่ 7 · โดย GISTDA',
      sub: 'เขตสุขภาพที่ 7 · 4 จังหวัด · 77 อำเภอ · จากดาวเทียม'
    },
    heat: {
      title: 'พยากรณ์อุณหภูมิสูงสุด เขตสุขภาพที่ 7',
      sub: 'พยากรณ์ 7 วันข้างหน้า · กรมอุตุนิยมวิทยา (TMD)'
    },
  }[page];

  // รอบดึงข้อมูลถัดไป = ต้นชั่วโมงถัดไป (ตัวจับเวลาในหน้านี้ดึงทุก 1 ชม.)
  const nextRefresh = (() => {
    const d = new Date(now);
    d.setHours(d.getHours() + 1, 0, 0, 0);
    return d;
  })();

  return (
    <>
      <div className="atmo"/>
      <div className="atmo-extra"/>
      <PrintOnePageSheet page={page} pageMeta={pageMeta} now={now} status={{ air: fetchStatus !== 'loading', disease: diseaseReady, room: roomReady }}/>
      <div className="app">
        {/* Mobile backdrop */}
        <div className={'side-backdrop ' + (sideOpen ? 'show' : '')} onClick={() => setSideOpen(false)}/>

        {/* Sidebar */}
        <aside className={'side ' + (sideOpen ? 'open' : '')}>
          <button className="side-close" onClick={() => setSideOpen(false)} aria-label="ปิดเมนู">
            <Icon name="close"/>
          </button>
          <div className="side-inner">
          <div className="brand">
            <div className="brand-mark"/>
            <div className="brand-text">
              <div className="t1">ข้อมูลฝุ่น PM2.5</div>
              <div className="t2">เขตสุขภาพที่ 7</div>
            </div>
          </div>

          <div className="nav-section">รายงานหลัก</div>
          <div className="nav">
            <button className={'nav-item ' + (page==='overview'?'active':'')} onClick={() => navigate('overview')}>
              <span className="ico" style={{ background: page==='overview'?'var(--p-sky)':'var(--surface-2)' }}><Icon name="map"/></span>
              <span>ภาพรวมสถานการณ์</span>
              <span className="nav-num">1</span>
            </button>
            <button className={'nav-item ' + (page==='compare'?'active':'')} onClick={() => navigate('compare')}>
              <span className="ico" style={{ background: page==='compare'?'var(--p-lav)':'var(--surface-2)' }}><Icon name="compare"/></span>
              <span>เทียบ 3 แหล่งข้อมูล</span>
              <span className="nav-num">2</span>
            </button>
            <button className={'nav-item ' + (page==='districts'?'active':'')} onClick={() => navigate('districts')}>
              <span className="ico" style={{ background: page==='districts'?'var(--p-mint)':'var(--surface-2)' }}><Icon name="grid"/></span>
              <span>รายอำเภอ–ตำบล โดย GISTDA</span>
              <span className="nav-num">3</span>
            </button>
            <button className={'nav-item ' + (page==='heat'?'active':'')} onClick={() => navigate('heat')}>
              <span className="ico" style={{ background: page==='heat'?'var(--p-peach)':'var(--surface-2)' }}><Icon name="heat"/></span>
              <span>พยากรณ์อุณหภูมิ</span>
              <span className="nav-num">4</span>
            </button>
          </div>

          <div className="nav-section">แหล่งข้อมูล</div>
          <div className="nav">
            <a href="http://air4thai.pcd.go.th/webV3/#/Home" target="_blank" rel="noopener noreferrer" className="nav-item" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="ico" style={{ background: '#fff', padding: 2, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <img src="images/Air4thai.png" alt="Air4Thai" style={{ width: '100%', height: '100%', objectFit: 'contain' }}/>
              </span>
              <span>Air4Thai</span>
              <span style={{ marginLeft: 'auto' }}><span className="live-dot"/></span>
            </a>
            <a href="https://pm25.gistda.or.th/" target="_blank" rel="noopener noreferrer" className="nav-item" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="ico" style={{ background: '#fff', padding: 2, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <img src="images/gistda.png" alt="GISTDA" style={{ width: '100%', height: '100%', objectFit: 'contain' }}/>
              </span>
              <span>GISTDA</span>
              <span style={{ marginLeft: 'auto' }}><span className="live-dot"/></span>
            </a>
            <a href="https://www.cmuccdc.org/" target="_blank" rel="noopener noreferrer" className="nav-item" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="ico" style={{ background: '#fff', padding: 2, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <img src="images/dustboy.png" alt="Dustboy" style={{ width: '100%', height: '100%', objectFit: 'contain' }}/>
              </span>
              <span>Dustboy</span>
              <span style={{ marginLeft: 'auto' }}><span className="live-dot"/></span>
            </a>
            <a href="https://www.tmd.go.th/" target="_blank" rel="noopener noreferrer" className="nav-item" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="ico" style={{ background: '#fff', padding: 2, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <img src="images/tmd.jpg" alt="กรมอุตุนิยมวิทยา" style={{ width: '100%', height: '100%', objectFit: 'contain' }}/>
              </span>
              <span>กรมอุตุนิยมวิทยา</span>
              <span style={{ marginLeft: 'auto' }}><span className="live-dot"/></span>
            </a>
          </div>

          <div className="nav-section">เครื่องมือ</div>
          <div className="nav">
              <a href="https://podfoon.anamai.moph.go.th/" target="_blank" rel="noopener noreferrer" className="nav-item" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="ico" style={{ background: 'var(--surface-2)' }}><Icon name="shield"/></span>
              <span>คำแนะนำในการป้องกันตนเอง</span>
              </a>
            <a href="https://podfoon.anamai.moph.go.th/" target="_blank" rel="noopener noreferrer" className="nav-item" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="ico" style={{ background: 'var(--surface-2)' }}><Icon name="home"/></span>
              <span>ทะเบียนห้องปลอดฝุ่น</span>
            </a>
            {/* 👇 แบบประเมินความพึงพอใจ — ใส่ลิงก์ของอาจารย์ตรง href="" ด้านล่างนี้ */}
            <a href="https://docs.google.com/forms/d/e/1FAIpQLSckWjSllcf7kYMgeLq872T1LoOUvLsE9ItbJ3tuN512uVHK5Q/viewform?usp=sharing&ouid=115073338025850280317" target="_blank" rel="noopener noreferrer" className="nav-item" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="ico" style={{ background: 'var(--surface-2)' }}><Icon name="star"/></span>
              <span>แบบประเมินความพึงพอใจ</span>
            </a>
          </div>

          <div className="side-foot">
            <div>
              <span className="live-dot" style={{
                background: fetchStatus==='success' ? 'var(--a-mint)' : fetchStatus==='error' ? '#D9534F' : '#EE8035'
              }}/>
              {fetchStatus==='loading' && 'กำลังโหลดข้อมูลฝุ่น PM2.5 เขตสุขภาพที่ 7...'}
              {fetchStatus==='success' && 'เชื่อมต่อสำเร็จ'}
              {fetchStatus==='error' && 'โหลดข้อมูลล้มเหลว (CORS?)'}
            </div>
            <div style={{ marginTop: 4 }}>
              {lastUpdate ? 'อัปเดต: ' + formatThaiDateTime(new Date(lastUpdate)) : 'รอข้อมูล realtime...'}
            </div>
            <div style={{ marginTop: 2, fontSize: 10, opacity: .7 }}>รีเฟรชอัตโนมัติทุก 1 ชั่วโมง</div>
          </div>
          </div>
        </aside>

        {/* Main */}
        <main className="main">
          {/* หัวแถบ navy — แสดงทุกหน้า (ชุดเดียวกับแดชบอร์ดฝน–น้ำ) */}
          <div className="hero">
            <div className="hero-l">
              <h1>
                <span className="ic">😷</span>
                <span>รายงานสถานการณ์ <span className="l2">ฝุ่น PM2.5 เขตสุขภาพที่ 7</span></span>
              </h1>
              <div className="hero-pill">
                <span>📍 ขอนแก่น</span><span>กาฬสินธุ์</span><span>มหาสารคาม</span><span>ร้อยเอ็ด</span>
              </div>
              <p className="hero-sub">
                งานข้อมูลและติดตามประเมินผล กลุ่มขับเคลื่อนยุทธศาสตร์และพัฒนากำลังคน ศูนย์อนามัยที่ 7 ขอนแก่น
              </p>
            </div>
            {/* บนจอกว้าง .hero-foot เป็น display:contents (กล่องลูกไปอยู่ใน grid ของ .hero ตรงๆ)
                พอจอแคบจึงกลายเป็น grid 2 ช่อง ให้วันที่กับหน่วยงานเรียงข้างกัน */}
            <div className="hero-foot">
              <div className="datebox">
                <div className="d">{thaiDateFull(now)}</div>
                <div className="t">เวลา {thaiHourRound(now)}</div>
                <div className="u">รอบถัดไป {thaiHourRound(nextRefresh)} · อัปเดตทุก 1 ชั่วโมง</div>
              </div>
              <div className="org">
                <img src="images/logo.png" alt="ศูนย์อนามัยที่ 7 ขอนแก่น"/>
                <div>
                  <b>ศูนย์อนามัยที่ 7</b>
                  <small>ขอนแก่น · กรมอนามัย<br/>กระทรวงสาธารณสุข</small>
                </div>
              </div>
            </div>
          </div>

          <div className="main-inner">
            <div className="topbar">
              <div style={{ display:'flex', alignItems:'center', gap: 12, minWidth: 0, flex: 1 }}>
                <button className="menu-toggle" onClick={() => setSideOpen(true)} aria-label="เปิดเมนู">
                  <Icon name="menu"/>
                </button>
                <div style={{ minWidth: 0 }}>
                  <h1>{pageMeta.title}</h1>
                  <div className="sub">{pageMeta.sub}</div>
                </div>
              </div>
              <div className="topbar-r">
                <button className="chip export-one-page-btn" onClick={() => window.exportOnePage(page === 'districts')} title={page === 'districts' ? 'Export หน้านี้เป็น PDF (ครบ 77 อำเภอ · 2 แผ่น)' : 'Export หน้านี้เป็น PDF แบบ one page'}>
                  <Icon name="download" size={14}/> <span className="label">One Page</span>
                </button>
                {/* บอกรอบข้อมูลให้ตรงกับกล่องวันที่บนหัวแถบ ไม่ให้สองที่บนจอเดียวกันขัดกัน */}
                <div className="chip"><Icon name="cal" size={14}/> {thaiDateShort(now)} · {thaiHourRound(now)}</div>
                <button className="btn-icon" title="รีเฟรชข้อมูล" onClick={() => { fetchGISDA(); fetchDiseaseWeekly(); fetchCleanRooms(); fetchForecast(); fetchHourly(); }}><Icon name="refresh"/></button>
              </div>
            </div>

            {page === 'overview'  && <PageOverview  key={'ov-'+dataKey} status={{ air: fetchStatus !== 'loading', disease: diseaseReady, room: roomReady }}/>}
            {page === 'compare'   && <PageCompare   key={'cp-'+dataKey} status={{ air: fetchStatus !== 'loading' }}/>}
            {page === 'districts' && <PageDistricts key={'di-'+dataKey} status={{ air: fetchStatus !== 'loading' }}/>}
            {page === 'heat'      && <PageHeat      key="heat-page"/>}
          </div>

          {/* แถบท้าย navy — บอกแหล่งข้อมูลทั้งหมด */}
          <div className="foot">
            <div className="warn">⚠️</div>
            <div className="srcs">
              <b>แหล่งข้อมูล:</b> สถานีตรวจวัดภาคพื้นดิน Air4Thai กรมควบคุมมลพิษ · ข้อมูลดาวเทียม GISTDA (ความละเอียด 1×1 กม.)
              · เซ็นเซอร์ชุมชน Dustboy (CCDC มหาวิทยาลัยเชียงใหม่) · พยากรณ์อุณหภูมิ กรมอุตุนิยมวิทยา
              · ทะเบียนห้องปลอดฝุ่น ระบบปอดฟู กรมอนามัย · อัตราป่วยรายสัปดาห์ HDC กระทรวงสาธารณสุข
              <br/>ค่าที่แสดงอาจเปลี่ยนแปลงได้ตามการปรับปรุงข้อมูลของหน่วยงานต้นทาง ควรติดตามประกาศอย่างเป็นทางการอย่างต่อเนื่อง
            </div>
            <div className="next">
              <b>🔄 รอบติดตามถัดไป</b>
              <span>{thaiDateFull(nextRefresh)} เวลา {thaiHourRound(nextRefresh)}</span>
            </div>
          </div>
        </main>
      </div>
    </>
  );
};

ReactDOM.createRoot(document.getElementById('root')).render(<App/>);
