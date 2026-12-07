import React, { useState, useMemo, useEffect } from 'react';
import { 
  MOCK_COLLABORATORS, 
  MOCK_CATEGORIES, 
  MOCK_CONTRACTS, 
  MOCK_NOTIFICATIONS, 
  MOCK_INITIAL_LOCATION 
} from './data/mockData';
import { 
  Collaborator, 
  WorkContract, 
  NotificationItem, 
  LocationCoordinates, 
  ServiceStatus,
  ActiveUserProfile
} from './types';
import { Header } from './components/Header';
import { OpportunitiesPanel } from './components/OpportunitiesPanel';
import { CategoryFilter } from './components/CategoryFilter';
import { SearchBar } from './components/SearchBar';
import { InteractiveMap } from './components/InteractiveMap';
import { CollaboratorCard } from './components/CollaboratorCard';
import { CollaboratorProfileModal } from './components/CollaboratorProfileModal';
import { TrackingModal } from './components/TrackingModal';
import { PrivateChatModal } from './components/PrivateChatModal';
import { CollaboratorPortalModal } from './components/CollaboratorPortalModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import { AdminAuthModal } from './components/AdminAuthModal';
import { DockerArchitectureModal } from './components/DockerArchitectureModal';
import { LocationModal } from './components/LocationModal';
import { HistoryModal } from './components/HistoryModal';
import { ProfileSelectModal } from './components/ProfileSelectModal';
import { CollaboratorInboxModal } from './components/CollaboratorInboxModal';
import { TechnicianWorkspace } from './components/TechnicianWorkspace';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ShieldCheck, Compass, Sparkles, Database, ClipboardList, Wrench, AlertTriangle, MapPin, Zap, PaintRoller, House, Settings, ArrowRight, HardHat } from 'lucide-react';
import { api, techSession } from './services/api';
import { subscribeToCollaborators, subscribeToContracts } from './services/sync';

export default function App() {
  // State
  const [collaborators, setCollaborators] = useState<Collaborator[]>(MOCK_COLLABORATORS);
  const [contracts, setContracts] = useState<WorkContract[]>(MOCK_CONTRACTS);
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => {
    try {
      const raw = localStorage.getItem('multioficios_notifications');
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return MOCK_NOTIFICATIONS;
  });

  useEffect(() => {
    try {
      localStorage.setItem('multioficios_notifications', JSON.stringify(notifications));
    } catch {
      // ignore
    }
  }, [notifications]);
  const [userLocation, setUserLocation] = useState<LocationCoordinates>(MOCK_INITIAL_LOCATION);
  const [isDatabaseConnected, setIsDatabaseConnected] = useState<boolean>(false);
  const [demoBannerClosed, setDemoBannerClosed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('multioficios_demo_banner_closed') === '1';
    } catch {
      return false;
    }
  });

  // Enlace de invitación para técnicos: https://tu-dominio/#tecnicos abre el formulario de vinculación
  useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash === '#tecnicos') setIsColaboratorPortalOpen(true);
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, []);

  // Si la sesión de técnico venció (o nunca se inició en esta pestaña), el dispositivo vuelve al modo cliente
  const resetToClientProfile = (reason: string) => {
    techSession.clear();
    sessionStorage.removeItem('multioficios_verified_demo_id');
    const clientProfile: ActiveUserProfile = {
      id: `client-${Math.random().toString(36).substring(2, 9)}`,
      role: 'cliente',
      name: 'Cliente MultiOficios',
      phone: '+57 300 123 4567',
    };
    setActiveProfile(clientProfile);
    try {
      localStorage.setItem('multioficios_active_profile', JSON.stringify(clientProfile));
    } catch {
      // ignore
    }
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: 'Sesión de técnico finalizada',
        message: reason,
        timestamp: 'Ahora mismo',
        type: 'system',
        read: false,
      },
      ...prev,
    ]);
  };

  useEffect(() => {
    const onExpired = () => {
      const profile = JSON.parse(localStorage.getItem('multioficios_active_profile') || 'null');
      if (profile?.role === 'colaborador' && sessionStorage.getItem('multioficios_verified_demo_id') === (profile.collaboratorId || profile.id)) return;
      resetToClientProfile('Tu sesión de técnico venció. Entra de nuevo con tu contraseña desde el selector de perfil.');
    };
    window.addEventListener('multioficios_tech_auth_expired', onExpired);
    return () => window.removeEventListener('multioficios_tech_auth_expired', onExpired);
  }, []);

  const closeColaboratorPortal = () => {
    setIsColaboratorPortalOpen(false);
    if (window.location.hash === '#tecnicos') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  // Sincronización en tiempo real con el servidor (PostgreSQL + Server-Sent Events)
  useEffect(() => {
    const unsubscribeColabs = subscribeToCollaborators(
      (remoteColabs, isRemote) => {
        if (remoteColabs) setCollaborators(remoteColabs);
        if (isRemote) setIsDatabaseConnected(true);
      },
      () => setIsDatabaseConnected(false),
    );

    const unsubscribeContracts = subscribeToContracts(
      (remoteContracts) => setContracts(remoteContracts),
      () => setIsDatabaseConnected(false),
    );

    return () => {
      unsubscribeColabs();
      unsubscribeContracts();
    };
  }, []);

  // Filters & View State
  const [selectedCategory, setSelectedCategory] = useState<string>('todos');
  const [serviceCatalogCategory, setServiceCatalogCategory] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [radiusKm, setRadiusKm] = useState<number>(10);
  const [sortBy, setSortBy] = useState<string>('rating');
  const [availableTodayOnly, setAvailableTodayOnly] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'split' | 'list' | 'map'>('list');
  const [mapRequested, setMapRequested] = useState(false);
  const [publishNeedOpen, setPublishNeedOpen] = useState(false);
  const openTechnicianMap = () => { setMapRequested(true); setViewMode('map'); window.setTimeout(() => document.getElementById('mf-servicios')?.scrollIntoView({ behavior: 'smooth' }), 80); };
  const [selectedColabId, setSelectedColabId] = useState<string | null>(null);

  // Modals
  const [profileModalColab, setProfileModalColab] = useState<Collaborator | null>(null);
  const [hireModalColab, setHireModalColab] = useState<Collaborator | null>(null);
  const [chatModalColab, setChatModalColab] = useState<Collaborator | null>(null);
  const [chatModalContractId, setChatModalContractId] = useState<string | undefined>(undefined);
  const [chatModalDirectChatId, setChatModalDirectChatId] = useState<string | undefined>(undefined);
  const [isTrackingModalOpen, setIsTrackingModalOpen] = useState<boolean>(false);
  const [selectedContractIdForTracking, setSelectedContractIdForTracking] = useState<string | undefined>(undefined);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState<boolean>(false);
  const [isColaboratorPortalOpen, setIsColaboratorPortalOpen] = useState<boolean>(false);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState<boolean>(false);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(false);
  const [isAdminAuthModalOpen, setIsAdminAuthModalOpen] = useState<boolean>(false);
  const [isDockerModalOpen, setIsDockerModalOpen] = useState<boolean>(false);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState<boolean>(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);
  const [isInboxModalOpen, setIsInboxModalOpen] = useState<boolean>(false);

  // Contratación única: el catálogo inicia una solicitud real, no un contrato paralelo.
  const handleStartUnifiedHire = (collaborator: Collaborator) => {
    try {
      sessionStorage.setItem('mo_hire_intent', JSON.stringify({
        technicianId: collaborator.id,
        technicianName: collaborator.name,
        category: collaborator.category,
        specialty: collaborator.specialtyTitle,
      }));
    } catch {}
    setHireModalColab(null);
    setProfileModalColab(null);
    setPublishNeedOpen(true);
    window.setTimeout(() => document.getElementById('mf-oportunidades')?.scrollIntoView({behavior:'smooth',block:'start'}), 100);
  };

  // Todas las conversaciones operativas se gestionan desde la solicitud autenticada.
  // Los chats antiguos de contratos de demostración no se mezclan con mensajes privados.
  const handleOpenChatWithCollaborator = (_colab: Collaborator, _contractId?: string, _directChatId?: string) => {
    setIsTrackingModalOpen(false);
    const target = activeProfile?.role === 'colaborador' ? 'mf-tech-opportunities' : 'mf-oportunidades';
    document.getElementById(target)?.scrollIntoView({behavior:'smooth',block:'start'});
    window.alert('El chat único está en Mis solicitudes / Tablero de oportunidades. Abre la solicitud y selecciona «Abrir conversación». Si todavía no tienes una solicitud, publícala primero. Los chats antiguos de contratos de demostración no se fusionan automáticamente.');
  };

  // Active User Profile (Remembers whether user is Cliente or Colaborador)
  const [activeProfile, setActiveProfile] = useState<ActiveUserProfile>(() => {
    try {
      const saved = localStorage.getItem('multioficios_active_profile');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.role) {
          if (!parsed.id) {
            parsed.id = parsed.role === 'cliente'
              ? `client-${Math.random().toString(36).substring(2, 9)}`
              : (parsed.collaboratorId || 'colab-1');
            try {
              localStorage.setItem('multioficios_active_profile', JSON.stringify(parsed));
            } catch {}
          }
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    const defaultClientId = `client-${Math.random().toString(36).substring(2, 9)}`;
    const initialProfile: ActiveUserProfile = {
      id: defaultClientId,
      role: 'cliente',
      name: 'Cliente MultiOficios',
      phone: '+57 300 123 4567'
    };
    try {
      localStorage.setItem('multioficios_active_profile', JSON.stringify(initialProfile));
    } catch {}
    return initialProfile;
  });

  const handleSelectProfile = (newProfile: ActiveUserProfile) => {
    // La validación del modal acaba de finalizar. Guardar únicamente la sesión
    // de demostración; los técnicos reales usan el token firmado del servidor.
    if (newProfile.role === 'colaborador') {
      const selected = collaborators.find(c => c.id === (newProfile.collaboratorId || newProfile.id));
      if (selected?.isDemo) {
        sessionStorage.setItem('multioficios_verified_demo_id', selected.id);
      } else {
        sessionStorage.removeItem('multioficios_verified_demo_id');
      }
    } else {
      sessionStorage.removeItem('multioficios_verified_demo_id');
    }
    const targetId = newProfile.id || (newProfile.role === 'colaborador' ? (newProfile.collaboratorId || 'colab-1') : `client-${Math.random().toString(36).substring(2, 9)}`);
    const enrichedProfile: ActiveUserProfile = {
      ...newProfile,
      id: targetId,
      collaboratorId: newProfile.role === 'colaborador' ? (newProfile.collaboratorId || targetId) : undefined,
    };
    // La sesión de técnico solo existe mientras el perfil activo sea ese técnico
    if (enrichedProfile.role !== 'colaborador') techSession.clear();
    setActiveProfile(enrichedProfile);
    setMapRequested(false);
    setViewMode('list');
    try {
      localStorage.setItem('multioficios_active_profile', JSON.stringify(enrichedProfile));
    } catch {
      // ignore
    }
  };

  // Un perfil de técnico guardado de una visita anterior no entra sin contraseña: la sesión dura lo que la pestaña
  useEffect(() => {
    if (activeProfile.role !== 'colaborador' || techSession.get()) return;
    const mine = collaborators.find((c) => c.id === (activeProfile.collaboratorId || activeProfile.id));
    const demoVerified = mine?.isDemo &&
      sessionStorage.getItem('multioficios_verified_demo_id') === mine.id;
    if (mine && !demoVerified && !techSession.get()) {
      resetToClientProfile('Para entrar como técnico debes iniciar sesión con tu contraseña.');
    }
  }, [collaborators, activeProfile]);

  // Calculate distance from user's current location using Haversine formula
  const collaboratorsWithCalculatedDistance = useMemo(() => {
    return collaborators.map((c) => {
      const R = 6371; // Earth's radius in km
      const dLat = ((c.location.lat - userLocation.lat) * Math.PI) / 180;
      const dLon = ((c.location.lng - userLocation.lng) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((userLocation.lat * Math.PI) / 180) *
          Math.cos((c.location.lat * Math.PI) / 180) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      const dist = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      const distKm = Math.round(R * dist * 10) / 10;

      return {
        ...c,
        distanciaKm: distKm,
      };
    });
  }, [collaborators, userLocation]);

  // Filtered & Sorted Collaborators
  const filteredCollaborators = useMemo(() => {
    return collaboratorsWithCalculatedDistance
      .filter((c) => {
        // Pending approval, rejected or suspended (unverified) collaborators are NOT published on the public map/catalog
        if (c.approvalStatus === 'pendiente_aprobacion' || c.approvalStatus === 'rechazado' || !c.isVerified) {
          return false;
        }

        // Distance filter
        if (c.distanciaKm > radiusKm) return false;

        // Category filter
        if (selectedCategory !== 'todos' && c.category !== selectedCategory) return false;

        // Available today filter
        if (availableTodayOnly && c.availability !== 'disponible_hoy') return false;

        // Search query filter
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchName = c.name.toLowerCase().includes(q);
          const matchTitle = c.specialtyTitle.toLowerCase().includes(q);
          const matchBio = c.bio.toLowerCase().includes(q);
          const matchNeighborhood = c.location.neighborhood.toLowerCase().includes(q);
          if (!matchName && !matchTitle && !matchBio && !matchNeighborhood) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'distance':
            return a.distanciaKm - b.distanciaKm;
          case 'price_asc':
            return a.dailyRate - b.dailyRate;
          case 'price_desc':
            return b.dailyRate - a.dailyRate;
          case 'experience':
            return b.yearsExperience - a.yearsExperience;
          case 'rating':
          default:
            return b.rating - a.rating;
        }
      });
  }, [collaboratorsWithCalculatedDistance, radiusKm, selectedCategory, availableTodayOnly, searchQuery, sortBy]);

  // Handler for adding a new contract
  const handleContractCreated = (newContract: WorkContract) => {
    // El contrato ya fue creado y certificado en el backend por HireModal
    setContracts((prev) => [newContract, ...prev]);

    // Add automated notification
    const newNotif: NotificationItem = {
      id: `notif-${Date.now()}`,
      title: 'Obra Contratada con Pago en Custodia',
      message: `Contrato ${newContract.orderNumber} con ${newContract.collaboratorName} activado. Fondos retenidos bajo custodia fiduciaria.`,
      timestamp: 'Ahora',
      read: false,
      contractId: newContract.id,
      type: 'contract',
    };
    setNotifications((prev) => [newNotif, ...prev]);
    setHireModalColab(null);
    setSelectedContractIdForTracking(newContract.id);
    setIsTrackingModalOpen(true);
  };

  // Handler for updating service status
  const handleUpdateStatus = (
    contractId: string, 
    nextStatus: ServiceStatus, 
    note: string, 
    photoUrl?: string
  ) => {
    // Sincronizar con el backend Express
    const actorId = activeProfile.role === 'colaborador' ? activeProfile.collaboratorId : activeProfile.id;
    const adminToken = sessionStorage.getItem('multioficios_admin_token') || undefined;
    api.updateContractStatus(contractId, { status: nextStatus, note, photoUrl, actorId }, adminToken).catch((e) =>
      console.warn('Sync status API:', e)
    );

    setContracts((prev) =>
      prev.map((c) => {
        if (c.id !== contractId) return c;
        const newUpdate = {
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          status: nextStatus,
          note,
          photoUrl,
        };
        const updatedContract = {
          ...c,
          status: nextStatus,
          progressUpdates: [...c.progressUpdates, newUpdate],
        };
        return updatedContract;
      })
    );
  };

  // Handler for releasing escrow funds (Verificado con Backend Express y Firma Fiduciaria)
  const handleReleaseEscrow = async (contractId: string) => {
    const adminToken = sessionStorage.getItem('multioficios_admin_token') || undefined;
    const clientId = activeProfile.role === 'admin' ? undefined : activeProfile.id;

    try {
      const res = await api.releaseEscrow(contractId, clientId, adminToken);
      if (res.ok && res.contract) {
        setContracts((prev) => prev.map((c) => (c.id === contractId ? res.contract : c)));

        const releasedContract = res.contract;
        setNotifications((prev) => [
          {
            id: `notif-${Date.now()}`,
            title: 'Fondos Liberados al Colaborador',
            message: `El pago de $${releasedContract.totalAmount.toLocaleString('es-CO')} ha sido dispersado exitosamente a ${releasedContract.collaboratorName}.`,
            timestamp: 'Ahora',
            read: false,
            contractId,
            type: 'payment',
          },
          ...prev,
        ]);
      }
    } catch (err) {
      console.error('Error al liberar fondos en custodia:', err);
      alert(`No se pudo autorizar la liberación de fondos: ${(err as Error).message}`);
    }
  };

  // Handler for submitting customer review
  const handleSubmitReview = (contractId: string, stars: number, feedback: string) => {
    const contract = contracts.find((c) => c.id === contractId);
    if (!contract) return;

    // El servidor recalcula y guarda la calificación promedio
    api
      .addReview(contract.collaboratorId, {
        rating: stars,
        comment: feedback,
        clientId: contract.clientId,
        clientName: contract.clientName,
        serviceTitle:
          contract.serviceType === 'jornal'
            ? 'Jornal completo'
            : contract.serviceType === 'por_horas' || contract.serviceType === 'horas'
              ? 'Servicio por horas'
              : 'Servicio por obra',
      })
      .catch((e) => console.warn('Reseña en el servidor:', e));

    setCollaborators((prev) =>
      prev.map((c) => {
        if (c.id !== contract.collaboratorId) return c;
        const newReview = {
          id: `rev-${Date.now()}`,
          clientId: contract.clientId,
          clientName: contract.clientName,
          clientAvatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
          rating: stars,
          date: 'Hoy',
          comment: feedback,
          serviceTitle: contract.serviceType === 'jornal'
            ? 'Jornal completo'
            : (contract.serviceType === 'por_horas' || contract.serviceType === 'horas')
              ? 'Servicio por horas'
              : 'Servicio por obra',
        };
        const total = c.reviewCount + 1;
        const newAvg = Math.round(((c.rating * c.reviewCount + stars) / total) * 10) / 10;
        const updatedColab = {
          ...c,
          rating: newAvg,
          reviewCount: total,
          reviews: [newReview, ...c.reviews],
        };
        return updatedColab;
      })
    );
  };

  // Handler for registering/updating collaborator from portal (onboarding)
  const handleRegisterCollaborator = async (
    partial: Partial<Collaborator>,
    password: string,
  ): Promise<{ ok: boolean; error?: string }> => {
    const newColab: Collaborator = {
      id: `colab-${Date.now()}`,
      name: partial.name || 'Técnico Postulante',
      documentIdNumber: partial.documentIdNumber || '',
      email: partial.email || '',
      avatar: partial.avatar || 'https://images.unsplash.com/photo-1540569014015-19a7be504e3a?w=300&auto=format&fit=crop&q=80',
      category: partial.category || 'plomeria',
      secondaryCategories: partial.secondaryCategories || [],
      specialtyTitle: partial.specialtyTitle || 'Técnico de Obra y Mantenimiento',
      rating: 5.0,
      reviewCount: 0,
      yearsExperience: partial.yearsExperience || 5,
      completedJobsCount: 0,
      isVerified: false, // Must be audited and approved by admin
      approvalStatus: partial.approvalStatus || 'pendiente_aprobacion',
      appliedAt: partial.appliedAt || 'Hoy',
      bio: partial.bio || 'Técnico profesional de oficios varios disponible para contratación.',
      dailyRate: partial.dailyRate || 130000,
      hourlyRate: partial.hourlyRate || 26000,
      availability: partial.availability || 'disponible_hoy',
      badges: partial.badges || ['ARL Riesgo III', 'En Auditoría'],
      phone: partial.phone || '+57 312 456 7890',
      location: partial.location || {
        lat: userLocation.lat + 0.005,
        lng: userLocation.lng + 0.004,
        address: 'Calle 10 sur # 45-20',
        neighborhood: userLocation.neighborhood,
        city: userLocation.city,
      },
      distanceKm: 0.8,
      certifications: partial.certifications || {
        arlRiskLevel: 'Riesgo III',
        backgroundCheckStatus: 'En revisión',
        technicalDegree: 'Técnico SENA',
        verifiedDate: '2026-03-20',
      },
      portfolio: [
        {
          id: 'port-new-1',
          title: 'Labor de Instalación y Mantenimiento',
          description: 'Obra civil entregada a satisfacción con póliza de garantía',
          imageUrl: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=500&auto=format&fit=crop&q=80',
          category: partial.category || 'plomeria',
          completionDate: 'Marzo 2026',
        }
      ],
      reviews: [],
    };

    // El servidor valida la contraseña, la cobertura y los datos; si lo rechaza, se muestra el motivo en el formulario
    try {
      await api.registerCollaborator(newColab, password);
    } catch (e) {
      return { ok: false, error: (e as Error).message || 'No se pudo completar el registro.' };
    }
    setCollaborators((prev) => [{ ...newColab, hasPassword: true }, ...prev]);

    // Con el registro aceptado, este dispositivo entra como el nuevo técnico (con su sesión)
    try {
      await api.technicianLogin(newColab.id, password);
      handleSelectProfile({
        role: 'colaborador',
        collaboratorId: newColab.id,
        name: newColab.name,
        phone: newColab.phone,
        avatar: newColab.avatar,
        specialtyTitle: newColab.specialtyTitle,
      });
    } catch (e) {
      console.warn('Registro aceptado, pero no se pudo iniciar la sesión automáticamente:', e);
    }

    // Add alert in notifications feed for administrator attention
    const newNotif: NotificationItem = {
      id: `notif-${Date.now()}`,
      title: 'Nueva Solicitud de Vinculación',
      message: `${newColab.name} ha radicado su expediente en ${newColab.location.neighborhood}. Requiere revisión y aprobación en la Consola Administrativa.`,
      timestamp: 'Ahora mismo',
      type: 'system',
      read: false,
    };
    setNotifications((prev) => [newNotif, ...prev]);
    return { ok: true };
  };

  // Handler for administrator approving a candidate
  const handleApproveCollaborator = (colabId: string) => {
    const adminToken = sessionStorage.getItem('multioficios_admin_token') || undefined;
    api.approveCollaborator(colabId, { approvalStatus: 'aprobado', isVerified: true }, adminToken).catch((e) =>
      console.warn('Sync aprobación API:', e)
    );

    setCollaborators((prev) =>
      prev.map((c) => {
        if (c.id === colabId) {
          const approved = {
            ...c,
            approvalStatus: 'aprobado' as const,
            isVerified: true,
            badges: c.badges.filter((b) => b !== 'En Auditoría').concat(['Verificado MultiOficios']),
          };
          return approved;
        }
        return c;
      })
    );

    const target = collaborators.find((c) => c.id === colabId);
    const targetName = target ? target.name : 'El colaborador';
    const targetHood = target ? target.location.neighborhood : 'Bogotá';

    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: '¡Colaborador Aprobado y Publicado!',
        message: `${targetName} ha sido aprobado por el Administrador. Su perfil y servicios ya están activos en el mapa interactivo de ${targetHood}.`,
        timestamp: 'Ahora mismo',
        type: 'system',
        read: false,
      },
      ...prev,
    ]);
  };

  // Handler for administrator rejecting a candidate
  const handleRejectCollaborator = (colabId: string) => {
    const adminToken = sessionStorage.getItem('multioficios_admin_token') || undefined;
    api.approveCollaborator(colabId, { approvalStatus: 'rechazado', isVerified: false }, adminToken).catch((e) =>
      console.warn('Sync rechazo API:', e)
    );

    setCollaborators((prev) =>
      prev.map((c) => {
        if (c.id === colabId) {
          const rejected = {
            ...c,
            approvalStatus: 'rechazado' as const,
            isVerified: false,
          };
          return rejected;
        }
        return c;
      })
    );

    const target = collaborators.find((c) => c.id === colabId);
    const targetName = target ? target.name : 'El técnico';

    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: 'Solicitud de Vinculación Rechazada',
        message: `La postulación de ${targetName} ha sido rechazada tras la auditoría de antecedentes y documentos.`,
        timestamp: 'Ahora mismo',
        type: 'system',
        read: false,
      },
      ...prev,
    ]);
  };

  const handleToggleVerification = (colabId: string) => {
    const current = collaborators.find((c) => c.id === colabId);
    if (current) {
      const adminToken = sessionStorage.getItem('multioficios_admin_token') || undefined;
      api
        .approveCollaborator(
          colabId,
          { approvalStatus: current.approvalStatus || 'aprobado', isVerified: !current.isVerified },
          adminToken,
        )
        .catch((e) => console.warn('Sync verificación API:', e));
    }

    setCollaborators((prev) =>
      prev.map((c) => {
        if (c.id === colabId) {
          const toggled = { ...c, isVerified: !c.isVerified };
          return toggled;
        }
        return c;
      })
    );
  };

  // Handler for admin updating a collaborator profile
  const handleUpdateCollaborator = (updatedColab: Collaborator) => {
    setCollaborators((prev) =>
      prev.map((c) => (c.id === updatedColab.id ? updatedColab : c))
    );
    const adminToken = sessionStorage.getItem('multioficios_admin_token') || undefined;
    api.syncCollaborator(updatedColab, adminToken).catch((e) => console.warn('Sync colab update en backend:', e));

    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: 'Perfil de Colaborador Actualizado',
        message: `El administrador ha modificado y guardado los datos del perfil de ${updatedColab.name}.`,
        timestamp: 'Ahora mismo',
        type: 'system',
        read: false,
      },
      ...prev,
    ]);
  };

  // Handler for updating collaborator live availability (Disponible / En Obra / Pausado)
  const handleUpdateCollaboratorAvailability = (colabId: string, availability: Collaborator['availability']) => {
    api.updateAvailability(colabId, availability).catch((e) => console.warn('Sync disponibilidad API:', e));

    setCollaborators((prev) =>
      prev.map((c) => {
        if (c.id === colabId) {
          const updated = { ...c, availability };
          return updated;
        }
        return c;
      })
    );
  };

  // Handler for generating a demo sample work request for technician testing
  const handleCreateSampleRequest = async (colabId: string) => {
    const targetColab = collaborators.find((c) => c.id === colabId) || collaborators[0];
    const clientTargetId = activeProfile?.id || `client-${Date.now().toString(36)}`;
    const clientTargetName = activeProfile?.name || 'Cliente MultiOficios';
    const clientTargetPhone = activeProfile?.phone || '+57 311 589 4432';

    const baseAmount = targetColab.dailyRate || 140000;
    const arlInsuranceFee = 12000;
    const platformProtectionFee = Math.round(baseAmount * 0.05);
    const totalAmount = baseAmount + arlInsuranceFee + platformProtectionFee;

    try {
      const paymentReceipt = await api.initiatePayment({
        method: 'pse',
        bankEntity: 'Bancolombia (Muestra)',
        amount: totalAmount,
        collaboratorId: targetColab.id,
        serviceType: 'jornal',
        unitsCount: 1,
        baseAmount,
        collaboratorDailyRate: targetColab.dailyRate,
        collaboratorHourlyRate: targetColab.hourlyRate,
        workDescription: '[Muestra de Demostración] Instalación y reparación técnica de griferías con fondos en custodia fiduciaria.',
      });

      const newContractPayload: Partial<WorkContract> = {
        orderNumber: `ORD-${Math.floor(1000 + Math.random() * 9000)}`,
        clientId: clientTargetId,
        clientName: clientTargetName,
        clientPhone: clientTargetPhone,
        collaboratorId: targetColab.id,
        collaboratorName: targetColab.name,
        collaboratorSpecialty: targetColab.specialtyTitle,
        collaboratorAvatar: targetColab.avatar,
        serviceType: 'jornal',
        unitsCount: 1,
        baseAmount,
        arlInsuranceFee,
        platformProtectionFee,
        totalAmount,
        status: 'fondos_en_custodia',
        workDescription: '[Muestra de Demostración] Instalación y reparación técnica de griferías con fondos en custodia fiduciaria.',
        location: {
          lat: 4.6750,
          lng: -74.0550,
          address: 'Carrera 15 # 85-30 Apto 402',
          city: 'Bogotá D.C.',
          neighborhood: 'Chicó Norte',
        },
        scheduledDate: 'Hoy',
        scheduledTime: '2:30 PM',
        paymentMethod: 'pse',
        paymentTransactionId: paymentReceipt.transactionId,
        paymentReceiptAmount: paymentReceipt.amount,
        collaboratorDailyRate: targetColab.dailyRate,
        collaboratorHourlyRate: targetColab.hourlyRate,
        isSample: true,
        escrowStatus: 'fondos_retenidos',
      };

      const res = await api.createContract(newContractPayload);
      if (res && res.contract) {
        handleContractCreated(res.contract);
      }
    } catch (e) {
      console.warn('Error al crear muestra fiduciaria en servidor:', e);
    }
  };

  const handleOpenAdmin = () => {
    setIsAdminAuthModalOpen(true);
  };

  const handleAdminAuthSuccess = () => {
    setIsAdminAuthenticated(true);
    setIsAdminAuthModalOpen(false);
    setIsAdminPanelOpen(true);
  };

  const handleAdminLogout = () => {
    setIsAdminAuthenticated(false);
    setIsAdminPanelOpen(false);
  };

  return (
    <div className="min-h-screen bg-stone-100/70 text-stone-900 flex flex-col font-sans">
      {/* PWA Mobile Install Banner (if installable and not dismissed) */}
      <PWAInstallButton variant="banner" />

      {/* Offline Status Toast */}
      <OfflineIndicator />

      {/* Aviso de plataforma en despliegue inicial */}
      {!demoBannerClosed && (
        <div className="bg-stone-900 text-stone-100 px-4 py-2.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs">
          <span className="text-center">
            <strong className="text-amber-400">Plataforma en despliegue inicial:</strong>{' '}
            {collaborators.some((c) => c.isDemo)
              ? 'los técnicos con la etiqueta DEMOSTRACIÓN y los pagos son de ejemplo; no se mueve dinero real.'
              : 'los pagos son simulados; no se mueve dinero real.'}
          </span>
          <button
            type="button"
            onClick={() => setIsColaboratorPortalOpen(true)}
            className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold transition cursor-pointer active:scale-95"
          >
            ¿Eres técnico? Únete
          </button>
          <button
            type="button"
            onClick={() => {
              setDemoBannerClosed(true);
              try {
                sessionStorage.setItem('multioficios_demo_banner_closed', '1');
              } catch {
                // ignore
              }
            }}
            className="text-stone-400 hover:text-white font-bold cursor-pointer"
            aria-label="Cerrar aviso"
          >
            ✕
          </button>
        </div>
      )}


      {/* Header */}
      <Header
        userLocation={userLocation}
        onChangeLocationClick={() => setIsLocationModalOpen(true)}
        onOpenContractsClick={() => setIsHistoryModalOpen(true)}
        onOpenColaboratorPortalClick={() => setIsColaboratorPortalOpen(true)}
        onOpenAdminClick={handleOpenAdmin}
        onOpenMapClick={openTechnicianMap}
        onOpenProfileModal={() => setIsProfileModalOpen(true)}
        onSelectClientMode={() => {
          if (activeProfile.role === 'cliente') return;
          resetToClientProfile('Cambio voluntario a modo Cliente');
          setMapRequested(false);
          setViewMode('list');
        }}
        onOpenInboxModal={() => setIsInboxModalOpen(true)}
        activeProfile={activeProfile}
        isAdminAuthenticated={isAdminAuthenticated}
        activeContractsCount={contracts.filter((c) => c.status !== 'finalizado').length}
        isDatabaseConnected={isDatabaseConnected}
        notifications={notifications}
        onMarkNotificationAsRead={(id) => {
          setNotifications((prev) =>
            prev.map((n) => (n.id === id ? { ...n, read: true } : n))
          );
        }}
        onSelectContractFromNotification={(contractId) => {
          setSelectedContractIdForTracking(contractId);
          setIsTrackingModalOpen(true);
        }}
      />

      {/* View Switch: If active profile is a Technician, show the dedicated Technician Workspace */}
      {activeProfile.role === 'colaborador' ? (
        <div className="w-full flex-1 mf-technician-page">
          <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4">
            <div className="mf-technician-hero rounded-3xl border border-blue-100 p-6 sm:p-10 shadow-sm">
              <div className="relative z-10 max-w-xl">
                <span className="text-orange-600 font-bold text-sm">MultiOficios · Modo Técnico</span>
                <h1 className="text-3xl sm:text-5xl font-extrabold text-blue-950 leading-tight mt-3">Encuentra trabajos y <span className="text-orange-500">haz crecer tu negocio</span></h1>
                <p className="text-blue-900 mt-4 text-base sm:text-lg">Consulta oportunidades, responde a tus clientes y gestiona tus servicios desde un solo lugar.</p>
                <div className="flex flex-wrap gap-3 mt-5">
                  <a href="#mf-tech-jobs" className="inline-flex items-center justify-center bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-xl px-6 py-3 min-h-12">Mis trabajos</a>
                  <a href="#mf-tech-inbox" className="inline-flex items-center justify-center bg-white hover:bg-blue-50 border border-blue-700 text-blue-950 font-bold rounded-xl px-6 py-3 min-h-12">Mensajes</a>
                </div>
              </div>
            </div>
          </section>
          <div id="mf-tech-workspace" className="scroll-mt-24">
        <TechnicianWorkspace
          activeProfile={activeProfile}
          collaborators={collaborators}
          contracts={contracts}
          onOpenChat={(colab, contractId, directChatId) => {
            handleOpenChatWithCollaborator(colab, contractId, directChatId);
          }}
          onOpenTracking={(contractId) => {
            setSelectedContractIdForTracking(contractId);
            setIsTrackingModalOpen(true);
          }}
          onSwitchToClientMode={() => {
            handleSelectProfile({
              role: 'cliente',
              name: 'Cliente',
            });
          }}
          onUpdateAvailability={handleUpdateCollaboratorAvailability}
        />
          </div>
          <section id="mf-tech-opportunities" className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pb-6 scroll-mt-24">
            <OpportunitiesPanel technicianId={activeProfile.collaboratorId || activeProfile.id} technicianCategories={(() => { const t = collaborators.find(c => c.id === (activeProfile.collaboratorId || activeProfile.id)); return t ? [t.category, ...(t.secondaryCategories || [])] : []; })()} />
          </section>
        </div>
      ) : (
        <>
          <section className="mf-hero max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 pt-4 pb-4" aria-label="Bienvenida a MultiOficios">
            <div className="mf-hero-card mf-client-hero relative overflow-hidden rounded-3xl bg-white border border-blue-100 shadow-sm p-6 sm:p-9 lg:p-12">
              <div className="relative z-10 max-w-2xl mf-client-hero-content">
                <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold tracking-wide text-orange-600"><HardHat size={18}/> Soluciones rápidas, técnicos de confianza</span>
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-blue-950 mt-3 leading-tight">¿Qué necesitas <span className="text-orange-500">solucionar</span> hoy?</h1>
                <p className="text-blue-900 mt-4 text-base sm:text-lg">Encuentra técnicos cerca de ti para emergencias, reparaciones y proyectos.</p>
                <div className="flex flex-col sm:flex-row gap-3 mt-6">
                  <button type="button" onClick={() => { setPublishNeedOpen(true); window.setTimeout(() => document.getElementById('mf-oportunidades')?.scrollIntoView({behavior:'smooth'}), 50); }} className="rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold px-6 py-3 min-h-12">+ Publicar una necesidad</button>
                  <button type="button" onClick={openTechnicianMap} className="rounded-xl border border-blue-800 text-blue-950 bg-white hover:bg-blue-50 font-bold px-6 py-3 min-h-12 inline-flex items-center justify-center gap-2"><MapPin size={18}/> Ver técnicos en el mapa</button>
                </div>
              </div>
              <aside className="mf-client-benefits relative z-10 hidden xl:flex flex-col gap-3 rounded-2xl border border-blue-100 bg-white/90 p-5 shadow-sm" aria-label="Beneficios de MultiOficios">
                <span className="font-semibold text-blue-950">✓ Técnicos verificados</span>
                <span className="font-semibold text-blue-950">⌖ Cercanos a tu ubicación</span>
                <span className="font-semibold text-blue-950">⚡ Atención de urgencias</span>
                <span className="text-xs text-blue-800">Pagos en modo demostración, sin movimientos reales.</span>
              </aside>
            </div>
          </section>
          <section className="max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 pb-4" aria-label="Servicios principales">
            <div className="bg-white border border-blue-100 rounded-2xl p-4 sm:p-6 shadow-sm">
              <div className="mb-4"><h2 className="text-xl sm:text-2xl font-extrabold text-blue-950">Servicios por categoría</h2></div>
              <div className="grid grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
                {([{id:'construccion',name:'Construcción',Icon:House},{id:'plomeria',name:'Plomería',Icon:Wrench},{id:'electricidad',name:'Electricidad',Icon:Zap},{id:'pintura',name:'Pintura',Icon:PaintRoller},{id:'refrigeracion',name:'Equipos',Icon:Settings}] as const).map(({id,name,Icon}) => <button key={id} onClick={() => setServiceCatalogCategory(id)} className="min-h-24 rounded-xl border border-blue-100 hover:border-orange-400 hover:bg-orange-50 flex flex-col items-center justify-center gap-2 p-2 text-blue-950 text-xs sm:text-sm font-semibold"><Icon size={27} className="text-blue-700"/>{name}</button>)}
                <button onClick={() => setServiceCatalogCategory('todos')} className="min-h-24 rounded-xl border border-blue-100 hover:border-orange-400 hover:bg-orange-50 flex flex-col items-center justify-center gap-2 p-2 text-blue-950 text-xs sm:text-sm font-semibold"><Compass size={27} className="text-blue-700"/>Ver todos</button>
              </div>
              {serviceCatalogCategory && <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/50 p-4" aria-live="polite">
                <div className="flex items-center justify-between gap-3 mb-3"><h3 className="font-bold text-blue-950">{serviceCatalogCategory === 'todos' ? 'Todos los servicios' : 'Servicios disponibles'}</h3><button type="button" onClick={() => setServiceCatalogCategory(null)} className="text-sm text-blue-800 underline">Cerrar</button></div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {Object.entries({construccion:['Albañilería','Remodelaciones','Instalación de pisos'],plomeria:['Reparación de fugas','Destape de tuberías','Instalación de grifería'],electricidad:['Instalaciones eléctricas','Reparación de tomacorrientes','Iluminación'],pintura:['Pintura interior y exterior','Resanes','Impermeabilización'],refrigeracion:['Mantenimiento de lavadoras','Reparación de neveras','Reparación de equipos']} as Record<string,string[]>).filter(([id])=>serviceCatalogCategory==='todos'||id===serviceCatalogCategory).flatMap(([id,services])=>services.map(service=><button key={id+service} type="button" onClick={()=>{setSearchQuery(service);setSelectedCategory(id);document.getElementById('mf-servicios')?.scrollIntoView({behavior:'smooth'})}} className="text-left rounded-lg bg-white border border-blue-100 p-3 hover:border-orange-400 text-blue-950">{service}</button>))}
                </div>
                <p className="text-xs text-blue-800 mt-3">Selecciona un servicio para buscar técnicos relacionados en la lista. El mapa se abre únicamente con «Ver técnicos en el mapa».</p>
              </div>}
            </div>
          </section>
          <section id="mf-oportunidades" className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pb-5 scroll-mt-24">
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm">
              <div className="px-2 sm:px-4 py-4"><OpportunitiesPanel technicianId={activeProfile?.role === 'colaborador' ? activeProfile.collaboratorId : undefined} publishOpen={publishNeedOpen} onTogglePublish={() => setPublishNeedOpen(v => !v)}/></div>
            </div>
          </section>
          <div id="mf-servicios" className="scroll-mt-24" />
          {/* El catálogo resumido se muestra arriba. Los filtros avanzados permanecen disponibles en la búsqueda. */}
          {/* Search, Radius Filter, and View Mode Switches */}
          {mapRequested && <SearchBar
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            radiusKm={radiusKm}
            onRadiusChange={setRadiusKm}
            sortBy={sortBy}
            onSortChange={setSortBy}
            availableTodayOnly={availableTodayOnly}
            onToggleAvailableToday={() => setAvailableTodayOnly(!availableTodayOnly)}
            viewMode={viewMode}
            onViewModeChange={(mode) => { if (mode === 'map' || mode === 'split') setMapRequested(true); setViewMode(mode); }}
            resultsCount={filteredCollaborators.length}
            onResetFilters={() => {
              setSelectedCategory('todos');
              setSearchQuery('');
              setRadiusKm(10);
              setSortBy('rating');
              setAvailableTodayOnly(false);
            }}
          />}
          {mapRequested && (
            <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 flex justify-end pb-2">
              <button type="button" onClick={() => { setMapRequested(false); setViewMode('list'); }}
                className="rounded-xl border border-blue-200 bg-white px-4 py-2.5 text-sm font-bold text-blue-900 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
                Cerrar mapa ↑
              </button>
            </div>
          )}

          {/* Main Content Layout */}
          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4">
            {/* Split View (Default): Side-by-side Cards and Interactive Map */}
            {mapRequested && viewMode === 'split' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left column: Collaborators list */}
                <div className="lg:col-span-6 space-y-4 max-h-[calc(100vh-250px)] overflow-y-auto pr-1">
                  {filteredCollaborators.length === 0 ? (
                    <div className="bg-white rounded-2xl p-8 text-center border border-stone-200">
                      <Compass className="w-12 h-12 text-stone-300 mx-auto mb-3" />
                      <h3 className="font-bold text-stone-800 text-sm">No se encontraron colaboradores</h3>
                      <p className="text-xs text-stone-500 mt-1">
                        Prueba aumentando el radio de cobertura o seleccionando otra categoría.
                      </p>
                    </div>
                  ) : (
                    filteredCollaborators.map((collaborator) => (
                      <CollaboratorCard
                        key={collaborator.id}
                        collaborator={collaborator}
                        isSelected={selectedColabId === collaborator.id}
                        onSelect={() => setSelectedColabId(collaborator.id)}
                        onViewProfile={() => setProfileModalColab(collaborator)}
                        onHire={() => handleStartUnifiedHire(collaborator)}
                        onStartChat={() => handleOpenChatWithCollaborator(collaborator)}
                      />
                    ))
                  )}
                </div>

                {/* Right column: Interactive Map */}
                <div className="lg:col-span-6 sticky top-24 h-[calc(100vh-250px)] min-h-[520px]">
                  <InteractiveMap
                    userLocation={userLocation}
                    collaborators={filteredCollaborators}
                    radiusKm={radiusKm}
                    selectedCollaboratorId={selectedColabId}
                    onSelectCollaborator={(colab) => {
                      setSelectedColabId(colab.id);
                      const el = document.getElementById(`card-colab-${colab.id}`);
                      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    onHireCollaborator={handleStartUnifiedHire}
                  />
                </div>
              </div>
            )}

            {/* Full List View */}
            {viewMode === 'list' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredCollaborators.map((collaborator) => (
                  <CollaboratorCard
                    key={collaborator.id}
                    collaborator={collaborator}
                    isSelected={selectedColabId === collaborator.id}
                    onSelect={() => setSelectedColabId(collaborator.id)}
                    onViewProfile={() => setProfileModalColab(collaborator)}
                    onHire={() => handleStartUnifiedHire(collaborator)}
                    onStartChat={() => handleOpenChatWithCollaborator(collaborator)}
                  />
                ))}
              </div>
            )}

            {/* Full Map View */}
            {mapRequested && viewMode === 'map' && (
              <div className="h-[calc(100vh-230px)] w-full rounded-2xl overflow-hidden shadow-xs border border-stone-200">
                <InteractiveMap
                  userLocation={userLocation}
                  collaborators={filteredCollaborators}
                  radiusKm={radiusKm}
                  selectedCollaboratorId={selectedColabId}
                  onSelectCollaborator={(colab) => {
                    setSelectedColabId(colab.id);
                    setProfileModalColab(colab);
                  }}
                  onHireCollaborator={handleStartUnifiedHire}
                />
              </div>
            )}
          </main>
        </>
      )}

      {/* MODALS */}
      {/* 1. Collaborator Detailed Profile Modal */}
      {profileModalColab && (
        <CollaboratorProfileModal
          collaborator={profileModalColab}
          onClose={() => setProfileModalColab(null)}
          onHire={handleStartUnifiedHire}
          onStartChat={(colab) => {
            setProfileModalColab(null);
            handleOpenChatWithCollaborator(colab);
          }}
        />
      )}

      {/* 3. Real-time Service Tracking Modal */}
      {isTrackingModalOpen && (
        <TrackingModal
          contracts={contracts}
          selectedContractId={selectedContractIdForTracking}
          onClose={() => {
            setIsTrackingModalOpen(false);
            setSelectedContractIdForTracking(undefined);
          }}
          onUpdateStatus={handleUpdateStatus}
          onReleaseEscrow={handleReleaseEscrow}
          onSubmitReview={handleSubmitReview}
          onOpenChat={(contract) => {
            const colab = collaborators.find((c) => c.id === contract.collaboratorId);
            if (colab) {
              handleOpenChatWithCollaborator(colab, contract.id, `contract_${contract.id}`);
            }
          }}
        />
      )}

      {/* Profile Selection & Identity Modal (Modo Cliente / Modo Técnico) */}
      {isProfileModalOpen && (
        <ProfileSelectModal
          currentProfile={activeProfile}
          collaborators={collaborators}
          onSelectProfile={handleSelectProfile}
          onOpenColaboratorRegistration={() => {
            setIsProfileModalOpen(false);
            setIsColaboratorPortalOpen(true);
          }}
          onClose={() => setIsProfileModalOpen(false)}
        />
      )}

      {/* Collaborator Message Inbox (For active technicians to receive customer chats) */}
      {isInboxModalOpen && (
        <CollaboratorInboxModal
          activeProfile={activeProfile}
          collaborator={
            collaborators.find((c) => c.id === activeProfile.collaboratorId) ||
            collaborators[0]
          }
          onOpenChat={(colab) => setChatModalColab(colab)}
          onClose={() => setIsInboxModalOpen(false)}
        />
      )}

      {/* 5. Colaborator Portal (Ofrecer mis servicios - Vinculación de Nuevos Colaboradores) */}
      {isColaboratorPortalOpen && (
        <CollaboratorPortalModal
          onClose={closeColaboratorPortal}
          onRegisterCollaborator={handleRegisterCollaborator}
          onOpenAdminPanel={handleOpenAdmin}
          userLocation={userLocation}
        />
      )}

      {/* 6. Admin Panel Web */}
      {isAdminPanelOpen && (
        <AdminPanelModal
          collaborators={collaborators}
          contracts={contracts}
          onClose={() => {
            setIsAdminPanelOpen(false);
            setIsAdminAuthenticated(false);
          }}
          onLogout={handleAdminLogout}
          onToggleVerification={handleToggleVerification}
          onApproveCollaborator={handleApproveCollaborator}
          onRejectCollaborator={handleRejectCollaborator}
          onUpdateCollaborator={handleUpdateCollaborator}
        />
      )}

      {/* 7. Admin Auth Modal (Password Protection) */}
      <AdminAuthModal
        isOpen={isAdminAuthModalOpen}
        onClose={() => setIsAdminAuthModalOpen(false)}
        onSuccess={handleAdminAuthSuccess}
      />

      {/* 8. Docker, Flask & Hostinger Architecture Modal */}
      {isDockerModalOpen && (
        <DockerArchitectureModal
          onClose={() => setIsDockerModalOpen(false)}
        />
      )}

      {/* 8. Location Selector Modal */}
      {isLocationModalOpen && (
        <LocationModal
          currentLocation={userLocation}
          onClose={() => setIsLocationModalOpen(false)}
          onSelectLocation={(newLocation) => setUserLocation(newLocation)}
        />
      )}

      {/* 9. History of Contracts Modal */}
      {isHistoryModalOpen && (
        <HistoryModal
          contracts={contracts}
          activeProfile={activeProfile}
          onClose={() => setIsHistoryModalOpen(false)}
          onSelectContract={(contractId) => {
            setIsHistoryModalOpen(false);
            setSelectedContractIdForTracking(contractId);
            setIsTrackingModalOpen(true);
          }}
        />
      )}
      {/* Floating PWA install button for mobile screens */}
      <PWAInstallButton variant="floating" />
    </div>
  );
}
