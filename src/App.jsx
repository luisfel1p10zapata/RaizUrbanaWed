
import AppRoutes from './routes/AppRoutes';
import IdiomaProvider from './context/IdiomaProvider';

function App() {
  // IdiomaProvider entrega el idioma (ES/EN) a la navbar pública y a la landing
  return (
    <IdiomaProvider>
      <AppRoutes />
    </IdiomaProvider>
  );
}

export default App;
