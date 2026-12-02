
import AppRoutes from './routes/AppRoutes';
import IdiomaProvider from './context/IdiomaProvider';
import CarritoProvider from './context/CarritoProvider';

function App() {
  // IdiomaProvider entrega el idioma (ES/EN) y CarritoProvider comparte el Drawer + Checkout
  return (
    <IdiomaProvider>
      <CarritoProvider>
        <AppRoutes />
      </CarritoProvider>
    </IdiomaProvider>
  );
}

export default App;
