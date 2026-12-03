import { useLayoutEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';

import AdminSidebar from '../navegacion/AdminSidebar';
import BarraSuperiorAdmin from './BarraSuperiorAdmin';
import './AdminLayout.css';
import '../../styles/listview.css';

const AdminLayout = () => {
  const [collapsed, setCollapsed] = useState(false);

  /*
   * El panel administrativo siempre se muestra en modo claro.
   * Mientras está montado fija <html data-theme="light"> (sin tocar la
   * preferencia guardada de la landing) y, al salir, restaura el modo que
   * el usuario eligió en la landing.
   */
  useLayoutEffect(() => {
    const raiz = document.documentElement;

    raiz.setAttribute('data-tema-fijo', 'claro');
    raiz.setAttribute('data-theme', 'light');

    return () => {
      raiz.removeAttribute('data-tema-fijo');
      raiz.setAttribute('data-theme', localStorage.getItem('theme') || 'light');
    };
  }, []);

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