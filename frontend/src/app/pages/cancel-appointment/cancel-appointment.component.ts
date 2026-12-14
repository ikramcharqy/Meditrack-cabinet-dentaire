import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { environment } from '../../../environments/environment';

interface AppointmentToCancel {
  date: string;
  start: string;
  status: 'confirme' | 'annule';
  cancellable: boolean;
}

@Component({
  selector: 'app-cancel-appointment',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <main>
      <h1>Annuler un rendez-vous</h1>
      <p *ngIf="loading" role="status">Chargement du rendez-vous…</p>
      <p *ngIf="error" role="alert">{{ error }}</p>
      <ng-container *ngIf="appointment as rdv">
        <p>Rendez-vous du {{ rdv.date | date:'dd/MM/yyyy' }} à {{ rdv.start }} (heure du cabinet).</p>
        <p *ngIf="rdv.status === 'annule'" role="status">Ce rendez-vous est annulé.</p>
        <p *ngIf="rdv.status === 'confirme' && !rdv.cancellable">Ce rendez-vous ne peut plus être annulé.</p>
        <button *ngIf="rdv.cancellable" type="button" (click)="cancel()" [disabled]="saving">
          {{ saving ? 'Annulation en cours…' : 'Confirmer l’annulation' }}
        </button>
      </ng-container>
      <a routerLink="/mon-dossier">Retour à mon dossier</a>
    </main>
  `,
  styles: [`
    main { max-width: 520px; margin: 48px auto; padding: 24px; }
    h1 { color: #0f172a; }
    a { display: block; margin-top: 20px; color: #0369a1; }
    button { padding: 10px 16px; border: 0; border-radius: 8px; background: #b91c1c; color: white; font: inherit; }
    button:disabled { opacity: .6; }
    [role="alert"] { color: #991b1b; }
  `]
})
export class CancelAppointmentComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly url =
    `${environment.apiUrl}/appointments/${encodeURIComponent(this.route.snapshot.paramMap.get('id') ?? '')}/cancellation`;

  appointment: AppointmentToCancel | null = null;
  loading = true;
  saving = false;
  error = '';

  ngOnInit(): void {
    this.http.get<{ appointment: AppointmentToCancel }>(this.url)
      .pipe(finalize(() => this.loading = false))
      .subscribe({
        next: ({ appointment }) => this.appointment = appointment,
        error: (err) => this.error = err.status === 404
          ? 'Ce rendez-vous est introuvable pour votre compte.'
          : 'Impossible de charger le rendez-vous.'
      });
  }

  cancel(): void {
    const appointment = this.appointment;
    if (!appointment?.cancellable || this.saving) return;
    this.saving = true;
    this.error = '';
    this.http.patch<void>(this.url, {}).pipe(finalize(() => this.saving = false)).subscribe({
      next: () => this.appointment = { ...appointment, status: 'annule', cancellable: false },
      error: (err) => this.error = err.error?.message || 'Impossible d’annuler le rendez-vous.'
    });
  }
}
