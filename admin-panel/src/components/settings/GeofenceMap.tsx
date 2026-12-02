'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { MapContainer, TileLayer, Marker, Circle, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { Crosshair, MapPin, RotateCcw, Save, Search } from 'lucide-react';
import { GeofenceSettings } from '@repairshop/shared';
import { Button } from '@/components/common/Button';

// Fix for default marker icons in Leaflet with webpack/Next.js
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

interface GeofenceMapProps {
  initialSetting: GeofenceSettings | null;
  onSave: (lat: number, lng: number) => Promise<void>;
  radius?: number;
}

/** Inner component: listens for flyTo commands cleanly */
function MapController({ position }: { position: [number, number] | null }) {
  const map = useMap();
  const prevPos = useRef<[number, number] | null>(null);

  useEffect(() => {
    if (!position) return;
    const [lat, lng] = position;
    const [prevLat, prevLng] = prevPos.current ?? [null, null];
    if (lat !== prevLat || lng !== prevLng) {
      map.flyTo([lat, lng], Math.max(map.getZoom(), 16), { animate: true, duration: 0.9 });
      prevPos.current = position;
    }
  }, [position, map]);

  return null;
}

/** Click handler: places pin on map click */
function ClickHandler({ onMapClick }: { onMapClick: (lat: number, lng: number) => void }) {
  const map = useMap();

  useEffect(() => {
    const handler = (e: L.LeafletMouseEvent) => {
      onMapClick(e.latlng.lat, e.latlng.lng);
    };
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [map, onMapClick]);

  return null;
}

export default function GeofenceMap({ initialSetting, onSave, radius = 50 }: GeofenceMapProps) {
  const initialLat = initialSetting ? (initialSetting.center_lat ?? initialSetting.lat ?? null) : null;
  const initialLng = initialSetting ? (initialSetting.center_lng ?? initialSetting.lng ?? null) : null;

  const [position, setPosition] = useState<[number, number] | null>(
    initialLat !== null && initialLng !== null ? [initialLat, initialLng] : null
  );
  const [saving, setSaving] = useState(false);
  const [geolocating, setGeolocating] = useState(false);
  const [geoError, setGeoError] = useState('');

  // Lat/Lng text input state
  const [latInput, setLatInput] = useState(initialLat !== null ? Number(initialLat).toFixed(6) : '');
  const [lngInput, setLngInput] = useState(initialLng !== null ? Number(initialLng).toFixed(6) : '');
  const [inputError, setInputError] = useState('');

  useEffect(() => {
    if (initialSetting) {
      const lat = initialSetting.center_lat ?? initialSetting.lat ?? null;
      const lng = initialSetting.center_lng ?? initialSetting.lng ?? null;
      if (lat !== null && lng !== null) {
        setPosition([lat, lng]);
        setLatInput(Number(lat).toFixed(6));
        setLngInput(Number(lng).toFixed(6));
      }
    }
  }, [initialSetting]);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<
    { display_name: string; lat: string; lon: string }[]
  >([]);
  const [searching, setSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  const defaultCenter: [number, number] =
    initialLat !== null && initialLng !== null ? [initialLat, initialLng] : [20.5937, 78.9629];

  const handleMapClick = useCallback((lat: number, lng: number) => {
    setPosition([lat, lng]);
    setLatInput(lat.toFixed(6));
    setLngInput(lng.toFixed(6));
    setInputError('');
  }, []);

  const applyLatLng = () => {
    const lat = parseFloat(latInput);
    const lng = parseFloat(lngInput);
    if (isNaN(lat) || isNaN(lng)) {
      setInputError('Enter valid numeric latitude and longitude.');
      return;
    }
    if (lat < -90 || lat > 90) {
      setInputError('Latitude must be between -90 and 90.');
      return;
    }
    if (lng < -180 || lng > 180) {
      setInputError('Longitude must be between -180 and 180.');
      return;
    }
    setInputError('');
    setPosition([lat, lng]);
  };

  const handleLatLngKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') applyLatLng();
  };

  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSearchInput = (value: string) => {
    setSearchQuery(value);
    setShowResults(false);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    if (!value.trim()) {
      setSearchResults([]);
      return;
    }

    searchTimeout.current = setTimeout(async () => {
      setSearching(true);
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(value)}&limit=5`;
        const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
        const data = await res.json();
        setSearchResults(data);
        setShowResults(true);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 500);
  };

  const handleSelectResult = (result: { display_name: string; lat: string; lon: string }) => {
    const lat = parseFloat(result.lat);
    const lng = parseFloat(result.lon);
    setPosition([lat, lng]);
    setLatInput(lat.toFixed(6));
    setLngInput(lng.toFixed(6));
    setInputError('');
    setSearchQuery(result.display_name);
    setShowResults(false);
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowResults(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGeoError('Geolocation is not supported by your browser.');
      return;
    }
    setGeolocating(true);
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setPosition([lat, lng]);
        setLatInput(lat.toFixed(6));
        setLngInput(lng.toFixed(6));
        setInputError('');
        setGeolocating(false);
      },
      (err) => {
        setGeoError(
          err.code === 1
            ? 'Location access denied. Allow location permission in your browser.'
            : 'Unable to retrieve your location. Please try again.'
        );
        setGeolocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleResetToSaved = () => {
    if (initialLat === null || initialLng === null) return;
    setPosition([initialLat, initialLng]);
    setLatInput(Number(initialLat).toFixed(6));
    setLngInput(Number(initialLng).toFixed(6));
    setInputError('');
  };

  const hasUnsavedPinMove =
    position !== null &&
    initialLat !== null &&
    initialLng !== null &&
    (Math.abs(position[0] - initialLat) > 1e-6 || Math.abs(position[1] - initialLng) > 1e-6);

  const handleSave = async () => {
    if (!position) return;
    setSaving(true);
    try {
      await onSave(position[0], position[1]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-admin-bg-surface border border-admin-border rounded-xl shadow-subtle overflow-hidden">
      {/* Top Toolbar: Search + Current Location */}
      <div className="p-4 border-b border-admin-border bg-admin-bg-surface space-y-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div ref={searchRef} className="relative flex-1 min-w-[220px]">
            <div className="flex items-center gap-2 bg-admin-bg-subtle border border-admin-border rounded-lg px-3.5 h-10 focus-within:bg-white focus-within:border-admin-accent focus-within:ring-2 focus-within:ring-admin-accent/20 transition-all">
              <Search size={15} className="text-admin-text-muted shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchInput(e.target.value)}
                placeholder="Search landmark, street, or city..."
                className="flex-1 bg-transparent outline-none text-sm text-admin-text-primary placeholder:text-admin-text-muted min-w-0"
              />
              {searching && (
                <div className="w-4 h-4 border-2 border-admin-border border-t-admin-accent rounded-full animate-spin shrink-0" />
              )}
            </div>

            {showResults && searchResults.length > 0 && (
              <ul className="absolute z-[9999] top-full mt-1.5 w-full bg-admin-bg-surface border border-admin-border rounded-xl shadow-modal overflow-hidden">
                {searchResults.map((r, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => handleSelectResult(r)}
                      className="w-full text-left px-3.5 py-2.5 text-sm text-admin-text-primary hover:bg-admin-bg-subtle transition-colors border-b border-admin-border last:border-0 flex items-start gap-2 cursor-pointer"
                    >
                      <MapPin size={14} className="text-admin-accent shrink-0 mt-0.5" />
                      <span className="line-clamp-2 text-xs leading-relaxed">{r.display_name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={handleUseCurrentLocation}
            isLoading={geolocating}
            leftIcon={!geolocating ? <Crosshair size={15} /> : undefined}
          >
            {geolocating ? 'Locating...' : 'Use Current GPS'}
          </Button>
        </div>

        {/* Manual Coordinate Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-admin-text-muted mb-1">
              Latitude
            </label>
            <input
              type="number"
              value={latInput}
              onChange={(e) => setLatInput(e.target.value)}
              onKeyDown={handleLatLngKeyDown}
              onBlur={applyLatLng}
              step="any"
              placeholder="e.g. 24.811834"
              className="w-full h-9 bg-admin-bg-subtle border border-admin-border rounded-lg px-3 text-sm font-mono text-admin-text-primary outline-none focus:bg-white focus:border-admin-accent transition-colors"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-admin-text-muted mb-1">
              Longitude
            </label>
            <input
              type="number"
              value={lngInput}
              onChange={(e) => setLngInput(e.target.value)}
              onKeyDown={handleLatLngKeyDown}
              onBlur={applyLatLng}
              step="any"
              placeholder="e.g. 92.796618"
              className="w-full h-9 bg-admin-bg-subtle border border-admin-border rounded-lg px-3 text-sm font-mono text-admin-text-primary outline-none focus:bg-white focus:border-admin-accent transition-colors"
            />
          </div>
          <div className="sm:col-span-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={applyLatLng}
              className="w-full h-9"
            >
              Locate
            </Button>
          </div>
        </div>

        {(geoError || inputError) && (
          <p className="text-xs text-red-600 font-medium">{geoError || inputError}</p>
        )}
      </div>

      {/* Interactive Map */}
      <div className="h-[420px] lg:h-[470px] w-full relative z-0 bg-admin-bg-subtle">
        <MapContainer
          center={defaultCenter}
          zoom={position ? 16 : 5}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapController position={position} />
          <ClickHandler onMapClick={handleMapClick} />
          {position && (
            <>
              <Marker position={position} />
              <Circle
                center={position}
                radius={radius}
                pathOptions={{
                  color: 'var(--color-admin-accent)',
                  fillColor: 'var(--color-admin-accent)',
                  fillOpacity: 0.16,
                  weight: 2,
                }}
              />
            </>
          )}
        </MapContainer>

        {/* Subtle Floating Hint (minimal opacity tint over map tiles for legibility) */}
        <div className="pointer-events-none absolute bottom-3 left-3 z-[400] px-2.5 py-1 rounded-md bg-admin-bg-surface/95 border border-admin-border text-[11px] font-medium text-admin-text-secondary">
          Click anywhere on the map to move the shop pin
        </div>
      </div>

      {/* Footer Save Bar */}
      <div className="p-4 border-t border-admin-border bg-admin-bg-subtle/60 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          {position ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-mono font-semibold text-admin-text-primary">
                <MapPin size={15} className="text-admin-accent shrink-0" />
                {position[0].toFixed(6)}, {position[1].toFixed(6)}
              </span>
              {hasUnsavedPinMove && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  Unsaved pin change
                </span>
              )}
            </div>
          ) : (
            <p className="text-sm text-admin-text-muted">
              Select a point on the map or search an address above.
            </p>
          )}
          <p className="text-xs text-admin-text-secondary mt-0.5">
            Preview radius: <span className="font-semibold">{radius} m</span> around selected pin
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasUnsavedPinMove && (
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={handleResetToSaved}
              leftIcon={<RotateCcw size={14} />}
            >
              Reset
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={handleSave}
            disabled={!position || saving}
            isLoading={saving}
            leftIcon={!saving ? <Save size={15} /> : undefined}
          >
            {saving ? 'Saving Location...' : 'Save Shop Location'}
          </Button>
        </div>
      </div>
    </div>
  );
}
