import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const statusColor = (status) => {
  if (status === 'clean') return '#16a34a'; // green
  if (status === 'partially_full') return '#facc15'; // yellow
  if (status === 'overflowing') return '#dc2626'; // red
  if (status === 'damaged') return '#991b1b'; // dark red
  return '#6b7280'; // gray
};

const createStatusIcon = (status) =>
  L.divIcon({
    className: 'bin-marker-icon',
    html: `<span style="background:${statusColor(
      status
    )};" class="bin-marker-dot"></span>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });

const MapView = () => {
  const [bins, setBins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const res = await axios.get('/api/bins');
        setBins(res.data);
      } catch (e) {
        setError('Failed to load bins');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const center = bins.length
    ? [bins[0].latitude, bins[0].longitude]
    : [12.9716, 77.5946];

  return (
    <div>
      <h2>City Bin Map</h2>
      <p>
        Interactive map of public bins. Color indicates latest status: green (clean), yellow (full),
        red (damaged).
      </p>
      {loading && <p>Loading...</p>}
      {error && <p className="error">{error}</p>}

      <div className="map-legend">
        <span className="legend-dot" style={{ backgroundColor: statusColor('clean') }} /> Clean
        <span className="legend-dot" style={{ backgroundColor: statusColor('partially_full') }} /> Partially Full
        <span className="legend-dot" style={{ backgroundColor: statusColor('overflowing') }} /> Overflowing
        <span className="legend-dot" style={{ backgroundColor: statusColor('damaged') }} /> Damaged
      </div>

      <div className="leaflet-map-wrapper">
        <MapContainer center={center} zoom={14} className="leaflet-map">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {bins.map((b) => (
            <Marker
              key={b.id}
              position={[b.latitude, b.longitude]}
              icon={createStatusIcon(b.latest_status)}
            >
              <Popup>
                <strong>{b.location_name}</strong>
                <br />
                Ward: {b.ward}
                <br />
                Status: {b.latest_status || 'unknown'}
                {b.latest_photo_url && (
                  <>
                    <br />
                    <br />
                    <img
                      src={b.latest_photo_url.startsWith('http') ? b.latest_photo_url : `http://localhost:5000${b.latest_photo_url}`}
                      alt="Bin photo"
                      style={{
                        maxWidth: '200px',
                        maxHeight: '150px',
                        borderRadius: '8px',
                        marginTop: '8px',
                        border: '1px solid #e5e7eb'
                      }}
                      onError={(e) => {
                        e.target.style.display = 'none';
                      }}
                    />
                  </>
                )}
              </Popup>
            </Marker>
          ))}
        </MapContainer>
        {bins.length === 0 && !loading && <p>No bins defined yet.</p>}
      </div>
    </div>
  );
};

export default MapView;


