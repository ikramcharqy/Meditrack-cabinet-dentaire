import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AdminAgendaComponent } from './admin-agenda.component';
import { AgendaService } from '../../../services/agenda.service';
import { AvailabilityService } from '../../../services/availability.service';
import { AgendaAppointment } from '../../../models/agenda.model';

const MONDAY = '2030-01-07';
const rdv = (extra: Partial<AgendaAppointment> = {}): AgendaAppointment => ({
  id: 'a1', date: MONDAY, start: '09:00', end: '09:30', status: 'confirme',
  patient: { firstName: 'Sara', lastName: 'Alaoui' }, ...extra
});
const slots = {
  slotDuration: 30, from: MONDAY, to: '2030-01-13',
  days: [{ date: '2030-01-08', closed: false, slots: [{ start: '09:30', end: '10:00' }] }]
};

describe('AdminAgendaComponent', () => {
  let fixture: ComponentFixture<AdminAgendaComponent>;
  let component: AdminAgendaComponent;
  let agenda: jasmine.SpyObj<AgendaService>;
  let availability: jasmine.SpyObj<AvailabilityService>;

  function create(list: AgendaAppointment[] = [rdv(), rdv({ id: 'a2', start: '10:00', end: '10:30', status: 'annule' })]) {
    agenda.list.and.returnValue(of(list));
    fixture = TestBed.createComponent(AdminAgendaComponent);
    component = fixture.componentInstance;
    component.anchor = MONDAY;
    component.today = '2030-01-01';
    fixture.detectChanges();
  }

  const dragEvent = () => ({ preventDefault: jasmine.createSpy('preventDefault'), dataTransfer: null } as unknown as DragEvent);

  beforeEach(() => {
    agenda = jasmine.createSpyObj<AgendaService>('AgendaService', ['list', 'move']);
    availability = jasmine.createSpyObj<AvailabilityService>('AvailabilityService', ['getMine', 'slots']);
    availability.getMine.and.returnValue(of({
      dentist: 'd1', slotDuration: 30, closedDays: [],
      weekly: [{ day: 1, start: '09:00', end: '11:00' }, { day: 2, start: '09:00', end: '11:00' }]
    }));
    availability.slots.and.returnValue(of(slots));
    TestBed.configureTestingModule({
      imports: [AdminAgendaComponent],
      providers: [{ provide: AgendaService, useValue: agenda }, { provide: AvailabilityService, useValue: availability }]
    });
  });

  it('affiche la semaine du lundi au dimanche avec une ligne par créneau', () => {
    create();
    expect(agenda.list).toHaveBeenCalledWith(MONDAY, '2030-01-13');
    expect(component.days.length).toBe(7);
    expect(component.times).toEqual(['09:00', '09:30', '10:00', '10:30']);
    expect(fixture.nativeElement.querySelectorAll('.day-head').length).toBe(7);
    expect(fixture.nativeElement.querySelector('.period').textContent).toContain('Semaine du 7 janvier');
  });

  it('colore les rendez-vous selon leur statut', () => {
    create([rdv(), rdv({ id: 'a2', start: '10:00', status: 'annule' }), rdv({ id: 'a3', date: '2000-01-03' })]);
    const cards = fixture.nativeElement.querySelectorAll('.rdv');
    expect(cards[0].classList).toContain('status-confirme');
    expect(cards[0].textContent).toContain('Sara Alaoui');
    expect(cards[1].classList).toContain('status-annule');
    expect(component.status(rdv({ date: '2000-01-03' }))).toBe('passe');
    expect(component.canMove(rdv())).toBeTrue();
    expect(component.canMove(rdv({ status: 'annule' }))).toBeFalse();
    expect(component.canMove(rdv({ date: '2000-01-03' }))).toBeFalse();
  });

  it('passe en vue jour et en vue mois', () => {
    create();
    component.setView('jour');
    expect(agenda.list).toHaveBeenCalledWith(MONDAY, MONDAY);
    component.setView('mois');
    expect(component.days[0]).toBe('2029-12-31');
    expect(component.days.length).toBe(35);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.month-cell').length).toBe(35);
    component.openDay('2030-01-15');
    expect(component.view).toBe('jour');
    expect(component.anchor).toBe('2030-01-15');
  });

  it('navigue d’une période à l’autre', () => {
    create();
    component.shift(1);
    expect(component.days[0]).toBe('2030-01-14');
    component.setView('mois');
    component.shift(-1);
    expect(component.anchor).toBe('2029-12-01');
  });

  it('déplace un rendez-vous déposé sur un créneau libre', () => {
    create();
    agenda.move.and.returnValue(of(rdv({ date: '2030-01-08', start: '09:30', end: '10:00' })));
    component.onDragStart(dragEvent(), component.appointments[0]);
    const over = dragEvent();
    component.onDragOver(over, '2030-01-08', '09:30');
    expect(over.preventDefault).toHaveBeenCalled();
    component.onDrop(dragEvent(), '2030-01-08', '09:30');
    expect(agenda.move).toHaveBeenCalledWith('a1', '2030-01-08', '09:30');
    expect(component.successMessage).toContain('déplacé');
  });

  it('ignore un dépôt sur un créneau occupé et affiche le refus de l’API', () => {
    create();
    component.onDragStart(dragEvent(), component.appointments[0]);
    const over = dragEvent();
    component.onDragOver(over, MONDAY, '10:30');
    expect(over.preventDefault).not.toHaveBeenCalled();
    component.onDrop(dragEvent(), MONDAY, '10:30');
    expect(agenda.move).not.toHaveBeenCalled();

    agenda.move.and.returnValue(throwError(() => ({ error: { message: 'Ce créneau est déjà pris par un autre rendez-vous' } })));
    component.onDragStart(dragEvent(), component.appointments[0]);
    component.onDrop(dragEvent(), '2030-01-08', '09:30');
    expect(component.errorMessage).toContain('déjà pris');
  });

  it('signale un échec de chargement', () => {
    agenda.list.and.returnValue(throwError(() => new Error('réseau')));
    fixture = TestBed.createComponent(AdminAgendaComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain("Impossible de charger l'agenda");
  });
});
