import React, { useState, useMemo } from 'react';
import { 
  X, 
  User, 
  HardHat, 
  ShieldCheck, 
  Check, 
  Smartphone, 
  PlusCircle, 
  HelpCircle, 
  MapPin, 
  ChevronRight, 
  Lock, 
  KeyRound, 
  AlertCircle, 
  CheckCircle2, 
  FileText, 
  Sparkles, 
  Search,
  ArrowRight,
  Eye,
  EyeOff,
} from 'lucide-react';
import { Collaborator, ActiveUserProfile } from '../types';
import { api } from '../services/api';

interface ProfileSelectModalProps {
  currentProfile: ActiveUserProfile;
  collaborators: Collaborator[];
  onSelectProfile: (profile: ActiveUserProfile) => void;
  onOpenColaboratorRegistration: () => void;
  onClose: () => void;
}

export const ProfileSelectModal: React.FC<ProfileSelectModalProps> = ({
  currentProfile,
  collaborators,
  onSelectProfile,
  onOpenColaboratorRegistration,
  onClose,
}) => {
  const [selectedRole, setSelectedRole] = useState<'cliente' | 'colaborador'>(
    'colaborador'
  );
  
  // Technician sub-tab: 'registrado' (existing) or 'nuevo' (new registration)
  const [technicianTab, setTechnicianTab] = useState<'registrado' | 'nuevo'>('registrado');

  // Client Name state
  const [clientName, setClientName] = useState(
    currentProfile.role === 'cliente' ? currentProfile.name : 'Cliente'
  );

  // Selected registered collaborator ID
  const [selectedColabId, setSelectedColabId] = useState<string>(
    currentProfile.collaboratorId || collaborators[0]?.id || ''
  );
  const [searchColab, setSearchColab] = useState('');

  // Validation state for registered collaborator
  const [verificationInput, setVerificationInput] = useState('');
  const [hasAttemptedValidation, setHasAttemptedValidation] = useState(false);

  // Acceso con contraseña (técnicos reales)
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Filter collaborator list
  const filteredColabs = useMemo(() => {
    return collaborators.filter((c) => 
      c.name.toLowerCase().includes(searchColab.toLowerCase()) ||
      c.specialtyTitle.toLowerCase().includes(searchColab.toLowerCase()) ||
      c.location.neighborhood.toLowerCase().includes(searchColab.toLowerCase())
    );
  }, [collaborators, searchColab]);

  // Current selected collaborator
  const selectedCollaborator = useMemo(() => {
    return collaborators.find((c) => c.id === selectedColabId) || collaborators[0];
  }, [collaborators, selectedColabId]);

  const handleSave = () => {
    if (selectedRole === 'cliente') {
      onSelectProfile({
        role: 'cliente',
        name: clientName.trim() || 'Cliente',
      });
      onClose();
    } else {
      if (technicianTab === 'nuevo') {
        onClose();
        onOpenColaboratorRegistration();
        return;
      }

      if (!selectedCollaborator) return;

      // Técnico real: entra con su contraseña (la valida el servidor)
      if (!selectedCollaborator.isDemo) {
        if (!selectedCollaborator.hasPassword) {
          setLoginError('Este perfil aún no tiene contraseña. Solicita al administrador que la restablezca.');
          return;
        }
        if (!passwordInput) {
          setLoginError('Escribe tu contraseña.');
          return;
        }
        setIsLoggingIn(true);
        setLoginError(null);
        api
          .technicianLogin(selectedCollaborator.id, passwordInput)
          .then(() => {
            onSelectProfile({
              role: 'colaborador',
              collaboratorId: selectedCollaborator.id,
              name: selectedCollaborator.name,
              phone: selectedCollaborator.phone,
              avatar: selectedCollaborator.avatar,
              specialtyTitle: selectedCollaborator.specialtyTitle,
            });
            setPasswordInput('');
            onClose();
          })
          .catch((err: Error) => setLoginError(err.message || 'No se pudo iniciar sesión.'))
          .finally(() => setIsLoggingIn(false));
        return;
      }

      // El servidor es la fuente de verdad para validar el teléfono de demostración.
      if (!verificationInput.trim()) {
        setLoginError('Ingresa el teléfono registrado.');
        return;
      }

      setIsLoggingIn(true);
      setLoginError(null);
      setHasAttemptedValidation(false);
      api.technicianDemoLogin(selectedCollaborator.id, verificationInput.trim())
        .then(() => {
          onSelectProfile({
            role: 'colaborador', collaboratorId: selectedCollaborator.id,
            name: selectedCollaborator.name, phone: selectedCollaborator.phone,
            avatar: selectedCollaborator.avatar, specialtyTitle: selectedCollaborator.specialtyTitle,
          });
          setVerificationInput('');
          onClose();
        })
        .catch((err: Error) => {
          setHasAttemptedValidation(true);
          setLoginError(err.message || 'No fue posible validar el técnico.');
        })
        .finally(() => setIsLoggingIn(false));
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 bg-stone-900 text-white flex items-center justify-between border-b border-stone-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-600 flex items-center justify-center text-white shadow-md shadow-amber-600/30 shrink-0">
              <HardHat className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white leading-tight">
                Acceso de técnicos
              </h3>
              <p className="text-xs text-stone-400">
                Selecciona un técnico registrado o registra uno nuevo
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Informative Explanation Banner */}
        <div className="bg-amber-50 border-b border-amber-200/80 p-3 text-xs text-amber-950 flex items-start gap-2.5">
          <HelpCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Una sola App para todos: </span>
            Clientes y Técnicos instalan la misma aplicación. Al seleccionar tu perfil, este celular queda identificado con tu identidad para enviar solicitudes o responder chats de obras.
          </div>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Configuration Area */}
          {selectedRole === 'cliente' ? (
            <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 space-y-3">
              <label className="block text-xs font-bold text-stone-800">
                Tu nombre o apodo para que los técnicos te reconozcan en el chat:
              </label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ej. José Mateus / Cliente"
                className="w-full bg-white border border-stone-300 rounded-xl px-3.5 py-2.5 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 font-medium"
              />
              <p className="text-[11px] text-stone-500">
                Este nombre aparecerá en la cabecera de tus mensajes cuando le escribas a cualquier técnico.
              </p>
            </div>
          ) : (
            /* TECHNICIAN SECTION: REGISTRADO VS NUEVO REGISTRO */
            <div className="space-y-4">
              {/* Technician Sub-Tabs */}
              <div className="flex bg-stone-100 p-1 rounded-xl border border-stone-200 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    if (technicianTab !== 'registrado') {
                      setTechnicianTab('registrado');
                      setHasAttemptedValidation(false);
                    }
                  }}
                  className={`flex-1 py-2 rounded-lg transition flex items-center justify-center gap-1.5 ${
                    technicianTab === 'registrado'
                      ? 'bg-white text-stone-900 shadow-xs cursor-default font-extrabold'
                      : 'text-stone-600 hover:text-stone-900 cursor-pointer font-bold'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                  <span>Técnico Registrado</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (technicianTab !== 'nuevo') {
                      setTechnicianTab('nuevo');
                    }
                  }}
                  className={`flex-1 py-2 rounded-lg transition flex items-center justify-center gap-1.5 ${
                    technicianTab === 'nuevo'
                      ? 'bg-amber-600 text-white shadow-xs cursor-default font-extrabold'
                      : 'text-stone-600 hover:text-stone-900 cursor-pointer font-bold'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Técnico Nuevo (Registro)</span>
                </button>
              </div>

              {/* TAB 1: TÉCNICO REGISTRADO CON VALIDACIÓN */}
              {technicianTab === 'registrado' && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-stone-800">
                      1. Selecciona tu perfil de la lista:
                    </span>
                  </div>

                  {/* Search bar */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={searchColab}
                      onChange={(e) => setSearchColab(e.target.value)}
                      placeholder="Buscar por nombre, especialidad o barrio..."
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl pl-9 pr-3 py-2 text-xs text-stone-900 focus:bg-white focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  {/* Collaborator selectable list */}
                  <div className="max-h-80 overflow-y-auto space-y-1.5 pr-1 divide-y divide-stone-100 border border-stone-200 rounded-2xl p-2 bg-stone-50/50">
                    {filteredColabs.map((colab) => {
                      const isSelected = selectedColabId === colab.id;
                      return (
                        <div
                          key={colab.id}
                          className={`p-2.5 rounded-xl border transition-all ${
                            isSelected ? 'bg-amber-50/80 border-amber-500 ring-2 ring-amber-500/20' : 'bg-white border-stone-200 hover:border-stone-300'
                          }`}
                        >
                          <div role="button" tabIndex={0} onKeyDown={(e) => { if(e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedColabId(colab.id); } }} onClick={() => {
                            setSelectedColabId(colab.id);
                            setVerificationInput('');
                            setPasswordInput('');
                            setLoginError(null);
                            setHasAttemptedValidation(false);
                          }}
                          className="flex items-center justify-between gap-3 cursor-pointer"
                          >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={colab.avatar}
                              alt={colab.name}
                              className="w-9 h-9 rounded-xl object-cover border border-stone-200 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-stone-900 truncate flex items-center gap-1">
                                <span>{colab.name}</span>
                                {colab.isVerified && (
                                  <ShieldCheck className="w-3 h-3 text-amber-500 shrink-0" />
                                )}
                              </div>
                              <div className="text-[11px] text-amber-700 font-medium truncate">
                                {colab.specialtyTitle}
                              </div>
                              <div className="text-[10px] text-stone-400 flex items-center gap-1">
                                <MapPin className="w-2.5 h-2.5 text-stone-400" />
                                <span>{colab.location.neighborhood}</span>
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {isSelected ? (
                              <span className="w-5 h-5 rounded-full bg-amber-600 text-white flex items-center justify-center text-xs">
                                <Check className="w-3 h-3" />
                              </span>
                            ) : (
                              <div className="w-4 h-4 rounded-full border border-stone-300" />
                            )}
                          </div>
                          </div>
                  {/* 2. PERFIL DE DEMOSTRACIÓN: VALIDACIÓN POR TELÉFONO / CÉDULA */}
                  {isSelected && colab.isDemo && (
                    <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 space-y-3">
                      <div className="flex items-center gap-2 text-stone-900">
                        <KeyRound className="w-4 h-4 text-amber-600 shrink-0" />
                        <span className="font-extrabold text-xs">2. Validación (perfil de demostración):</span>
                      </div>

                      <p className="text-[11px] text-stone-600 leading-snug">
                        Este es un perfil de <b>demostración</b> (no es una persona real). Para activarlo como <b>{colab.name}</b>, ingresa el teléfono registrado:
                      </p>

                      <div className="relative">
                        <Smartphone className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={verificationInput}
                          onChange={(e) => {
                            setVerificationInput(e.target.value);
                            setHasAttemptedValidation(false);
                          }}
                          placeholder="Ingresa el teléfono registrado"
                          className={`w-full bg-white border rounded-xl pl-9 pr-3 py-2 text-xs text-stone-900 focus:outline-none ${
                            hasAttemptedValidation && loginError
                              ? 'border-rose-400 ring-2 ring-rose-400/20'
                              : 'border-stone-300 focus:border-amber-500'
                          }`}
                        />
                      </div>

                      {loginError && <p role="alert" className="text-xs text-red-700">{loginError}</p>}
                      <div className="text-[10px] text-stone-500">
                        La validación se realizará en el servidor al pulsar «Validar y Activar».
                      </div>
                    </div>
                  )}
                        </div>
                      );
                    })}
                  </div>

                  {/* 2. ACCESO DEL TÉCNICO */}
                  {selectedCollaborator && !selectedCollaborator.isDemo && (
                    <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 space-y-3">
                      <div className="flex items-center gap-2 text-stone-900">
                        <KeyRound className="w-4 h-4 text-amber-600 shrink-0" />
                        <span className="font-extrabold text-xs">2. Contraseña de acceso:</span>
                      </div>

                      {selectedCollaborator.hasPassword ? (
                        <>
                          <p className="text-[11px] text-stone-600 leading-snug">
                            Para activar este celular como <b>{selectedCollaborator.name}</b>, escribe la contraseña que creaste al registrarte.
                          </p>
                          <div className="relative">
                            <KeyRound className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                            <input
                              type={showPassword ? 'text' : 'password'}
                              value={passwordInput}
                              autoComplete="current-password"
                              onChange={(e) => {
                                setPasswordInput(e.target.value);
                                setLoginError(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSave();
                                }
                              }}
                              placeholder="Tu contraseña"
                              className={`w-full bg-white border rounded-xl pl-9 pr-10 py-2 text-xs text-stone-900 focus:outline-none ${
                                loginError ? 'border-rose-400 ring-2 ring-rose-400/20' : 'border-stone-300 focus:border-amber-500'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-stone-500 hover:text-stone-800 cursor-pointer"
                              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                          {loginError ? (
                            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-[11px] flex items-start gap-2">
                              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                              <span>{loginError}</span>
                            </div>
                          ) : (
                            <div className="text-[10px] text-stone-500">
                              ¿Olvidaste tu contraseña? Pide al administrador que la restablezca.
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-[11px] flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <span>Este perfil aún no tiene contraseña. Solicita al administrador que la restablezca para poder entrar.</span>
                        </div>
                      )}
                    </div>
                  )}


                </div>
              )}

              {/* TAB 2: TÉCNICO NUEVO - VINCULACIÓN / REGISTRO */}
              {technicianTab === 'nuevo' && (
                <div className="p-4 sm:p-5 rounded-2xl bg-stone-900 text-white space-y-4 border border-stone-800 shadow-md">
                  <div className="flex items-center gap-2 text-amber-400">
                    <Sparkles className="w-5 h-5 text-amber-400" />
                    <span className="font-black text-sm uppercase tracking-wide">
                      Vinculación de Nuevo Colaborador
                    </span>
                  </div>

                  <p className="text-xs text-stone-300 leading-relaxed">
                    Si eres un profesional o técnico de oficios y no apareces en la lista, postúlate para ofrecer tus servicios en MultiOficios.
                  </p>

                  <div className="space-y-2 text-xs text-stone-200 bg-stone-800/80 p-3 rounded-xl border border-stone-700">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center text-[10px] font-bold">1</span>
                      <span>Diligencia el formulario de 4 pasos (Datos, Oficio, Tarifas y ARL).</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center text-[10px] font-bold">2</span>
                      <span>El Administrador audita tus antecedentes y aprueba tu perfil.</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center text-[10px] font-bold">3</span>
                      <span>Tu celular quedará listo para recibir solicitudes y chatear.</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-stone-50 border-t border-stone-200 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-stone-600 hover:text-stone-900 cursor-pointer"
          >
            Cancelar
          </button>

          {selectedRole === 'cliente' ? (
            <button
              type="button"
              onClick={handleSave}
              className="px-6 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs rounded-xl shadow-md transition cursor-pointer active:scale-98"
            >
              Guardar y Activar Modo Cliente
            </button>
          ) : technicianTab === 'registrado' ? (
            <button
              type="button"
              onClick={handleSave}
              disabled={isLoggingIn || (selectedCollaborator?.isDemo === true && !verificationInput.trim())}
              className={`px-6 py-2.5 font-extrabold text-xs rounded-xl shadow-md transition cursor-pointer active:scale-98 flex items-center gap-1.5 disabled:opacity-60 ${
                selectedCollaborator?.isDemo
                  ? verificationInput.trim()
                    ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-600/30'
                    : 'bg-stone-800 hover:bg-stone-900 text-stone-200'
                  : passwordInput
                  ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-600/30'
                  : 'bg-stone-800 hover:bg-stone-900 text-stone-200'
              }`}
            >
              <Check className="w-4 h-4" />
              <span>
                {isLoggingIn
                  ? 'Verificando...'
                  : selectedCollaborator?.isDemo
                  ? 'Validar y Activar'
                  : 'Iniciar sesión'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenColaboratorRegistration();
              }}
              className="px-6 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs rounded-xl shadow-md transition cursor-pointer active:scale-98 flex items-center gap-1.5"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Abrir Formulario de Nuevo Registro</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
