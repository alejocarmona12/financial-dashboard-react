import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
  useLocation,
} from "react-router-dom";
import "./styles/variables.css";
import "./styles/global.css";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Facturacion from "./pages/Facturacion";
import Register from "./pages/Register";
import FuelExpenses from "./pages/Combustible";
import OrdenesCompra from "./pages/OrdenesCompra";
import FinancialRecordsPage from "./pages/FinancialRecordsPage";
import AppShell from "./components/Layout/AppShell";
import Presupuestos from "./pages/Presupuestos";
import Configuracion from "./pages/Configuracion";
import Trabajos from "./pages/Trabajos";
import Importar from "./pages/Importar";
import Cobros from "./pages/Cobros";
import Taller from "./pages/Taller";
import Mantenimiento from "./pages/Mantenimiento";
import Compras from "./pages/Compras";
import Impuestos from "./pages/Impuestos";
import Banco from "./pages/Banco";
import PanelContador from "./pages/PanelContador";
import PanelMantenimiento from "./pages/PanelMantenimiento";
import Rentabilidad from "./pages/Rentabilidad";
import { FeedbackProvider } from "./components/ui";
import NotFound from "./pages/NotFound";
import { clearSession, getSessionState } from "./utils/session";
import { inicioPara, leerSesion, puedeVerRuta } from "./utils/permisos";
import CambiarPassword from "./pages/CambiarPassword";
import type { ReactElement } from "react";


// Protege las pantallas internas: sin sesión, o con la sesión vencida, vuelve al login.
// Con contraseña temporal, primero hay que cambiarla.
const ProtectedRoute = () => {
  const state = getSessionState();
  const { pathname } = useLocation();
  if (state === "valid") {
    if (leerSesion().debeCambiarPassword && pathname !== "/cambiar-password") return <Navigate to="/cambiar-password" replace />;
    return <Outlet />;
  }
  if (state === "expired") clearSession();
  return <Navigate to={state === "expired" ? "/?sesion=expirada" : "/"} replace />;
};

// Cada rol entra solo a sus pantallas; si escribe otra dirección, vuelve a su inicio.
const RutaPorRol = () => {
  const { pathname } = useLocation();
  return puedeVerRuta(pathname) ? <Outlet /> : <Navigate to={inicioPara()} replace />;
};

// Si ya hay una sesión activa, el login y el registro llevan directo al inicio del rol.
const PublicOnly = ({ children }: { children: ReactElement }) =>
  getSessionState() === "valid" ? <Navigate to={inicioPara()} replace /> : children;

function App() {
  return (
    <FeedbackProvider>
    <BrowserRouter>
      <Routes>
        {/* RUTAS PÚBLICAS */}
        <Route path="/" element={<PublicOnly><Login /></PublicOnly>} />
        <Route path="/register" element={<PublicOnly><Register /></PublicOnly>} />

        {/* RUTAS PROTEGIDAS (Agrupadas dentro del protector) */}
        <Route element={<ProtectedRoute />}>
          <Route path="/cambiar-password" element={<CambiarPassword />} />
          <Route element={<AppShell />}>
          <Route element={<RutaPorRol />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/presupuestos" element={<Presupuestos />} />
            <Route path="/trabajos" element={<Trabajos />} />
            <Route path="/taller" element={<Taller />} />
            <Route path="/cobros" element={<Cobros />} />
            <Route path="/configuracion" element={<Configuracion />} />
            <Route path="/facturacion" element={<Facturacion />} />
            {/* El detalle de facturas quedó integrado en Facturación. */}
            <Route path="/facturas" element={<Navigate to="/facturacion" replace />} />
            <Route path="/gastos-combustible" element={<FuelExpenses />} />
            <Route path="/mantenimiento" element={<Mantenimiento />} />
            <Route path="/compras" element={<Compras />} />
            <Route path="/impuestos" element={<Impuestos />} />
            <Route path="/banco" element={<Banco />} />
            <Route path="/panel-contador" element={<PanelContador />} />
            <Route path="/panel-mantenimiento" element={<PanelMantenimiento />} />
            <Route path="/rentabilidad" element={<Rentabilidad />} />
            <Route path="/ordenes-compra" element={<OrdenesCompra />} />
            <Route path="/importar" element={<Importar />} />
            <Route path="/ingresos" element={<FinancialRecordsPage type="income" />} />
            <Route path="/gastos" element={<FinancialRecordsPage type="expense" />} />
            {/* Direcciones desconocidas: con sesión, página de "no encontrada"; sin sesión, al login. */}
            <Route path="*" element={<NotFound />} />
          </Route>
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
    </FeedbackProvider>
  );
}

export default App;
