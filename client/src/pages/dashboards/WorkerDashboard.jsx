import React, { useEffect, useState } from 'react';
import axios from 'axios';

const WorkerDashboard = () => {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadTasks();
  }, []);

  const loadTasks = async () => {
    try {
      setLoading(true);
      const res = await axios.get('/api/tasks');
      setTasks(res.data);
    } catch (e) {
      setError('Failed to load tasks');
    } finally {
      setLoading(false);
    }
  };

  const [uploadingAfterPhoto, setUploadingAfterPhoto] = useState(null);

  const updateTaskStatus = async (taskId, status, afterPhotoUrl = null) => {
    try {
      const res = await axios.patch(`/api/tasks/${taskId}`, { status, after_photo_url: afterPhotoUrl });
      loadTasks();
      if (status === 'completed' && res.data.message) {
        setError(''); // Clear any errors
        alert('Task completed! Bin status has been updated to clean on the map.');
      }
    } catch (e) {
      setError('Failed to update task: ' + (e.response?.data?.error || e.message));
    }
  };

  const handleAfterPhotoUpload = async (taskId, file) => {
    try {
      setUploadingAfterPhoto(taskId);
      const formData = new FormData();
      formData.append('photo', file);
      const res = await axios.post('/api/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      await updateTaskStatus(taskId, 'completed', res.data.url);
    } catch (e) {
      setError('Failed to upload photo');
    } finally {
      setUploadingAfterPhoto(null);
    }
  };

  const getStatusColor = (status) => {
    if (status === 'completed') return '#16a34a';
    if (status === 'in_progress') return '#facc15';
    return '#6b7280';
  };

  return (
    <div>
      <h2>Worker Dashboard</h2>
      <p>View and update your assigned cleaning tasks</p>

      {loading && <p>Loading...</p>}
      {error && <p className="error">{error}</p>}

      <div className="tasks-list">
        <h3>My Tasks ({tasks.length})</h3>
        {tasks.length === 0 && !loading && (
          <p>No tasks assigned to you yet</p>
        )}
        {tasks.map((task) => (
          <div key={task.id} className="task-card">
            <div className="task-header">
              <h4>{task.location_name}</h4>
              <span
                className="status-badge"
                style={{ backgroundColor: getStatusColor(task.status) }}
              >
                {task.status.replace('_', ' ')}
              </span>
            </div>
            <p><strong>Ward:</strong> {task.ward}</p>
            <p><strong>Assigned by:</strong> {task.assigned_by_name}</p>
            {task.notes && <p><strong>Notes:</strong> {task.notes}</p>}
            <p><strong>Priority:</strong> <span style={{ 
              color: task.priority === 'high' ? '#dc2626' : task.priority === 'medium' ? '#facc15' : '#6b7280',
              fontWeight: '600'
            }}>{task.priority.toUpperCase()}</span></p>
            {task.after_photo_url && (
              <div style={{ marginTop: '10px' }}>
                <p><strong>After-cleaning photo:</strong></p>
                <img
                  src={task.after_photo_url.startsWith('http') ? task.after_photo_url : `http://localhost:5000${task.after_photo_url}`}
                  alt="After cleaning"
                  style={{ maxWidth: '200px', borderRadius: '8px', marginTop: '5px' }}
                />
              </div>
            )}
            <div className="task-actions">
              {task.status === 'pending' && (
                <button onClick={() => updateTaskStatus(task.id, 'in_progress')}>
                  Start Task
                </button>
              )}
              {task.status === 'in_progress' && (
                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem' }}>
                    Upload after-cleaning photo:
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleAfterPhotoUpload(task.id, file);
                      }}
                      disabled={uploadingAfterPhoto === task.id}
                      style={{ marginLeft: '0.5rem' }}
                    />
                  </label>
                  {uploadingAfterPhoto === task.id && <span>Uploading...</span>}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default WorkerDashboard;

