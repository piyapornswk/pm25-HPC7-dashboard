// Page 1: Overview — map + stations + disease + behaviors + clean rooms
const { useState: useState1, useMemo: useMemo1, useEffect: useEffect1, useRef: useRef1 } = React;

// ===== แผนที่จังหวัด (Leaflet + OpenStreetMap · ไม่ต้องใช้ API key) =====
const ProvinceMapView = ({ showLayer, selStation, setSelStation, roomTypes, roomQualifiedOnly }) => {
  const mapEl   = useRef1(null);
  const mapInst = useRef1(null);
  const layerRef = useRef1(null);   // เลเยอร์ที่วาดอยู่ตอนนี้ (ขอบเขตจังหวัด หรือ ห้องปลอดฝุ่น)
  const popupRef = useRef1(null);
  const geoRef   = useRef1(null);   // เก็บ geojson ที่โหลดแล้ว ไม่ต้องโหลดซ้ำตอนสลับเลเยอร์

  // ---- สร้างแผนที่ครั้งเดียว ----
  useEffect1(() => {
    if (mapInst.current || !window.hasLeaflet() || !mapEl.current) return;
    const map = window.createLeafletMap(mapEl.current, { center: [16.30, 103.20], zoom: 8 });
    mapInst.current = map;
    popupRef.current = window.createMapPopup();

    // container บางทียังไม่ได้ขนาดตอน mount -> สั่งวัดใหม่
    const onResize = () => map.invalidateSize();
    const t = setTimeout(onResize, 80);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      map.remove();
      mapInst.current = null;
    };
  }, []);

  // ---- วาดเลเยอร์ใหม่เมื่อสลับ stations / rooms ----
  useEffect1(() => {
    const map = mapInst.current;
    if (!map || !window.hasLeaflet()) return;
    let cancelled = false;

    if (layerRef.current) { map.removeLayer(layerRef.current); layerRef.current = null; }
    map.closePopup();

    if (showLayer === 'stations') {
      const provinceStations = {};
      window.STATIONS.forEach(s => {
        if (!provinceStations[s.prov]) provinceStations[s.prov] = [];
        provinceStations[s.prov].push(s);
      });

      const styleProvince = (feature) => {
        const code = feature.properties.code;
        const avg  = window.avgPM(provinceStations[code] || [], 'pm25');  // ข้าม -1 (สถานีไม่ส่งข้อมูล)
        const band = window.bandOfPM(avg);
        return { fillColor: band.color, fillOpacity: 0.3, color: band.text, opacity: 0.95, weight: 1.6 };
      };

      const popupHtml = (feature) => {
        const code = feature.properties.code;
        const provName = feature.properties.name_th || code;
        const stations = provinceStations[code] || [];
        const avg  = window.avgPM(stations, 'pm25');
        const band = window.bandOfPM(avg);
        const rows = stations.map(s => `
          <div style="padding:6px 0;border-top:1px solid #EEF0F5">
            <div><b>ชื่อสถานี:</b> ${s.name}</div>
            <div><b>จังหวัด:</b> ${provName}</div>
            <div><b>ค่าฝุ่น:</b> ${window.hasPM(s.pm25)
              ? window.fmt1(s.pm25) + ' µg/m³'
              : '<span style="color:#6F7489">ยังไม่มีข้อมูล</span>'}</div>
          </div>
        `).join('');
        return `
          <div style="min-width:230px">
            <div style="font-weight:800;font-size:14px;margin-bottom:4px">${provName}</div>
            <div style="margin-bottom:8px"><b>ค่าเฉลี่ยจังหวัด:</b> ${window.hasPM(avg)
              ? window.fmt1(avg) + ' µg/m³ · ' + band.label
              : '<span style="color:#6F7489">ยังไม่มีข้อมูล</span>'}</div>
            ${rows || '<div style="color:#6F7489">ไม่มีข้อมูลสถานี</div>'}
          </div>`;
      };

      const draw = (geo) => {
        if (cancelled || !mapInst.current) return;
        const gj = window.L.geoJSON(geo, {
          style: styleProvince,
          onEachFeature: (feature, layer) => {
            window.bindHoverPopup(
              map, popupRef.current, layer,
              () => popupHtml(feature),
              { fillOpacity: 0.44, weight: 2.4 },
              () => gj.resetStyle(layer)
            );
          },
        }).addTo(map);
        layerRef.current = gj;
        const b = gj.getBounds();
        if (b.isValid()) map.fitBounds(b, { padding: [24, 24] });
      };

      if (geoRef.current) {
        draw(geoRef.current);
      } else {
        window.loadBoundary('province-boundaries-r7.geojson')
          .then(geo => { geoRef.current = geo; draw(geo); })
          .catch(err => console.warn('province-boundaries-r7.geojson fetch failed:', err));
      }

    } else if (showLayer === 'rooms') {
      // ลงหมุดรายแห่งจากพิกัดจริงของระบบปอดฟู (กรองพิกัดเพี้ยนออกแล้วใน app.jsx)
      const group = window.L.layerGroup().addTo(map);
      const all = window.CLEAN_ROOM_POINTS || [];
      // roomTypes = รายการประเภทที่ผู้ใช้เลือกไว้ (ไม่ส่งมา = เอาทุกประเภท)
      const pts = all
        .filter(p => !roomTypes || roomTypes.indexOf(p.key) >= 0)
        .filter(p => !roomQualifiedOnly || p.qualified);
      const colorOf = {}, emojiOf = {};
      (window.CLEAN_ROOM_TYPES || []).forEach(t => { colorOf[t.key] = t.color; emojiOf[t.key] = t.emoji; });

      pts.forEach(p => {
        const col = colorOf[p.key] || '#9AA3B2';
        const dot = window.L.circleMarker([p.lat, p.lng], {
          radius: 5, color: '#fff', weight: 1.5, opacity: 1,
          fillColor: col, fillOpacity: 0.95,
        }).addTo(group);
        const where = [p.subdistrict && ('ต.' + p.subdistrict), p.district && ('อ.' + p.district)]
          .filter(Boolean).join(' ');
        const html = `<b>${emojiOf[p.key] || '📍'} ${p.name}</b><br>${p.type}` +
          (where ? `<br>${where}` : '') +
          (p.result ? `<br>ผลประเมิน: <b>${p.result}</b>` : '') +
          (p.assessed ? `<br>ประเมินตนเองเมื่อ ${p.assessed}` : '') +
          `<br>${p.qualified ? '✅ ผ่านเกณฑ์' : '⚪ ไม่ผ่านเกณฑ์ (ไม่ผ่าน หรือประเมินเกิน 1 ปี)'}`;
        window.bindHoverPopup(map, popupRef.current, dot, () => html);
      });

      // ขอบจังหวัดจางๆ ไว้ให้ดูออกว่าหมุดอยู่จังหวัดไหน
      const drawOutline = (geo) => {
        if (cancelled || !mapInst.current) return;
        window.L.geoJSON(geo, {
          style: { fillColor: '#3B9FD6', fillOpacity: 0.05, color: '#4a5563', weight: 1.2, opacity: 0.55 },
        }).addTo(group).bringToBack();
      };
      if (geoRef.current) drawOutline(geoRef.current);
      else window.loadBoundary('province-boundaries-r7.geojson')
        .then(geo => { geoRef.current = geo; drawOutline(geo); })
        .catch(() => {});

      layerRef.current = group;
    }

    return () => { cancelled = true; };
  }, [showLayer, selStation, roomTypes && roomTypes.join(','), roomQualifiedOnly]);

  if (!window.hasLeaflet()) {
    return (
      <div style={{ width:'100%', height:'100%', borderRadius: 14, display:'grid', placeItems:'center', color:'#6F7489', background:'#F1F4F9' }}>
        กำลังโหลดแผนที่…
      </div>
    );
  }

  return <div ref={mapEl} style={{ width:'100%', height:'100%', borderRadius: 14 }}/>;
};

// ===== ค่าคาดการณ์ PM2.5 ล่วงหน้า 3 ชั่วโมง (ข้อมูลจาก GISTDA) =====
const ForecastCard = () => {
  const F = window.PM_FORECAST;
  const live = window.PM_FORECAST_LIVE === true && F && Object.keys(F).length > 0;
  const tried = typeof window.PM_FORECAST_LIVE !== 'undefined';   // พยายามดึงไปแล้วหรือยัง
  const CODES = ['KKN', 'KSN', 'MKM', 'RET'];

  // เวลาฐานของค่าคาดการณ์ -> ป้ายชั่วโมงถัดไป (+1/+2/+3)
  // สำคัญ: GISTDA ส่ง dt เป็น "2026-10-14T08:00:00.000Z" แต่ค่าจริงเป็น "เวลาไทย" อยู่แล้ว
  //        (ยืนยันจาก datetimeThai ของ API เองที่บอก "เวลา 8:00 น." ตรงกับ 08:00 ในสตริง)
  //        ถ้าเอาไปแปลงเขตเวลาด้วย new Date() จะบวกเพิ่มอีก 7 ชม. ทำให้ป้ายเวลาผิด
  //        จึงต้องอ่านชั่วโมงจากสตริงตรงๆ ห้ามแปลงเขตเวลา
  const baseHour = live ? parseInt(String(F[CODES.find(c => F[c])].dt).substring(11, 13), 10) : null;
  const hourLabel = (plus) =>
    (baseHour === null || Number.isNaN(baseHour))
      ? '+' + plus + ' ชม.'
      : String((baseHour + plus) % 24).padStart(2, '0') + ':00 น.';

  return (
    <div className="card" style={{ marginBottom: 18 }}>
      <div className="card-h">
        <div>
          <h3 className="card-t">ค่าคาดการณ์ PM2.5 ล่วงหน้า 3 ชั่วโมง</h3>
          <div className="card-st">
            ค่าที่คาดว่าจะเกิดขึ้นในชั่วโมงถัดไป · ใช้วางแผนกิจกรรมกลางแจ้งล่วงหน้า
            {live && baseHour !== null ? ` · ฐานข้อมูล ณ ${String(baseHour).padStart(2,'0')}:00 น.` : ''}
          </div>
        </div>
        <span className="chip" style={{ whiteSpace: 'nowrap', gap: 7 }}>
          <img src="images/gistda.png" alt="GISTDA" style={{ height: 16, width: 'auto', objectFit: 'contain' }}/>
          แหล่งข้อมูล: GISTDA
        </span>
      </div>
      <div className="card-b">
        {!live ? (
          <div className="map-waiting" style={{ minHeight: 110 }}>
            {tried
              ? <div>เชื่อมต่อข้อมูลคาดการณ์จาก GISTDA ไม่สำเร็จ · กดปุ่มรีเฟรช (มุมขวาบน) เพื่อลองใหม่</div>
              : <><Connecting/><div>กำลังดึงค่าคาดการณ์จาก GISTDA…</div></>}
          </div>
        ) : (
          <>
            <div className="fc-grid">
              {CODES.filter(c => F[c]).map(code => {
                const it = F[code];
                return (
                  <div className="fc-item" key={code}>
                    <div className="fc-prov">{it.name}</div>
                    <div className="fc-row">
                      <span className="fc-lab">ตอนนี้</span>
                      <span className="fc-val" style={{ background: window.bandOfPM(it.now).color, color: window.bandOfPM(it.now).text }}>
                        {window.fmtPM(it.now)}
                      </span>
                    </div>
                    {it.preds.map((v, i) => {
                      const b = window.bandOfPM(v);
                      const diff = v - it.now;
                      return (
                        <div className="fc-row" key={i}>
                          <span className="fc-lab">{hourLabel(i + 1)}</span>
                          <span className="fc-val" style={{ background: b.color, color: b.text }}>{window.fmtPM(v)}</span>
                          <span className="fc-diff" style={{ color: diff > 0.05 ? '#B4452F' : diff < -0.05 ? '#0C3A24' : '#6F7489' }}>
                            {diff > 0.05 ? '▲' : diff < -0.05 ? '▼' : '—'} {Math.abs(diff) < 0.05 ? '' : window.fmt1(Math.abs(diff))}
                          </span>
                        </div>
                      );
                    })}
                    <div className="fc-foot">
                      <span className="fc-pill" style={{ background: window.bandOfPM(it.preds[2]).color, color: window.bandOfPM(it.preds[2]).text }}>
                        {window.bandOfPM(it.preds[2]).label}
                      </span>
                      <span>เฉลี่ย 24 ชม. {window.fmtPM(it.avg24)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="fc-note">
              ที่มา: ระบบติดตาม PM2.5 — สำนักงานพัฒนาเทคโนโลยีอวกาศและภูมิสารสนเทศ (GISTDA)
              {window.PM_FORECAST_META?.updated?.dateThai ? ` · ข้อมูล ${window.PM_FORECAST_META.updated.dateThai} ${window.PM_FORECAST_META.updated.timeThai || ''}` : ''}
              {' · '}เป็นค่าประมาณจากแบบจำลอง อาจต่างจากค่าตรวจวัดจริง
            </div>
          </>
        )}
      </div>
    </div>
  );
};

const Connecting = () => (
  <span style={{ display:'inline-flex', alignItems:'center', gap:8, fontSize:16, fontWeight:600, color:'#6F7489' }}>
    <span style={{ position:'relative', display:'inline-flex', width:9, height:9 }}>
      <span style={{ position:'absolute', inset:0, borderRadius:'50%', background:'#EE8035', opacity:.6, animation:'pulse 1.4s ease-out infinite' }}/>
      <span style={{ position:'relative', width:9, height:9, borderRadius:'50%', background:'#EE8035' }}/>
    </span>
    กำลังเชื่อมต่อ…
  </span>
);

const PageOverview = ({ status = {} }) => {
  const { air = true, disease = true, room = true } = status;
  const [selStation, setSelStation] = useState1(window.STATIONS[Math.min(2, window.STATIONS.length-1)].id);
  const [hoverStn, setHoverStn] = useState1(null);
  const [showLayer, setShowLayer] = useState1('stations');
  // ประเภทห้องปลอดฝุ่นที่เลือกแสดงบนแผนที่ (เริ่มต้น = ทุกประเภท)
  const [roomTypes, setRoomTypes] = useState1((window.CLEAN_ROOM_TYPES || []).map(t => t.key));
  // ค่าเริ่มต้นแสดงเฉพาะที่ผ่านเกณฑ์ทางการ ให้ตรงกับตัวเลขในการ์ด KPI
  const [roomQualifiedOnly, setRoomQualifiedOnly] = useState1(true);
  // กลุ่มหมุดที่นับอยู่ — ใช้ชุดเดียวกันทั้งปุ่มกรอง คำอธิบาย และแผนที่ ตัวเลขจะได้ไม่ขัดกัน
  const roomPool = (window.CLEAN_ROOM_POINTS || []).filter(p => !roomQualifiedOnly || p.qualified);
  const [behaviorProv, setBehaviorProv] = useState1('ALL');

  // ข้อมูลสถานีจริงจาก Air4Thai มาถึงหรือยัง
  // (data.js มีค่าตั้งต้นไว้ให้หน้าเว็บวางโครงได้ ถ้าโชว์เลยจะกลายเป็นตัวเลขหลอกตา
  //  เคยเกิดจริง ต.ค. 2569: API ล่มชั่วคราว เว็บโชว์ 40.0 µg/m³ · 8 สถานี เหมือนข้อมูลจริง)
  const airLive = window.AIR_LIVE === true;
  // ดึงข้อมูลจบรอบแล้วแต่ยังไม่ได้ข้อมูลจริง = ล้มเหลว
  // (โค้ด fetch ใช้ .catch คืน null แล้วไปต่อ สถานะ error จึงแทบไม่เกิด ต้องดูผลจริง)
  const airFailed = !airLive && air === true;

  const regional = useMemo1(() => {
    // นับเฉพาะสถานีที่ส่งข้อมูลจริง — สถานีที่ส่ง -1 คือ "ไม่มีข้อมูล" ถ้าเอามาเฉลี่ยด้วยค่าจะต่ำกว่าความจริง
    const ok = window.STATIONS.map((s) => s.pm25).filter((v) => window.hasPM(v)).map(Number);
    const avg = window.avgPM(ok);
    return {
      avg,                                   // null = ไม่มีสถานีที่ใช้ได้เลย
      max: ok.length ? Math.max(...ok) : null,
      min: ok.length ? Math.min(...ok) : null,
      stations: window.STATIONS.length,      // จำนวนสถานีทั้งหมด (รวมที่ยังไม่มีข้อมูล)
      online: ok.length,                     // จำนวนที่ส่งข้อมูลได้จริง
    };
  }, []);

  const totalCleanRooms = window.CLEAN_ROOMS.reduce((a, b) => a + b.total, 0);
  // ตัวเลขทางการ: อาคารสาธารณะ · ประเมินตนเองผ่าน · อายุไม่เกิน 1 ปี (คิดใน app.jsx)
  // ถ้ายังไม่ได้ดึงสด (ค่าสำรองใน data.js ไม่มี qualified) จะเป็น null แล้วโชว์ "–"
  const qualifiedCleanRooms = window.CLEAN_ROOMS.every(c => Number.isFinite(c.qualified))
    ? window.CLEAN_ROOMS.reduce((a, b) => a + b.qualified, 0)
    : null;
  // รวมจำนวนแต่ละประเภทจากทุกจังหวัด
  // นับรายประเภทตามเกณฑ์ทางการถ้ามีข้อมูลสด ไม่งั้นใช้ทะเบียนทั้งหมด (ค่าสำรอง)
  const useQualified = qualifiedCleanRooms !== null;
  const typeCount = (cr, key) => useQualified ? ((cr.qByType && cr.qByType[key]) || 0) : (cr[key] || 0);
  const totalsByType = window.CLEAN_ROOM_TYPES.reduce((acc, t) => {
    acc[t.key] = window.CLEAN_ROOMS.reduce((sum, cr) => sum + typeCount(cr, t.key), 0);
    return acc;
  }, {});
  const asOfText = (() => {
    const d = new Date();
    const m = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
    return `${d.getDate()} ${m[d.getMonth()]} ${d.getFullYear() + 543}`;
  })();
  // สเกล donut: ปัดขึ้นเป็นหลักร้อยเหนือจังหวัดที่มากสุด (RET ~482 → 500)
  const cleanRoomDonutMax = Math.max(100, Math.ceil(Math.max(...window.CLEAN_ROOMS.map(c => c.total)) / 100) * 100);
  // ยอดผู้ป่วยสะสมจริง = รวม 4 กลุ่มโรค × ทุกสัปดาห์ ของทั้งเขต (จาก window.DISEASE_WEEKLY.ALL)
  const diseaseWeeksN = (window.DISEASE_WEEKS || []).length;
  const totalPatients = (() => {
    const all = (window.DISEASE_WEEKLY && window.DISEASE_WEEKLY.ALL) || {};
    return ['resp', 'cvd', 'eye', 'skin'].reduce((sum, g) =>
      sum + (all[g] || []).reduce((a, b) => a + (b || 0), 0), 0);
  })();

  // Project lat/lng to SVG coords (rough affine within bounding box of region)
  const bbox = { minLng: 102.55, maxLng: 104.20, minLat: 15.95, maxLat: 16.55 };
  const SW = 720,SH = 420;
  const proj = (lng, lat) => ({
    x: 40 + (lng - bbox.minLng) / (bbox.maxLng - bbox.minLng) * (SW - 80),
    y: 40 + (1 - (lat - bbox.minLat) / (bbox.maxLat - bbox.minLat)) * (SH - 80)
  });

  return (
    <div className="view-enter">
      {/* แจ้งชัดเจนตอนข้อมูลสถานีจริงยังมาไม่ถึง กันคนอ่านค่าตั้งต้นไปใช้ */}
      {!airLive && (
        airFailed ? (
          <div className="data-loading-note failed">
            <span style={{ fontWeight:700 }}>⚠ เชื่อมต่อข้อมูลค่าฝุ่นปัจจุบันไม่สำเร็จ</span>
            <span>ตัวเลขค่าฝุ่นและรายชื่อสถานียังแสดงไม่ได้ · กดปุ่มรีเฟรช (มุมขวาบน) เพื่อลองใหม่</span>
          </div>
        ) : (
          <div className="data-loading-note">
            <Connecting/>
            <span>กำลังดึงค่าฝุ่นปัจจุบันจากสถานีตรวจวัด · ตัวเลขจะแสดงเมื่อข้อมูลมาถึง</span>
          </div>
        )
      )}

      {/* KPIs */}
      <div className="kpi-grid">
        <div className="kpi">
          <div className="glow" style={{ background: airLive ? window.bandOfPM(regional.avg).color : '#DDE2EC' }} />
          <div className="kpi-inner">
            <div className="kpi-label">PM2.5 เฉลี่ยทั้งเขตสุขภาพที่ 7 · μg/m³</div>
            <div className="kpi-value">{!airLive ? (airFailed ? '–' : <Connecting/>) : (window.hasPM(regional.avg) ? window.fmt1(regional.avg) : '–')}</div>
            <div className="kpi-foot">
              <span>รวมทั้ง 4 จังหวัด</span>
            </div>
          </div>
        </div>
        <div className="kpi">
          <div className="glow" style={{ background: 'var(--p-lav)' }} />
          <div className="kpi-inner">
            <div className="kpi-label">สถานีตรวจวัด · Air4Thai</div>
            <div className="kpi-value">{!airLive ? (airFailed ? '–' : <Connecting/>) : <>{regional.stations}<span style={{ fontSize: 14, color: '#6F7489', fontWeight: 500, marginLeft: 6 }}>สถานี</span></>}</div>
            <div className="kpi-foot">
              {airLive && <>
                <span className="kpi-pill">{regional.online === regional.stations ? 'ออนไลน์ทั้งหมด' : `ส่งข้อมูลได้ ${regional.online}/${regional.stations}`}</span>
                <Sparkline data={[6, 7, 7, 8, 8, 8, 8]} color="#7A52CC" />
              </>}
            </div>
          </div>
        </div>
        <div className="kpi">
          <div className="glow" style={{ background: 'var(--p-mint)' }} />
          <div className="kpi-inner">
            <div className="kpi-label">ห้องปลอดฝุ่น · ผ่านเกณฑ์</div>
            <div className="kpi-value">
              {!room ? <Connecting/> : (qualifiedCleanRooms === null ? '–' : qualifiedCleanRooms.toLocaleString())}
              {room && qualifiedCleanRooms !== null && <span style={{ fontSize: 14, color: '#6F7489', fontWeight: 500 }}> ห้อง</span>}
            </div>
            <div className="kpi-foot" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
              <span>อาคารสาธารณะ · ประเมินตนเองผ่าน · อายุไม่เกิน 1 ปี</span>
              {room && <span style={{ fontSize: 11, color: '#6F7489' }}>จากทะเบียนทั้งหมด {totalCleanRooms.toLocaleString()} แห่ง</span>}
            </div>
          </div>
        </div>
        <div className="kpi">
          <div className="glow" style={{ background: 'var(--p-peach)' }} />
          <div className="kpi-inner">
            <div className="kpi-label">ผู้ป่วยจากมลพิษทางอากาศ (สะสม)</div>
            <div className="kpi-value">{disease ? totalPatients.toLocaleString() : <Connecting/>}</div>
            <div className="kpi-foot">
              <span>4 กลุ่มโรค · สะสม W1–W{diseaseWeeksN} ปี 2569 · HDC สธ.</span>
            </div>
          </div>
        </div>
      </div>

      {/* Map + Stations */}
      <div className="grid-2" style={{ marginBottom: 18 }}>
        <div className="card">
          <div className="card-h">
            <div>
              <h3 className="card-t">แผนที่สถานการณ์ฝุ่นละอองขนาดไม่เกิน 2.5 ไมครอน · เขตสุขภาพที่ 7</h3>
              <div className="card-st">ขอนแก่น · กาฬสินธุ์ · มหาสารคาม · ร้อยเอ็ด</div>
            </div>
            <div className="tabs">
              {[
              { k: 'stations', l: 'สถานี' },
              { k: 'rooms', l: 'ห้องปลอดฝุ่น' }].
              map((t) =>
              <button key={t.k} className={'tab ' + (showLayer === t.k ? 'active' : '')} onClick={() => setShowLayer(t.k)}>{t.l}</button>
              )}
            </div>
          </div>
          <div className="card-b">
            {/* เลือกประเภทห้องปลอดฝุ่นที่จะแสดงบนแผนที่ */}
            {showLayer === 'rooms' && (
              <div className="room-filter">
                {/* สลับระหว่าง "เฉพาะผ่านเกณฑ์ทางการ" กับ "ทะเบียนทั้งหมด" */}
                <button
                  className={'rf-chip ' + (roomQualifiedOnly ? 'on' : '')}
                  style={roomQualifiedOnly ? { borderColor: 'var(--navy)', background: 'rgba(13,43,78,.08)' } : null}
                  title="อาคารสาธารณะ · ประเมินตนเองผ่าน · อายุไม่เกิน 1 ปี"
                  onClick={() => setRoomQualifiedOnly(!roomQualifiedOnly)}>
                  <span className="rf-emoji">{roomQualifiedOnly ? '✅' : '⬜'}</span>
                  <span>เฉพาะผ่านเกณฑ์</span>
                </button>
                <span style={{ width: 1, height: 22, background: 'var(--border)', margin: '0 2px' }}/>
                {(window.CLEAN_ROOM_TYPES || []).map(t => {
                  const on = roomTypes.indexOf(t.key) >= 0;
                  const n = roomPool.filter(p => p.key === t.key).length;
                  return (
                    <button
                      key={t.key}
                      className={'rf-chip ' + (on ? 'on' : '')}
                      style={on ? { borderColor: t.color, background: t.color + '1f' } : null}
                      title={t.label + (on ? ' · คลิกเพื่อซ่อน' : ' · คลิกเพื่อแสดง')}
                      onClick={() => setRoomTypes(on
                        ? roomTypes.filter(k => k !== t.key)
                        : roomTypes.concat(t.key))}>
                      <span className="rf-dot" style={{ background: on ? t.color : '#C9CEDE' }}/>
                      <span className="rf-emoji">{t.emoji}</span>
                      <span>{t.short}</span>
                      <b>{n}</b>
                    </button>
                  );
                })}
                <button className="rf-all"
                  onClick={() => setRoomTypes(
                    roomTypes.length === (window.CLEAN_ROOM_TYPES || []).length
                      ? []
                      : (window.CLEAN_ROOM_TYPES || []).map(t => t.key))}>
                  {roomTypes.length === (window.CLEAN_ROOM_TYPES || []).length ? 'ไม่เลือกเลย' : 'เลือกทุกประเภท'}
                </button>
              </div>
            )}
            <div className="map-wrap">
              <ProvinceMapView showLayer={showLayer} selStation={selStation} setSelStation={setSelStation}
                roomTypes={roomTypes} roomQualifiedOnly={roomQualifiedOnly}/>

              {/* บังแผนที่ไว้จนกว่าจะได้ค่าฝุ่นจริง ไม่งั้นจะระบายสีจังหวัดด้วยค่าตั้งต้น */}
              {!airLive && showLayer === 'stations' && (
                <div style={{ position:'absolute', inset:0, zIndex:1000, display:'grid', placeItems:'center',
                  background:'rgba(247,251,255,.88)', backdropFilter:'blur(3px)', WebkitBackdropFilter:'blur(3px)' }}>
                  <div style={{ textAlign:'center', padding:'0 20px' }}>
                    {airFailed
                      ? <div style={{ fontSize:13, color:'#5A2200', fontWeight:600 }}>⚠ เชื่อมต่อข้อมูลค่าฝุ่นไม่สำเร็จ<div style={{ fontSize:12, fontWeight:400, color:'#6F7489', marginTop:6 }}>กดปุ่มรีเฟรชเพื่อลองใหม่</div></div>
                      : <><Connecting/><div style={{ fontSize:12, color:'#6F7489', marginTop:8 }}>กำลังโหลดตำแหน่งสถานี Air4Thai…</div></>}
                  </div>
                </div>
              )}

              {/* คำอธิบายสี — สลับตามชั้นที่เลือก */}
              {showLayer === 'rooms' ? (
                <div className="legend" style={{ zIndex: 500 }}>
                  <div style={{ fontWeight: 600, marginBottom: 6, fontSize: 12 }}>
                    {roomQualifiedOnly ? 'ห้องปลอดฝุ่นผ่านเกณฑ์' : 'ห้องปลอดฝุ่น · ทะเบียนทั้งหมด'}
                  </div>
                  {(window.CLEAN_ROOM_TYPES || []).filter(t => roomTypes.indexOf(t.key) >= 0).map((t, i) => (
                    <div key={i} className="legend-row">
                      <span className="legend-sw" style={{ background: t.color }} />
                      <span style={{ width: 100 }}>{t.emoji} {t.short}</span>
                      <span style={{ color: '#6F7489' }}>
                        {roomPool.filter(p => p.key === t.key).length} {roomQualifiedOnly ? 'ห้อง' : 'แห่ง'}
                      </span>
                    </div>
                  ))}
                  {roomTypes.length === 0 && (
                    <div style={{ fontSize: 11.5, color: '#6F7489' }}>ยังไม่ได้เลือกประเภทใดเลย</div>
                  )}
                  <div style={{ fontSize: 10.5, color: '#6F7489', marginTop: 7, lineHeight: 1.5, maxWidth: 215 }}>
                    แสดง {roomPool.filter(p => roomTypes.indexOf(p.key) >= 0).length} จาก {roomPool.length} {roomQualifiedOnly ? 'ห้องที่ผ่านเกณฑ์' : 'แห่ง'}
                    {window.CLEAN_ROOM_DROPPED > 0 &&
                      ` · อีก ${window.CLEAN_ROOM_DROPPED} แห่งพิกัดผิดจึงไม่ลงหมุด`}
                  </div>
                </div>
              ) : (
                <div className="legend" style={{ zIndex: 500 }}>
                  <div style={{ fontWeight: 600, marginBottom: 6, fontSize: 12 }}>PM2.5 (μg/m³)</div>
                  {window.PM_BANDS.map((b, i) => {
                    const range = window.bandRange(i);
                    return (
                      <div key={i} className="legend-row">
                        <span className="legend-sw" style={{ background: b.color }} />
                        <span style={{ width: 70 }}>{range}</span>
                        <span style={{ color: '#6F7489' }}>{b.label}</span>
                      </div>);
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Station list */}
        <div className="card">
          <div className="card-h">
            <div>
              <h3 className="card-t" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <img src="images/Air4thai.png" alt="Air4Thai" style={{ width: 28, height: 28, objectFit: 'contain' }}/>
                <span>สถานีตรวจวัด Air4Thai</span>
              </h3>
            </div>
          </div>
          <div className="card-b">
            {!airLive ? (
              <div style={{ padding:'48px 16px', textAlign:'center' }}>
                {airFailed ? (
                  <>
                    <div style={{ fontSize:13, color:'#5A2200', fontWeight:600 }}>⚠ เชื่อมต่อ Air4Thai ไม่สำเร็จ</div>
                    <div style={{ fontSize:11.5, color:'#6F7489', marginTop:8 }}>ยังไม่มีข้อมูลสถานีให้แสดง · กดปุ่มรีเฟรชเพื่อลองใหม่</div>
                  </>
                ) : (
                  <>
                    <Connecting/>
                    <div style={{ fontSize:11.5, color:'#6F7489', marginTop:10 }}>กำลังดึงข้อมูลสถานีจาก Air4Thai…</div>
                  </>
                )}
              </div>
            ) : (<>
            <div className="stn-list">
              {window.STATIONS.map((s) => {
                const ok = window.hasPM(s.pm25);                 // -1 = สถานีไม่ส่งข้อมูล
                const b = window.bandOfPM(s.pm25);
                const prov = window.PROVINCES.find((p) => p.code === s.prov);
                return (
                  <div key={s.id} className={'stn-item ' + (selStation === s.id ? 'sel' : '')} onClick={() => setSelStation(s.id)}>
                    <div className="stn-badge" style={{ background: b.color, color: b.text, fontSize: ok ? undefined : 20 }}>{ok ? window.fmt1(s.pm25) : '–'}</div>
                    <div>
                      <div className="stn-name">{s.name}</div>
                      <div className="stn-meta">
                        {ok
                          ? <>{prov.name}{s.amphoe ? ' · ' + s.amphoe : ''}{s.pm10 ? ' · PM10 ' + s.pm10 : ''}</>
                          : <><span style={{ fontWeight: 600 }}>ยังไม่มีข้อมูล</span>{' · ' + prov.name}</>}
                      </div>
                    </div>
                    <div className="stn-arrow"><Icon name="chevron" size={14} /></div>
                  </div>);

              })}
            </div>
            <div className="divider" />
            {/* === Footer with gimmick: live status + mini sparkline + avg === */}
            {(() => {
              const vals = window.STATIONS.map(s => s.pm25).filter(v => window.hasPM(v));  // ข้าม -1 (สถานีไม่ส่งข้อมูล)
              const avgRaw = window.avgPM(vals);                        // null = ไม่มีสถานีที่ใช้ได้เลย
              const avg = window.hasPM(avgRaw) ? Math.round(avgRaw * 10) / 10 : null;
              const maxV = Math.max(...vals, 1);
              const band = window.bandOfPM(avg);
              return (
                <div style={{ padding: '8px 6px 4px' }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8, fontSize:11.5, color:'#6F7489', fontWeight:500, marginBottom: 10 }}>
                    <span style={{ position:'relative', display:'inline-flex', width:8, height:8 }}>
                      <span style={{ position:'absolute', inset:0, borderRadius:'50%', background:'var(--a-mint)', opacity:.5, animation:'pulse 1.6s ease-out infinite' }}/>
                      <span style={{ position:'relative', width:8, height:8, borderRadius:'50%', background:'var(--a-mint)' }}/>
                    </span>
                    <span style={{ fontWeight:700, color:'#0C3A24', letterSpacing:.5 }}>LIVE</span>
                    <span>· Air4Thai API · รีเฟรชทุก 60 นาที</span>
                  </div>
                  <div style={{
                    display:'flex', alignItems:'center', gap:12,
                    padding:'10px 14px', borderRadius:14,
                    background:'linear-gradient(135deg, #F7FBFF 0%, #F0F7FA 100%)',
                    border:'1px solid var(--border)'
                  }}>
                    <div style={{ display:'flex', flexDirection:'column', minWidth:84 }}>
                      <span style={{ fontSize:10.5, color:'#6F7489', fontWeight:500 }}>ค่าเฉลี่ยทุกสถานี</span>
                      <div style={{ display:'flex', alignItems:'baseline', gap:4 }}>
                        <span style={{ fontSize:22, fontWeight:800, color:band.text, lineHeight:1 }}>{window.hasPM(avg) ? window.fmt1(avg) : '–'}</span>
                        {window.hasPM(avg) && <span style={{ fontSize:10.5, color:'#6F7489' }}>μg/m³</span>}
                      </div>
                      <span style={{
                        marginTop:4, fontSize:10, fontWeight:700, color:band.text,
                        background:band.color, padding:'2px 8px', borderRadius:999,
                        alignSelf:'flex-start'
                      }}>{band.label}</span>
                    </div>
                    {/* Sparkline */}
                    <div style={{ flex:1, display:'flex', alignItems:'flex-end', gap:4, height:48 }}>
                      {vals.map((v, i) => {
                        const b = window.bandOf(v);
                        const h = Math.max(8, (v / maxV) * 44);
                        return (
                          <div key={i} title={window.STATIONS[i].name + ': ' + window.fmt1(v) + ' μg/m³'}
                            style={{
                              flex:1, height:h, background:b.color,
                              borderRadius:'6px 6px 3px 3px',
                              position:'relative', cursor:'pointer',
                              transition:'all .25s', opacity:.9
                            }}
                            onMouseEnter={e => { e.currentTarget.style.opacity=1; e.currentTarget.style.transform='translateY(-2px)'; }}
                            onMouseLeave={e => { e.currentTarget.style.opacity=.9; e.currentTarget.style.transform='none'; }}>
                            <span style={{
                              position:'absolute', top:-14, left:'50%', transform:'translateX(-50%)',
                              fontSize:9.5, fontWeight:700, color:b.text
                            }}>{window.fmt1(v)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })()}
            </>)}
          </div>
        </div>
      </div>

      {/* === ค่าคาดการณ์ PM2.5 ล่วงหน้า 3 ชั่วโมง (GISTDA) === */}
      <ForecastCard/>

      {/* === คำแนะนำสำหรับประชาชนทั่วไป — กล่องครีม + ป้ายแดงลอย (สไตล์บอร์ดฝน–น้ำ) === */}
      <div className="advice-box" style={{ marginBottom: 18 }}>
        <div className="tag">📢 คำแนะนำสำหรับประชาชน</div>
        <div className="card-st" style={{ marginBottom: 10 }}>ปฏิบัติตามระดับคุณภาพอากาศ PM2.5 ที่ตรวจวัดได้ในพื้นที่</div>
        <div className="adv-grid">
          {[
            { label: 'ดีมาก',           emoji: '😊', color: '#3B9FD6', text: '#06293E', advice: 'ทำกิจกรรมได้ตามปกติ' },
            { label: 'ดี',              emoji: '🙂', color: '#3FAE6B', text: '#0C3A24', advice: 'ทำกิจกรรมได้ตามปกติ' },
            { label: 'ปานกลาง',         emoji: '😷', color: '#F5C84A', text: '#6B4A00', advice: 'ลดหรือจำกัดการทำกิจกรรมกลางแจ้ง เฝ้าระวังอาการผิดปกติ' },
            { label: 'เริ่มมีผลกระทบ', emoji: '⚠️', color: '#EE8035', text: '#5A2200', advice: 'ลดหรือจำกัดการทำกิจกรรมกลางแจ้ง เฝ้าระวังอาการผิดปกติ สวมใส่หน้ากากป้องกันฝุ่น' },
            { label: 'มีผลกระทบ',       emoji: '🚨', color: '#D9534F', text: '#3D0806', advice: 'งดการทำกิจกรรมกลางแจ้ง สวมใส่หน้ากากป้องกันฝุ่น มีอาการผิดปกติ รีบพบแพทย์' },
          ].map((item, idx) => (
            <div className="adv" key={idx}>
              <div className="ic" style={{ borderColor: item.color }}>{item.emoji}</div>
              <div className="lb" style={{ color: item.text }}>{item.label}</div>
              <div className="tx">{item.advice}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Disease chart (รายจังหวัด + PM2.5 combo) */}
      <DiseaseCard/>

      {/* === ร้อยละพฤติกรรมการป้องกันตนเองจากฝุ่น PM2.5 === */}
      <BehaviorCard behaviorProv={behaviorProv} setBehaviorProv={setBehaviorProv}/>

      {/* Clean rooms */}
      <div className="card">
        <div className="card-h">
          <div>
            <h3 className="card-t">สถานการณ์ห้องปลอดฝุ่น · เขตสุขภาพที่ 7</h3>
            {useQualified ? (
              <div className="card-st">
                อาคารสาธารณะ · ประเมินตนเองผ่าน อายุไม่เกิน 1 ปี
                <br/>ทะเบียน ณ {asOfText} · ผ่านเกณฑ์ <b>{qualifiedCleanRooms.toLocaleString()}</b> ห้อง
                จากทะเบียนทั้งหมด {totalCleanRooms.toLocaleString()} แห่ง · ข้อมูลจากระบบปอดฟู กรมอนามัย
              </div>
            ) : (
              <div className="card-st">ทะเบียนทั้งหมด {totalCleanRooms.toLocaleString()} แห่ง (ค่าสำรอง · กำลังดึงข้อมูลสดเพื่อคัดตามเกณฑ์)</div>
            )}
          </div>
          <div className="flex gap-2 center" style={{ flexWrap:'wrap' }}>
            {window.CLEAN_ROOM_TYPES.map(t => (
              <span key={t.key} className="chip" title={t.label}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: t.color, display:'inline-block' }} />
                {t.short} <strong style={{ marginLeft: 4 }}>{totalsByType[t.key]}</strong>
              </span>
            ))}
          </div>
        </div>
        <div className="card-b">
          <div className="clean-rooms-grid">
            {window.CLEAN_ROOMS.map((cr) => {
              const prov = window.PROVINCES.find((p) => p.code === cr.prov);
              return (
                <div key={cr.prov} className="clean-room-card"
                onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-2px)'}
                onMouseLeave={(e) => e.currentTarget.style.transform = 'none'}>
                  {/* วงแหวน = สัดส่วนที่ผ่านเกณฑ์จากทะเบียนทั้งหมดของจังหวัด */}
                  <Donut
                    value={useQualified ? cr.qualified : cr.total}
                    max={useQualified ? Math.max(cr.total, 1) : cleanRoomDonutMax}
                    size={88}
                    color={prov.code === 'KKN' ? '#3B9FD6' : prov.code === 'KSN' ? '#EE8035' : prov.code === 'MKM' ? '#3FAE6B' : '#7A52CC'}
                    label={useQualified ? cr.qualified : cr.total}
                    sub={useQualified ? 'ห้อง' : 'แห่ง'} />
                  <div className="clean-room-info">
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{prov.name}</div>
                    {useQualified && (
                      <div style={{ fontSize: 11, color: '#6F7489', marginTop: 2 }}>
                        ผ่านเกณฑ์ {cr.total ? Math.round(cr.qualified / cr.total * 100) : 0}% ของทะเบียน {cr.total} แห่ง
                      </div>
                    )}
                    <div style={{ fontSize: 11.5, color: '#6F7489', marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      {window.CLEAN_ROOM_TYPES.map(t => (
                        <span key={t.key}>{t.short} <strong style={{ color: '#1B1E2C' }}>{typeCount(cr, t.key)}</strong></span>
                      ))}
                    </div>
                  </div>
                </div>);

            })}
          </div>
        </div>
      </div>

    </div>);

};

// ============ DiseaseCard: dropdown รายจังหวัด + combo (แท่งโรค + PM2.5) ============
const DiseaseCard = () => {
  const provOpts = [
    { code:'ALL', name:'ทั้งเขตสุขภาพที่ 7' },
    { code:'KKN', name:'ขอนแก่น' },
    { code:'KSN', name:'กาฬสินธุ์' },
    { code:'MKM', name:'มหาสารคาม' },
    { code:'RET', name:'ร้อยเอ็ด' },
  ];
  const [prov, setProv] = useState1('ALL');

  // ป้ายสัปดาห์ + จำนวนสัปดาห์ที่มีข้อมูล
  const labels = window.DISEASE_WEEKS || [];
  const n = labels.length;
  // ดึงข้อมูลรายสัปดาห์ของจังหวัดที่เลือก แล้วประกอบกับชื่อ/สี 4 กลุ่มโรค (จาก window.DISEASES)
  const wk = (window.DISEASE_WEEKLY && window.DISEASE_WEEKLY[prov]) || {};
  const diseases = window.DISEASES.map(d => ({
    key: d.key, name: d.name, color: d.color,
    values: (wk[d.key] || []).slice(0, n)
  }));
  // ค่าฝุ่น PM2.5 รายสัปดาห์ (สมมุติ) — ตัด/เติมให้ยาวเท่าจำนวนสัปดาห์
  const pmRaw = (window.PM_WEEKLY && window.PM_WEEKLY[prov]) || [];
  const pmValues = Array.from({ length: n }, (_, i) => (pmRaw[i] != null ? pmRaw[i] : 0));
  // ความกว้างกราฟ ~64px ต่อสัปดาห์ (เลื่อนแนวนอนได้)
  const chartW = Math.max(1100, n * 64);
  const provLabel = provOpts.find(o => o.code === prov).name;

  const selectStyle = {
    appearance:'none', WebkitAppearance:'none', MozAppearance:'none',
    padding:'8px 36px 8px 16px', background:'var(--surface)',
    border:'1px solid var(--border)', borderRadius: 999,
    fontSize: 13, color:'var(--ink)', cursor:'pointer',
    fontFamily:'inherit', fontWeight: 600, boxShadow:'var(--shadow-sm)',
    backgroundImage:'url("data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'12\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%238A8FA5\' stroke-width=\'2.5\' stroke-linecap=\'round\' stroke-linejoin=\'round\'><polyline points=\'6 9 12 15 18 9\'/></svg>")',
    backgroundRepeat:'no-repeat', backgroundPosition:'right 12px center'
  };

  return (
    <div className="card" style={{ marginBottom: 18 }}>
      <div className="card-h">
        <div>
          <h3 className="card-t">อัตราป่วยด้วยโรคจากมลพิษทางอากาศ · {provLabel}</h3>
          <div className="card-st">รายสัปดาห์ระบาดวิทยา ปี 2569 · ผู้ป่วยจาก HDC สธ. · เทียบ PM2.5 จริงจาก GISTDA (แกนขวา)</div>
        </div>
        <select value={prov} onChange={e => setProv(e.target.value)} style={selectStyle}>
          {provOpts.map(o => <option key={o.code} value={o.code}>{o.name}</option>)}
        </select>
      </div>
      <div className="card-b">
        {/* Legend */}
        <div className="flex gap-3 center" style={{ flexWrap:'wrap', marginBottom: 12, fontSize: 11.5, color:'#50556B' }}>
          {diseases.map(d => (
            <span key={d.key || d.name} className="flex center gap-2">
              <span style={{ width: 12, height: 12, borderRadius: 3, background: d.color }} />{d.name}
            </span>
          ))}
          <span className="flex center gap-2">
            <span style={{ width: 13, height: 13, borderRadius: '50%', background:'#fff', border:'2.5px solid #EE8035', flexShrink: 0 }} />
            PM2.5 (μg/m³ · แกนขวา)
          </span>
          <span className="flex center gap-2">
            <span style={{ width: 18, borderTop:'2px dashed #1B1E2C', flexShrink: 0 }} />
            มาตรฐาน 37.5 μg/m³
          </span>
        </div>
        <div className="chart-scroll">
          <DiseasePmCombo
            key={prov}
            labels={labels}
            diseases={diseases}
            pmValues={pmValues}
            pmStd={37.5}
            w={chartW} h={380}
          />
        </div>
      </div>
    </div>
  );
};

// ============ BehaviorCard: dropdown + Pie + Grouped Bar ============
// คำนวณภาพรวมเขต (ALL) ใหม่จาก 4 จังหวัด — ใช้หลังแก้ไขข้อมูล
const recomputeBehaviorAll = (bp) => {
  const codes = ['KKN', 'KSN', 'MKM', 'RET'];
  const present = codes.filter(c => bp[c] && bp[c].levels && bp[c].details);
  if (!present.length) return bp;
  const tpl = bp[present[0]];
  const lvCount = (o, i) => (o.levels[i].count != null ? +o.levels[i].count : Math.round((o.n || 0) * (+o.levels[i].pct || 0) / 100));
  const levels = tpl.levels.map((lv, i) => {
    const count = present.reduce((s, c) => s + lvCount(bp[c], i), 0);
    return { level: lv.level, color: lv.color, label: lv.label, count, pct: 0 };
  });
  const n = levels.reduce((s, l) => s + l.count, 0);
  levels.forEach(l => { l.pct = n ? Math.round(l.count / n * 10000) / 100 : 0; });
  const details = tpl.details.map((d, i) => ({
    short: d.short, name: d.name,
    never: present.reduce((s, c) => s + (+bp[c].details[i].never || 0), 0),
    sometimes: present.reduce((s, c) => s + (+bp[c].details[i].sometimes || 0), 0),
    regular: present.reduce((s, c) => s + (+bp[c].details[i].regular || 0), 0),
  }));
  bp.ALL = { levels, details, n };
  return bp;
};

const BehaviorCard = ({ behaviorProv, setBehaviorProv }) => {
  const provOpts = [
    { code:'ALL', name:'ทั้งเขตสุขภาพที่ 7' },
    { code:'KKN', name:'ขอนแก่น' },
    { code:'KSN', name:'กาฬสินธุ์' },
    { code:'MKM', name:'มหาสารคาม' },
    { code:'RET', name:'ร้อยเอ็ด' },
  ];

  // ===== ระบบ login + แก้ไขข้อมูล (บันทึกผ่าน Google Apps Script · เช็ครหัสฝั่ง Google) =====
  const [rev, setRev] = useState1(0);
  const [authOpen, setAuthOpen] = useState1(false);
  const [editMode, setEditMode] = useState1(false);
  const [uname, setUname] = useState1('');
  const [pwd, setPwd] = useState1('');
  const [busy, setBusy] = useState1(false);
  const [msg, setMsg] = useState1(null);
  const [form, setForm] = useState1(null);
  const hasEdit = !!window.BEHAVIOR_GAS_URL;

  // โหลดข้อมูลที่ถูกแก้ไว้จาก GAS (ครั้งเดียวตอนเปิด)
  useEffect1(() => {
    if (!window.BEHAVIOR_GAS_URL) return;
    fetch(window.BEHAVIOR_GAS_URL, { cache: 'no-store' })
      .then(r => r.json())
      .then(d => {
        if (d && d.ALL && d.KKN) {
          window.BEHAVIOR_BY_PROV = d;
          window.BEHAVIOR_LEVELS = d.ALL.levels;
          window.BEHAVIOR_DETAILS = d.ALL.details;
          setRev(v => v + 1);
        }
      })
      .catch(() => {});
  }, []);

  const bData = window.BEHAVIOR_BY_PROV[behaviorProv] || window.BEHAVIOR_BY_PROV.ALL;
  const provLabel = provOpts.find(o => o.code === behaviorProv).name;

  // เตรียมฟอร์มเมื่อเข้าโหมดแก้ไข / เปลี่ยนจังหวัด
  useEffect1(() => {
    if (!editMode || behaviorProv === 'ALL') { setForm(null); return; }
    const d = window.BEHAVIOR_BY_PROV[behaviorProv];
    if (!d) { setForm(null); return; }
    setForm({
      levels: d.levels.map(lv => String(lv.count != null ? lv.count : Math.round((d.n || 0) * (+lv.pct || 0) / 100))),
      details: d.details.map(de => [String(+de.never || 0), String(+de.sometimes || 0), String(+de.regular || 0)]),
    });
  }, [editMode, behaviorProv, rev]);

  const doLogin = () => {
    setBusy(true); setMsg(null);
    fetch(window.BEHAVIOR_GAS_URL, { method: 'POST', body: JSON.stringify({ action: 'login', username: uname, password: pwd }) })
      .then(r => r.json())
      .then(res => {
        if (res.ok) { setEditMode(true); setAuthOpen(false); setMsg(null); }
        else { setMsg('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'); }
      })
      .catch(() => setMsg('เชื่อมต่อไม่ได้'))
      .finally(() => setBusy(false));
  };

  const logout = () => { setEditMode(false); setPwd(''); setUname(''); setForm(null); setMsg(null); };
  const setLv = (i, v) => setForm(f => { const a = f.levels.slice(); a[i] = v.replace(/[^0-9]/g, ''); return { ...f, levels: a }; });
  const setDt = (i, j, v) => setForm(f => { const d = f.details.map(x => x.slice()); d[i][j] = v.replace(/[^0-9]/g, ''); return { ...f, details: d }; });

  const doSave = () => {
    if (!form || behaviorProv === 'ALL') return;
    setBusy(true); setMsg(null);
    const bp = JSON.parse(JSON.stringify(window.BEHAVIOR_BY_PROV));
    const d = bp[behaviorProv];
    const n = form.levels.reduce((s, c) => s + (+c || 0), 0);
    d.n = n;
    d.levels = d.levels.map((lv, i) => ({ ...lv, count: +form.levels[i] || 0, pct: n ? Math.round((+form.levels[i] || 0) / n * 10000) / 100 : 0 }));
    d.details = d.details.map((de, i) => ({ ...de, never: +form.details[i][0] || 0, sometimes: +form.details[i][1] || 0, regular: +form.details[i][2] || 0 }));
    recomputeBehaviorAll(bp);
    fetch(window.BEHAVIOR_GAS_URL, { method: 'POST', body: JSON.stringify({ action: 'save', password: pwd, data: bp }) })
      .then(r => r.json())
      .then(res => {
        if (res.ok) {
          window.BEHAVIOR_BY_PROV = bp;
          window.BEHAVIOR_LEVELS = bp.ALL.levels;
          window.BEHAVIOR_DETAILS = bp.ALL.details;
          setRev(v => v + 1);
          setMsg('✅ บันทึกขึ้นเว็บแล้ว (ทุกคนเห็น)');
        } else { setMsg('❌ ' + (res.error || 'บันทึกไม่สำเร็จ')); }
      })
      .catch(() => setMsg('❌ เชื่อมต่อไม่ได้'))
      .finally(() => setBusy(false));
  };

  const numInput = { width: '100%', padding: '5px 6px', border: '1px solid var(--border)', borderRadius: 7, fontSize: 12, fontFamily: 'inherit', textAlign: 'center', boxSizing: 'border-box' };

  const selectStyle = {
    appearance:'none', WebkitAppearance:'none', MozAppearance:'none',
    padding:'8px 36px 8px 16px',
    background:'var(--surface)',
    border:'1px solid var(--border)', borderRadius: 999,
    fontSize: 13, color:'var(--ink)', cursor:'pointer',
    fontFamily:'inherit', fontWeight: 500,
    backgroundImage:'url("data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'12\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%238A8FA5\' stroke-width=\'2.5\' stroke-linecap=\'round\' stroke-linejoin=\'round\'><polyline points=\'6 9 12 15 18 9\'/></svg>")',
    backgroundRepeat:'no-repeat',
    backgroundPosition:'right 12px center',
    boxShadow:'var(--shadow-sm)'
  };

  return (
    <>
      {/* ===== Card 1: Pie Chart + Insight Panel ===== */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-h">
          <div>
            <h3 className="card-t">🔥 ร้อยละพฤติกรรมการป้องกันตนเองจากฝุ่น PM2.5 · {provLabel}</h3>
            <div className="card-st">ข้อมูล ณ ปีงบประมาณ 2569 · n = {bData.n.toLocaleString()} ราย</div>
          </div>
          <div className="flex gap-2 center">
            <select value={behaviorProv} onChange={(e) => setBehaviorProv(e.target.value)} style={selectStyle}>
              {provOpts.map(o => (
                <option key={o.code} value={o.code}>{o.name}</option>
              ))}
            </select>
            <span className="chip"><Icon name="cal" size={14}/> ปีงบประมาณ 2569</span>
            {hasEdit && !editMode && (
              <button onClick={() => { setAuthOpen(o => !o); setMsg(null); }} title="เข้าสู่ระบบเพื่อแก้ไข"
                style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 12px', borderRadius:999, border:'1px solid var(--border)', background:'var(--surface)', fontSize:12.5, fontWeight:600, color:'#50556B', cursor:'pointer', fontFamily:'inherit', boxShadow:'var(--shadow-sm)' }}>
                🔒 แก้ไขข้อมูล
              </button>
            )}
            {editMode && (
              <>
                <span style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'6px 11px', borderRadius:999, background:'#EFFAEC', color:'#0C3A24', fontSize:12, fontWeight:700 }}>✏️ กำลังแก้ไข</span>
                <button onClick={logout} style={{ padding:'6px 11px', borderRadius:999, border:'1px solid var(--border)', background:'var(--surface)', fontSize:12, color:'#5A2200', cursor:'pointer', fontFamily:'inherit' }}>ออกจากระบบ</button>
              </>
            )}
          </div>
        </div>
        <div className="card-b">
          {/* แผง login */}
          {authOpen && !editMode && (
            <div style={{ marginBottom:16, padding:'14px 16px', borderRadius:14, background:'var(--surface-2)', border:'1px solid var(--border)' }}>
              <div style={{ fontWeight:700, fontSize:13.5, marginBottom:10 }}>🔒 เข้าสู่ระบบเพื่อแก้ไขข้อมูล</div>
              <div className="flex gap-2 center" style={{ flexWrap:'wrap' }}>
                <input value={uname} onChange={e => setUname(e.target.value)} placeholder="ชื่อผู้ใช้" style={{ ...numInput, width:180, textAlign:'left' }} />
                <input value={pwd} onChange={e => setPwd(e.target.value)} type="password" placeholder="รหัสผ่าน" style={{ ...numInput, width:140, textAlign:'left' }}
                  onKeyDown={e => { if (e.key === 'Enter') doLogin(); }} />
                <button onClick={doLogin} disabled={busy} style={{ padding:'7px 16px', borderRadius:8, border:'none', background:'#3FAE6B', color:'#fff', fontWeight:700, fontSize:12.5, cursor:'pointer', fontFamily:'inherit', opacity: busy?0.6:1 }}>{busy ? 'กำลังตรวจ…' : 'เข้าสู่ระบบ'}</button>
                <button onClick={() => { setAuthOpen(false); setMsg(null); }} style={{ padding:'7px 12px', borderRadius:8, border:'1px solid var(--border)', background:'var(--surface)', fontSize:12.5, cursor:'pointer', fontFamily:'inherit' }}>ยกเลิก</button>
              </div>
              {msg && <div style={{ marginTop:8, fontSize:12, color:'#C0392B' }}>{msg}</div>}
            </div>
          )}

          {/* แผงแก้ไขข้อมูล */}
          {editMode && (
            <div style={{ marginBottom:16, padding:'14px 16px', borderRadius:14, background:'#FFFDF5', border:'1px solid #F0D9A0' }}>
              {behaviorProv === 'ALL' ? (
                <div style={{ fontSize:13, color:'#8A5A12' }}>เลือกจังหวัด (ขอนแก่น/กาฬสินธุ์/มหาสารคาม/ร้อยเอ็ด) จาก dropdown เพื่อแก้ไข · "ทั้งเขต" คำนวณอัตโนมัติจาก 4 จังหวัด</div>
              ) : form && (
                <>
                  <div style={{ fontWeight:700, fontSize:13.5, marginBottom:10 }}>✏️ แก้ไขข้อมูล · {provLabel} <span style={{ color:'#6F7489', fontWeight:500, fontSize:12 }}>(กรอกเป็น "จำนวนคน")</span></div>
                  <div style={{ fontSize:12, fontWeight:600, color:'#50556B', marginBottom:6 }}>ระดับพฤติกรรม</div>
                  <div style={{ display:'grid', gridTemplateColumns:'repeat(3, 1fr)', gap:10, marginBottom:14 }}>
                    {bData.levels.map((lv, i) => (
                      <div key={lv.level}>
                        <div style={{ fontSize:11.5, marginBottom:3, display:'flex', alignItems:'center', gap:5 }}><span style={{ width:9, height:9, borderRadius:2, background:lv.color }} />{lv.label}</div>
                        <input value={form.levels[i] || ''} onChange={e => setLv(i, e.target.value)} style={numInput} inputMode="numeric" />
                      </div>
                    ))}
                  </div>
                  <div style={{ fontSize:12, fontWeight:600, color:'#50556B', marginBottom:6 }}>รายพฤติกรรม (ไม่เคย / บางครั้ง / ประจำ)</div>
                  <div style={{ display:'flex', flexDirection:'column', gap:7 }}>
                    {bData.details.map((de, i) => (
                      <div key={de.short} style={{ display:'grid', gridTemplateColumns:'130px repeat(3, 1fr)', gap:8, alignItems:'center' }}>
                        <div style={{ fontSize:12 }} title={de.name}>{de.short}</div>
                        {[0,1,2].map(j => (
                          <input key={j} value={form.details[i][j] || ''} onChange={e => setDt(i, j, e.target.value)} style={numInput} inputMode="numeric" />
                        ))}
                      </div>
                    ))}
                  </div>
                  <div className="flex center gap-2" style={{ marginTop:14, flexWrap:'wrap' }}>
                    <button onClick={doSave} disabled={busy} style={{ padding:'8px 18px', borderRadius:8, border:'none', background:'#3FAE6B', color:'#fff', fontWeight:700, fontSize:13, cursor:'pointer', fontFamily:'inherit', opacity: busy?0.6:1 }}>{busy ? 'กำลังบันทึก…' : '💾 บันทึกขึ้นเว็บ'}</button>
                    {msg && <span style={{ fontSize:12.5, fontWeight:600, color: msg.indexOf('✅')>=0 ? '#0C3A24' : '#C0392B' }}>{msg}</span>}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="pie-card-grid">
            {/* ซ้าย: Pie */}
            <div style={{ textAlign:'center', padding:'8px 0' }}>
              <PieChart key={behaviorProv} data={bData.levels.map(b => ({
                label: b.label, value: b.pct, color: b.color
              }))} size={260}/>
            </div>

            {/* ขวา: Stat panel */}
            <div style={{ display:'flex', flexDirection:'column', justifyContent:'center', gap: 14 }}>
              {(() => {
                const sorted = [...bData.levels].sort((a,b) => b.pct - a.pct);
                const top = sorted[0];
                return (
                  <div style={{
                    background: `linear-gradient(135deg, ${top.color}15, ${top.color}05)`,
                    border: `1px solid ${top.color}40`,
                    borderRadius: 14, padding: '14px 16px'
                  }}>
                    <div style={{ fontSize: 11, color:'#6F7489', fontWeight: 600, textTransform:'uppercase', letterSpacing: .5 }}>
                      ✨ พฤติกรรมส่วนใหญ่
                    </div>
                    <div style={{ display:'flex', alignItems:'baseline', gap: 8, marginTop: 6 }}>
                      <span style={{ fontSize: 32, fontWeight: 800, color: top.color, lineHeight: 1 }}>{top.pct}%</span>
                      <span style={{ fontSize: 14, fontWeight: 600, color:'#1B1E2C' }}>{top.label}</span>
                    </div>
                    <div style={{ fontSize: 12, color:'#50556B', marginTop: 6 }}>
                      จากกลุ่มตัวอย่าง <strong>{bData.n.toLocaleString()}</strong> ราย
                    </div>
                  </div>
                );
              })()}

              {/* Detail legend with bars */}
              <div style={{ display:'flex', flexDirection:'column', gap: 12 }}>
                {bData.levels.map(b => {
                  const count = Math.round(bData.n * b.pct / 100);
                  return (
                    <div key={b.level}>
                      <div className="flex center gap-2" style={{ marginBottom: 4 }}>
                        <span style={{ width: 12, height: 12, borderRadius: 4, background: b.color, flexShrink: 0 }}/>
                        <span style={{ fontSize: 13, color:'#1B1E2C', fontWeight: 500 }}>{b.label}</span>
                        <span style={{ marginLeft:'auto', fontSize: 12, color:'#6F7489' }}>{count.toLocaleString()} ราย</span>
                        <span style={{ fontSize: 14, fontWeight: 700, color: b.color, minWidth: 50, textAlign:'right' }}>{b.pct}%</span>
                      </div>
                      <div style={{ height: 6, background:'var(--surface-2)', borderRadius: 999, overflow:'hidden' }}>
                        <div style={{
                          width: b.pct + '%', height:'100%',
                          background: `linear-gradient(90deg, ${b.color}aa, ${b.color})`,
                          borderRadius: 999,
                          transition: 'width 1s cubic-bezier(.2,.7,.1,1)'
                        }}/>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ===== Card 2: Grouped Bar — รายพฤติกรรม 5 ประเภท ===== */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-h">
          <div>
            <h3 className="card-t">📊 พฤติกรรมการป้องกันตนเองจากการรับสัมผัส PM2.5 · {provLabel}</h3>
            <div className="card-st">5 พฤติกรรม · จำแนกตามความถี่ในการปฏิบัติ</div>
          </div>
          <div className="flex gap-3 center" style={{ flexWrap:'wrap', fontSize: 12 }}>
            <span className="flex center gap-2"><span style={{ width: 12, height: 12, borderRadius: 3, background:'#D9534F' }}/>ไม่เคยปฏิบัติ</span>
            <span className="flex center gap-2"><span style={{ width: 12, height: 12, borderRadius: 3, background:'#F5C84A' }}/>ปฏิบัติบางครั้ง</span>
            <span className="flex center gap-2"><span style={{ width: 12, height: 12, borderRadius: 3, background:'#3FAE6B' }}/>ปฏิบัติประจำ</span>
          </div>
        </div>
        <div className="card-b">
          <div className="chart-scroll">
            <BarGroup
              key={behaviorProv}
              labels={bData.details.map(b => b.short)}
              groups={[
                { name:'ไม่เคยปฏิบัติ',  color:'#D9534F', values: bData.details.map(b => b.never) },
                { name:'ปฏิบัติบางครั้ง', color:'#F5C84A', values: bData.details.map(b => b.sometimes) },
                { name:'ปฏิบัติประจำ',   color:'#3FAE6B', values: bData.details.map(b => b.regular) },
              ]}
              w={1100} h={340}
              showValues={true}
              valueDecimals={0}
            />
          </div>
          <div style={{ fontSize: 11, color:'#6F7489', marginTop: 8, lineHeight: 1.6 }}>
            ไม่เผาขยะ = ไม่เผาขยะ กระดาษ จุดธูป · ลดออกนอกบ้าน = ลดระยะเวลาออกนอกบ้าน · ปิดหน้าต่าง = ปิดประตูหน้าต่าง · เช็คอากาศ = ตรวจเช็คคุณภาพอากาศก่อนออกนอกบ้าน · งดออกแจ้ง = งดการออกกำลังกายกลางแจ้ง
          </div>
        </div>
      </div>
    </>
  );
};

window.PageOverview = PageOverview;
