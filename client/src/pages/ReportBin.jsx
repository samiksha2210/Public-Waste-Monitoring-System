import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useAuth } from "../components/context/AuthContext";

const ReportBin = () => {
  const [bins, setBins] = useState([]);
  const [selectedBin, setSelectedBin] = useState('');
  const [status, setStatus] = useState('partially_full');
  const [location, setLocation] = useState({ latitude: null, longitude: null });
  const [photoUrl, setPhotoUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const res = await axios.get('/api/bins');
        setBins(res.data);
      } catch (e) {
        setMessage('Failed to load bins');
      } finally {
        setLoading(false);
      }
    };
    load();
    
    // Get GPS location
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocation({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude
          });
        },
        (error) => {
          console.log('GPS not available:', error);
        }
      );
    }
  }, []);

  const handleLookupByQr = async () => {
    if (!qrCode.trim()) return;
    try {
      setMessage('Looking up bin by QR code...');
      const res = await axios.get(`/api/qr/${encodeURIComponent(qrCode.trim())}`);
      setSelectedBin(String(res.data.id));
      setMessage(`Linked to bin: ${res.data.location_name}`);
    } catch (e) {
      setMessage('No bin found for this QR code');
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploading(true);
      setMessage('Uploading photo...');
      const formData = new FormData();
      formData.append('photo', file);
      const res = await axios.post('/api/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setPhotoUrl(res.data.url);
      setMessage('Photo uploaded successfully.');
    } catch (error) {
      setMessage('Photo upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedBin) {
      setMessage('Please select a bin');
      return;
    }
    try {
      setSubmitting(true);
      setMessage('');
      await axios.post('/api/reports', {
        bin_id: Number(selectedBin),
        status,
        photo_url: photoUrl || undefined,
        notes: notes || undefined,
        latitude: location.latitude,
        longitude: location.longitude
      });
      setMessage('Thank you! Your report has been submitted.');
      setPhotoUrl('');
      setNotes('');
    } catch (err) {
      setMessage('Failed to submit report');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="report-page">
      <h2>Citizen Bin Report</h2>
      <p>Help your municipality by sharing the latest status of public bins.</p>

      <form className="form-card" onSubmit={handleSubmit}>
        <div className="form-row">
          <label>Scan / Enter QR Code (optional)</label>
          <div className="inline-row">
            <input
              type="text"
              placeholder="e.g. BIN-001"
              value={qrCode}
              onChange={(e) => setQrCode(e.target.value)}
            />
            <button type="button" onClick={handleLookupByQr}>
              Link Bin
            </button>
          </div>
          <span className="hint">If you don&apos;t have a QR code, just pick the location below.</span>
        </div>

        <div className="form-row">
          <label>Select Bin Location</label>
          {loading ? (
            <p>Loading bins...</p>
          ) : (
            <select
              value={selectedBin}
              onChange={(e) => setSelectedBin(e.target.value)}
            >
              <option value="">Choose a bin</option>
              {bins.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.location_name} ({b.ward})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="form-row">
          <label>Bin Condition</label>
          <div className="chip-row">
            {[
              { value: 'clean', label: 'Clean' },
              { value: 'partially_full', label: 'Partially Full' },
              { value: 'overflowing', label: 'Overflowing' },
              { value: 'damaged', label: 'Damaged' }
            ].map((s) => (
              <button
                key={s.value}
                type="button"
                className={status === s.value ? 'chip chip-active' : 'chip'}
                onClick={() => setStatus(s.value)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
        
        {location.latitude && (
          <div className="form-row">
            <span className="hint" style={{ color: '#16a34a' }}>
              ✓ Location captured: {location.latitude.toFixed(6)}, {location.longitude.toFixed(6)}
            </span>
          </div>
        )}

        <div className="form-row">
          <label>Photo Upload (optional)</label>
          <input type="file" accept="image/*" onChange={handleFileUpload} />
          <span className="hint">Uploads are stored securely and used by officers for verification.</span>
          {photoUrl && (
            <span className="hint" style={{ color: '#16a34a', marginTop: '0.5rem', display: 'block' }}>
              ✓ Photo uploaded: {photoUrl}
            </span>
          )}
        </div>

        <div className="form-row">
          <label>Notes (optional)</label>
          <textarea
            placeholder="Add any extra details, like smell, overflow, or obstructions."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <button type="submit" disabled={submitting || uploading}>
          {submitting ? 'Submitting...' : uploading ? 'Uploading photo...' : 'Submit Report'}
        </button>

        {message && <p className="message">{message}</p>}
      </form>
    </div>
  );
};

export default ReportBin;


