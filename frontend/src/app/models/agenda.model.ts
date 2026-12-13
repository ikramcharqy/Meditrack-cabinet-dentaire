import { EntityId } from './common.model';

export type AppointmentStatus = 'confirme' | 'annule';

/** Rendez-vous vu depuis l'agenda du dentiste. */
export interface AgendaAppointment {
  id: EntityId;
  date: string;
  start: string;
  end: string;
  status: AppointmentStatus;
  reason?: string;
  patient: { firstName: string; lastName?: string } | null;
}

export type AgendaView = 'jour' | 'semaine' | 'mois';
