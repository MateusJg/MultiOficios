import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Send, 
  Lock, 
  ShieldCheck, 
  Image as ImageIcon, 
  CheckCheck,
  Bell,
  BellRing,
  Smartphone,
  Phone,
  Radio,
  User,
  HardHat,
  RefreshCw,
  AlertCircle,
  Tag,
  Edit3,
  Check,
  Clock,
  Wrench,
  Banknote,
  ClipboardList,
  Zap
} from 'lucide-react';
import { Collaborator, ChatMessage, ChatEstimate, ActiveUserProfile } from '../types';
import {
  CLIENT_QUICK_QUESTIONS,
  TECH_QUICK_TEMPLATES,
  estimateArrivalRange,
  formatCop,
  formatResponseTime,
} from '../utils/chatHelpers';
import { 
  subscribeToChatMessages, 
  sendChatMessage,
  getClientAlias,
  getChatClientAlias,
  updateChatClientAlias,
  markChatAsRead
} from '../services/sync';

interface PrivateChatModalProps {
  collaborator: Collaborator;
  contractId?: string;
  directChatId?: string;
  onClose: () => void;
  activeProfile?: ActiveUserProfile;
  /** Abre la contratación con este técnico (se muestra junto a su estimado) */
  onHire?: () => void;
}

export const PrivateChatModal: React.FC<PrivateChatModalProps> = ({
  collaborator,
  contractId,
  directChatId,
  onClose,
  activeProfile,
  onHire,
}) => {
  const chatId = directChatId || (contractId ? `contract_${contractId}` : `colab_${collaborator.id}`);
  
  // Detect if current user is this collaborator
  const isThisCollaborator = activeProfile?.role === 'colaborador' && (
    activeProfile.collaboratorId === collaborator.id ||
    activeProfile.name.toLowerCase() === collaborator.name.toLowerCase()
  );
  
  // Local role override for easy testing or explicit response role
  const [chatRole, setChatRole] = useState<'cliente' | 'colaborador'>(() => {
    return isThisCollaborator ? 'colaborador' : 'cliente';
  });

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [notificationBanner, setNotificationBanner] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<string>('default');
  const [isSyncing, setIsSyncing] = useState<boolean>(true);

  // Consultas rápidas, plantillas y tarjeta de estimado
  const [inputWarning, setInputWarning] = useState<string | null>(null);
  const [showEstimateForm, setShowEstimateForm] = useState<boolean>(false);
  const [estEta, setEstEta] = useState<string>('');
  const [estSolution, setEstSolution] = useState<string>('');
  const [estCost, setEstCost] = useState<string>('');
  const [estError, setEstError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Client Alias State
  const clientParticipant = messages.slice().reverse().find((m) => m.senderRole === 'cliente')?.senderName || 'Cliente';

  const [clientAlias, setClientAlias] = useState<string>(() => {
    return getClientAlias({ chatId, clientName: clientParticipant }) || '';
  });
  const [isEditingAlias, setIsEditingAlias] = useState<boolean>(false);
  const [aliasInputValue, setAliasInputValue] = useState<string>('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevMessagesCountRef = useRef<number>(0);
  const hasInitializedRef = useRef<boolean>(false);
  const chatRoleRef = useRef(chatRole);
  chatRoleRef.current = chatRole;

  // Listen to alias updates across tabs or windows
  useEffect(() => {
    const handleAliasUpdated = (e: Event) => {
      const custom = e as CustomEvent<{ chatId: string; alias: string; keys?: string[] }>;
      if (custom.detail) {
        if (
          custom.detail.chatId === chatId ||
          (custom.detail.keys && custom.detail.keys.some((k) => k === chatId || k.toLowerCase() === clientParticipant.toLowerCase()))
        ) {
          setClientAlias(custom.detail.alias || '');
        }
      }
    };
    window.addEventListener('multioficios_alias_updated', handleAliasUpdated);
    return () => window.removeEventListener('multioficios_alias_updated', handleAliasUpdated);
  }, [chatId, clientParticipant]);

  const handleSaveAlias = async (overrideVal?: string) => {
    const finalVal = overrideVal !== undefined ? overrideVal : aliasInputValue;
    await updateChatClientAlias({
      chatId,
      clientName: clientParticipant,
      clientId: contractId,
    }, finalVal);
    setClientAlias(finalVal.trim());
    setIsEditingAlias(false);
  };

  // Subscribe to real-time messages (PostgreSQL + Server-Sent Events)
  useEffect(() => {
    setIsSyncing(true);
    // Mark as read immediately when user opens the chat
    markChatAsRead(chatId);

    const unsubscribe = subscribeToChatMessages(
      chatId,
      (remoteMessages) => {
        setIsSyncing(false);
        if (remoteMessages && remoteMessages.length > 0) {
          // Detect if a new incoming message arrived from another device or tab
          if (hasInitializedRef.current && remoteMessages.length > prevMessagesCountRef.current) {
            const lastMsg = remoteMessages[remoteMessages.length - 1];
            // If the message was sent by the opposite role
            if (lastMsg.senderRole !== chatRoleRef.current) {
              playNotificationChime();
              triggerScreenNotification(
                `Mensaje de ${lastMsg.senderName}`,
                lastMsg.text
              );
            }
          }
          prevMessagesCountRef.current = remoteMessages.length;
          setMessages(remoteMessages);
          hasInitializedRef.current = true;
          // Mark as read while the modal is open and active
          markChatAsRead(chatId);
        } else {
          // Default initial welcome message if no history exists yet
          const defaultWelcome: ChatMessage = {
            id: `welcome-${collaborator.id}`,
            chatId,
            collaboratorId: collaborator.id,
            senderId: collaborator.id,
            senderName: collaborator.name,
            senderRole: 'colaborador',
            text: `¡Hola! Con mucho gusto te colaboro con cualquier labor o requerimiento de ${collaborator.specialtyTitle.toLowerCase()}. ¿En qué te puedo colaborar hoy?`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            isEncrypted: true,
            createdAt: 1,
          };
          setMessages([defaultWelcome]);
          prevMessagesCountRef.current = 1;
          hasInitializedRef.current = true;
          markChatAsRead(chatId);
        }
      },
      () => {
        setIsSyncing(false);
      }
    );

    return () => {
      markChatAsRead(chatId);
      unsubscribe();
    };
  }, [chatId, collaborator.id]);

  // Check browser Notification permission on mount
  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermissionState(Notification.permission);
    }
  }, []);

  // Chime sound generator using Web Audio API
  const playNotificationChime = () => {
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
      // Audio autoplay policy fallback
    }
  };

  // Dispatch Native Screen / Mobile System Notification
  const triggerScreenNotification = async (title: string, bodyText: string) => {
    setNotificationBanner(`${title}: "${bodyText.slice(0, 45)}..."`);
    setTimeout(() => {
      setNotificationBanner(null);
    }, 5000);

    if (typeof window !== 'undefined') {
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        try {
          const reg = await navigator.serviceWorker.ready;
          await reg.showNotification(title, {
            body: bodyText,
            icon: collaborator.avatar || '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: 'multioficios-chat',
            vibrate: [200, 100, 200],
          } as NotificationOptions);
          return;
        } catch {
          // fallback
        }
      }

      if ('Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(title, {
            body: bodyText,
            icon: collaborator.avatar || '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
          });
        } catch {
          // Handled
        }
      }
    }
  };

  const handleRequestPermission = async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm = await Notification.requestPermission();
        setPermissionState(perm);
        if (perm === 'granted') {
          playNotificationChime();
          triggerScreenNotification(
            'MultiOficios: Alertas Activas',
            `Notificaciones activadas para los chats de ${collaborator.name}.`
          );
        }
      } catch {
        // Handled
      }
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim()) return;

    // Una plantilla con "__" sin completar no se envía
    if (inputMessage.includes('__')) {
      setInputWarning('Completa el valor donde dice "__" antes de enviar.');
      inputRef.current?.focus();
      return;
    }
    setInputWarning(null);

    const currentText = inputMessage.trim();
    const isSendingAsTechnician = chatRole === 'colaborador';
    
    const senderName = isSendingAsTechnician 
      ? collaborator.name 
      : (activeProfile?.name || 'Cliente');

    const senderId = isSendingAsTechnician
      ? collaborator.id
      : 'cliente-user';

    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      chatId,
      contractId: contractId || undefined,
      collaboratorId: collaborator.id,
      senderId,
      senderName,
      senderRole: chatRole,
      text: currentText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      createdAt: Date.now(),
      isEncrypted: true,
    };

    // Optimistic UI update
    setMessages((prev) => [...prev, newMsg]);
    setInputMessage('');

    // Persist on the server and notify every connected device
    await safeSend(newMsg);
  };

  const handleAttachImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isSendingAsTechnician = chatRole === 'colaborador';
    const senderName = isSendingAsTechnician 
      ? collaborator.name 
      : (activeProfile?.name || 'Cliente');

    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      chatId,
      contractId: contractId || undefined,
      collaboratorId: collaborator.id,
      senderId: isSendingAsTechnician ? collaborator.id : 'cliente-user',
      senderName,
      senderRole: chatRole,
      text: `📷 [Fotografía adjunta: ${file.name}]`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      createdAt: Date.now(),
      isEncrypted: true,
    };

    setMessages((prev) => [...prev, newMsg]);
    await safeSend(newMsg);
    e.target.value = '';
  };


  // Envía el mensaje; si el servidor lo rechaza (por ejemplo, sesión de técnico vencida) se avisa en pantalla
  const safeSend = async (msg: ChatMessage) => {
    try {
      await sendChatMessage(chatId, msg);
      setInputWarning(null);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      setInputWarning((err as Error).message || 'No se pudo enviar el mensaje.');
    }
  };

  // Crea y envía un mensaje al instante (consultas rápidas y tarjeta de estimado)
  const sendQuickMessage = async (text: string, estimate?: ChatEstimate) => {
    const isSendingAsTechnician = chatRole === 'colaborador';
    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      chatId,
      contractId: contractId || undefined,
      collaboratorId: collaborator.id,
      senderId: isSendingAsTechnician ? collaborator.id : 'cliente-user',
      senderName: isSendingAsTechnician ? collaborator.name : (activeProfile?.name || 'Cliente'),
      senderRole: chatRole,
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      createdAt: Date.now(),
      isEncrypted: true,
      estimate,
    };
    setMessages((prev) => [...prev, newMsg]);
    await safeSend(newMsg);
  };

  // Una plantilla del técnico se copia en el cuadro y deja seleccionado el "__" para completarlo
  const applyTemplate = (template: string) => {
    setInputMessage(template);
    setInputWarning(null);
    setTimeout(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      const idx = template.indexOf('__');
      if (idx >= 0) el.setSelectionRange(idx, idx + 2);
    }, 0);
  };

  const handleSendEstimate = async (e: React.FormEvent) => {
    e.preventDefault();
    const eta = Math.round(Number(estEta));
    const cost = Math.round(Number(estCost));
    const solution = estSolution.trim();
    const hasEta = estEta.trim() !== '' && Number.isFinite(eta) && eta >= 1 && eta <= 1440;
    const hasCost = estCost.trim() !== '' && Number.isFinite(cost) && cost >= 0 && cost <= 50000000;

    if (!hasEta && !solution && !hasCost) {
      setEstError('Completa al menos un dato: tiempo de llegada, posible solución o costo aproximado.');
      return;
    }
    if (estEta.trim() !== '' && !hasEta) {
      setEstError('El tiempo de llegada debe estar entre 1 y 1440 minutos.');
      return;
    }
    if (estCost.trim() !== '' && !hasCost) {
      setEstError('El costo aproximado no es válido.');
      return;
    }

    const estimate: ChatEstimate = {
      etaMinutes: hasEta ? eta : undefined,
      solution: solution || undefined,
      costApprox: hasCost ? cost : undefined,
    };
    const lines = ['Estimado:'];
    if (estimate.etaMinutes) lines.push(`• Llegada: ~${estimate.etaMinutes} min`);
    if (estimate.solution) lines.push(`• Posible solución: ${estimate.solution}`);
    if (estimate.costApprox !== undefined) {
      lines.push(`• Costo aproximado: ${formatCop(estimate.costApprox)} COP (puede variar al revisar en sitio)`);
    }

    setShowEstimateForm(false);
    setEstEta('');
    setEstSolution('');
    setEstCost('');
    setEstError(null);
    await sendQuickMessage(lines.join('\n'), estimate);
  };

  const arrivalRange = estimateArrivalRange(collaborator.distanceKm);
  const stats = collaborator.responseStats;
  const responseLabel = stats && stats.answered > 0 ? formatResponseTime(stats.medianFirstResponseMin) : '';

  // Direct SMS link (as secondary carrier fallback)
  const smsText = `Hola ${collaborator.name}, te contacto desde MultiOficios para una labor de ${collaborator.specialtyTitle}.`;
  const smsUrl = `sms:${collaborator.phone}?body=${encodeURIComponent(smsText)}`;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6 animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col h-[650px] max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with Collaborator / Client info */}
        <div className="p-3.5 sm:p-4 bg-stone-900 text-white flex items-center justify-between border-b border-stone-800">
          {isThisCollaborator ? (
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-amber-600 text-white flex items-center justify-center font-black text-lg shadow-sm shrink-0">
                {(clientAlias || clientParticipant).charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-sm font-extrabold text-white truncate max-w-[180px] sm:max-w-[240px]">
                    {clientAlias || clientParticipant}
                  </span>
                  
                  {/* Alias Edit Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setAliasInputValue(clientAlias || '');
                      setIsEditingAlias(!isEditingAlias);
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border transition cursor-pointer shadow-xs ${
                      clientAlias
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
                        : 'bg-stone-800 text-amber-400 border-amber-500/30 hover:bg-amber-500/20'
                    }`}
                    title="Asignar o editar un alias para identificar a este cliente entre tus chats"
                  >
                    <Tag className="w-3 h-3 text-amber-400" />
                    <span>{clientAlias ? 'Alias Activo ✎' : '+ Asignar Alias'}</span>
                  </button>
                </div>

                {clientAlias && (
                  <div className="text-[10px] text-stone-400 truncate">
                    Nombre real: {clientParticipant}
                  </div>
                )}

                <div className="text-[11px] text-amber-400 font-semibold truncate max-w-[220px]">
                  Respondiendo como {collaborator.name}
                </div>
                <div className="text-[10px] text-stone-400 flex items-center gap-1 mt-0.5">
                  <HardHat className="w-3 h-3 text-amber-400" />
                  <span>{collaborator.specialtyTitle}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <div className="relative">
                <img
                  src={collaborator.avatar}
                  alt={collaborator.name}
                  className="w-11 h-11 rounded-xl object-cover border border-stone-700"
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-stone-900 animate-pulse" />
              </div>
              <div>
                <div className="text-sm font-bold text-white flex items-center gap-1.5">
                  <span>{collaborator.name}</span>
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                </div>
                <div className="text-[11px] text-amber-400 font-semibold truncate max-w-[170px] sm:max-w-[220px]">
                  {collaborator.specialtyTitle}
                </div>
                {responseLabel && (
                  <div
                    className="text-[10px] text-emerald-300 flex items-center gap-1 mt-0.5"
                    title={`Mediana de primera respuesta según ${stats?.answered} consulta(s) respondida(s)`}
                  >
                    <Zap className="w-3 h-3" />
                    <span>Responde en {responseLabel}</span>
                  </div>
                )}
                <div className="text-[10px] text-stone-400 flex items-center gap-1 mt-0.5 font-mono">
                  <Phone className="w-3 h-3 text-stone-400" />
                  <span>{collaborator.phone}</span>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            {/* Direct Phone Call for Client */}
            {!isThisCollaborator && (
              <a
                href={`tel:${collaborator.phone}`}
                className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 transition cursor-pointer"
                title="Llamar directamente por teléfono"
              >
                <Phone className="w-4 h-4 text-amber-400" />
              </a>
            )}

            {/* Notification Permission */}
            <button
              onClick={handleRequestPermission}
              className={`p-2 rounded-xl transition cursor-pointer ${
                permissionState === 'granted'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-amber-600 text-white animate-pulse'
              }`}
              title="Activar alertas sonoras y en pantalla"
            >
              <BellRing className="w-4 h-4" />
            </button>

            {/* Close button */}
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ALIAS EDITOR DRAWER / POPDOWN FOR TECHNICIAN */}
        {isThisCollaborator && isEditingAlias && (
          <div className="bg-stone-950 border-b border-amber-500/30 p-3.5 space-y-2.5 text-xs animate-in slide-in-from-top-2 duration-200">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-amber-400 flex items-center gap-1.5 text-xs">
                <Tag className="w-3.5 h-3.5" />
                <span>Asignar Alias o Etiqueta al Cliente</span>
              </span>
              <button 
                type="button"
                onClick={() => setIsEditingAlias(false)} 
                className="text-stone-400 hover:text-white p-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            
            <p className="text-[11px] text-stone-300">
              Personaliza el nombre de este chat para identificarlo fácilmente si tienes varias conversaciones abiertas.
            </p>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={aliasInputValue}
                onChange={(e) => setAliasInputValue(e.target.value)}
                placeholder="Ej: Sra. María - Calle 72 / Fuga Baño"
                className="flex-1 bg-stone-900 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveAlias();
                  }
                }}
              />
              <button
                type="button"
                onClick={() => handleSaveAlias()}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-500 text-white font-black rounded-xl text-xs transition cursor-pointer shadow-sm active:scale-95 shrink-0"
              >
                Guardar Alias
              </button>
              {clientAlias && (
                <button
                  type="button"
                  onClick={() => handleSaveAlias('')}
                  className="px-2.5 py-2 bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-rose-400 rounded-xl text-xs transition cursor-pointer shrink-0"
                  title="Eliminar alias personalizado"
                >
                  Quitar
                </button>
              )}
            </div>

            {/* Quick chips suggestions */}
            <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
              <span className="text-stone-400 font-medium">Sugerencias rápidas:</span>
              {['Urgente 🚨', 'Cotización 📋', 'Visita Hoy 🛠️', 'Chapinero 📍', 'Kennedy 📍', 'Casa 🏠', 'Apto 🏢'].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    const base = aliasInputValue ? aliasInputValue : (clientAlias || clientParticipant);
                    setAliasInputValue(`${base} - ${suggestion}`);
                  }}
                  className="px-2 py-0.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-300 border border-stone-700 transition cursor-pointer"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Live Sync Status & Role Switcher Banner */}
        <div className="bg-stone-100 border-b border-stone-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 text-emerald-800 font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
            <Radio className="w-3.5 h-3.5 text-emerald-600" />
            <span>Chat en Tiempo Real MultiDispositivo</span>
          </div>

          {/* Quick Role Switcher (Allows testing two-way chat on 1 or multiple phones) */}
          <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-stone-200 text-[11px]">
            <span className="text-stone-500 text-[10px] px-1 font-medium">Chatear como:</span>
            <button
              type="button"
              onClick={() => setChatRole('cliente')}
              className={`px-2 py-0.5 rounded font-bold transition cursor-pointer ${
                chatRole === 'cliente'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              <span className="flex items-center gap-1">
                <User className="w-3 h-3" />
                Cliente
              </span>
            </button>
            <button
              type="button"
              onClick={() => setChatRole('colaborador')}
              className={`px-2 py-0.5 rounded font-bold transition cursor-pointer ${
                chatRole === 'colaborador'
                  ? 'bg-stone-900 text-amber-400 shadow-xs'
                  : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              <span className="flex items-center gap-1">
                <HardHat className="w-3 h-3" />
                Técnico
              </span>
            </button>
          </div>
        </div>

        {/* Tiempo de llegada orientativo (solo vista de cliente) */}
        {chatRole === 'cliente' && !isThisCollaborator && arrivalRange && (
          <div className="bg-sky-50 border-b border-sky-200 px-3.5 py-2 flex items-center gap-2 text-[11px] text-sky-900">
            <Clock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span>
              A <strong>{collaborator.distanceKm.toFixed(1).replace('.', ',')} km</strong> de ti · llegada aproximada{' '}
              <strong>{arrivalRange.min} a {arrivalRange.max} min</strong>{' '}
              <span className="text-sky-700">(estimada por distancia; el técnico la confirma)</span>
            </span>
          </div>
        )}

        {/* Pop-up Screen Notification Alert Banner */}
        {notificationBanner && (
          <div className="bg-amber-500 text-stone-950 px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-bold shadow-xs animate-in slide-in-from-top duration-300">
            <div className="flex items-center gap-2 truncate">
              <Bell className="w-4 h-4 text-stone-950 shrink-0 animate-bounce" />
              <span className="truncate">{notificationBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotificationBanner(null)}
              className="p-1 hover:bg-black/10 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Messages List */}
        <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-stone-50/70">
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-[11px] text-emerald-950 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Chat en vivo con el servidor: </span>
              Los mensajes llegan al instante al otro teléfono. Usa las consultas rápidas para preguntar el tiempo de llegada, la posible solución o el costo aproximado.
            </div>
          </div>

          {messages.map((msg) => {
            // Is this message sent by the user viewing the screen right now?
            const isMe = msg.senderRole === chatRole;
            const isColab = msg.senderRole === 'colaborador';

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                {/* Sender label */}
                <div className={`text-[10px] font-bold mb-1 flex items-center gap-1 ${
                  isMe ? 'text-amber-700' : 'text-stone-600'
                }`}>
                  {isColab ? (
                    <>
                      <HardHat className="w-3 h-3 text-amber-600" />
                      <span>{msg.senderName} (Técnico)</span>
                    </>
                  ) : (
                    <>
                      <User className="w-3 h-3 text-blue-600" />
                      <span>
                        {clientAlias ? `${clientAlias} (${msg.senderName})` : msg.senderName} (Cliente)
                      </span>
                    </>
                  )}
                </div>

                <div
                  className={`max-w-[85%] p-3.5 rounded-2xl text-xs leading-relaxed shadow-xs ${
                    isMe
                      ? 'bg-amber-600 text-white rounded-br-xs'
                      : 'bg-white text-stone-800 border border-stone-200 rounded-bl-xs'
                  }`}
                >
                  {msg.estimate ? (
                    <div className="bg-white text-stone-800 rounded-xl p-3 border border-amber-200 space-y-1.5 min-w-[220px]">
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-700 uppercase tracking-wide">
                        <ClipboardList className="w-3.5 h-3.5" />
                        <span>Estimado del técnico</span>
                      </div>
                      {msg.estimate.etaMinutes ? (
                        <div className="flex items-start gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-sky-600 mt-0.5 shrink-0" />
                          <span>Llegada: <strong>~{msg.estimate.etaMinutes} min</strong></span>
                        </div>
                      ) : null}
                      {msg.estimate.solution ? (
                        <div className="flex items-start gap-1.5">
                          <Wrench className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                          <span>Posible solución: <strong>{msg.estimate.solution}</strong></span>
                        </div>
                      ) : null}
                      {msg.estimate.costApprox !== undefined ? (
                        <div className="flex items-start gap-1.5">
                          <Banknote className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                          <span>Costo aproximado: <strong>{formatCop(msg.estimate.costApprox)} COP</strong></span>
                        </div>
                      ) : null}
                      <div className="text-[10px] text-stone-500">
                        Valor informativo: puede variar al revisar en sitio. El valor final se acuerda al contratar.
                      </div>
                      {onHire && chatRole === 'cliente' && !isMe && !contractId && (
                        <button
                          type="button"
                          onClick={onHire}
                          className="w-full mt-1 px-3 py-2 bg-stone-900 hover:bg-stone-800 text-amber-400 font-extrabold rounded-lg text-[11px] transition cursor-pointer active:scale-95"
                        >
                          Contratar a {collaborator.name.split(' ')[0]}
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                  )}
                  <div
                    className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
                      isMe ? 'text-amber-200' : 'text-stone-400'
                    }`}
                  >
                    <span>{msg.timestamp}</span>
                    {isMe && <CheckCheck className="w-3 h-3 text-amber-200" />}
                  </div>
                </div>
              </div>
            );
          })}

          <div ref={messagesEndRef} />
        </div>

        {/* Consultas rápidas del cliente */}
        {chatRole === 'cliente' && !isThisCollaborator && (
          <div className="px-3 pt-2.5 pb-1 bg-white border-t border-stone-200">
            <div className="text-[10px] font-bold text-stone-500 mb-1.5">Consulta rápida (un toque):</div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {CLIENT_QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendQuickMessage(q)}
                  className="shrink-0 px-2.5 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-bold transition cursor-pointer active:scale-95 whitespace-nowrap"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Plantillas y estimado del técnico */}
        {chatRole === 'colaborador' && (
          <div className="px-3 pt-2.5 pb-1 bg-white border-t border-stone-200">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold text-stone-500">Respuestas rápidas:</span>
              <button
                type="button"
                onClick={() => {
                  setShowEstimateForm(!showEstimateForm);
                  setEstError(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 text-amber-400 text-[11px] font-extrabold transition cursor-pointer active:scale-95"
              >
                <ClipboardList className="w-3 h-3" />
                <span>{showEstimateForm ? 'Cerrar estimado' : 'Enviar estimado'}</span>
              </button>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {TECH_QUICK_TEMPLATES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => applyTemplate(t)}
                  className="shrink-0 px-2.5 py-1.5 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200 text-[11px] font-bold transition cursor-pointer active:scale-95 whitespace-nowrap"
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}

        {chatRole === 'colaborador' && showEstimateForm && (
          <form onSubmit={handleSendEstimate} className="px-3 py-3 bg-amber-50 border-t border-amber-200 space-y-2 text-xs">
            <div className="font-extrabold text-amber-900 flex items-center gap-1.5">
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Estimado para el cliente (informativo, no vinculante)</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] font-bold text-stone-600">Llegada (minutos)</span>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  inputMode="numeric"
                  value={estEta}
                  onChange={(e) => setEstEta(e.target.value)}
                  placeholder="Ej: 30"
                  className="w-full bg-white border border-amber-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold text-stone-600">Costo aproximado (COP)</span>
                <input
                  type="number"
                  min={0}
                  max={50000000}
                  inputMode="numeric"
                  value={estCost}
                  onChange={(e) => setEstCost(e.target.value)}
                  placeholder="Ej: 120000"
                  className="w-full bg-white border border-amber-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-[10px] font-bold text-stone-600">Posible solución</span>
              <input
                type="text"
                maxLength={300}
                value={estSolution}
                onChange={(e) => setEstSolution(e.target.value)}
                placeholder="Ej: Cambiar el sello de la llave y revisar la presión"
                className="w-full bg-white border border-amber-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </label>
            {estError && (
              <div className="text-[11px] text-rose-700 font-bold flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{estError}</span>
              </div>
            )}
            <button
              type="submit"
              className="w-full px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white font-extrabold rounded-lg text-xs transition cursor-pointer active:scale-95"
            >
              Enviar estimado al cliente
            </button>
          </form>
        )}

        {inputWarning && (
          <div className="px-3 py-1.5 bg-rose-50 border-t border-rose-200 text-[11px] text-rose-700 font-bold flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{inputWarning}</span>
          </div>
        )}

        {/* Message Input Bar */}
        <form onSubmit={handleSendMessage} className="p-3 bg-white border-t border-stone-200 flex items-center gap-2">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleAttachImage}
            accept="image/*"
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="p-2 text-stone-500 hover:text-stone-800 hover:bg-stone-100 rounded-xl transition cursor-pointer"
            title="Adjuntar foto de la labor o zona de trabajo"
          >
            <ImageIcon className="w-4 h-4" />
          </button>

          <input
            type="text"
            ref={inputRef}
            value={inputMessage}
            onChange={(e) => {
              setInputMessage(e.target.value);
              if (inputWarning) setInputWarning(null);
            }}
            placeholder={
              chatRole === 'colaborador'
                ? `Responder como ${collaborator.name} (Técnico)...`
                : 'Escribe tu mensaje al técnico aquí...'
            }
            className="flex-1 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-800 placeholder-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
          />

          <button
            type="submit"
            className="p-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl transition cursor-pointer shadow-xs active:scale-95"
            title="Enviar mensaje en tiempo real"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>

        {/* Optional Carrier SMS Link at the bottom for SMS fallback */}
        <div className="bg-stone-50 border-t border-stone-200 px-3 py-1.5 flex items-center justify-between text-[10px] text-stone-500">
          <span>Opción secundaria de operador móvil:</span>
          <a
            href={smsUrl}
            className="inline-flex items-center gap-1 text-stone-700 hover:text-stone-900 font-bold hover:underline"
            title="Abrir aplicación de SMS de la SIM card"
          >
            <Smartphone className="w-3 h-3 text-amber-600" />
            <span>Abrir app SMS celular</span>
          </a>
        </div>
      </div>
    </div>
  );
};
