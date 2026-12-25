import React, { useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Navigation, MapPin, ExternalLink } from 'lucide-react';

const CDN_BASE = 'https://unpkg.com' + '/leaflet@1.9.4/dist/images/';
const markerIcon = new L.Icon({
  iconUrl: CDN_BASE + 'marker-icon.png',
  iconRetinaUrl: CDN_BASE + 'marker-icon-2x.png',
  shadowUrl: CDN_BASE + 'marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

function LocationMarker({ position, setPosition, readOnly }) {
  useMapEvents({
    click(e) {
      if (!readOnly && setPosition) {
        setPosition({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    },
  });

  return position ? <Marker position={[position.lat, position.lng]} icon={markerIcon} /> : null;
}

export default function MapPicker({ position, setPosition, readOnly = false }) {
  const [locating, setLocating] = useState(false);
  const defaultCenter = position || { lat: 33.155, lng: 36.145 };

  const handleGetCurrentLocation = () => {
    if (!navigator.geolocation) {
      alert('المتصفح لا يدعم تحديد الموقع التلقائي، يرجى النقر على الخريطة.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => {
        alert('تعذر جلب الموقع تلقائياً، تأكد من تفعيل GPS أو انقر على الخريطة يدوياً.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const googleMapsUrl = position
    ? 'https://google.com' + `/maps/dir/?api=1&destination=${position.lat},${position.lng}`
    : '#';

  const geoAppUrl = position ? `geo:${position.lat},${position.lng}?q=${position.lat},${position.lng}` : '#';

  return (
    <div className="space-y-2">
      {!readOnly && (
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-gray-700 flex items-center gap-1">
            <MapPin className="w-4 h-4 text-emerald-600" /> حدد موقع التوصيل على الخريطة:
          </span>
          <button
            type="button"
            onClick={handleGetCurrentLocation}
            disabled={locating}
            className="text-xs bg-emerald-600 text-white px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-emerald-700 transition"
          >
            <Navigation className="w-3.5 h-3.5" />
            {locating ? 'جاري التحديد...' : 'موقعي الحالي GPS'}
          </button>
        </div>
      )}

      <div className="h-52 w-full rounded-xl overflow-hidden border border-gray-200 z-0 relative">
        <MapContainer
          center={[defaultCenter.lat, defaultCenter.lng]}
          zoom={14}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            attribution='&copy; OpenStreetMap'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <LocationMarker position={position} setPosition={setPosition} readOnly={readOnly} />
        </MapContainer>
      </div>

      {readOnly && position && (
        <div className="grid grid-cols-2 gap-2">
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-center bg-blue-600 text-white text-xs font-bold py-2.5 px-2 rounded-xl hover:bg-blue-700 transition flex items-center justify-center gap-1"
          >
            <ExternalLink className="w-3.5 h-3.5" /> مسار خرائط جوجل
          </a>
          <a
            href={geoAppUrl}
            className="text-center bg-emerald-600 text-white text-xs font-bold py-2.5 px-2 rounded-xl hover:bg-emerald-700 transition flex items-center justify-center gap-1"
          >
            <Navigation className="w-3.5 h-3.5" /> فتح في تطبيق الخرائط
          </a>
        </div>
      )}
    </div>
  );
}
