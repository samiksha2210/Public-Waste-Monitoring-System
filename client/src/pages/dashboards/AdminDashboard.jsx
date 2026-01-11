import React, { useEffect, useState } from 'react';
import axios from 'axios';

const AdminDashboard = () => {
  const [wardStats, setWardStats] = useState([]);
  const [bins, setBins] = useState([]);
  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingBins, setLoadingBins] = useState(false);
  const [error, setError] = useState('');
  const [showDetailedReport, setShowDetailedReport] = useState(false);

  useEffect(() => {
    loadAnalytics();
    loadDashboardData();
  }, []);

  const loadAnalytics = async () => {
    try {
      setLoading(true);
      const res = await axios.get('/api/analytics/wards');
      setWardStats(res.data);
    } catch (e) {
      setError('Failed to load analytics');
    } finally {
      setLoading(false);
    }
  };

  const loadDashboardData = async () => {
    try {
      const res = await axios.get('/api/analytics/dashboard');
      setDashboardData(res.data);
    } catch (e) {
      console.error('Failed to load dashboard data');
    }
  };

  const loadDetailedBins = async () => {
    try {
      setLoadingBins(true);
      const res = await axios.get('/api/bins');
      setBins(res.data);
      setShowDetailedReport(true);
      // Also refresh analytics to show updated ward stats
      loadAnalytics();
    } catch (e) {
      setError('Failed to load detailed bin report');
    } finally {
      setLoadingBins(false);
    }
  };

  const statusColor = (status) => {
    if (status === 'clean') return '#16a34a'; // Green
    if (status === 'partially_full') return '#facc15'; // Yellow
    if (status === 'overflowing') return '#dc2626'; // Red
    if (status === 'damaged') return '#991b1b'; // Dark Red
    return '#6b7280'; // Gray
  };
  
  const statusLabel = (status) => {
    if (!status) return 'No reports yet';
    const labels = {
      'clean': 'Clean ✓',
      'partially_full': 'Partially Full',
      'overflowing': 'Overflowing',
      'damaged': 'Damaged'
    };
    return labels[status] || status.charAt(0).toUpperCase() + status.slice(1);
  };


  return (
    <div>
      <h2>Admin Dashboard</h2>
      <p>Complete analytics and system control</p>

      <div className="dashboard-actions">
        <button
          type="button"
          onClick={loadDetailedBins}
          disabled={loadingBins}
          className="btn-secondary"
        >
          {loadingBins ? 'Loading...' : showDetailedReport ? 'Refresh Report' : 'View Detailed Bin Report'}
        </button>
      </div>

      {loading && <p>Loading...</p>}
      {error && <p className="error">{error}</p>}

      {dashboardData && (
        <div className="analytics-overview" style={{ marginBottom: '2rem' }}>
          <h3>System Overview</h3>
          <div className="card-grid">
            <div className="card">
              <h4>Reports</h4>
              <p className="metric">Total: {dashboardData.reports?.total || 0}</p>
              <div className="badge-row">
                <span className="badge" style={{ background: '#6b7280', color: 'white' }}>
                  Pending: {dashboardData.reports?.pending || 0}
                </span>
                <span className="badge badge-green">Verified: {dashboardData.reports?.verified || 0}</span>
                <span className="badge badge-red">Rejected: {dashboardData.reports?.rejected || 0}</span>
              </div>
            </div>
            <div className="card">
              <h4>Tasks</h4>
              <p className="metric">Total: {dashboardData.tasks?.total || 0}</p>
              <div className="badge-row">
                <span className="badge" style={{ background: '#6b7280', color: 'white' }}>
                  Pending: {dashboardData.tasks?.pending || 0}
                </span>
                <span className="badge badge-yellow">In Progress: {dashboardData.tasks?.in_progress || 0}</span>
                <span className="badge badge-green">Completed: {dashboardData.tasks?.completed || 0}</span>
              </div>
              {dashboardData.tasks?.avg_hours_to_complete && (
                <p style={{ marginTop: '0.5rem', fontSize: '0.9rem' }}>
                  Avg completion time: {Math.round(dashboardData.tasks.avg_hours_to_complete)} hours
                </p>
              )}
              {dashboardData.tasks?.avg_cleaning_time_hours && (
                <p style={{ marginTop: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#0369a1' }}>
                  ⏱️ Avg cleaning time: {Math.round(dashboardData.tasks.avg_cleaning_time_hours * 10) / 10} hours
                </p>
              )}
            </div>
            <div className="card">
              <h4>Complaints</h4>
              <p className="metric">Total: {dashboardData.complaints?.total_complaints || 0}</p>
              <div className="badge-row">
                <span className="badge badge-green">Resolved: {dashboardData.complaints?.resolved || 0}</span>
                <span className="badge badge-yellow">Pending: {dashboardData.complaints?.pending_resolution || 0}</span>
              </div>
              {dashboardData.complaints?.total_complaints > 0 && (
                <p style={{ marginTop: '0.5rem', fontSize: '0.9rem' }}>
                  Resolution rate: {Math.round((dashboardData.complaints.resolved / dashboardData.complaints.total_complaints) * 100)}%
                </p>
              )}
            </div>
          </div>

          {dashboardData.delayed_zones && dashboardData.delayed_zones.length > 0 && (
            <div style={{ marginTop: '2rem' }}>
              <h4 style={{ color: '#dc2626' }}>⚠️ Delayed Zones</h4>
              <p style={{ fontSize: '0.9rem', color: '#6b7280', marginBottom: '1rem' }}>
                Wards with tasks exceeding SLA (Service Level Agreement)
              </p>
              <div className="card-grid">
                {dashboardData.delayed_zones.map((zone) => (
                  <div key={zone.ward} className="card" style={{ borderLeft: '4px solid #dc2626' }}>
                    <h4>{zone.ward}</h4>
                    <p className="metric" style={{ color: '#dc2626', fontWeight: '700' }}>
                      {zone.delayed_tasks} Delayed Tasks
                    </p>
                    <p style={{ fontSize: '0.9rem' }}>
                      Avg delay: {Math.round(zone.avg_delay_hours * 10) / 10} hours
                    </p>
                    <p style={{ fontSize: '0.85rem', color: '#6b7280', marginTop: '0.5rem' }}>
                      Locations: {zone.locations?.split(',').slice(0, 3).join(', ')}
                      {zone.locations?.split(',').length > 3 && '...'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {dashboardData.workers && dashboardData.workers.length > 0 && (
            <div style={{ marginTop: '2rem' }}>
              <h4>Worker Performance</h4>
              <div className="card-grid">
                {dashboardData.workers.map((worker) => (
                  <div key={worker.id} className="card">
                    <h4>{worker.name}</h4>
                    <p className="metric">Tasks: {worker.total_tasks || 0}</p>
                    <p>Completed: {worker.completed_tasks || 0}</p>
                    {worker.avg_hours && (
                      <p>Avg completion time: {Math.round(worker.avg_hours * 10) / 10} hours</p>
                    )}
                    {worker.avg_cleaning_time && (
                      <p style={{ color: '#0369a1', fontWeight: '600' }}>
                        ⏱️ Avg cleaning time: {Math.round(worker.avg_cleaning_time * 10) / 10} hours
                      </p>
                    )}
                    {worker.total_tasks > 0 && (
                      <div className="progress-wrapper">
                        <span>Completion rate</span>
                        <div className="progress-bar">
                          <div
                            className="progress-fill"
                            style={{
                              width: `${Math.round((worker.completed_tasks / worker.total_tasks) * 100)}%`
                            }}
                          />
                        </div>
                        <span className="score-label">
                          {Math.round((worker.completed_tasks / worker.total_tasks) * 100)}%
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {!loading && !error && (
        <>
          <div className="card-grid">
            {wardStats.map((w) => {
              const totalReports = (w.partially_full_count || 0) + (w.overflowing_count || 0) + (w.damaged_count || 0) + (w.clean_count || 0);
              const cleanlinessScore = totalReports
                ? Math.round((w.clean_count / totalReports) * 100)
                : 0;
              return (
                <div className="card" key={w.ward}>
                  <h3>{w.ward}</h3>
                  <p className="metric">Total bins: {w.total_bins}</p>
                  <div className="badge-row">
                    <span className="badge badge-green">Clean: {w.clean_count || 0}</span>
                    <span className="badge badge-yellow">Partially Full: {w.partially_full_count || 0}</span>
                    <span className="badge badge-red">Overflowing: {w.overflowing_count || 0}</span>
                    <span className="badge" style={{ background: '#991b1b', color: 'white' }}>
                      Damaged: {w.damaged_count || 0}
                    </span>
                  </div>
                  <div className="progress-wrapper">
                    <span>Cleanliness score</span>
                    <div className="progress-bar">
                      <div className="progress-fill" style={{ width: `${cleanlinessScore}%` }} />
                    </div>
                    <span className="score-label">{cleanlinessScore}%</span>
                  </div>
                </div>
              );
            })}
          </div>

          {showDetailedReport && (
            <div className="detailed-report-section">
              <h3>Detailed Bin Report</h3>
              <div className="bin-report-grid">
                {bins.map((bin) => (
                  <div key={bin.id} className="bin-report-card">
                    <div className="bin-report-header">
                      <h4>{bin.location_name}</h4>
                      <span
                        className="status-badge"
                        style={{
                          backgroundColor: statusColor(bin.latest_status),
                          color: 'white',
                          padding: '4px 12px',
                          borderRadius: '12px',
                          fontSize: '0.85rem',
                          fontWeight: '600'
                        }}
                      >
                        {statusLabel(bin.latest_status)}
                      </span>
                      {bin.latest_status === 'clean' && (
                        <span style={{ 
                          marginLeft: '8px', 
                          color: '#16a34a', 
                          fontSize: '0.85rem',
                          fontWeight: '600'
                        }}>
                          ✓ Cleaned
                        </span>
                      )}
                    </div>
                    <div className="bin-report-details">
                      <p><strong>Ward:</strong> {bin.ward}</p>
                      <p><strong>QR Code:</strong> {bin.qr_code || 'N/A'}</p>
                      {bin.latest_reported_at && (
                        <p><strong>Last Reported:</strong> {new Date(bin.latest_reported_at).toLocaleString()}</p>
                      )}
                    </div>
                    {bin.latest_photo_url && (
                      <div className="bin-report-image">
                        <img
                          src={bin.latest_photo_url.startsWith('http') ? bin.latest_photo_url : `http://localhost:5000${bin.latest_photo_url}`}
                          alt={`${bin.location_name} - ${bin.latest_status}`}
                          onError={(e) => { e.target.style.display = 'none'; }}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default AdminDashboard;

