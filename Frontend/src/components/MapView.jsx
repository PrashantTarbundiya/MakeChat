import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import { icon } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import iconUrl from 'leaflet/dist/images/marker-icon.png';
import iconRetinaUrl from 'leaflet/dist/images/marker-icon-2x.png';
import shadowUrl from 'leaflet/dist/images/marker-shadow.png';
import { GenerationLoader } from './GenerationLoader';

const pin = icon({
  iconUrl,
  iconRetinaUrl,
  shadowUrl,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

function ResizeMap() {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

export default function MapView({ data }) {
  const { center, query, markers, zoom } = data;
  const [place, setPlace] = useState(null);
  const [failed, setFailed] = useState(false);
  const [tileError, setTileError] = useState(false);
  // Search only for old query-only map blocks. Coordinates and multi-pin maps need no lookup.
  useEffect(() => {
    if (center || !query) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let active = true;
    async function lookup() {
      try {
        const response = await fetch(
          'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(query),
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error('Location unavailable');
        const [item] = await response.json();
        const lat = Number(item?.lat),
          lng = Number(item?.lon);
        if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw new Error('No location');
        if (active) setPlace({ lat, lng, popup: item.display_name || query });
      } catch {
        if (active) setFailed(true);
      } finally {
        clearTimeout(timeout);
      }
    }
    lookup();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [center, query]);

  const location = center || place;
  if (!location && !failed) return <GenerationLoader kind="map" stage="opening" />;
  const link = location
    ? `https://www.openstreetmap.org/?mlat=${location.lat}&mlon=${location.lng}#map=${zoom}/${location.lat}/${location.lng}`
    : 'https://www.openstreetmap.org/search?query=' + encodeURIComponent(query);
  return (
    <figure className="my-3 w-full min-w-0 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
      {location && (
        <div className="relative z-0 h-[300px] sm:h-[400px]">
          <MapContainer
            center={[location.lat, location.lng]}
            zoom={zoom}
            scrollWheelZoom={false}
            className="h-full w-full"
          >
            <ResizeMap />
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              maxZoom={19}
              eventHandlers={{ tileerror: () => setTileError(true), tileload: () => setTileError(false) }}
            />
            {(markers.length ? markers : [location]).map((m, i) => (
              <Marker icon={pin} key={i} position={[m.lat, m.lng]} alt={m.popup || query || 'Location'}>
                {m.popup && <Popup>{m.popup}</Popup>}
              </Marker>
            ))}
          </MapContainer>
        </div>
      )}
      <figcaption className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
        <span className="break-words text-zinc-200">{query || location?.popup || 'Map'}</span>
        <a className="text-emerald-300 hover:underline" href={link} target="_blank" rel="noopener noreferrer">
          Open in OpenStreetMap ↗
        </a>
        {(failed || tileError) && (
          <span role="status" className="w-full text-xs text-zinc-400">
            Map unavailable. Open the link to view this location.
          </span>
        )}
      </figcaption>
    </figure>
  );
}
