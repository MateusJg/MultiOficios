import fs from 'node:fs';
import assert from 'node:assert/strict';
const server=fs.readFileSync('server.ts','utf8');
const ui=fs.readFileSync('src/components/OpportunitiesPanel.tsx','utf8');
for(const term of ['simulatedPaymentAttempts','comprobante-simulado',"'approved','rejected','pending'",'no se movió dinero real'])assert(server.includes(term),`Falta ${term} en servidor`);
for(const term of ['Historial de operaciones ficticias','Comprobante de pago simulado','Pago rechazado','Pago pendiente'])assert(ui.includes(term),`Falta ${term} en interfaz`);
console.log('Comprobaciones estáticas Fase 4: OK');
