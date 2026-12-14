import { Routes } from '@angular/router';
import { HomeComponent } from './pages/home/home.component';
import { AdminLoginComponent } from './pages/admin/login/admin-login.component';
import { AdminForgotPasswordComponent } from './pages/admin/forgot-password/admin-forgot-password.component';
import { AdminResetPasswordComponent } from './pages/admin/reset-password/admin-reset-password.component';
import { AdminLayoutComponent } from './pages/admin/layout/admin-layout.component';
import { AdminDashboardComponent } from './pages/admin/dashboard/admin-dashboard.component';
import { AdminRendezVousComponent } from './pages/admin/rendez-vous/admin-rendez-vous.component';
import { roleGuard } from './guards/role.guard';
import { ADMIN_PAGE_ROLES, STAFF_ROLES } from './config/access.config';

export const routes: Routes = [
  {
    path: '',
    component: HomeComponent
  },
  {
    path: 'inscription',
    loadComponent: () => import('./pages/register/register.component').then(m => m.RegisterComponent)
  },
  {
    path: 'mon-dossier',
    canActivate: [roleGuard],
    data: { roles: ['patient'] },
    loadComponent: () => import('./pages/my-record/my-record.component').then(m => m.MyRecordComponent)
  },
  {
    path: 'rendez-vous/:id/annuler',
    canActivate: [roleGuard],
    data: { roles: ['patient'] },
    loadComponent: () => import('./pages/cancel-appointment/cancel-appointment.component')
      .then(m => m.CancelAppointmentComponent)
  },
  {
    path: 'admin/connexion',
    component: AdminLoginComponent
  },
  {
    path: 'admin/login',
    component: AdminLoginComponent
  },
  {
    path: 'admin/forgot-password',
    component: AdminForgotPasswordComponent
  },
  {
    path: 'admin/reset-password',
    component: AdminResetPasswordComponent
  },
  {
    path: 'admin',
    component: AdminLayoutComponent,
    canActivate: [roleGuard],
    data: { roles: STAFF_ROLES },
    children: [
      {
        path: '',
        redirectTo: 'tableau-de-bord',
        pathMatch: 'full'
      },
      {
        path: 'tableau-de-bord',
        canActivate: [roleGuard],
        data: { roles: ADMIN_PAGE_ROLES['tableau-de-bord'] },
        component: AdminDashboardComponent
      },
      {
        path: 'rendez-vous',
        canActivate: [roleGuard],
        data: { roles: ADMIN_PAGE_ROLES['rendez-vous'] },
        component: AdminRendezVousComponent
      },
      {
        path: 'patients',
        canActivate: [roleGuard],
        data: { roles: ADMIN_PAGE_ROLES['patients'] },
        loadComponent: () => import('./pages/admin/patients/admin-patients.component').then(m => m.AdminPatientsComponent)
      },
      {
        path: 'patients/:id',
        canActivate: [roleGuard],
        data: { roles: ADMIN_PAGE_ROLES['patients'] },
        loadComponent: () => import('./pages/admin/patients/admin-patient-detail.component').then(m => m.AdminPatientDetailComponent)
      },
      {
        path: 'agenda',
        canActivate: [roleGuard],
        data: { roles: ADMIN_PAGE_ROLES['agenda'] },
        loadComponent: () => import('./pages/admin/agenda/admin-agenda.component').then(m => m.AdminAgendaComponent)
      },
      {
        path: 'disponibilites',
        canActivate: [roleGuard],
        data: { roles: ADMIN_PAGE_ROLES['disponibilites'] },
        loadComponent: () => import('./pages/admin/availability/admin-availability.component').then(m => m.AdminAvailabilityComponent)
      },
      {
        path: 'stock',
        canActivate: [roleGuard],
        data: { roles: ADMIN_PAGE_ROLES['stock'] },
        loadComponent: () => import('./pages/admin/stock/admin-stock.component').then(m => m.AdminStockComponent)
      },
      {
        path: 'soins',
        canActivate: [roleGuard],
        data: { roles: ADMIN_PAGE_ROLES['soins'] },
        loadComponent: () => import('./pages/admin/soins/admin-soins.component').then(m => m.AdminSoinsComponent)
      },
      {
        path: 'messages',
        canActivate: [roleGuard],
        data: { roles: ADMIN_PAGE_ROLES['messages'] },
        loadComponent: () => import('./pages/admin/messages/admin-messages.component').then(m => m.AdminMessagesComponent)
      },
      {
        path: 'avis',
        canActivate: [roleGuard],
        data: { roles: ADMIN_PAGE_ROLES['avis'] },
        loadComponent: () => import('./pages/admin/avis/admin-avis.component').then(m => m.AdminAvisComponent)
      },
      {
        path: 'equipe',
        canActivate: [roleGuard],
        data: { roles: ADMIN_PAGE_ROLES['equipe'] },
        loadComponent: () => import('./pages/admin/team/admin-team.component').then(m => m.AdminTeamComponent)
      },
      {
        path: 'contenu',
        canActivate: [roleGuard],
        data: { roles: ADMIN_PAGE_ROLES['contenu'] },
        loadComponent: () => import('./pages/admin/settings/admin-cabinet-settings.component').then(m => m.AdminCabinetSettingsComponent)
      }
    ]
  },
  {
    path: '**',
    redirectTo: ''
  }
];
