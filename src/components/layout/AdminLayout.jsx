import { useState } from 'react';
import { Outlet } from 'react-router-dom';

import AdminSidebar from '../navegacion/AdminSidebar';
import BarraSuperiorAdmin from './BarraSuperiorAdmin';
import './AdminLayout.css';
import '../../styles/listview.css';

const AdminLayout = () => {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className={`admin-layout ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <AdminSidebar
        collapsed={collapsed}
        setCollapsed={setCollapsed}
      />

      <main className="admin-content">
        {/* Barra superior común a todos los módulos (casita, notificaciones, tema y perfil) */}
        <BarraSuperiorAdmin />

        {/* Ocupa el alto restante para que las vistas sin scroll no se desborden */}
        <div className="admin-content-cuerpo">
          <Outlet />
        </div>
      </main>
    </div>
  );
};

export default AdminLayout;