import { api } from './api.js';

export const safetyProtocolService = {
  verifyDrug(payload) {
    return api.post('/api/drug-verify/verify', payload);
  },
  getDrugRegistry() {
    return api.get('/api/drug-verify/registry');
  },
  getCounterfeitIncidents() {
    return api.get('/api/drug-verify/incidents');
  },
  encodeTriagePacket(payload) {
    return api.post('/api/protocol/encode', payload);
  },
  decodeTriagePacket(payload) {
    return api.post('/api/protocol/decode', payload);
  },
  getReconstructedPackets() {
    return api.get('/api/protocol/packets');
  },
};
