import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { forkJoin, of, catchError } from 'rxjs';
import { AgendaService } from '../../../services/agenda.service';
import { AvailabilityService } from '../../../services/availability.service';
import { AgendaAppointment, AgendaView } from '../../../models/agenda.model';

type DisplayStatus = 'confirme' | 'annule' | 'passe';

const STATUS_LABELS: Record<DisplayStatus, string> = { confirme: 'Confirmé', passe: 'Passé', annule: 'Annulé' };
const WEEKDAY_LABELS = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.', 'Dim.'];

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** 0 = lundi … 6 = dimanche */
const mondayIndex = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

/** Date et minute actuelles du cabinet. */
function cabinetNow(now = new Date()): { date: string; minutes: number } {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now).reduce<Record<string, string>>((acc, x) => ({ ...acc, [x.type]: x.value }), {});
  return { date: `${p['year']}-${p['month']}-${p['day']}`, minutes: Number(p['hour']) * 60 + Number(p['minute']) };
}

/** Agenda du dentiste : vues jour, semaine et mois, couleur par statut, déplacement par glisser-déposer. */
@Component({
  selector: 'app-admin-agenda',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="agenda-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Mon agenda</h1>
          <p class="page-subtitle">Glissez un rendez-vous à venir sur un créneau libre (en vert) pour le déplacer.</p>
        </div>
        <div class="views" role="group" aria-label="Vue">
          <button type="button" *ngFor="let v of views" [class.active]="view === v.value" (click)="setView(v.value)">{{ v.label }}</button>
        </div>
      </div>

      <div class="toolbar">
        <button type="button" class="nav-btn" (click)="shift(-1)" aria-label="Période précédente">
          <span class="material-symbols-outlined">chevron_left</span>
        </button>
        <button type="button" class="today-btn" (click)="goToday()">Aujourd'hui</button>
        <button type="button" class="nav-btn" (click)="shift(1)" aria-label="Période suivante">
          <span class="material-symbols-outlined">chevron_right</span>
        </button>
        <h2 class="period">{{ periodLabel }}</h2>
        <div class="legend">
          <span class="chip status-confirme">Confirmé</span>
          <span class="chip status-passe">Passé</span>
          <span class="chip status-annule">Annulé</span>
        </div>
      </div>

      <div class="banner error" *ngIf="errorMessage">{{ errorMessage }}</div>
      <div class="banner success" *ngIf="successMessage">{{ successMessage }}</div>
      <p class="state" *ngIf="loading">Chargement de l'agenda…</p>

      <!-- Vues jour et semaine : grille horaire -->
      <div class="grid-card" *ngIf="!loading && view !== 'mois'">
        <div class="time-grid" [style.grid-template-columns]="'64px repeat(' + days.length + ', minmax(120px, 1fr))'">
          <div class="corner"></div>
          <div class="day-head" *ngFor="let d of days" [class.today]="d === today">{{ dayLabel(d) }}</div>
          <ng-container *ngFor="let t of times">
            <div class="time">{{ t }}</div>
            <div *ngFor="let d of days" class="cell"
                 [class.free]="isFree(d, t)"
                 [class.drop-target]="dragged && isFree(d, t)"
                 [attr.data-cell]="d + ' ' + t"
                 (dragover)="onDragOver($event, d, t)"
                 (drop)="onDrop($event, d, t)">
              <div *ngFor="let a of at(d, t)" class="rdv" [ngClass]="'status-' + status(a)"
                   [attr.draggable]="canMove(a)" [class.movable]="canMove(a)"
                   (dragstart)="onDragStart($event, a)" (dragend)="dragged = null"
                   [attr.title]="tooltip(a)">
                <strong>{{ a.start }}–{{ a.end }}</strong>
                <span>{{ patientName(a) }}</span>
                <small>{{ statusLabel(a) }}</small>
              </div>
            </div>
          </ng-container>
        </div>
        <p class="state" *ngIf="times.length === 0">Aucune plage horaire : définissez d'abord vos disponibilités.</p>
      </div>

      <!-- Vue mois -->
      <div class="grid-card" *ngIf="!loading && view === 'mois'">
        <div class="month-grid">
          <div class="day-head" *ngFor="let w of weekdayLabels">{{ w }}</div>
          <button type="button" *ngFor="let d of days" class="month-cell"
                  [class.other-month]="d.slice(0, 7) !== anchor.slice(0, 7)" [class.today]="d === today"
                  (click)="openDay(d)" [attr.aria-label]="'Voir le ' + d">
            <span class="day-number">{{ +d.slice(8, 10) }}</span>
            <span *ngFor="let a of onDay(d).slice(0, 3)" class="month-chip" [ngClass]="'status-' + status(a)">
              {{ a.start }} {{ patientName(a) }}
            </span>
            <span class="more" *ngIf="onDay(d).length > 3">+{{ onDay(d).length - 3 }} autres</span>
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .agenda-page { display: flex; flex-direction: column; gap: 16px; }
    .page-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
    .page-title { font-size: 1.8rem; font-weight: 800; color: #0f172a; margin: 0 0 6px; }
    .page-subtitle { font-size: 0.95rem; color: #64748b; margin: 0; }
    .views { display: inline-flex; border: 1px solid #cbd5e1; border-radius: 10px; overflow: hidden; }
    .views button { padding: 8px 16px; border: none; background: #fff; color: #334155; font-weight: 600; cursor: pointer; }
    .views button.active { background: #0369a1; color: #fff; }
    .toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .nav-btn, .today-btn { display: inline-flex; align-items: center; padding: 6px 10px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; color: #334155; cursor: pointer; font-weight: 600; }
    .period { font-size: 1.15rem; font-weight: 700; color: #0f172a; margin: 0 8px; }
    .period::first-letter { text-transform: uppercase; }
    .legend { margin-left: auto; display: flex; gap: 6px; }
    .chip { padding: 3px 10px; border-radius: 999px; font-size: 0.8rem; font-weight: 600; }
    .banner { padding: 12px 16px; border-radius: 12px; }
    .banner.error { background: #fef2f2; color: #b91c1c; }
    .banner.success { background: #ecfdf5; color: #047857; }
    .state { color: #64748b; text-align: center; padding: 16px; margin: 0; }
    .grid-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 8px; overflow-x: auto; }
    .time-grid { display: grid; min-width: 600px; }
    .corner, .day-head { padding: 10px 6px; font-weight: 700; color: #334155; text-align: center; border-bottom: 1px solid #e2e8f0; font-size: 0.9rem; }
    .day-head.today { color: #0369a1; }
    .time { padding: 4px 8px; font-size: 0.8rem; color: #94a3b8; text-align: right; border-top: 1px solid #f1f5f9; }
    .cell { min-height: 44px; padding: 3px; border-top: 1px solid #f1f5f9; border-left: 1px solid #f1f5f9; display: flex; flex-direction: column; gap: 3px; }
    .cell.free { background: #f0fdf4; }
    .cell.drop-target { background: #dcfce7; outline: 2px dashed #22c55e; outline-offset: -3px; }
    .rdv { border-radius: 8px; padding: 4px 8px; font-size: 0.8rem; display: flex; flex-direction: column; border-left: 4px solid; }
    .rdv.movable { cursor: grab; }
    .rdv span { font-weight: 600; }
    .status-confirme { background: #e0f2fe; color: #075985; border-color: #0284c7; }
    .status-passe { background: #f1f5f9; color: #475569; border-color: #94a3b8; }
    .status-annule { background: #fef2f2; color: #b91c1c; border-color: #ef4444; }
    .status-annule span { text-decoration: line-through; }
    .month-grid { display: grid; grid-template-columns: repeat(7, minmax(100px, 1fr)); min-width: 700px; }
    .month-cell { min-height: 96px; border: none; border-top: 1px solid #f1f5f9; border-left: 1px solid #f1f5f9; background: #fff; text-align: left; padding: 6px; display: flex; flex-direction: column; gap: 3px; cursor: pointer; font: inherit; }
    .month-cell:hover { background: #f8fafc; }
    .month-cell.other-month { background: #fafafa; color: #cbd5e1; }
    .month-cell.today .day-number { background: #0369a1; color: #fff; border-radius: 999px; padding: 0 7px; }
    .day-number { font-weight: 700; color: #334155; align-self: flex-start; }
    .month-chip { font-size: 0.75rem; padding: 2px 6px; border-radius: 6px; border-left: 3px solid; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .more { font-size: 0.75rem; color: #64748b; }
  `]
})
export class AdminAgendaComponent implements OnInit {
  readonly views: { value: AgendaView; label: string }[] = [
    { value: 'jour', label: 'Jour' }, { value: 'semaine', label: 'Semaine' }, { value: 'mois', label: 'Mois' }
  ];
  readonly weekdayLabels = WEEKDAY_LABELS;

  view: AgendaView = 'semaine';
  today = cabinetNow().date;
  anchor = this.today;
  days: string[] = [];
  times: string[] = [];
  appointments: AgendaAppointment[] = [];
  dragged: AgendaAppointment | null = null;

  loading = false;
  errorMessage = '';
  successMessage = '';

  private dentistId = '';
  private slotDuration = 30;
  private freeSlots = new Set<string>();
  private weekly: { day: number; start: string; end: string }[] = [];

  constructor(private agenda: AgendaService, private availability: AvailabilityService) {}

  ngOnInit(): void {
    this.availability.getMine().subscribe({
      next: (a) => {
        this.dentistId = a.dentist;
        this.slotDuration = a.slotDuration;
        this.weekly = a.weekly;
        this.load();
      },
      error: () => this.load()
    });
  }

  get periodLabel(): string {
    const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', ...o });
    if (this.view === 'jour') return fmt(this.anchor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (this.view === 'mois') return fmt(this.anchor, { month: 'long', year: 'numeric' });
    const [first, last] = [this.days[0], this.days[this.days.length - 1]];
    return first ? `Semaine du ${fmt(first, { day: 'numeric', month: 'long' })} au ${fmt(last, { day: 'numeric', month: 'long', year: 'numeric' })}` : '';
  }

  setView(view: AgendaView): void {
    this.view = view;
    this.load();
  }

  shift(direction: number): void {
    if (this.view === 'jour') this.anchor = addDays(this.anchor, direction);
    else if (this.view === 'semaine') this.anchor = addDays(this.anchor, 7 * direction);
    else {
      const d = new Date(`${this.anchor.slice(0, 7)}-01T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + direction);
      this.anchor = d.toISOString().slice(0, 10);
    }
    this.load();
  }

  goToday(): void {
    this.today = cabinetNow().date;
    this.anchor = this.today;
    this.load();
  }

  openDay(date: string): void {
    this.anchor = date;
    this.setView('jour');
  }

  /** Jours affichés et période demandée à l'API. */
  private computeDays(): void {
    if (this.view === 'jour') {
      this.days = [this.anchor];
    } else if (this.view === 'semaine') {
      const monday = addDays(this.anchor, -mondayIndex(this.anchor));
      this.days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
    } else {
      const first = `${this.anchor.slice(0, 7)}-01`;
      const start = addDays(first, -mondayIndex(first));
      const days: string[] = [];
      for (let d = start; days.length < 42; d = addDays(d, 1)) {
        if (days.length >= 28 && mondayIndex(d) === 0 && d.slice(0, 7) !== first.slice(0, 7)) break;
        days.push(d);
      }
      this.days = days;
    }
  }

  /** Lignes horaires : de la première ouverture à la dernière fermeture, pas = durée d'un créneau. */
  private computeTimes(): void {
    const starts = [...this.weekly.map((r) => toMinutes(r.start)), ...this.appointments.map((a) => toMinutes(a.start))];
    const ends = [...this.weekly.map((r) => toMinutes(r.end)), ...this.appointments.map((a) => toMinutes(a.end))];
    if (starts.length === 0) { this.times = []; return; }
    const step = this.slotDuration;
    const first = Math.floor(Math.min(...starts) / step) * step;
    const last = Math.max(...ends);
    const times: string[] = [];
    for (let t = first; t < last; t += step) times.push(toHHMM(t));
    this.times = times;
  }

  /** `keepMessage` : garder le message d'un déplacement refusé pendant le rechargement. */
  load(keepMessage = false): void {
    this.computeDays();
    const from = this.days[0];
    const to = this.days[this.days.length - 1];
    this.loading = true;
    if (!keepMessage) this.errorMessage = '';
    const slots$ = this.dentistId && this.view !== 'mois' && to >= this.today
      ? this.availability.slots(this.dentistId, from, to).pipe(catchError(() => of(null)))
      : of(null);
    forkJoin({ appointments: this.agenda.list(from, to), slots: slots$ }).subscribe({
      next: ({ appointments, slots }) => {
        this.appointments = appointments;
        this.freeSlots = new Set((slots?.days || []).flatMap((d) => d.slots.map((s) => `${d.date}|${s.start}`)));
        this.computeTimes();
        this.loading = false;
      },
      error: () => {
        this.appointments = [];
        this.errorMessage = "Impossible de charger l'agenda.";
        this.loading = false;
      }
    });
  }

  dayLabel(date: string): string {
    return new Date(`${date}T00:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
  }

  /** Rendez-vous qui commencent dans la ligne horaire t (t inclus, t + pas exclu). */
  at(date: string, time: string): AgendaAppointment[] {
    const t = toMinutes(time);
    return this.appointments.filter((a) => a.date === date && toMinutes(a.start) >= t && toMinutes(a.start) < t + this.slotDuration);
  }

  onDay(date: string): AgendaAppointment[] {
    return this.appointments.filter((a) => a.date === date);
  }

  isFree(date: string, time: string): boolean {
    return this.freeSlots.has(`${date}|${time}`);
  }

  status(a: AgendaAppointment): DisplayStatus {
    if (a.status === 'annule') return 'annule';
    const now = cabinetNow();
    const past = a.date < now.date || (a.date === now.date && toMinutes(a.start) <= now.minutes);
    return past ? 'passe' : 'confirme';
  }

  statusLabel(a: AgendaAppointment): string {
    return STATUS_LABELS[this.status(a)];
  }

  patientName(a: AgendaAppointment): string {
    return a.patient ? `${a.patient.firstName} ${a.patient.lastName || ''}`.trim() : 'Patient';
  }

  tooltip(a: AgendaAppointment): string {
    return `${this.patientName(a)} · ${this.statusLabel(a)}${a.reason ? ' · ' + a.reason : ''}`;
  }

  canMove(a: AgendaAppointment): boolean {
    return this.status(a) === 'confirme';
  }

  onDragStart(event: DragEvent, a: AgendaAppointment): void {
    if (!this.canMove(a)) { event.preventDefault(); return; }
    this.dragged = a;
    this.successMessage = '';
    event.dataTransfer?.setData('text/plain', a.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  onDragOver(event: DragEvent, date: string, time: string): void {
    if (this.dragged && this.isFree(date, time)) event.preventDefault();
  }

  onDrop(event: DragEvent, date: string, time: string): void {
    event.preventDefault();
    const a = this.dragged;
    this.dragged = null;
    if (!a || !this.isFree(date, time)) return;
    this.errorMessage = '';
    this.agenda.move(a.id, date, time).subscribe({
      next: (moved) => {
        this.successMessage = `Rendez-vous de ${this.patientName(moved)} déplacé au ${this.dayLabel(moved.date)} à ${moved.start}.`;
        this.load();
      },
      error: (err) => {
        this.errorMessage = err?.error?.message || 'Le rendez-vous n’a pas pu être déplacé.';
        this.load(true);
      }
    });
  }
}
