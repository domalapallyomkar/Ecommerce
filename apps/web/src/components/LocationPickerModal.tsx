import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin, Search, X } from 'lucide-react';

interface LocationPickerModalProps {
  title?: string;
  initialLat?: number | null;
  initialLng?: number | null;
  initialAddress?: string;
  radiusKm?: number;
  onConfirm: (result: { lat: number; lng: number; address?: string }) => void;
  onClose: () => void;
}

export function LocationPickerModal({
  title = 'Select Location on Map or Enter Manually',
  initialLat,
  initialLng,
  initialAddress = '',
  radiusKm,
  onConfirm,
  onClose,
}: LocationPickerModalProps) {
  const [lat, setLat] = useState<number>(initialLat ?? 17.385);
  const [lng, setLng] = useState<number>(initialLng ?? 78.4867);
  const [address, setAddress] = useState<string>(initialAddress);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current).setView([lat, lng], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const marker = L.circleMarker([lat, lng], {
      radius: 9,
      color: '#18181B',
      weight: 3,
      fillColor: '#2563EB',
      fillOpacity: 1,
    }).addTo(map);

    let circle: L.Circle | null = null;
    if (radiusKm && radiusKm > 0) {
      circle = L.circle([lat, lng], {
        radius: radiusKm * 1000,
        color: '#2563EB',
        fillColor: '#3B82F6',
        fillOpacity: 0.12,
        weight: 1.5,
      }).addTo(map);
    }

    map.on('click', async (e: L.LeafletMouseEvent) => {
      const nextLat = Number(e.latlng.lat.toFixed(6));
      const nextLng = Number(e.latlng.lng.toFixed(6));
      setLat(nextLat);
      setLng(nextLng);
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${nextLat}&lon=${nextLng}`,
        );
        const data = await res.json();
        if (data?.display_name) {
          setAddress(data.display_name);
        }
      } catch {
        // Reverse geocode optional
      }
    });

    mapRef.current = map;
    markerRef.current = marker;
    circleRef.current = circle;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    markerRef.current.setLatLng([lat, lng]);
    if (circleRef.current) {
      circleRef.current.setLatLng([lat, lng]);
    }
    mapRef.current.panTo([lat, lng]);
  }, [lat, lng]);

  const handleSearchAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setStatusMsg('Searching...');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          searchQuery.trim(),
        )}`,
      );
      const list = await res.json();
      if (Array.isArray(list) && list[0]) {
        const nextLat = Number(Number(list[0].lat).toFixed(6));
        const nextLng = Number(Number(list[0].lon).toFixed(6));
        setLat(nextLat);
        setLng(nextLng);
        setAddress(list[0].display_name || searchQuery.trim());
        mapRef.current?.setView([nextLat, nextLng], 14);
        setStatusMsg('');
      } else {
        setStatusMsg('Location not found. Try clicking on the map or entering coordinates.');
      }
    } catch {
      setStatusMsg('Search unavailable. Click on the map or enter coordinates manually.');
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setStatusMsg('GPS not supported in this browser.');
      return;
    }
    setStatusMsg('Detecting GPS...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        setLat(nextLat);
        setLng(nextLng);
        mapRef.current?.setView([nextLat, nextLng], 14);
        setStatusMsg('');
      },
      () => setStatusMsg('GPS permission denied. Click on the map or enter coordinates manually.'),
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/60 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-w-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold text-zinc-900">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto">
          <form onSubmit={handleSearchAddress} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search area, street, or city on map..."
                className="w-full rounded-lg border border-zinc-300 py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              Find
            </button>
            <button
              type="button"
              onClick={handleUseGps}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
            >
              <LocateFixed className="h-3.5 w-3.5 text-blue-600" />
              GPS
            </button>
          </form>

          {statusMsg && <p className="text-xs text-zinc-500">{statusMsg}</p>}

          <div
            ref={mapContainerRef}
            className="h-64 w-full rounded-xl border border-zinc-200 overflow-hidden"
          />
          <p className="text-[11px] text-zinc-500">
            Click anywhere on the map to drop your pin
            {radiusKm ? ` (blue circle shows your ${radiusKm} km delivery radius)` : ''}.
          </p>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700">
                Latitude (manual)
              </label>
              <input
                type="number"
                step="any"
                value={lat}
                onChange={(e) => setLat(Number(e.target.value))}
                className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700">
                Longitude (manual)
              </label>
              <input
                type="number"
                step="any"
                value={lng}
                onChange={(e) => setLng(Number(e.target.value))}
                className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700">
                Address Label
              </label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street / Landmark"
                className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-zinc-200 bg-zinc-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm({ lat, lng, address: address.trim() || undefined })}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            Confirm Location
          </button>
        </div>
      </div>
    </div>
  );
}
