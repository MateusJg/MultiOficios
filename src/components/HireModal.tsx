import React, { useState } from 'react';
import { 
  X, 
  ShieldCheck, 
  Lock, 
  CreditCard, 
  Calendar, 
  Clock, 
  MapPin, 
  CheckCircle2, 
  AlertCircle,
  FileText,
  BadgePercent,
  Building2
} from 'lucide-react';
import { Collaborator, LocationCoordinates, WorkContract } from '../types';
import { PSE_BANKS_COLOMBIA } from '../data/pseBanks';
import { api } from '../services/api';

interface HireModalProps {
  collaborator: Collaborator;
  userLocation: LocationCoordinates;
  onClose: () => void;
  onSuccess: (newContract: WorkContract) => void;
  clientProfile?: { id?: string; name?: string; phone?: string };
}

export const HireModal: React.FC<HireModalProps> = ({
  collaborator,
  userLocation,
  onClose,
  onSuccess,
  clientProfile,
}) => {
  const [serviceType, setServiceType] = useState<'jornal' | 'por_obra' | 'horas'>('jornal');
  const [unitsCount, setUnitsCount] = useState<number>(1);
  const [workDescription, setWorkDescription] = useState<string>('');
  const [scheduledDate, setScheduledDate] = useState<string>('Hoy, jornada inmediata');
  const [scheduledTime, setScheduledTime] = useState<string>('08:00 AM');
  const [workAddress, setWorkAddress] = useState<string>(userLocation.address || 'Calle 8 # 78-45');
  const [paymentTiming, setPaymentTiming] = useState<'final' | 'advance'>('final');
  const [paymentMethod, setPaymentMethod] = useState<'pse' | 'tarjeta' | 'breb'>('pse');
  const [bankSelected, setBankSelected] = useState<string>('Bancolombia');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [demoKey, setDemoKey] = useState<string>('');
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [step, setStep] = useState<'details' | 'payment' | 'breb-demo' | 'confirmation'>('details');

  // Pricing math
  const baseRate = serviceType === 'jornal' 
    ? collaborator.dailyRate * unitsCount 
    : serviceType === 'horas' 
      ? collaborator.hourlyRate * unitsCount 
      : 180000; // precio estimado por obra

  const arlInsuranceFee = 0; // No se cobra póliza ni cobertura ARL simulada
  const platformProtectionFee = Math.round(baseRate * 0.05); // 5% tarifa de plataforma
  const totalAmount = baseRate + arlInsuranceFee + platformProtectionFee;

  const handleProceedToPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!workDescription.trim()) {
      alert('Por favor describe brevemente la labor a realizar.');
      return;
    }
    setStep('payment');
  };

  const handleExecutePayment = async () => {
    setPaymentError(null);
    setIsProcessing(true);
    let issuedReceipt: any = null;
    try {
      // 0. Sincronizar colaborador en el backend por si fue registrado o actualizado recientemente
      api.syncCollaborator(collaborator).catch(() => {});

      // El pago anticipado es opcional; por defecto se contrata sin pagar.
      let paymentReceipt: any = null;
      if (paymentTiming === 'advance') {
        const selectedBankName = paymentMethod === 'breb' ? 'Bre-B (llaves) · SIMULACIÓN' : (bankSelected || 'Bancolombia');
        paymentReceipt = await api.initiatePayment({
          method: paymentMethod, bankEntity: selectedBankName, amount: totalAmount,
          collaboratorId: collaborator.id,
          serviceType: serviceType === 'horas' ? 'por_horas' : serviceType,
          unitsCount, baseAmount: baseRate,
          collaboratorDailyRate: collaborator.dailyRate,
          collaboratorHourlyRate: collaborator.hourlyRate, workDescription,
        });
        if (!paymentReceipt?.ok) throw new Error('No se pudo registrar el anticipo simulado.');
        issuedReceipt = paymentReceipt;
      }
      const normalizedServiceType = serviceType === 'horas' ? 'por_horas' : serviceType;

      // 2. Crear y validar contrato en el servidor Express con tarifas verificadas
      const res = await api.createContract({
        collaboratorId: collaborator.id,
        collaboratorName: collaborator.name,
        collaboratorSpecialty: collaborator.specialtyTitle,
        collaboratorAvatar: collaborator.avatar,
        serviceType: normalizedServiceType,
        unitsCount,
        baseAmount: baseRate,
        arlInsuranceFee,
        platformProtectionFee,
        totalAmount,
        workDescription,
        scheduledDate,
        scheduledTime,
        paymentMethod,
        paymentTiming,
        paymentTransactionId: paymentReceipt?.transactionId,
        paymentReceiptAmount: paymentReceipt?.amount,
        collaboratorDailyRate: collaborator.dailyRate,
        collaboratorHourlyRate: collaborator.hourlyRate,
        clientId: clientProfile?.id || 'client-me',
        clientName: clientProfile?.name || 'Cliente MultiOficios',
        clientPhone: clientProfile?.phone || '+57 300 123 4567',
        location: {
          ...userLocation,
          address: workAddress,
        },
      });

      setIsProcessing(false);
      if (res && res.contract) {
        onSuccess(res.contract);
      } else {
        throw new Error('El servidor no retornó el contrato formalizado.');
      }
    } catch (e) {
      console.error('Error al procesar con el servidor REST:', e);
      // Mecanismo automático de reversa si el pago fue aprobado pero el contrato falló
      if (issuedReceipt && issuedReceipt.transactionId) {
        api.reversePayment(issuedReceipt.transactionId, 'Contrato no formalizado').catch(() => {});
      }
      setIsProcessing(false);
      setPaymentError(
        (e as Error).message ||
          'No se pudo procesar el pago o generar el contrato fiduciario. Por favor verifique sus datos o intente nuevamente.'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-stone-200 overflow-hidden my-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="bg-stone-900 text-white p-5 sm:p-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-600 flex items-center justify-center text-white">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">
                Contrato de Prestación de Servicios por Obra o Labor
              </h3>
              <p className="text-xs text-stone-400">
                Contratando a: <b className="text-amber-400">{collaborator.name}</b> ({collaborator.specialtyTitle})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Banner Informativo de Modo Prueba / Sandbox */}
        <div className="bg-amber-50 border-b border-amber-200/80 px-5 py-2.5 flex items-center gap-2.5 text-xs text-amber-950">
          <span className="text-sm">⚠️</span>
          <div>
            <span className="font-bold text-amber-900">MODO PRUEBA (Sandbox):</span>
            <span className="text-amber-800 ml-1">
              Los pagos son simulados. El pago al finalizar es la opción predeterminada; no existe custodia fiduciaria real.
            </span>
          </div>
        </div>

        {/* Step Indicator */}
        <div className="bg-stone-50 border-b border-stone-200 px-6 py-2.5 flex items-center justify-between text-xs font-semibold">
          <div className={`flex items-center gap-1.5 ${step === 'details' ? 'text-amber-600 font-bold' : 'text-stone-500'}`}>
            <span className="w-5 h-5 rounded-full bg-amber-600 text-white flex items-center justify-center text-[11px]">1</span>
            <span>Detalles de la Obra</span>
          </div>
          <div className="w-8 h-px bg-stone-300"></div>
          <div className={`flex items-center gap-1.5 ${step === 'payment' ? 'text-amber-600 font-bold' : 'text-stone-500'}`}>
            <span className="w-5 h-5 rounded-full bg-stone-200 text-stone-700 flex items-center justify-center text-[11px]">2</span>
            <span>Modalidad de pago</span>
          </div>
        </div>

        {/* Form Body */}
        <div className="p-6 max-h-[65vh] overflow-y-auto">
          {step === 'details' ? (
            <form onSubmit={handleProceedToPayment} className="space-y-4">
              {/* Modalidad de Contratación */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
                  Modalidad de Contratación Legal
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setServiceType('jornal')}
                    className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                      serviceType === 'jornal'
                        ? 'border-amber-600 bg-amber-50/50 ring-2 ring-amber-600/20'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <div className="text-xs font-bold text-stone-900">Por Jornal (8h)</div>
                    <div className="text-[11px] text-stone-500 mt-0.5">Día completo de labor</div>
                    <div className="text-xs font-extrabold text-amber-700 mt-1">
                      ${collaborator.dailyRate.toLocaleString('es-CO')} /día
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setServiceType('por_obra')}
                    className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                      serviceType === 'por_obra'
                        ? 'border-amber-600 bg-amber-50/50 ring-2 ring-amber-600/20'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <div className="text-xs font-bold text-stone-900">Por Obra o Labor</div>
                    <div className="text-[11px] text-stone-500 mt-0.5">Trabajo específico</div>
                    <div className="text-xs font-extrabold text-amber-700 mt-1">
                      Cotización base
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setServiceType('horas')}
                    className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                      serviceType === 'horas'
                        ? 'border-amber-600 bg-amber-50/50 ring-2 ring-amber-600/20'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <div className="text-xs font-bold text-stone-900">Por Horas</div>
                    <div className="text-[11px] text-stone-500 mt-0.5">Arreglos puntuales</div>
                    <div className="text-xs font-extrabold text-amber-700 mt-1">
                      ${collaborator.hourlyRate.toLocaleString('es-CO')} /h
                    </div>
                  </button>
                </div>
              </div>

              {/* Quantity */}
              {serviceType !== 'por_obra' && (
                <div className="flex items-center justify-between bg-stone-50 p-3 rounded-2xl border border-stone-200">
                  <span className="text-xs font-bold text-stone-700">
                    {serviceType === 'jornal' ? 'Número de Jornales (días):' : 'Número de Horas:'}
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setUnitsCount(Math.max(1, unitsCount - 1))}
                      className="w-8 h-8 rounded-xl bg-white border border-stone-300 font-bold text-stone-800 flex items-center justify-center cursor-pointer hover:bg-stone-100"
                    >
                      -
                    </button>
                    <span className="font-extrabold text-sm text-stone-900 w-6 text-center">
                      {unitsCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => setUnitsCount(unitsCount + 1)}
                      className="w-8 h-8 rounded-xl bg-white border border-stone-300 font-bold text-stone-800 flex items-center justify-center cursor-pointer hover:bg-stone-100"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}

              {/* Description */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1">
                  Descripción Detallada de la Labor
                </label>
                <textarea
                  required
                  rows={3}
                  value={workDescription}
                  onChange={(e) => setWorkDescription(e.target.value)}
                  placeholder="Ej: Instalación de mueble superior de cocina, ajuste de 2 puertas y colocación de cerradura de seguridad..."
                  className="w-full p-3 bg-stone-50 border border-stone-200 rounded-2xl text-xs sm:text-sm text-stone-800 placeholder-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
              </div>

              {/* Schedule and Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-stone-400" /> Fecha Programada
                  </label>
                  <input
                    type="text"
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-medium text-stone-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-stone-400" /> Hora de Inicio
                  </label>
                  <input
                    type="text"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-medium text-stone-800"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-stone-600 mb-1 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-amber-600" /> Dirección Exacta de la Obra
                  </label>
                  <input
                    type="text"
                    required
                    value={workAddress}
                    onChange={(e) => setWorkAddress(e.target.value)}
                    placeholder="Dirección, Edificio, Apartamento o Manzana"
                    className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-medium text-stone-800"
                  />
                </div>
              </div>

              {/* Security Banner */}
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900 leading-relaxed">
                  <b>Cobertura de Seguridad Integral MultiOficios:</b> Este simulador NO incluye póliza, cobertura ARL, verificación asegurada ni custodia real.
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-extrabold shadow-md shadow-amber-600/20 transition cursor-pointer"
                >
                  Continuar a modalidad de pago →
                </button>
              </div>
            </form>
          ) : step === 'payment' ? (
            <div className="space-y-4">
              {/* Payment Error Alert */}
              {paymentError && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <b className="font-bold text-rose-900">No se pudo registrar la contratación:</b>
                    <p className="mt-0.5 text-rose-700">{paymentError}</p>
                  </div>
                </div>
              )}

              {/* Payment Summary */}
              <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200 space-y-2 text-xs">
                <div className="font-bold text-stone-800 pb-2 border-b border-stone-200">
                  Resumen económico del servicio
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>Mano de obra ({serviceType === 'jornal' ? `${unitsCount} Jornal(es)` : 'Labor contratada'}):</span>
                  <span className="font-bold text-stone-800">${baseRate.toLocaleString('es-CO')}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>Tarifa de plataforma MultiOficios (5%):</span>
                  <span className="font-bold text-stone-800">${platformProtectionFee.toLocaleString('es-CO')}</span>
                </div>
                <div className="flex justify-between text-sm font-black text-stone-950 pt-2 border-t border-stone-200">
                  <span>Total acordado:</span>
                  <span className="text-amber-600">${totalAmount.toLocaleString('es-CO')} COP</span>
                </div>
              </div>

              <fieldset className="rounded-2xl border border-stone-200 p-4 space-y-3">
                <legend className="text-sm font-bold text-stone-900 px-1">¿Cuándo deseas pagar?</legend>
                <label className="flex items-start gap-2 text-sm cursor-pointer">
                  <input type="radio" name="payment-timing" checked={paymentTiming === 'final'} onChange={() => setPaymentTiming('final')} />
                  <span><b>Pago al finalizar (recomendado)</b><br/><span className="text-xs text-stone-600">Contrata ahora sin pagar. El cliente paga después de aprobar la entrega.</span></span>
                </label>
                <label className="flex items-start gap-2 text-sm cursor-pointer">
                  <input type="radio" name="payment-timing" checked={paymentTiming === 'advance'} onChange={() => setPaymentTiming('advance')} />
                  <span><b>Pago anticipado voluntario (simulado)</b><br/><span className="text-xs text-stone-600">Pago completo acordado de ${totalAmount.toLocaleString('es-CO')}; no existe custodia real. No se admiten anticipos parciales en esta versión.</span></span>
                </label>
              </fieldset>
              {paymentTiming === 'final' && <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900">No se realizará ningún cobro al contratar. La obra podrá comenzar y el pago quedará pendiente hasta la conformidad del cliente.</div>}

              {/* Payment Gateway Options */}
              {paymentTiming === 'advance' && <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
                  Selecciona Medio de Pago Seguro
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('pse')}
                    className={`p-3 rounded-2xl border text-center transition cursor-pointer ${
                      paymentMethod === 'pse'
                        ? 'border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-600/20'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <div className="font-black text-xs text-stone-900">PSE</div>
                    <div className="text-[10px] text-stone-500">Cuentas débito / Nequi</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('tarjeta')}
                    className={`p-3 rounded-2xl border text-center transition cursor-pointer ${
                      paymentMethod === 'tarjeta'
                        ? 'border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-600/20'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <div className="font-black text-xs text-stone-900">Tarjeta</div>
                    <div className="text-[10px] text-stone-500">Visa / Mastercard / AMEX</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('breb')}
                    className={`p-3 rounded-2xl border text-center transition cursor-pointer ${
                      paymentMethod === 'breb'
                        ? 'border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-600/20'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <div className="font-black text-xs text-stone-900">Bre-B (llaves)</div>
                    <div className="text-[10px] text-stone-500">Transferencia por llave · demo</div>
                  </button>
                </div>
              </div>}

              {paymentTiming === 'advance' && paymentMethod === 'pse' && (
                <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-emerald-600" />
                      Selecciona tu Banco o Entidad Financiera:
                    </label>
                    <span className="text-[10px] font-semibold text-stone-500">
                      {PSE_BANKS_COLOMBIA.length} entidades disponibles
                    </span>
                  </div>
                  <select
                    value={bankSelected}
                    onChange={(e) => setBankSelected(e.target.value)}
                    className="w-full p-2.5 bg-white border border-stone-300 rounded-xl text-xs font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600"
                  >
                    <optgroup label="Más Utilizados">
                      {PSE_BANKS_COLOMBIA.filter(b => b.popular).map(b => (
                        <option key={b.code} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Todos los Bancos y Entidades Financieras">
                      {PSE_BANKS_COLOMBIA.filter(b => !b.popular).map(b => (
                        <option key={b.code} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <p className="text-[10px] text-stone-500">
                    Red ACH Colombia / PSE oficial con débito seguro a tu cuenta de ahorros, corriente o depósito de bajo monto (Nequi, Daviplata, Dale, RappiPay).
                  </p>
                </div>
              )}

              {paymentTiming === 'advance' && paymentMethod === 'breb' && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
                  <b>Bre-B — simulación académica.</b> No se solicitan llaves reales ni se transfiere dinero. Al continuar se abrirá una pantalla de pago ficticia para confirmar o cancelar.
                </div>
              )}
              <div className="flex items-center justify-between pt-3">
                <button
                  type="button"
                  onClick={() => setStep('details')}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 text-xs font-bold text-stone-700 hover:bg-stone-100 cursor-pointer"
                >
                  ← Modificar Detalles
                </button>

                <button
                  type="button"
                  onClick={() => { setPaymentError(null); if (paymentTiming === 'final') void handleExecutePayment(); else setStep('breb-demo'); }}
                  disabled={isProcessing}
                  className="px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold shadow-md shadow-emerald-600/20 transition cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  <Lock className="w-4 h-4" />
                  <span>{isProcessing ? 'Registrando contratación...' : paymentTiming === 'final' ? 'Confirmar contratación sin pago anticipado' : `Continuar con pago anticipado simulado ($${totalAmount.toLocaleString('es-CO')})`}</span>
                </button>
              </div>
            </div>
          ) : null}
          {step === 'breb-demo' && (
            <div className="p-6 space-y-5" role="region" aria-label="Simulador de pagos">
              <div className="rounded-2xl border-2 border-blue-200 bg-blue-50 p-4 space-y-2">
                <div className="text-lg font-black text-blue-950">Simulador de pagos · MultiOficios</div>
                <p className="text-xs font-bold text-blue-800">ENTORNO DE PRUEBAS — NO ES UN PORTAL BANCARIO REAL</p>
                <p className="text-sm text-blue-950">Medio seleccionado: <b>{paymentMethod === 'breb' ? 'Bre-B (llaves)' : paymentMethod === 'pse' ? 'PSE (simulado)' : 'Tarjeta (simulada)'}</b></p>
                <div className="text-3xl font-black text-blue-950">${totalAmount.toLocaleString('es-CO')} COP</div>
                <p className="text-xs text-blue-900">Beneficiario: MultiOficios · Contratación de {collaborator.name}</p>
              </div>
              {paymentTiming === 'advance' && paymentMethod === 'breb' && (
                <div className="space-y-2">
                  <label htmlFor="demo-breb-key" className="text-xs font-bold text-stone-800">Identificador ficticio de prueba (opcional)</label>
                  <input id="demo-breb-key" type="text" maxLength={40} autoComplete="off" value={demoKey} onChange={e => setDemoKey(e.target.value)} placeholder="Ej.: DEMO-CLIENTE-01 (no escribas una llave real)" className="w-full rounded-xl border border-stone-300 p-3 text-sm" />
                  <p className="text-xs text-stone-600">No introduzcas números de cuenta, teléfonos, correos, claves, PIN ni llaves Bre-B reales. Este dato no se envía al servidor.</p>
                </div>
              )}
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950">
                Confirmar registrará un pago anticipado <b>simulado</b> por el total acordado. No se mueve dinero ni existe custodia fiduciaria real.
              </div>
              {paymentError && <p role="alert" className="text-xs text-red-700">{paymentError}</p>}
              <div className="flex flex-wrap gap-3 justify-end">
                <button type="button" disabled={isProcessing} onClick={() => setStep('payment')} className="rounded-xl border border-stone-300 px-4 py-3 text-sm font-bold">Cancelar / Volver</button>
                <button type="button" disabled={isProcessing} onClick={handleExecutePayment} className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{isProcessing ? 'Registrando simulación…' : 'Confirmar pago simulado'}</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
