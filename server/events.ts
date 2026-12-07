/**
 * Canal de eventos en tiempo real (Server-Sent Events).
 * Reemplaza las suscripciones en vivo que antes daba Firestore: el servidor avisa
 * "algo cambió" y el navegador vuelve a pedir esos datos por la API REST.
 */
import type { Request, Response } from 'express';

export interface RealtimeEvent {
  type: 'colaboradores' | 'contratos' | 'chat' | 'chats' | 'alias' | 'ping';
  chatId?: string;
}

const clients = new Set<Response>();

export function broadcast(event: RealtimeEvent): void {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

export function sseHandler(req: Request, res: Response): void {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // evita que Nginx almacene el flujo en búfer
  });
  res.write('retry: 3000\n\n');
  res.write(`data: ${JSON.stringify({ type: 'hello' })}\n\n`);

  clients.add(res);
  req.on('close', () => clients.delete(res));
}

// Latido para que proxys y balanceadores no cierren conexiones inactivas. Es un evento de
// datos (no un comentario) para que el navegador pueda detectar conexiones "mudas".
setInterval(() => broadcast({ type: 'ping' }), 25000).unref();

export function connectedClients(): number {
  return clients.size;
}
