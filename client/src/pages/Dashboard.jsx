import React from 'react';
import { useAuth } from "../components/context/AuthContext";
import { Navigate } from 'react-router-dom';
import CitizenDashboard from './dashboards/CitizenDashboard';
import VolunteerDashboard from './dashboards/VolunteerDashboard';
import WorkerDashboard from './dashboards/WorkerDashboard';
import SupervisorDashboard from './dashboards/SupervisorDashboard';
import AdminDashboard from './dashboards/AdminDashboard';

const Dashboard = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return <div>Loading...</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  switch (user.role) {
    case 'citizen':
      return <CitizenDashboard />;
    case 'volunteer':
      return <VolunteerDashboard />;
    case 'worker':
      return <WorkerDashboard />;
    case 'supervisor':
      return <SupervisorDashboard />;
    case 'admin':
      return <AdminDashboard />;
    default:
      return <div>Unknown role</div>;
  }
};

export default Dashboard;
