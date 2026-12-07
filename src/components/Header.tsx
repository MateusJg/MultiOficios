import React, { useState } from 'react';
import { 
  HardHat, 
  MapPin, 
  Briefcase, 
  ShieldAlert, 
  Bell, 
  Lock, 
  ChevronDown, 
  X, 
  CheckCircle2, 
  Clock, 
  DollarSign,
  User,
  MessageSquare, Menu, Map, Download
} from 'lucide-react';
import { LocationCoordinates, NotificationItem, WorkContract, ActiveUserProfile } from '../types';
import { Database, CheckCircle2 as CheckIcon } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  userLocation: LocationCoordinates;
  onChangeLocationClick: () => void;
  onOpenContractsClick: () => void;
  onOpenColaboratorPortalClick: () => void;
  onOpenAdminClick: () => void;
  onOpenMapClick: () => void;
  onOpenDockerDocsClick?: () => void;
  onOpenProfileModal?: () => void;
  onSelectClientMode?: () => void;
  onOpenInboxModal?: () => void;
  activeProfile?: ActiveUserProfile;
  isAdminAuthenticated?: boolean;
  activeContractsCount: number;
  notifications: NotificationItem[];
  onMarkNotificationAsRead: (id: string) => void;
  onSelectContractFromNotification: (contractId?: string) => void;
  isDatabaseConnected?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  userLocation,
  onChangeLocationClick,
  onOpenContractsClick,
  onOpenColaboratorPortalClick,
  onOpenAdminClick,
  onOpenMapClick,
  onOpenProfileModal,
  onSelectClientMode,
  onOpenInboxModal,
  activeProfile = { role: 'cliente', name: 'Cliente' },
  isAdminAuthenticated = false,
  activeContractsCount,
  notifications,
  onMarkNotificationAsRead,
  onSelectContractFromNotification,
  isDatabaseConnected = false,
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-stone-200 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between min-h-[4.5rem] py-2 gap-x-2 sm:gap-x-4 gap-y-2">
          
          {/* Logo & Brand */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-amber-600 to-amber-500 flex items-center justify-center text-white shadow-md shadow-amber-500/20">
              <HardHat className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg sm:text-2xl font-black tracking-tight text-stone-900">
                  Multi<span className="text-amber-600">Oficios</span>
                </span>
                <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 uppercase tracking-wider">
                  BOGOTÁ D.C.
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-stone-500 font-medium hidden 2xl:block">
                Plataforma de Técnicos y Operarios de Oficios Varios con Geolocalización
              </p>
            </div>
          </div>

          <button type="button" className="xl:hidden p-2.5 rounded-xl border border-stone-200" aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={mobileMenuOpen} aria-controls="mf-mobile-menu" onClick={() => setMobileMenuOpen(v => !v)}>{mobileMenuOpen ? <X className="w-6 h-6"/> : <Menu className="w-6 h-6"/>}</button>
          {/* Action Navigation Buttons */}
          <div className="hidden xl:flex flex-wrap items-center justify-end gap-2 sm:gap-2.5 ml-auto">
            {/* Mobile Location button */}
            <button
              onClick={onChangeLocationClick}
              className="xl:hidden p-2 rounded-lg text-stone-600 hover:bg-stone-100 cursor-pointer"
              title="Cambiar Ubicación"
            >
              <MapPin className="w-5 h-5 text-amber-600" />
            </button>

            {/* Database connection status badge */}
            <div 
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border ${
                isDatabaseConnected 
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                  : 'bg-stone-50 text-stone-500 border-stone-200'
              }`}
              title={isDatabaseConnected ? "Base de datos conectada (datos persistentes en tiempo real)" : "Conectando con el servidor..."}
            >
              <div className={`w-2 h-2 rounded-full ${isDatabaseConnected ? 'bg-emerald-500 animate-pulse' : 'bg-stone-400'}`} />
              <Database className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">
                {isDatabaseConnected ? 'Base de datos conectada' : 'Conectando DB'}
              </span>
            </div>

            {/* Dos modos visibles; el modo activo se resalta */}
            <div role="group" aria-label="Seleccionar modo de uso" className="inline-flex items-center gap-1 rounded-xl border border-blue-100 bg-blue-50 p-1">
              <button type="button" onClick={onSelectClientMode} aria-pressed={activeProfile.role === 'cliente'}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${activeProfile.role === 'cliente' ? 'bg-blue-600 text-white shadow-sm' : 'text-blue-900 hover:bg-white'}`}>
                <User className="w-4 h-4" /> Modo Cliente
              </button>
              <button type="button" onClick={onOpenProfileModal} aria-pressed={activeProfile.role === 'colaborador'}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${activeProfile.role === 'colaborador' ? 'bg-orange-500 text-white shadow-sm' : 'text-blue-900 hover:bg-white'}`}>
                <HardHat className="w-4 h-4" /> Modo Técnico
              </button>
            </div>
            {activeProfile.role === 'colaborador' && <button id="btn-collaborator-inbox" onClick={onOpenInboxModal} className="rounded-xl bg-amber-500 p-2 text-stone-950" title="Mensajes"><MessageSquare className="w-4 h-4" /></button>}

            {/* PWA Install Button */}
            <PWAInstallButton variant="header" />

            {/* Admin Web button (Password Protected) */}
            <button
              id="btn-admin-panel"
              onClick={onOpenAdminClick}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 hover:text-stone-900 bg-stone-100 hover:bg-stone-200/80 rounded-xl transition cursor-pointer border border-stone-200/60"
              title="Panel Administrativo Web (Acceso protegido por contraseña)"
            >
              {isAdminAuthenticated ? (
                <ShieldAlert className="w-4 h-4 text-amber-600" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-stone-500" />
              )}
              <span className="hidden xl:inline">Admin Web</span>
            </button>

            {/* Notifications Dropdown */}
            <div className="relative">
              <button
                id="btn-notifications-bell"
                onClick={() => setShowNotifications(!showNotifications)}
                className="relative p-2 rounded-xl text-stone-600 hover:bg-stone-100 transition cursor-pointer"
                title="Notificaciones"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-stone-200 py-3 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="px-4 pb-2 border-b border-stone-100 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-stone-900">Notificaciones</span>
                      <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full">
                        {unreadCount} nuevas
                      </span>
                    </div>
                    <button
                      onClick={() => setShowNotifications(false)}
                      className="text-stone-400 hover:text-stone-600 p-1 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y divide-stone-100">
                    {notifications.map((notif) => (
                      <div
                        key={notif.id}
                        onClick={() => {
                          onMarkNotificationAsRead(notif.id);
                          if (notif.contractId) {
                            onSelectContractFromNotification(notif.contractId);
                            setShowNotifications(false);
                          }
                        }}
                        className={`p-3 hover:bg-stone-50 transition cursor-pointer ${
                          !notif.read ? 'bg-amber-50/40' : ''
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="mt-0.5">
                            {notif.type === 'contract' && (
                              <Clock className="w-4 h-4 text-amber-600" />
                            )}
                            {notif.type === 'payment' && (
                              <DollarSign className="w-4 h-4 text-emerald-600" />
                            )}
                            {notif.type === 'chat' && (
                              <CheckCircle2 className="w-4 h-4 text-blue-600" />
                            )}
                          </div>
                          <div className="flex-1 text-xs">
                            <div className="font-semibold text-stone-900 flex justify-between">
                              <span>{notif.title}</span>
                              <span className="text-[10px] text-stone-400 font-normal">{notif.timestamp}</span>
                            </div>
                            <p className="text-stone-600 mt-0.5 line-clamp-2">{notif.message}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Historial de obras Button (with counter badge) */}
            <button
              id="btn-my-contracts"
              onClick={onOpenContractsClick}
              className="relative inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold text-stone-800 bg-white hover:bg-stone-100 border border-stone-300 rounded-xl shadow-xs transition cursor-pointer"
            >
              <Briefcase className="w-4 h-4 text-amber-600" />
              <span className="hidden 2xl:inline">Historial de obras</span>
              <span className="2xl:hidden">Obras</span>
              {activeContractsCount > 0 && (
                <span className="bg-amber-500 text-white font-extrabold text-[11px] px-1.5 py-0.2 rounded-full">
                  {activeContractsCount}
                </span>
              )}
            </button>

          </div>
        </div>
        {mobileMenuOpen && <nav id="mf-mobile-menu" aria-label="Menú móvil" className="xl:hidden border-t border-stone-200 py-3 grid grid-cols-1 gap-1 bg-white">
          <button type="button" className="text-left px-4 py-3 rounded-xl hover:bg-blue-50 font-semibold flex gap-3 items-center" onClick={() => {onOpenMapClick();setMobileMenuOpen(false)}}><Map className="w-5 h-5"/> Ver técnicos en el mapa</button>
          <button type="button" className="text-left px-4 py-3 rounded-xl hover:bg-blue-50 font-semibold flex gap-3 items-center" onClick={() => {onChangeLocationClick();setMobileMenuOpen(false)}}><MapPin className="w-5 h-5"/> Cambiar ubicación</button>
          <div className="grid grid-cols-2 gap-2 px-3 py-2" role="group" aria-label="Seleccionar modo de uso">
            <button type="button" aria-pressed={activeProfile.role === 'cliente'} onClick={() => {onSelectClientMode?.();setMobileMenuOpen(false)}} className={`rounded-xl px-2 py-3 font-bold text-sm ${activeProfile.role === 'cliente' ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-900'}`}>Modo Cliente</button>
            <button type="button" aria-pressed={activeProfile.role === 'colaborador'} onClick={() => {onOpenProfileModal?.();setMobileMenuOpen(false)}} className={`rounded-xl px-2 py-3 font-bold text-sm ${activeProfile.role === 'colaborador' ? 'bg-orange-500 text-white' : 'bg-blue-50 text-blue-900'}`}>Modo Técnico</button>
          </div>
          {activeProfile.role === 'colaborador' && <button type="button" className="text-left px-4 py-3 rounded-xl hover:bg-blue-50 font-semibold flex gap-3 items-center" onClick={() => {onOpenInboxModal?.();setMobileMenuOpen(false)}}><MessageSquare className="w-5 h-5"/> Mis mensajes</button>}
          <button type="button" className="text-left px-4 py-3 rounded-xl hover:bg-blue-50 font-semibold flex gap-3 items-center" onClick={() => {onOpenContractsClick();setMobileMenuOpen(false)}}><Briefcase className="w-5 h-5"/> Historial de obras</button>
          <button type="button" className="text-left px-4 py-3 rounded-xl hover:bg-blue-50 font-semibold flex gap-3 items-center" onClick={() => {onOpenColaboratorPortalClick();setMobileMenuOpen(false)}}><HardHat className="w-5 h-5"/> Registro de técnicos</button>
          <button type="button" className="text-left px-4 py-3 rounded-xl hover:bg-blue-50 font-semibold flex gap-3 items-center" onClick={() => {onOpenAdminClick();setMobileMenuOpen(false)}}><Lock className="w-5 h-5"/> Admin Web</button>
          <div className="px-3 py-2 flex items-center gap-2"><Download className="w-5 h-5"/><span className="text-sm font-semibold">Instalar aplicación:</span><PWAInstallButton variant="header" /></div>
        </nav>}
      </div>
    </header>
  );
};
