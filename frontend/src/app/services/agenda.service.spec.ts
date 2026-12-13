import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AgendaService } from './agenda.service';

describe('AgendaService', () => {
  let service: AgendaService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AgendaService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('demande les rendez-vous de la période', () => {
    let count = -1;
    service.list('2030-01-07', '2030-01-13').subscribe((a) => (count = a.length));
    const req = http.expectOne((r) => r.url === '/api/agenda');
    expect(req.request.params.get('from')).toBe('2030-01-07');
    expect(req.request.params.get('to')).toBe('2030-01-13');
    req.flush({ appointments: [] });
    expect(count).toBe(0);
  });

  it('envoie le nouveau créneau lors d’un déplacement', () => {
    service.move('a1', '2030-01-08', '14:30').subscribe();
    const req = http.expectOne('/api/agenda/a1');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ date: '2030-01-08', start: '14:30' });
    req.flush({ appointment: { id: 'a1' } });
  });
});
