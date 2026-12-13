import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize } from 'rxjs';
import { StockMovement, StockService, Supply } from '../../../services/stock.service';

@Component({
  selector: 'app-admin-stock',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-stock.component.html',
  styleUrl: './admin-stock.component.scss'
})
export class AdminStockComponent implements OnInit {
  supplies: Supply[] = [];
  movements: StockMovement[] = [];
  mode: 'edit' | 'usage' | 'history' | 'archive' | null = null;
  selected: Supply | null = null;
  name = '';
  quantity: number | null = 0;
  minimumQuantity: number | null = 0;
  usageQuantity: number | null = 1;
  loading = false;
  busy = false;
  error = '';
  loadError = '';
  message = '';

  constructor(private readonly stock: StockService) {}

  ngOnInit(): void {
    this.load();
  }

  get lowCount(): number {
    return this.supplies.filter((supply) => supply.belowMinimum).length;
  }

  load(): void {
    this.loading = true;
    this.loadError = '';
    this.stock.list().pipe(finalize(() => this.loading = false)).subscribe({
      next: (supplies) => this.supplies = supplies,
      error: () => this.loadError = 'Impossible de charger le stock.'
    });
  }

  edit(supply: Supply | null = null): void {
    this.select('edit', supply);
    this.name = supply?.name ?? '';
    this.quantity = supply?.quantity ?? 0;
    this.minimumQuantity = supply?.minimumQuantity ?? 0;
  }

  use(supply: Supply): void {
    this.select('usage', supply);
    this.usageQuantity = 1;
  }

  history(supply: Supply): void {
    this.select('history', supply);
    this.movements = [];
    this.busy = true;
    this.stock.movements(supply.id).pipe(finalize(() => this.busy = false)).subscribe({
      next: (movements) => this.movements = movements,
      error: () => this.error = 'Impossible de charger les sorties.'
    });
  }

  select(mode: 'edit' | 'usage' | 'history' | 'archive', supply: Supply | null): void {
    this.mode = mode;
    this.selected = supply;
    this.error = '';
    this.message = '';
  }

  close(): void {
    this.mode = null;
    this.selected = null;
    this.error = '';
  }

  save(): void {
    const { name, quantity, minimumQuantity, selected } = this;
    if (!name.trim() || !this.isWholeNumber(quantity) || !this.isWholeNumber(minimumQuantity)) return;
    const fields = { name: name.trim(), quantity, minimumQuantity };
    this.submit(selected ? this.stock.update(selected, fields) : this.stock.create(fields), 'Fourniture enregistrée.');
  }

  record(): void {
    const { selected, usageQuantity } = this;
    if (!selected || !this.isWholeNumber(usageQuantity, 1) || usageQuantity > selected.quantity) return;
    this.submit(this.stock.recordUsage(selected, usageQuantity), 'Sortie enregistrée.');
  }

  archive(): void {
    if (this.selected) this.submit(this.stock.archive(this.selected.id), 'Fourniture retirée du stock.');
  }

  isWholeNumber(value: number | null, minimum = 0): value is number {
    return value !== null && Number.isSafeInteger(value) && value >= minimum;
  }

  private submit(request: Observable<unknown>, message: string): void {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    request.pipe(finalize(() => this.busy = false)).subscribe({
      next: () => {
        this.close();
        this.message = message;
        this.load();
      },
      error: (err: HttpErrorResponse) => {
        if (err.status === 409 || err.status === 404) {
          this.close();
          this.load();
        }
        this.error = err.error?.details?.[0]?.message ?? err.error?.message ?? 'Impossible d’enregistrer le changement.';
      }
    });
  }
}
