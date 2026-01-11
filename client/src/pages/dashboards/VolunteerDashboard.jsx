import React, { useEffect, useState } from 'react';
import axios from 'axios';

const formatStatus = (status) =>
  status ? status.replace('_', ' ').toUpperCase() : 'N/A';

const confidenceColor = (confidence) => {
  if (confidence >= 80) return '#16a34a'; // green
  if (confidence >= 60) return '#f59e0b'; // yellow
  return '#dc2626'; // red
};

const VolunteerDashboard = () => {
  const [pendingReports, setPendingReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadPendingReports();
  }, []);

  const loadPendingReports = async () => {
    try {
      setLoading(true);
      const res = await axios.get('/api/reports/pending');
      setPendingReports(res.data);
    } catch (e) {
      setError('Failed to load reports');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (reportId, status) => {
    try {
      await axios.post(`/api/reports/${reportId}/verify`, { status });
      loadPendingReports();
    } catch (e) {
      setError('Failed to verify report');
    }
  };

  return (
    <div>
      <h2>Volunteer Dashboard</h2>
      <p>Review and verify citizen reports</p>

      {loading && <p>Loading...</p>}
      {error && <p className="error">{error}</p>}

      <div className="reports-list">
        <h3>Pending Reports ({pendingReports.length})</h3>
        {pendingReports.length === 0 && !loading && (
          <p>No pending reports to verify</p>
        )}
        {pendingReports.map((report) => (
          <div key={report.id} className="report-card">
            <div className="report-header">
              <h4>{report.location_name}</h4>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
  <span className={`status-badge status-${report.status}`}>
    Citizen: {formatStatus(report.status)}
  </span>

  {report.ml_predicted_status && (
    <span
      className="status-badge"
      style={{
        background: confidenceColor(report.ml_confidence),
        color: 'white'
      }}
    >
      🤖 ML: {formatStatus(report.ml_predicted_status)} (
      {report.ml_confidence.toFixed(1)}%)
    </span>
  )}
</div>

            </div>
            <p><strong>Ward:</strong> {report.ward}</p>
            <p><strong>Reporter:</strong> {report.reporter_name || 'Anonymous'}</p>
            <p><strong>Notes:</strong> {report.notes || 'None'}</p>
            {report.photo_url && (
              <img
                src={report.photo_url.startsWith('http') ? report.photo_url : `http://localhost:5000${report.photo_url}`}
                alt="Report photo"
                style={{ maxWidth: '200px', marginTop: '10px', borderRadius: '8px' }}
              />
            )}
            {report.ml_predicted_status && (
  <div
    style={{
      marginTop: '10px',
      padding: '10px',
      borderRadius: '8px',
      background: '#f8fafc',
      borderLeft: '4px solid #6366f1'
    }}
  >
    <strong>🤖 ML Suggestion</strong>
    <p style={{ margin: '4px 0' }}>
      Predicted condition:{' '}
      <strong>{formatStatus(report.ml_predicted_status)}</strong>
    </p>
    <p style={{ margin: 0 }}>
      Confidence:{' '}
      <strong
        style={{ color: confidenceColor(report.ml_confidence) }}
      >
        {report.ml_confidence.toFixed(1)}%
      </strong>
    </p>

    {report.ml_predicted_status !== report.status && (
      <p style={{ marginTop: '6px', color: '#dc2626' }}>
        ⚠️ ML disagrees with citizen report
      </p>
    )}
  </div>
)}

            <div className="report-actions">
            {report.ml_predicted_status && (
  <button
    onClick={() => handleVerify(report.id, 'verified')}
    style={{
      background: '#4f46e5',
      marginRight: '8px'
    }}
  >
    ✓ Verify using ML suggestion
  </button>
)}

              <button
                onClick={() => handleVerify(report.id, 'verified')}
                style={{ background: '#16a34a' }}
              >
                ✓ Verify
              </button>
              <button
                onClick={() => handleVerify(report.id, 'rejected')}
                style={{ background: '#dc2626' }}
              >
                ✗ Reject
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default VolunteerDashboard;


