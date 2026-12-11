import React from 'react';
import { Facebook, Instagram, Linkedin, LockKeyhole } from 'lucide-react';
import { ViewState } from '../types';
import { Logo } from './Logo';
import { pathFromView, isPlainLeftClick } from '../routes';

/** Área administrativa (api/apps/web). Sem o endereço, o botão não aparece. */
const ADMIN_URL = ((import.meta.env.VITE_ADMIN_URL as string | undefined) || '').replace(/\/$/, '');

interface FooterProps {
  onViewChange: (view: ViewState) => void;
}

const Footer: React.FC<FooterProps> = ({ onViewChange }) => {
  /**
   * Links do rodapé são endereços reais, para que o buscador consiga segui-los;
   * o clique comum navega pela própria SPA, sem recarregar a página.
   */
  const handleNav = (event: React.MouseEvent<HTMLAnchorElement>, view: ViewState) => {
    if (!isPlainLeftClick(event)) return;
    event.preventDefault();
    onViewChange(view);
  };

  return (
    <footer className="bg-transparent border-t border-white/10 pt-20 pb-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 mb-16">
          
          {/* Brand */}
          <div className="lg:col-span-4 flex flex-col items-start text-left">
             <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12">
                    <Logo />
                </div>
                <div className="flex flex-col text-left">
                    <span className="font-black text-2xl tracking-tight text-white leading-none">COSMMUS</span>
                    <span className="text-[10px] font-bold uppercase tracking-[0.35em] text-white/80 leading-none mt-1">Business</span>
                </div>
            </div>
            <p className="text-white/85 text-base leading-relaxed mb-8 max-w-sm">
              Desenvolvendo negócios, potencializando pessoas e criando o futuro através de gestão estratégica e inovação.
            </p>
            <div className="flex space-x-6">
              <a href="https://www.instagram.com/cosmmus.business" target="_blank" rel="noopener noreferrer" className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center text-white hover:bg-brand-pink hover:scale-110 transition-all duration-300"><Instagram size={20} /></a>
              <a href="https://www.linkedin.com/company/cosmmus/" target="_blank" rel="noopener noreferrer" className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center text-white hover:bg-brand-cyan hover:text-brand-dark hover:scale-110 transition-all duration-300"><Linkedin size={20} /></a>
              <a href="https://www.facebook.com/share/1DpoLCTWET/?mibextid=wwXIfr" target="_blank" rel="noopener noreferrer" className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center text-white hover:bg-blue-600 hover:scale-110 transition-all duration-300"><Facebook size={20} /></a>
            </div>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-12 w-full">
            {/* Links 1 */}
            <div className="text-left">
              <h4 className="text-white font-bold mb-6 uppercase tracking-widest text-xs">A Empresa</h4>
              <ul className="space-y-4 text-sm text-white/85">
                <li><a href={pathFromView('about', null)} onClick={(event) => handleNav(event, 'about')} className="hover:text-brand-cyan transition-colors">Sobre Nós</a></li>
                <li><a href={pathFromView('about', null)} onClick={(event) => handleNav(event, 'about')} className="hover:text-brand-cyan transition-colors">Manifesto</a></li>
                <li><a href={pathFromView('cases', null)} onClick={(event) => handleNav(event, 'cases')} className="hover:text-brand-cyan transition-colors">Cases</a></li>
                <li><a href={pathFromView('contact', null)} onClick={(event) => handleNav(event, 'contact')} className="hover:text-brand-cyan transition-colors">Trabalhe Conosco</a></li>
              </ul>
            </div>

            {/* Links 2 */}
            <div className="text-left">
              <h4 className="text-white font-bold mb-6 uppercase tracking-widest text-xs">Soluções</h4>
              <ul className="space-y-4 text-sm text-white/85">
                <li><a href={pathFromView('services', null)} onClick={(event) => handleNav(event, 'services')} className="hover:text-brand-cyan transition-colors">Consultoria</a></li>
                <li><a href={pathFromView('coop', null)} onClick={(event) => handleNav(event, 'coop')} className="hover:text-brand-cyan transition-colors">Cosmmus Coop</a></li>
                <li><a href={pathFromView('services', null)} onClick={(event) => handleNav(event, 'services')} className="hover:text-brand-cyan transition-colors">Finanças & Vórtex</a></li>
                <li><a href={pathFromView('services', null)} onClick={(event) => handleNav(event, 'services')} className="hover:text-brand-cyan transition-colors">Sustentabilidade</a></li>
                <li><a href={pathFromView('services', null)} onClick={(event) => handleNav(event, 'services')} className="hover:text-brand-cyan transition-colors">Treinamentos</a></li>
              </ul>
            </div>

            {/* Newsletter */}
            <div className="flex flex-col items-start text-left">
              <h4 className="text-white font-bold mb-6 uppercase tracking-widest text-xs">Boletim Cosmmus</h4>
              <p className="text-white/85 text-sm mb-6">Receba insights semanais sobre gestão e futuro.</p>
              <div className="flex flex-col gap-3 w-full max-w-xs">
                <input 
                  type="email" 
                  placeholder="Seu e-mail corporativo" 
                  className="bg-white/5 border border-white/10 text-white px-4 py-3 rounded-lg text-sm w-full focus:outline-none focus:border-brand-pink focus:bg-white/10 transition-all"
                />
                <button className="bg-white text-brand-dark px-4 py-3 rounded-lg font-bold hover:bg-brand-cyan transition-colors text-sm uppercase tracking-wide">
                  Assinar
                </button>
              </div>
            </div>
          </div>

        </div>

        <div className="border-t border-white/5 pt-8 flex flex-col md:flex-row justify-between items-center text-xs text-white/70">
          <p>&copy; {new Date().getFullYear()} COSMMUS Business. Todos os direitos reservados.</p>
          <div className="flex flex-wrap justify-center gap-x-8 gap-y-3 mt-4 md:mt-0 items-center">
            <a href="#" className="hover:text-white transition-colors">Política de Privacidade</a>
            <a href="#" className="hover:text-white transition-colors">Termos de Uso</a>
            {ADMIN_URL && (
              <a
                href={ADMIN_URL}
                className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 font-semibold text-white/80 hover:border-brand-cyan hover:text-brand-cyan transition-colors"
              >
                <LockKeyhole size={14} aria-hidden="true" />
                Área administrativa
              </a>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;