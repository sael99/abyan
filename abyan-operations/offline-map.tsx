import { useScopeLabels } from './scope-labels';
import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useSatelliteLabels } from './satellite-labels';
import { Form, Pending, useResource, value } from './ui';
import type { Client } from './client';
import { type Account, type MapMark, type MapPoint as Point, type Room } from './model';

type MapManifest = {
  bounds: [[number, number], [number, number]];
  minZoom: number;
  maxZoom: number;
  maxNativeZoom?: number;
  dataDate: string;
  satellite?: {
    date: string;
    bounds: [[number, number], [number, number]];
    mosaic?: { west: number; south: number; step: number; columns: number; rows: number };
  };
};

type Tool = 'browse' | 'point' | 'area';

export function OperationsMap({ accountId, api }: { accountId: string; api: Client }) {
  const rooms = useScopeLabels();
  const storageKey = 'abyan-map-marks:' + accountId;
  const marks = useResource(() => api<MapMark[]>('/map-marks'), [api]);
  const targets = useResource(() => api<{ rooms: Room[]; accounts: Account[] }>('/map-marks/targets'), [api]);
  const [legacy, setLegacy] = useState<{ id: string; points: Point[]; color: string }[]>(() => {
    try { return JSON.parse(localStorage.getItem(storageKey) ?? '[]'); }
    catch { return []; }
  });
  const [editing, setEditing] = useState<MapMark>();
  const [pending, setPending] = useState<Point[]>();
  const [satellite, setSatellite] = useState(false);
  const [enhanced, setEnhanced] = useState(true);
  const [showNames, setShowNames] = useState(true);
  const [detailedSatellite, setDetailedSatellite] = useState(false);
  const [tool, setTool] = useState<Tool>('browse');
  const [color, setColor] = useState('#d97706');
  const [draft, setDraft] = useState<Point[]>([]);
  const [selected, setSelected] = useState<Point>();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const link = selected ? new URL('/map', location.origin) : undefined;
  if (selected && link) link.searchParams.set('point', selected.map(value => value.toFixed(6)).join(','));

  function choose(next: Tool) {
    setDraft([]);
    setPending(undefined);
    setEditing(undefined);
    setTool(next);
  }
  const container = useRef<HTMLDivElement>(null);
  const reset = useRef<() => void>(() => undefined);
  const [failed, setFailed] = useState(false);
  const manifest = useResource(async () => {
    const response = await fetch(import.meta.env.BASE_URL + 'offline-map/manifest.json', { cache: 'no-store' });
    if (response.status === 404) throw new Error('حزمة خريطة أبين غير مثبتة على الخادم.');
    if (!response.ok) throw new Error('تعذر تحميل إعدادات الخريطة.');
    return await response.json() as MapManifest;
  }, []);
  const config = manifest.result;
  useEffect(() => {
    if (!config || !container.current) return;
    const bounds = L.latLngBounds(config.bounds);
    const map = L.map(container.current, { minZoom: Math.max(0, config.minZoom - 2), maxZoom: config.maxZoom, zoomControl: false, maxBounds: bounds });
    reset.current = () => map.fitBounds(bounds);
    reset.current();
    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);
    const raw = new URLSearchParams(location.search).get('point');
    const parts = raw?.split(',');
    if (parts?.length === 2 && parts.every(value => value.trim() && Number.isFinite(Number(value)))) {
      const point: Point = [Number(parts[0]), Number(parts[1])];
      if (bounds.contains(point)) {
        setSelected(point);
        map.setView(point, Math.min(14, config.maxZoom));
      }
    }
    L.control.zoom({ zoomInTitle: 'تكبير', zoomOutTitle: 'تصغير' }).addTo(map);
    L.control.scale({ imperial: false }).addTo(map);
    map.attributionControl.setPrefix(false);
    const tiles = L.tileLayer(import.meta.env.BASE_URL + 'offline-map/tiles/{z}/{x}/{y}.png', {
      bounds, noWrap: true, minNativeZoom: config.minZoom, maxNativeZoom: config.maxNativeZoom ?? config.maxZoom, maxZoom: config.maxZoom,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · Copernicus DEM GLO-30',
    }).addTo(map);
    tiles.on('loading', () => setFailed(false));
    tiles.on('tileerror', () => setFailed(true));
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(container.current);
    return () => { resize.disconnect(); map.remove(); mapRef.current = null; layerRef.current = null; };
  }, [config]);
  useEffect(() => {
    const map = mapRef.current;
    if (!satellite || !config?.satellite || !map) return;
    const { mosaic, bounds } = config.satellite;
    const projection = L.CRS.EPSG3857;
    const images = new Map<string, L.ImageOverlay>();
    const group = L.layerGroup().addTo(map);
    const image = (path: string, extent: L.LatLngBoundsExpression, attribution: string) => {
      const overlay = L.imageOverlay(path, extent, { pane: 'tilePane', zIndex: 500, attribution, className: 'satellite-imagery' });
      overlay.on('error', () => setFailed(true));
      return overlay;
    };
    const overview = image(import.meta.env.BASE_URL + 'offline-map/satellite.jpg', bounds, 'NASA EOSDIS / GIBS');
    const update = () => {
      const detailed = Boolean(mosaic && map.getZoom() >= 12);
      setDetailedSatellite(detailed);
      if (!mosaic || !detailed) {
        for (const overlay of images.values()) group.removeLayer(overlay);
        images.clear();
        group.addLayer(overview);
        return;
      }
      group.removeLayer(overview);
      const { west, south, step, columns, rows } = mosaic;
      const view = map.getBounds();
      const low = projection.project(view.getSouthWest());
      const high = projection.project(view.getNorthEast());
      const visible = new Set<string>();
      for (let x = Math.max(0, Math.floor((low.x - west) / step)); x <= Math.min(columns - 1, Math.floor((high.x - west) / step)); x++) {
        for (let y = Math.max(0, Math.floor((low.y - south) / step)); y <= Math.min(rows - 1, Math.floor((high.y - south) / step)); y++) {
          const key = x + '-' + y;
          visible.add(key);
          if (images.has(key)) continue;
          const sw = projection.unproject(L.point(west + x * step, south + y * step));
          const ne = projection.unproject(L.point(west + (x + 1) * step, south + (y + 1) * step));
          const overlay = image(import.meta.env.BASE_URL + 'offline-map/sentinel/' + key + '.jpg', L.latLngBounds(sw, ne),
            '<a href="https://cloudless.eox.at">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)');
          images.set(key, overlay);
          group.addLayer(overlay);
        }
      }
      for (const [key, overlay] of images) {
        if (visible.has(key)) continue;
        group.removeLayer(overlay);
        images.delete(key);
      }
    };
    update();
    map.on('moveend', update);
    return () => { map.off('moveend', update); group.remove(); setFailed(false); };
  }, [config, satellite]);
  const namesError = useSatelliteLabels(mapRef, Boolean(config && satellite && showNames));

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer || !config) return;
    const bounds = L.latLngBounds(config.bounds);
    layer.clearLayers();
    map.getContainer().style.cursor = tool === 'browse' ? '' : 'crosshair';
    const click = ({ latlng }: L.LeafletMouseEvent) => {
      if (!bounds.contains(latlng)) return;
      const point: Point = [latlng.lat, latlng.lng];
      if (tool === 'area') { setDraft(previous => [...previous, point]); return; }
      setSelected(point);
      setCopied(false); setCopyError(false);
      if (tool === 'point') {
        setPending([point]);
        setTool('browse');
      }
    };
    map.on('click', click);
    for (const mark of marks.result ?? []) {
      const [first] = mark.points;
      if (mark.points.length === 1) {
        L.circleMarker(first, { radius: 7, color: mark.color, fillOpacity: .85 }).addTo(layer)
          .on('click', () => { setSelected(first); setCopied(false); setCopyError(false); });
      } else {
        L.polygon(mark.points, { color: mark.color, fillOpacity: .28, interactive: false }).addTo(layer);
      }
    }
    if (draft.length) {
      L.polyline(draft, { color, dashArray: '5 4', interactive: false }).addTo(layer);
      for (const point of draft) L.circleMarker(point, { color, radius: 4, interactive: false }).addTo(layer);
    }
    if (selected) L.circleMarker(selected, { radius: 11, color: '#235f85', fill: false, interactive: false }).addTo(layer);
    return () => { map.off('click', click); };
  }, [config, tool, draft, color, marks.result, selected]);

  return <>
    <div className="page-heading"><div><h1>خريطة أبين</h1><p>التضاريس والطرق والوديان وأسماء المناطق</p></div>
      {config && <button className="ghost" onClick={() => reset.current()}>عرض أبين كاملة</button>}
    </div>
    {!config ? <section className="panel"><Pending error={manifest.error} retry={manifest.refresh} /></section> : <>
      <section className="panel padded" aria-label="أدوات الخريطة">
        <div className="operation-map-tools">
          <button className={tool === 'browse' ? '' : 'ghost'} onClick={() => choose('browse')}>عرض الإحداثيات</button>
          <button className={tool === 'point' ? '' : 'ghost'} onClick={() => choose('point')}>إضافة نقطة</button>
          <button className={tool === 'area' ? '' : 'ghost'} onClick={() => choose('area')}>رسم منطقة</button>
          {config.satellite && <button className={satellite ? "" : "ghost"} onClick={() => setSatellite(!satellite)}>{satellite ? "عرض الخريطة الطبوغرافية" : "عرض القمر الصناعي"}</button>}
          {satellite && <button className="ghost" aria-pressed={enhanced} onClick={() => setEnhanced(!enhanced)}>تحسين التباين</button>}
          {satellite && <button className="ghost" aria-pressed={showNames} onClick={() => setShowNames(!showNames)}>{showNames ? "إخفاء الأسماء" : "إظهار الأسماء"}</button>}
          <label>اللون <input type="color" value={color} onChange={event => setColor(event.target.value)} /></label>
          {tool === 'area' && <>
            <button disabled={new Set(draft.map(point => point.join(','))).size < 3} onClick={() => {
              setPending(draft);
              setTool('browse');
            }}>حفظ المنطقة</button>
            <button className="ghost" disabled={!draft.length} onClick={() => setDraft(previous => previous.slice(0, -1))}>تراجع عن آخر رأس</button>
          </>}
        </div>
        {tool === 'point' && <p>اضغط على الخريطة لوضع نقطة.</p>}
        {tool === 'area' && <p>اضغط لتحديد ثلاثة رؤوس على الأقل، ثم اختر «حفظ المنطقة».</p>}
        {selected && link && <div className="operation-map-share">
          <label>الإحداثيات <input readOnly dir="ltr" value={selected.map(value => value.toFixed(6)).join(', ')} onFocus={event => event.target.select()} /></label>
          <label>رابط الموقع <input readOnly dir="ltr" value={link.href} onFocus={event => event.target.select()} /></label>
          <button className="ghost" onClick={async () => {
            try { await navigator.clipboard.writeText(link.href); setCopied(true); }
            catch { setCopyError(true); }
          }}>{copied ? 'تم النسخ' : 'نسخ رابط الموقع'}</button>
        </div>}
        {copyError && <p className="error" role="alert">انسخ الرابط يدويًا من حقل رابط الموقع.</p>}
      </section>
      <section className="panel padded" aria-label="العناصر المحفوظة">
        <h2>النقاط والمناطق المحفوظة</h2>
        <button className="ghost" onClick={() => { marks.refresh(); targets.refresh(); }}>تحديث العناصر</button>
        {legacy.length > 0 && <Form label="استيراد عناصر هذا المتصفح" submit={async () => {
          for (const [index, item] of legacy.entries()) {
            await api('/map-marks', 'POST', { ...item, importId: item.id, name: 'عنصر مستورد ' + (index + 1), audience: { kind: 'private' } });
          }
          localStorage.removeItem(storageKey);
          setLegacy([]);
          marks.refresh();
        }} />}
        {(pending || editing) && <Form key={editing?.id ?? 'new'} label={editing ? 'تحديث المشاركة' : 'حفظ العنصر'} submit={async data => {
          const [kind, id] = value(data, 'audience').split(':');
          const audience = { kind, id };
          if (editing) await api('/map-marks/' + editing.id, 'PATCH', { audience });
          else await api('/map-marks', 'POST', { name: value(data, 'name'), points: pending, color, audience });
          choose('browse');
          marks.refresh();
        }}>
          <h3>{editing?.name ?? (pending?.length === 1 ? 'نقطة جديدة' : 'منطقة جديدة')}</h3>
          {!editing && <label>الاسم<input name="name" maxLength={100} required /></label>}
          <label>المشاركة<select name="audience" defaultValue={editing && editing.audience.kind !== 'private' ? editing.audience.kind + ':' + editing.audience.id : 'private'}>
            <option value="private">خاص بي</option>
            {targets.result?.rooms.map(room => <option key={room} value={'room:' + room}>{rooms[room]}</option>)}
            {targets.result?.accounts.map(account => <option key={account.id} value={'account:' + account.id}>{account.name} · {rooms[account.room]}</option>)}
          </select></label>
          <button type="button" className="ghost" onClick={() => choose('browse')}>إلغاء</button>
        </Form>}
        {!marks.result ? <Pending error={marks.error} retry={marks.refresh} /> : <ul>
          {marks.result.map(mark => <li key={mark.id}>
            <button className="text-button" onClick={() => {
              const map = mapRef.current;
              if (mark.points.length > 1) map?.fitBounds(L.latLngBounds(mark.points), { maxZoom: 15 });
              else map?.setView(mark.points[0], 15);
              setSelected(mark.points[0]); setCopied(false);
            }}>{mark.name}</button>
            {mark.owner === accountId ? <>
              {' · '}{mark.audience.kind === 'room' ? rooms[mark.audience.id] : mark.audience.kind === 'account' ? 'حساب محدد' : 'خاص'}
              {' '}<button className="ghost" onClick={() => { choose('browse'); setEditing(mark); }}>المشاركة</button>
              <Form label="حذف" className="map-delete" submit={async () => {
                await api('/map-marks/' + mark.id, 'DELETE');
                if (editing?.id === mark.id) setEditing(undefined);
                marks.refresh();
              }} />
            </> : ' · مشارك معك'}
          </li>)}
        </ul>}
      </section>
      {satellite && config.satellite && <p>صورة القمر الصناعي <bdi>{detailedSatellite ? "2016" : config.satellite.date}</bdi> · {detailedSatellite ? "Sentinel‑2 · دقة المصدر 10 م تقريبًا" : "NASA GIBS · دقة تقريبية 250 م"}</p>}
      {namesError && <p className="error" role="alert">تعذر تحميل الأسماء من حزمة الخريطة المحلية.</p>}
      {failed && <p className="error" role="alert">تعذر تحميل جزء من الخريطة المحلية. تحقق من اكتمال الحزمة.</p>}
      <section className="panel"><div ref={container} className={enhanced ? "offline-map satellite-enhanced" : "offline-map"} dir="ltr" aria-label="خريطة أبين الطبوغرافية" /></section>
      <p className="muted">تاريخ بيانات الخريطة <bdi>{config.dataDate}</bdi></p>
      <p className="muted" lang="en" dir="ltr">Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.</p>
    </>}
  </>;
}

















