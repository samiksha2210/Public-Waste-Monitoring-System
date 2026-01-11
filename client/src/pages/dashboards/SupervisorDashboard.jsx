import React, { useEffect, useState } from 'react';
import axios from 'axios';

const SupervisorDashboard = () => {
  const [reports, setReports] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedReport, setSelectedReport] = useState(null);
  const [selectedWorker, setSelectedWorker] = useState('');
  const [taskPriority, setTaskPriority] = useState('medium');
  const [taskNotes, setTaskNotes] = useState('');
  const [tasks, setTasks] = useState([]);

  useEffect(() => {
    loadData();
    loadTasks();
  }, []);

  const loadTasks = async () => {
    try {
      const res = await axios.get('/api/tasks');
      setTasks(res.data);
    } catch (e) {
      console.error('Failed to load tasks');
    }
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [reportsRes, workersRes] = await Promise.all([
        axios.get('/api/reports'),
        axios.get('/api/users/workers')
      ]);
      setReports(reportsRes.data);
      setWorkers(workersRes.data);
    } catch (e) {
      setError('Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  const assignTask = async () => {
    if (!selectedReport || !selectedWorker) {
      setError('Please select a report and worker');
      return;
    }
    try {
      await axios.post('/api/tasks', {
        bin_id: selectedReport.bin_id,
        report_id: selectedReport.id,
        assigned_to: selectedWorker,
        priority: taskPriority,
        notes: taskNotes
      });
      setSelectedReport(null);
      setSelectedWorker('');
      setTaskPriority('medium');
      setTaskNotes('');
      loadData();
      loadTasks();
    } catch (e) {
      setError('Failed to assign task');
    }
  };

  const reassignTask = async (taskId, newWorkerId, newPriority) => {
    try {
      await axios.patch(`/api/tasks/${taskId}/reassign`, {
        assigned_to: newWorkerId,
        priority: newPriority
      });
      loadTasks();
    } catch (e) {
      setError('Failed to reassign task');
    }
  };

  return (
    <div>
      <h2>Supervisor Dashboard</h2>
      <p>Assign cleaning tasks to workers based on verified reports</p>

      {loading && <p>Loading...</p>}
      {error && <p className="error">{error}</p>}

      {selectedReport && (
        <div className="modal-overlay">
          <div className="modal-card">
            <h3>Assign Task</h3>
            <p><strong>Location:</strong> {selectedReport.location_name}</p>
            <p><strong>Status:</strong> {selectedReport.status}</p>
            <div className="form-row">
              <label>Assign to Worker</label>
              <select value={selectedWorker} onChange={(e) => setSelectedWorker(e.target.value)}>
                <option value="">Select worker</option>
                {workers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.email})
                  </option>
                ))}
              </select>
            </div>
            <div className="form-row">
              <label>Priority</label>
              <select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value)}>
                <option value="high">High (Overflowing)</option>
                <option value="medium">Medium (Partially Full)</option>
                <option value="low">Low (Damaged/Clean)</option>
              </select>
            </div>
            <div className="form-row">
              <label>Notes</label>
              <textarea
                value={taskNotes}
                onChange={(e) => setTaskNotes(e.target.value)}
                placeholder="Additional instructions..."
              />
            </div>
            <div className="modal-actions">
              <button onClick={assignTask}>Assign Task</button>
              <button onClick={() => setSelectedReport(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      <div className="tasks-list" style={{ marginTop: '2rem' }}>
        <h3>Active Tasks ({tasks.length})</h3>
        {tasks.map((task) => {
          const hoursSinceAssigned = task.assigned_at 
            ? Math.round((new Date() - new Date(task.assigned_at)) / (1000 * 60 * 60))
            : 0;
          const isDelayed = hoursSinceAssigned > 24;
          
          return (
            <div key={task.id} className="task-card" style={{ borderLeft: isDelayed ? '4px solid #dc2626' : 'none' }}>
              <div className="task-header">
                <h4>{task.location_name}</h4>
                <span style={{ 
                  color: task.priority === 'high' ? '#dc2626' : task.priority === 'medium' ? '#facc15' : '#6b7280',
                  fontWeight: '600'
                }}>{task.priority.toUpperCase()}</span>
              </div>
              <p><strong>Status:</strong> {task.status.replace('_', ' ')}</p>
              <p><strong>Assigned to:</strong> {task.assigned_to_name}</p>
              <p><strong>Hours since assigned:</strong> {hoursSinceAssigned} {isDelayed && <span style={{ color: '#dc2626' }}>(DELAYED)</span>}</p>
              <div className="task-actions">
                <select
                  onChange={(e) => reassignTask(task.id, e.target.value, task.priority)}
                  defaultValue=""
                >
                  <option value="">Reassign to...</option>
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>

      <div className="reports-list">
        <h3>Verified Reports ({reports.length})</h3>
        {reports.map((report) => (
          <div key={report.id} className="report-card">
            <div className="report-header">
              <h4>{report.location_name}</h4>
              <span className={`status-badge status-${report.status}`}>
                {report.status}
              </span>
            </div>
            <p><strong>Ward:</strong> {report.ward}</p>
            <p><strong>Reporter:</strong> {report.reporter_name || 'Anonymous'}</p>
            {report.photo_url && (
              <img
                src={report.photo_url.startsWith('http') ? report.photo_url : `http://localhost:5000${report.photo_url}`}
                alt="Report photo"
                style={{ maxWidth: '200px', marginTop: '10px', borderRadius: '8px' }}
              />
            )}
            <button onClick={() => setSelectedReport(report)}>Assign Task</button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default SupervisorDashboard;

