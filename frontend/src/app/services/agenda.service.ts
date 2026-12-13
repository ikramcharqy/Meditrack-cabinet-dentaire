import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { EntityId } from '../models/common.model';
import { AgendaAppointment } from '../models/agenda.model';

@Injectable({ providedIn: 'root' })
export class AgendaService {
  private url = `${environment.apiUrl}/agenda`;

  constructor(private http: HttpClient) {}

  /** Rendez-vous du dentiste connecté entre deux dates incluses. */
  list(from: string, to: string): Observable<AgendaAppointment[]> {
    const params = new HttpParams().set('from', from).set('to', to);
    return this.http.get<{ appointments: AgendaAppointment[] }>(this.url, { params }).pipe(map((res) => res.appointments));
  }

  /** Déplace un rendez-vous vers un autre créneau libre. */
  move(id: EntityId, date: string, start: string): Observable<AgendaAppointment> {
    return this.http.patch<{ appointment: AgendaAppointment }>(`${this.url}/${id}`, { date, start })
      .pipe(map((res) => res.appointment));
  }
}
