import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map } from 'rxjs';
import { environment } from '../../environments/environment';

export interface SupplyFields {
  name: string;
  quantity: number;
  minimumQuantity: number;
}

export interface Supply extends SupplyFields {
  id: string;
  revision: number;
  belowMinimum: boolean;
}

export interface StockMovement {
  id: string;
  quantity: number;
  recordedByName: string;
  recordedAt: string;
}

@Injectable({ providedIn: 'root' })
export class StockService {
  private readonly url = `${environment.apiUrl}/stock`;

  constructor(private readonly http: HttpClient) {}

  list() {
    return this.http.get<{ supplies: Supply[] }>(this.url).pipe(map(({ supplies }) => supplies));
  }

  create(fields: SupplyFields) {
    return this.http.post<{ supply: Supply }>(this.url, fields);
  }

  update(supply: Supply, fields: SupplyFields) {
    return this.http.put<{ supply: Supply }>(`${this.url}/${supply.id}`, { ...fields, revision: supply.revision });
  }

  archive(id: string) {
    return this.http.delete<void>(`${this.url}/${id}`);
  }

  recordUsage(supply: Supply, quantity: number) {
    return this.http.post<{ supply: Supply }>(`${this.url}/${supply.id}/movements`, {
      quantity, revision: supply.revision
    });
  }

  movements(id: string) {
    return this.http.get<{ movements: StockMovement[] }>(`${this.url}/${id}/movements`)
      .pipe(map(({ movements }) => movements));
  }
}
