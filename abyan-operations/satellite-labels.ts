import { useEffect, useState, type RefObject } from 'react';
import L from 'leaflet';

type Label = { point: L.LatLngTuple; label: string; kind: 'place' | 'road' | 'water'; priority: number };

export function useSatelliteLabels(mapRef: RefObject<L.Map | null>, enabled: boolean) {
  const [error, setError] = useState(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!enabled || !map) return;
    const controller = new AbortController();
    const group = L.layerGroup().addTo(map);
    let labels: Label[] = [];
    setError(false);

    function render() {
      if (!map) return;
      group.clearLayers();
      if (map.getZoom() < 14) return;
      const bounds = map.getBounds();
      const occupied = new Set<string>();
      const displayed = new Set<string>();
      for (const item of labels) {
        if (!bounds.contains(item.point)) continue;
        const pixel = map.latLngToContainerPoint(item.point);
        const name = item.kind + '/' + item.label;
        if (displayed.has(name)) continue;
        const width = Math.min(170, 16 + item.label.length * 8);
        const cells: string[] = [];
        for (let column = Math.floor((pixel.x - width / 2) / 24); column <= Math.floor((pixel.x + width / 2) / 24); column++) {
          for (let row = Math.floor((pixel.y - 11) / 18); row <= Math.floor((pixel.y + 11) / 18); row++) {
            cells.push(column + '/' + row);
          }
        }
        if (cells.some(cell => occupied.has(cell))) continue;
        cells.forEach(cell => occupied.add(cell));
        displayed.add(name);
        const caption = document.createElement('span');
        caption.textContent = item.label;
        caption.dir = 'auto';
        L.marker(item.point, {
          interactive: false, keyboard: false,
          icon: L.divIcon({
            className: 'satellite-caption satellite-caption-' + item.kind,
            html: caption, iconSize: [width, 22], iconAnchor: [width / 2, 11],
          }),
        }).addTo(group);
      }
    }

    map.on('moveend', render);
    fetch(import.meta.env.BASE_URL + 'offline-map/satellite-labels.json', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Local names unavailable');
        return response.json() as Promise<Label[]>;
      })
      .then(items => {
        if (controller.signal.aborted) return;
        const kindOrder = { place: 0, water: 1, road: 2 };
        labels = items.sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind] || a.priority - b.priority);
        render();
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); });

    return () => { controller.abort(); map.off('moveend', render); group.remove(); };
  }, [mapRef, enabled]);
  return enabled && error;
}
