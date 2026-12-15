import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { ProtectedRoute, RoleRoute } from './components/ProtectedRoute';
import Achievements from './pages/Achievements';
import Admin from './pages/Admin';
import Dashboard from './pages/Dashboard';
import Leaderboard from './pages/Leaderboard';
import Login from './pages/Login';
import MyTasks from './pages/MyTasks';
import NotFound from './pages/NotFound';
import Profile from './pages/Profile';
import ProjectDetail from './pages/ProjectDetail';
import ProjectForm from './pages/ProjectForm';
import Projects from './pages/Projects';
import Register from './pages/Register';
import TaskDetail from './pages/TaskDetail';
import TaskForm from './pages/TaskForm';
import Tasks from './pages/Tasks';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      <Route
        element={(
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        )}
      >
        <Route index element={<Dashboard />} />
        <Route path="projects" element={<Projects />} />
        <Route path="projects/new" element={<RoleRoute roles={['manager', 'admin']}><ProjectForm /></RoleRoute>} />
        <Route path="projects/:id" element={<ProjectDetail />} />
        <Route path="projects/:id/edit" element={<RoleRoute roles={['manager', 'admin']}><ProjectForm /></RoleRoute>} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="tasks/new" element={<RoleRoute roles={['manager', 'admin']}><TaskForm /></RoleRoute>} />
        <Route path="tasks/:id" element={<TaskDetail />} />
        <Route path="tasks/:id/edit" element={<RoleRoute roles={['manager', 'admin']}><TaskForm /></RoleRoute>} />
        <Route path="my-tasks" element={<MyTasks />} />
        <Route path="leaderboard" element={<Leaderboard />} />
        <Route path="achievements" element={<Achievements />} />
        <Route path="profile" element={<Profile />} />
        <Route path="admin" element={<RoleRoute roles={['admin']}><Admin /></RoleRoute>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
