import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  HardHat, 
  ShieldCheck, 
  MapPin, 
  Phone, 
  MessageSquare, 
  Clock, 
  Calendar, 
  CheckCircle2, 
  AlertCircle, 
  DollarSign, 
  ChevronRight, 
  ChevronDown,
  Navigation, 
  Truck, 
  FileText, 
  Sparkles, 
  Radio, 
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Check,
  CheckCheck,
  Briefcase,
  Tag,
  Edit3,
  X
} from 'lucide-react';
import { Collaborator, WorkContract, ActiveUserProfile, ServiceStatus } from '../types';
import { AcceptedWorksPanel } from './AcceptedWorksPanel';
import { 
  subscribeToCollaboratorChats, 
  ChatSummary, 
  updateChatClientAlias, 
  getClientAlias,
  getChatClientAlias,
  markChatAsRead,
  isChatUnreadForTechnician 
} from '../services/sync';

interface TechnicianWorkspaceProps {
  activeProfile: ActiveUserProfile;
  collaborators: Collaborator[];
  contracts: WorkContract[];
  onOpenChat: (collaborator: Collaborator, contractId?: string, directChatId?: string) => void;
  onOpenTracking: (contractId: string) => void;
  onSwitchToClientMode: () => void;
  onUpdateAvailability?: (colabId: string, availability: Collaborator['availability']) => void;
  onCreateSampleRequest?: (colabId: string) => void;
}

export const TechnicianWorkspace: React.FC<TechnicianWorkspaceProps> = ({
  activeProfile,
  collaborators,
  contracts,
  onOpenChat,
  onOpenTracking,
  onSwitchToClientMode,
  onUpdateAvailability,
  onCreateSampleRequest,
}) => {
  // Find current technician
  const currentTechnician = useMemo(() => {
    if (activeProfile.collaboratorId) {
      const found = collaborators.find((c) => c.id === activeProfile.collaboratorId);
      if (found) return found;
    }
    // Fallback if matched by name or first in list
    const foundByName = collaborators.find((c) => c.name.toLowerCase() === activeProfile.name.toLowerCase());
    return foundByName || collaborators[0];
  }, [collaborators, activeProfile]);

  // Real-time chat summaries for this collaborator
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [showClosedHistory, setShowClosedHistory] = useState(false);
  const [incomingMessageAlert, setIncomingMessageAlert] = useState<{ sender: string; text: string; chatId: string } | null>(null);
  const [activeAvailability, setActiveAvailability] = useState<Collaborator['availability']>(
    currentTechnician?.availability || 'disponible_hoy'
  );

  // Quick Alias Editor Modal State for Technician
  const [editingAliasModalChat, setEditingAliasModalChat] = useState<{ 
    chatId: string; 
    clientId?: string;
    clientName: string; 
    clientPhone?: string;
    currentAlias: string;
  } | null>(null);
  const [aliasInputValue, setAliasInputValue] = useState<string>('');
  const [aliasVersion, setAliasVersion] = useState<number>(0);

  const prevChatsRef = useRef<Record<string, number>>({});
  const isInitialMount = useRef(true);

  // Listen to alias and chat read updates to trigger immediate re-render across the workspace
  useEffect(() => {
    const handleUpdate = () => {
      setAliasVersion((v) => v + 1);
    };
    window.addEventListener('multioficios_alias_updated', handleUpdate);
    window.addEventListener('multioficios_chat_read', handleUpdate);
    return () => {
      window.removeEventListener('multioficios_alias_updated', handleUpdate);
      window.removeEventListener('multioficios_chat_read', handleUpdate);
    };
  }, []);

  const handleSaveAliasModal = async (val?: string) => {
    if (!editingAliasModalChat) return;
    const finalVal = val !== undefined ? val : aliasInputValue;
    await updateChatClientAlias({
      chatId: editingAliasModalChat.chatId,
      clientId: editingAliasModalChat.clientId,
      clientName: editingAliasModalChat.clientName,
      clientPhone: editingAliasModalChat.clientPhone,
    }, finalVal);
    setAliasVersion((v) => v + 1);
    setEditingAliasModalChat(null);
  };

  // Play audio chime when message arrives
  const playChime = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880.00, ctx.currentTime + 0.12);

      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } catch {
      // Audio policy fallback
    }
  };

  useEffect(() => {
    if (currentTechnician) {
      setActiveAvailability(currentTechnician.availability);
      const unsubscribe = subscribeToCollaboratorChats(currentTechnician.id, (remoteChats) => {
        // Detect newly updated messages from clients
        if (!isInitialMount.current) {
          remoteChats.forEach((c) => {
            const prevUpdated = prevChatsRef.current[c.chatId] || 0;
            if (c.updatedAt > prevUpdated && c.lastSenderRole !== 'colaborador' && isChatUnreadForTechnician(c)) {
              playChime();
              setIncomingMessageAlert({
                sender: c.clientAlias || c.lastSenderName || 'Cliente',
                text: c.lastMessage,
                chatId: c.chatId,
              });
            }
          });
        }

        // Update ref
        const newMap: Record<string, number> = {};
        remoteChats.forEach((c) => {
          newMap[c.chatId] = c.updatedAt;
        });
        prevChatsRef.current = newMap;
        isInitialMount.current = false;

        setChats(remoteChats);
      });
      return () => unsubscribe();
    }
  }, [currentTechnician]);

  // 1. FILTER ACTIVE CONTRACTS ONLY (Exclude 'finalizado' and 'cancelado')
  const activeContracts = useMemo(() => {
    if (!currentTechnician) return [];
    return contracts.filter(
      (c) => 
        c.collaboratorId === currentTechnician.id &&
        c.status !== 'finalizado' &&
        c.status !== 'cancelado'
    );
  }, [contracts, currentTechnician]);

  // 2. CLOSED CONTRACTS (for optional backup history view)
  const closedContracts = useMemo(() => {
    if (!currentTechnician) return [];
    return contracts.filter(
      (c) => 
        c.collaboratorId === currentTechnician.id &&
        (c.status === 'finalizado' || c.status === 'cancelado')
    );
  }, [contracts, currentTechnician]);

  // 3. INBOUND CHATS without an active contract (pure chat inquiries)
  const activeChatInquiries = useMemo(() => {
    const activeContractIds = new Set(activeContracts.map((c) => `contract_${c.id}`));
    return chats.filter((chat) => {
      // Exclude chats tied to closed contracts
      const isClosedContractChat = closedContracts.some((c) => chat.chatId.includes(c.id));
      if (isClosedContractChat) return false;
      return !activeContractIds.has(chat.chatId);
    });
  }, [chats, activeContracts, closedContracts]);

  // Total active funds in escrow for this technician
  const escrowTotal = useMemo(() => {
    return activeContracts.reduce((acc, c) => acc + (c.totalAmount || 0), 0);
  }, [activeContracts]);

  const handleToggleStatus = (status: Collaborator['availability']) => {
    setActiveAvailability(status);
    if (currentTechnician && onUpdateAvailability) {
      onUpdateAvailability(currentTechnician.id, status);
    }
  };

  const getStatusBadge = (status: ServiceStatus) => {
    switch (status) {
      case 'solicitado':
        return {
          label: 'Solicitud Recibida',
          color: 'bg-amber-100 text-amber-800 border-amber-300',
          icon: Clock,
        };
      case 'fondos_en_custodia':
        return {
          label: 'Fondos en Custodia Fiduciaria',
          color: 'bg-blue-100 text-blue-800 border-blue-300',
          icon: ShieldCheck,
        };
      case 'en_camino':
        return {
          label: 'En Camino con GPS',
          color: 'bg-purple-100 text-purple-800 border-purple-300',
          icon: Truck,
        };
      case 'en_sitio':
        return {
          label: 'En Sitio / Check-in',
          color: 'bg-indigo-100 text-indigo-800 border-indigo-300',
          icon: MapPin,
        };
      case 'en_ejecucion':
        return {
          label: 'Obra en Ejecución',
          color: 'bg-amber-100 text-amber-900 border-amber-400 font-bold',
          icon: HardHat,
        };
      case 'revision_calidad':
        return {
          label: 'Revisión y Entrega',
          color: 'bg-emerald-100 text-emerald-800 border-emerald-300',
          icon: CheckCircle2,
        };
      default:
        return {
          label: status,
          color: 'bg-stone-100 text-stone-700 border-stone-200',
          icon: Clock,
        };
    }
  };

  if (!currentTechnician) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8 text-center">
        <p className="text-stone-600">Cargando perfil del colaborador...</p>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 space-y-5 animate-in fade-in duration-200 mf-technician-workspace">
      
      <div id="mf-tech-inbox" className="scroll-mt-24" />
      {/* POP-UP INCOMING MESSAGE ALERT BANNER */}
      {incomingMessageAlert && (
        <div className="bg-gradient-to-r from-amber-500 to-amber-600 text-stone-950 p-4 rounded-2xl shadow-xl flex items-center justify-between gap-3 animate-in slide-in-from-top-4 duration-300 border border-amber-400">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-stone-950 text-amber-400 flex items-center justify-center shrink-0 shadow-md">
              <MessageSquare className="w-5 h-5 animate-bounce" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black uppercase tracking-wide flex items-center gap-1.5 text-stone-950">
                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-ping" />
                <span>Nuevo mensaje de {incomingMessageAlert.sender}</span>
              </div>
              <p className="text-xs font-semibold truncate text-stone-900 mt-0.5 max-w-lg">
                "{incomingMessageAlert.text}"
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                const cId = incomingMessageAlert.chatId;
                markChatAsRead(cId);
                setIncomingMessageAlert(null);
                onOpenChat(currentTechnician, undefined, cId);
              }}
              className="px-3.5 py-1.5 bg-stone-950 hover:bg-stone-800 text-amber-400 font-black text-xs rounded-xl transition cursor-pointer shadow-sm active:scale-95"
            >
              Abrir Chat
            </button>
            <button
              onClick={() => {
                markChatAsRead(incomingMessageAlert.chatId);
                setIncomingMessageAlert(null);
              }}
              className="p-1.5 hover:bg-black/10 rounded-lg text-stone-900 cursor-pointer"
              title="Marcar como leído"
            >
              <Check className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <div id="mf-tech-jobs" className="scroll-mt-24" />
      {/* 1. TECHNICIAN CONTROL CARD & PROFILE STRIP */}
      <div className="bg-blue-950 text-white rounded-3xl p-4 sm:p-6 shadow-xl border border-blue-900 relative overflow-hidden mf-technician-profile">
        {/* Subtle background glow */}
        <div className="absolute -top-16 -right-16 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          {/* Left: Avatar & Technician Info */}
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
            <div className="relative shrink-0">
              <img
                src={currentTechnician.avatar}
                alt={currentTechnician.name}
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover border-2 border-amber-500 shadow-md"
              />
              <span className="absolute -bottom-1 -right-1 p-1 bg-stone-900 rounded-full border border-stone-700">
                <HardHat className="w-3.5 h-3.5 text-amber-400" />
              </span>
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-xl font-black text-white truncate">
                  {currentTechnician.name}
                </h1>
                {currentTechnician.isVerified && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[10px] font-bold">
                    <ShieldCheck className="w-3 h-3 text-amber-400" />
                    <span>Verificado</span>
                  </span>
                )}
              </div>

              <p className="text-xs sm:text-sm text-stone-300 font-medium truncate mt-0.5">
                {currentTechnician.specialtyTitle}
              </p>

              <div className="flex items-center gap-3 text-[11px] text-stone-400 mt-1 flex-wrap">
                <span className="flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-amber-400 shrink-0" />
                  <span>{currentTechnician.location.neighborhood}</span>
                </span>
                <span className="flex items-center gap-1 font-mono">
                  <Phone className="w-3 h-3 text-stone-400 shrink-0" />
                  <span>{currentTechnician.phone}</span>
                </span>
                {currentTechnician.certifications.technicalDegree && (
                  <span className="hidden sm:inline bg-blue-900 text-blue-100 px-2 py-0.5 rounded-md text-[10px]">
                    {currentTechnician.certifications.technicalDegree}
                  </span>
                )}
              </div>
            </div>
          </div>

        </div>

        {/* Status Strip & Quick KPI Counters */}
        <div className="mt-4 pt-4 border-t border-stone-800 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          {/* Availability Toggle */}
          <div className="col-span-2 sm:col-span-1 bg-blue-900/70 rounded-2xl p-2.5 border border-blue-700/50">
            <div className="text-[10px] font-bold text-stone-400 uppercase tracking-wider mb-1.5">
              Disponibilidad:
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => handleToggleStatus('disponible_hoy')}
                className={`flex-1 py-1 px-1.5 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 ${
                  activeAvailability === 'disponible_hoy'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-blue-950/60 text-blue-200 hover:text-white'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Disponible</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleStatus('en_obra')}
                className={`flex-1 py-1 px-1.5 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 ${
                  activeAvailability === 'en_obra'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'bg-blue-950/60 text-blue-200 hover:text-white'
                }`}
              >
                <span>En Obra</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleStatus('pausado')}
                className={`flex-1 py-1 px-1.5 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 ${
                  activeAvailability === 'pausado'
                    ? 'bg-stone-700 text-white shadow-xs'
                    : 'bg-blue-950/60 text-blue-200 hover:text-white'
                }`}
              >
                <span>Pausado</span>
              </button>
            </div>
          </div>

          {/* KPI 3: Reputation */}
          <div className="bg-blue-900/70 rounded-2xl p-2.5 border border-blue-700/50 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] text-stone-400 font-bold uppercase">Calificación</div>
              <div className="text-sm sm:text-base font-black text-white flex items-center gap-1">
                <span>⭐ {currentTechnician.rating}</span>
                <span className="text-[10px] text-stone-400 font-normal">({currentTechnician.reviewCount})</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Única fuente de obras: solicitudes reales con propuesta aceptada. */}
      <AcceptedWorksPanel technicianId={currentTechnician.id} />

      {/* MODAL PARA ASIGNAR / EDITAR ALIAS AL CLIENTE */}
      {editingAliasModalChat && (
        <div 
          className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setEditingAliasModalChat(null)}
        >
          <div 
            className="w-full max-w-md bg-stone-900 text-white rounded-3xl p-5 sm:p-6 shadow-2xl border border-stone-800 space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <div className="flex items-center gap-2 font-black text-amber-400 text-sm sm:text-base">
                <Tag className="w-4 h-4" />
                <span>Alias para Identificar al Cliente</span>
              </div>
              <button 
                type="button" 
                onClick={() => setEditingAliasModalChat(null)}
                className="text-stone-400 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-stone-300 space-y-1">
              <p>
                Cliente original: <strong className="text-white">{editingAliasModalChat.clientName}</strong>
              </p>
              <p className="text-[11px] text-stone-400 leading-relaxed">
                Asigna un alias, apodo o nota clave (ej: dirección, labor o urgencia) para identificar a este cliente de un vistazo cuando tengas varias conversaciones simultáneas.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                Alias o etiqueta personalizada:
              </label>
              <input
                type="text"
                value={aliasInputValue}
                onChange={(e) => setAliasInputValue(e.target.value)}
                placeholder="Ej: Sra. Clara - Fuga Baño Calle 72"
                className="w-full bg-stone-800 border border-stone-700 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveAliasModal();
                  }
                }}
              />
            </div>

            {/* Sugerencias Rápidas */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-stone-400 uppercase">Sugerencias rápidas:</span>
              <div className="flex flex-wrap gap-1 text-[10px]">
                {['Urgente 🚨', 'Cotización 📋', 'Visita Hoy 🛠️', 'Norte 📍', 'Sur 📍', 'Chapinero 📍', 'Casa 🏠', 'Apto 🏢'].map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => {
                      const base = aliasInputValue || editingAliasModalChat.clientName;
                      setAliasInputValue(`${base} - ${sug}`);
                    }}
                    className="px-2 py-0.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-300 border border-stone-700 transition cursor-pointer"
                  >
                    {sug}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-800">
              {editingAliasModalChat.currentAlias && (
                <button
                  type="button"
                  onClick={() => handleSaveAliasModal('')}
                  className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-rose-400 hover:text-rose-300 text-xs font-bold transition cursor-pointer mr-auto"
                >
                  Quitar Alias
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditingAliasModalChat(null)}
                className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleSaveAliasModal()}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black transition cursor-pointer shadow-md active:scale-95 flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Guardar Alias</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
