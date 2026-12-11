import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { ClipboardList, LogOut, Menu, MessageCircle, MessageSquareText, ShieldCheck, Users, X, type LucideIcon } from 'lucide-react';
import type { Permissao } from '@cosmmus/shared';
import { useAuth, podeNa } from '../auth/AuthContext';
import { Avatar, cx } from './ui';
import { Marca } from './Marca';

export interface ItemMenu {
  para: string;
  rotulo: string;
  icone: LucideIcon;
  permissao: Permissao[];
}

/** O menu, na ordem. Cada item só aparece para quem pode (quem barra é a API). */
export const MENU: ItemMenu[] = [
  { para: '/formularios', rotulo: 'Formulários', icone: ClipboardList, permissao: ['formularios.ver'] },
  { para: '/whatsapp', rotulo: 'WhatsApp', icone: MessageCircle, permissao: ['config.whatsapp'] },
  { para: '/mensagens', rotulo: 'Mensagens', icone: MessageSquareText, permissao: ['config.mensagens', 'config.whatsapp'] },
  { para: '/usuarios', rotulo: 'Usuários', icone: Users, permissao: ['config.usuarios.gerir'] },
  { para: '/funcoes', rotulo: 'Funções', icone: ShieldCheck, permissao: ['config.funcoes.gerir'] },
];

export function Casca() {
  const { user, logout } = useAuth();
  const [aberto, setAberto] = useState(false);
  const local = useLocation();
  useEffect(() => setAberto(false), [local.pathname]);
  if (!user) return null;
  const itens = MENU.filter((i) => podeNa(user, ...i.permissao));

  const lateral = (
    <div className="flex h-full flex-col bg-brand-navy text-white">
      <div className="faixa-marca h-1" />
      <div className="px-6 pt-6 pb-8">
        <Marca />
        <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/50">Área administrativa</p>
      </div>
      <nav className="flex-1 px-3 space-y-1" aria-label="Principal">
        {itens.map(({ para, rotulo, icone: Icone }) => (
          <NavLink
            key={para}
            to={para}
            className={({ isActive }) =>
              cx(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors',
                isActive ? 'bg-white/10 text-white' : 'text-white/65 hover:text-white hover:bg-white/5',
              )
            }
          >
            <Icone size={18} aria-hidden="true" />
            {rotulo}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 p-4">
        <div className="flex items-center gap-3">
          <Avatar nome={user.nome} url={user.avatarUrl} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{user.nome}</p>
            <p className="truncate text-xs text-white/55">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/10"
            aria-label="Sair"
            title="Sair"
          >
            <LogOut size={18} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="nao-imprimir hidden lg:block fixed inset-y-0 left-0 w-64">{lateral}</aside>
      <div className="nao-imprimir lg:hidden sticky top-0 z-30 flex items-center justify-between bg-brand-navy px-4 py-3">
        <Marca />
        <button type="button" onClick={() => setAberto(true)} className="p-2 text-white" aria-label="Abrir menu">
          <Menu size={22} />
        </button>
      </div>
      {aberto && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/50" onClick={() => setAberto(false)} />
          <div className="absolute inset-y-0 left-0 w-72">{lateral}</div>
          <button type="button" onClick={() => setAberto(false)} className="absolute top-3 right-3 p-2 text-white" aria-label="Fechar menu">
            <X size={22} />
          </button>
        </div>
      )}
      <main className="px-4 py-6 sm:px-8 sm:py-8 max-w-6xl">
        <Outlet />
      </main>
    </div>
  );
}
