import React, { useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Navigation, MapPin } from 'lucide-react';

const markerIcon = new L.Icon({
  iconUrl: 'https://unpkg.com',
  iconRetinaUrl: 'https://unpkg.com',
  shadowUrl: 'https://unpkg.com',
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
        <a
          href={`https://google.com{position.lat},${position.lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="block w-full text-center bg-blue-600 text-white text-xs font-bold py-2.5 rounded-xl hover:bg-blue-700 transition"
        >
          فتح المسار والاتجاهات في الخريطة
        </a>
      )}
    </div>
  );
}
