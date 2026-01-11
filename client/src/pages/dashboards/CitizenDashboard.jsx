import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';

const CitizenDashboard = () => {
  const [myReports, setMyReports] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadMyReports();
  }, []);

  const loadMyReports = async () => {
    try {
      setLoading(true);
      const res = await axios.get('/api/reports/my-reports');
      setMyReports(res.data);
    } catch (e) {
      console.error('Failed to load reports');
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = (status) => {
    if (status === 'resolved') return '#16a34a';
    if (status === 'verified') return '#3b82f6';
    if (status === 'rejected') return '#dc2626';
    return '#6b7280';
  };

  return (
    <div>
      <h2>Citizen Dashboard</h2>
      <p>Welcome! As a citizen, you can report bin status to help keep our city clean.</p>
      <div className="card-grid">
        <div className="card">
          <h3>Report a Bin</h3>
          <p>Submit a report about a public bin's condition</p>
          <Link to="/report">
            <button>Go to Report Page</button>
          </Link>
        </div>
        <div className="card">
          <h3>View City Map</h3>
          <p>See all bins and their current status on the map</p>
          <Link to="/map">
            <button>View Map</button>
          </Link>
        </div>
      </div>

      <div style={{ marginTop: '2rem' }}>
        <h3>My Reports ({myReports.length})</h3>
        {loading && <p>Loading...</p>}
        {!loading && myReports.length === 0 && (
          <p>You haven't submitted any reports yet. Start by reporting a bin!</p>
        )}
        {myReports.map((report) => (
          <div key={report.id} className="report-card">
            <div className="report-header">
              <h4>{report.location_name}</h4>
              <span
                className="status-badge"
                style={{ backgroundColor: getStatusColor(report.report_status) }}
              >
                {report.report_status.charAt(0).toUpperCase() + report.report_status.slice(1)}
              </span>
            </div>
            <p><strong>Ward:</strong> {report.ward}</p>
            <p><strong>Status:</strong> {report.status.replace('_', ' ')}</p>
            <p><strong>Submitted:</strong> {new Date(report.created_at).toLocaleString()}</p>
            {report.report_status === 'resolved' && (
              <p style={{ color: '#16a34a', fontWeight: '600' }}>
                ✓ Issue resolved! Thank you for your report.
              </p>
            )}
            {report.verification_status === 'rejected' && report.verification_notes && (
              <p style={{ color: '#dc2626' }}>
                <strong>Rejection reason:</strong> {report.verification_notes}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export default CitizenDashboard;

