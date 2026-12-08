import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from 'react-router-dom';

import MainNavbar from '../components/navegacion/MainNavbar';
import ScrollToTop from '../components/navegacion/ScrollToTop';
import AdminLayout from '../components/layout/AdminLayout';

import TerminosCondiciones from '../features/usuarios/components/TerminosCondiciones';

// Ventas y catálogo
import Inicio from '../features/ventas/components/Inicio';
import Catalogo from '../features/ventas/components/catalogo';
import Ventas from '../features/ventas/components/Ventas';
import Carrito from '../features/ventas/components/Carrito';
import CarritoDrawer from '../features/ventas/components/CarritoDrawer';
import Licencias from '../features/ventas/components/Licencias';

import Productos from '../features/control-de-existencias/components/Productos';
import Categorias from '../features/control-de-existencias/components/Categorias';
import Subcategorias from '../features/control-de-existencias/components/Subcategorias';

import Devoluciones from '../features/ventas/components/Devoluciones';

// Dashboard
import Dashboard from '../features/dashboard/components/Dashboard';

// Compras
import Compras from '../features/compras/components/Compras';
import ComprasInsumos from '../features/compras/components/ComprasInsumos';
import Proveedores from '../features/compras/components/Proveedores';

// Inventario
import Insumos from '../features/control-de-existencias/components/Insumos';
import CategoriaInsumos from '../features/control-de-existencias/components/CategoriaInsumos';
import BajasInsumos from '../features/control-de-existencias/components/BajasInsumos';

// Procesos
import Produccion from '../features/produccion/components/Produccion';

// Administración
import Empleados from '../features/empleados/components/Empleados';
import Clientes from '../features/clientes/components/Clientes';
import Usuarios from '../features/usuarios/components/Usuarios';
import Roles from '../features/config/components/Roles';

// Cuenta y autenticación
import InicioSesion from '../features/usuarios/components/InicioSesion';
import Registro from '../features/usuarios/components/Registro';
import RecuperarContrasena from '../features/usuarios/components/RecuperarContrasena';
import RestablecerContrasena from '../features/usuarios/components/RestablecerContrasena';
import ActivarCuenta from '../features/usuarios/components/ActivarCuenta';
import Perfil from '../features/usuarios/components/Perfil';
import RutaProtegida from '../features/usuarios/components/RutaProtegida';


const AppRoutes = () => {
  return (
    <BrowserRouter>
      {/* Cada página nueva empieza arriba (excepto atrás/adelante y anclas #) */}
      <ScrollToTop />

      <Routes>

        {/* ========================================= */}
        {/* RUTAS PÚBLICAS                            */}
        {/* ========================================= */}

        <Route
          path="/inicio"
          element={
            <>
              <MainNavbar />
              <Inicio />
            </>
          }
        />

        <Route
          path="/terminos-y-condiciones"
          element={<TerminosCondiciones />}
        />

        <Route
          path="/catalogo"
          element={
            <>
              <MainNavbar />
              <Catalogo />
            </>
          }
        />

        {/* Vista dedicada de Checkout (accesible en /checkout y /carrito, compatible con retorno MP) */}
        <Route
          path="/carrito"
          element={
            <>
              <MainNavbar />
              <Carrito />
            </>
          }
        />

        <Route
          path="/checkout"
          element={
            <>
              <MainNavbar />
              <Carrito />
            </>
          }
        />

        <Route
          path="/iniciar-sesion"
          element={<Navigate to="/cuenta/inicio-sesion" replace />}
        />

        <Route
          path="/registro"
          element={<Navigate to="/cuenta/registro" replace />}
        />

        <Route
          path="/licencias"
          element={
            <>
              <MainNavbar />
              <Licencias />
            </>
          }
        />

        <Route
          path="/cuenta/inicio-sesion"
          element={<InicioSesion />}
        />

        <Route
          path="/cuenta/registro"
          element={<Registro />}
        />

        <Route
          path="/cuenta/recuperar-contrasena"
          element={<RecuperarContrasena />}
        />

        <Route
          path="/cuenta/restablecer-contrasena"
          element={<RestablecerContrasena />}
        />

        <Route
          path="/activar-cuenta"
          element={<ActivarCuenta />}
        />


        {/* ========================================= */}
        {/* PERFIL CON SESIÓN ACTIVA                  */}
        {/* ========================================= */}

        <Route element={<RutaProtegida />}>
          <Route
            path="/cuenta/perfil"
            element={
              <>
                <MainNavbar />
                <Perfil />
              </>
            }
          />
        </Route>


        {/* ========================================= */}
        {/* ÁREA ADMINISTRATIVA                       */}
        {/* ========================================= */}

        <Route
          element={<RutaProtegida soloAdministrativo />}
        >
          <Route element={<AdminLayout />}>

            {/* Dashboard */}

            <Route
              element={
                <RutaProtegida permiso="Dashboard" />
              }
            >
              <Route
                path="/dashboard"
                element={<Dashboard />}
              />
            </Route>


            {/* Ventas */}

            <Route
              element={
                <RutaProtegida permiso="Ventas" />
              }
            >
              <Route
                path="/ventas"
                element={<Ventas />}
              />
            </Route>


            {/* Productos */}

            <Route
              element={
                <RutaProtegida permiso="Productos" />
              }
            >
              <Route
                path="/productos"
                element={<Productos />}
              />
            </Route>


            {/* Categorías */}

            <Route
              element={
                <RutaProtegida permiso="Categoria" />
              }
            >
              <Route
                path="/categorias"
                element={<Categorias />}
              />

              <Route
                path="/inventario/categoria-insumos"
                element={<CategoriaInsumos />}
              />
            </Route>


            {/* Subcategorías */}

            <Route
              element={
                <RutaProtegida permiso="SubCategoria" />
              }
            >
              <Route
                path="/subcategorias"
                element={<Subcategorias />}
              />
            </Route>


            {/* Compras */}

            <Route
              element={
                <RutaProtegida permiso="Compras" />
              }
            >
              <Route
                path="/compras"
                element={<Compras />}
              />

              <Route
                path="/compras-insumos"
                element={<ComprasInsumos />}
              />
            </Route>


            {/* Proveedores */}

            <Route
              element={
                <RutaProtegida permiso="Proveedores" />
              }
            >
              <Route
                path="/proveedores"
                element={<Proveedores />}
              />
            </Route>


            {/* Bajas de insumos */}

            <Route
              element={
                <RutaProtegida permiso="Bajas Insumos" />
              }
            >
              <Route
                path="/inventario/bajas-insumos"
                element={<BajasInsumos />}
              />
            </Route>


            {/* Devoluciones */}

            <Route
              element={
                <RutaProtegida permiso="Devoluciones" />
              }
            >
              <Route
                path="/devoluciones"
                element={<Devoluciones />}
              />
            </Route>


            {/* Insumos */}

            <Route
              element={
                <RutaProtegida permiso="Insumos" />
              }
            >
              <Route
                path="/inventario/insumos"
                element={<Insumos />}
              />
            </Route>


            {/* Producción */}

            <Route
              element={
                <RutaProtegida permiso="Orden de Produccion" />
              }
            >
              <Route
                path="/procesos/produccion"
                element={<Produccion />}
              />
            </Route>


            {/* Empleados */}

            <Route
              element={
                <RutaProtegida permiso="Empleados" />
              }
            >
              <Route
                path="/administracion/empleados"
                element={<Empleados />}
              />
            </Route>


            {/* Clientes */}

            <Route
              element={
                <RutaProtegida permiso="Clientes" />
              }
            >
              <Route
                path="/administracion/clientes"
                element={<Clientes />}
              />
            </Route>


            {/* Usuarios */}

            <Route
              element={
                <RutaProtegida permiso="Usuarios" />
              }
            >
              <Route
                path="/administracion/usuarios"
                element={<Usuarios />}
              />
            </Route>


            {/* Roles */}

            <Route
              element={
                <RutaProtegida permiso="Roles" />
              }
            >
              <Route
                path="/administracion/roles"
                element={<Roles />}
              />
            </Route>

          </Route>
        </Route>


        {/* ========================================= */}
        {/* REDIRECCIONES                             */}
        {/* ========================================= */}

        <Route
          path="/"
          element={<Navigate to="/inicio" replace />}
        />

        <Route
          path="*"
          element={<Navigate to="/inicio" replace />}
        />

      </Routes>
      <CarritoDrawer />
    </BrowserRouter>
  );
};

export default AppRoutes;