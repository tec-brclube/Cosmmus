import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { RequireAuth } from './auth/RequireAuth';
import { RequirePermissao } from './auth/RequirePermissao';
import { Casca } from './components/Casca';
import { LoginPage } from './pages/Login';
import { AuthCallbackPage } from './pages/AuthCallback';
import { InicioPage } from './pages/Inicio';
import { FormulariosPage } from './pages/Formularios';
import { RespostaPage } from './pages/Resposta';
import { WhatsappPage } from './pages/Whatsapp';
import { MensagensPage } from './pages/Mensagens';
import { UsuariosPage } from './pages/Usuarios';
import { FuncoesPage } from './pages/Funcoes';

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route
          element={
            <RequireAuth>
              <Casca />
            </RequireAuth>
          }
        >
          <Route index element={<InicioPage />} />
          <Route path="formularios" element={<RequirePermissao permissao={['formularios.ver']}><FormulariosPage /></RequirePermissao>} />
          <Route path="formularios/:id" element={<RequirePermissao permissao={['formularios.ver']}><RespostaPage /></RequirePermissao>} />
          <Route path="whatsapp" element={<RequirePermissao permissao={['config.whatsapp']}><WhatsappPage /></RequirePermissao>} />
          <Route path="mensagens" element={<RequirePermissao permissao={['config.mensagens', 'config.whatsapp']}><MensagensPage /></RequirePermissao>} />
          <Route path="usuarios" element={<RequirePermissao permissao={['config.usuarios.gerir']}><UsuariosPage /></RequirePermissao>} />
          <Route path="funcoes" element={<RequirePermissao permissao={['config.funcoes.gerir']}><FuncoesPage /></RequirePermissao>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
