import type { Request } from 'express';
import { clientTracker } from './client-ip.js';

const req = (headers: Record<string, string>, ip = '10.0.0.1') => ({ headers, ip }) as unknown as Request;

describe('IP para los límites de peticiones', () => {
  it('usa la IP que manda el frontend si trae la clave correcta', () => {
    expect(clientTracker(req({ 'x-ms-proxy-key': 'clave', 'x-ms-client-ip': '81.0.0.7' }), 'clave')).toBe('81.0.0.7');
  });

  it('no se fía de la cabecera sin clave o con una clave equivocada', () => {
    expect(clientTracker(req({ 'x-ms-client-ip': '81.0.0.7' }), 'clave')).toBe('10.0.0.1');
    expect(clientTracker(req({ 'x-ms-proxy-key': 'otra', 'x-ms-client-ip': '81.0.0.7' }), 'clave')).toBe('10.0.0.1');
    expect(clientTracker(req({ 'x-ms-proxy-key': 'clav', 'x-ms-client-ip': '81.0.0.7' }), 'clave')).toBe('10.0.0.1');
  });

  it('en local, sin clave configurada, usa la IP de la conexión', () => {
    expect(clientTracker(req({ 'x-ms-proxy-key': '', 'x-ms-client-ip': '81.0.0.7' }), undefined)).toBe('10.0.0.1');
  });
});
