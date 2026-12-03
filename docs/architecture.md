# Architecture technique — MediTrack

MediTrack est une application web de gestion d'un cabinet dentaire. Elle suit une architecture en trois couches (MEAN) : un front Angular, une API REST Express et une base MongoDB. En production, les trois tournent dans des conteneurs Docker.

## Vue d'ensemble

```
Navigateur
   │  HTTP :8080
   ▼
┌──────────────────────────────┐
│ web  (Nginx + Angular 17)    │  sert le site (SPA) et relaie /api/*
└──────────────┬───────────────┘
               │  /api/*  → http://api:3000
               ▼
┌──────────────────────────────┐
│ api  (Node 20 + Express)     │  authentification, rôles, règles métier
└──────────────┬───────────────┘
               │  mongodb://mongo:27017/meditrack
               ▼
┌──────────────────────────────┐
│ mongo (MongoDB 7)            │  volume mongo-data
└──────────────────────────────┘
```

Le navigateur ne parle qu'à Nginx : le front et l'API sont servis sur la même origine, ce qui évite les problèmes de CORS en production.

## Choix techniques

| Besoin | Choix | Raison |
|---|---|---|
| Interface | Angular 17 (composants standalone) + Angular Material | Typage TypeScript, routing et guards intégrés, composants prêts à l'emploi |
| API | Node.js 20 + Express 4 | Léger, même langage que le front, large écosystème |
| Base de données | MongoDB 7 + Mongoose | Documents souples (dossier patient, soins), validation par schéma |
| Authentification | JWT signé (HS256) + code 2FA à 6 chiffres par email | API sans état, second facteur pour les comptes du cabinet |
| Mots de passe | bcrypt | Hachage lent et salé |
| Sécurité HTTP | helmet, CORS restreint, express-rate-limit | En-têtes sécurisés, origine contrôlée, frein à la force brute |
| Validation | express-validator | Contrôle de chaque entrée avant le contrôleur |
| Tests | Jest + Supertest (API), Karma + Jasmine (front) | Base MongoDB en mémoire pour l'API, Chrome headless pour le front |
| Déploiement | Docker Compose (mongo, api, web) | Une commande pour lancer l'application complète |

## Front-end (Angular)

```
frontend/src/app/
  components/     navbar, sections de la page d'accueil
  pages/          accueil, inscription, connexion, espace /admin
  services/       AuthService (jeton, utilisateur connecté)
  guards/         roleGuard : accès aux pages selon le rôle
  interceptors/   authInterceptor : ajoute "Authorization: Bearer <jeton>"
  config/         access.config.ts : pages autorisées par rôle, libellés
```

- Le site public présente le cabinet (soins, équipe, contact) avec un mode sombre / clair et un affichage mobile.
- L'espace `/admin` est protégé par `roleGuard`. Le menu n'affiche que les pages autorisées pour le rôle connecté.

| Page de l'espace de gestion | Rôles autorisés |
|---|---|
| Tableau de bord | admin, dentiste, assistant(e) |
| Rendez-vous | admin, dentiste, assistant(e) |
| Soins, messages, avis, équipe, contenu | admin |

## Back-end (Express)

```
backend/src/
  config/        env.js (variables d'environnement), db.js (connexion MongoDB)
  routes/        montées sous /api
  controllers/   logique de chaque route
  middlewares/   authenticate, authorize, validate, rateLimit, errorHandler, notFound
  models/        User, Specialty, TwoFactorChallenge, PasswordResetToken
  services/      twoFactor, passwordReset, mailer
  validators/    règles express-validator
```

Chaque requête traverse : `helmet` → `cors` → route → `rateLimit` (routes d'authentification) → `validate` → `authenticate` → `authorize(rôles)` → contrôleur → `errorHandler`.

### Routes du Sprint 1

| Méthode | Route | Accès | Rôle |
|---|---|---|---|
| GET | `/api/health` | public | état de l'API et de la base |
| POST | `/api/auth/register` | public | inscription (crée toujours un patient) |
| POST | `/api/auth/login` | public | étape 1 : email + mot de passe, envoi du code 2FA |
| POST | `/api/auth/2fa/verify` | public | étape 2 : vérification du code, remise du JWT |
| POST | `/api/auth/forgot-password` | public | lien de réinitialisation par email |
| POST | `/api/auth/reset-password` | public | nouveau mot de passe |
| GET | `/api/auth/me` | connecté | profil de l'utilisateur |
| GET | `/api/users` | admin | liste et filtre par rôle |
| PATCH | `/api/users/:id/role` | admin | attribution d'un rôle |
| PATCH | `/api/users/:id/active` | admin | activation / désactivation d'un compte |

### Sécurité

- **Rôles** : `patient`, `dentiste`, `assistant`, `admin`. Une route refusée renvoie **403**, une requête sans jeton **401**.
- **2FA** : code à 6 chiffres valable 5 minutes ; après 3 codes faux, le compte est verrouillé 15 minutes.
- **Force brute** : les routes `/api/auth/*` sont limitées par IP (`AUTH_RATE_LIMIT` tentatives par fenêtre de 15 min, puis **429**).
- **Données temporaires** : les codes 2FA et les jetons de réinitialisation expirent automatiquement (index TTL MongoDB).
- **Secrets** : aucun secret dans le dépôt ; tout passe par `.env` (`JWT_SECRET` d'au moins 32 caractères).

## Modèle de données

Diagramme de classes : [`uml/classes.png`](uml/classes.png)

- **User** : prénom, nom, email, téléphone, mot de passe haché, rôle, spécialité (dentistes), actif, `lockUntil`, dernière connexion.
- **Specialty** : dentisterie générale, orthodontie, implantologie, prothèses, pédodontie, esthétique.
- **TwoFactorChallenge** : code haché, nombre d'essais, expiration.
- **PasswordResetToken** : jeton haché, expiration.

## Diagrammes UML

| Diagramme | Fichier |
|---|---|
| Cas d'utilisation | [`uml/use-case.png`](uml/use-case.png) |
| Séquence : connexion avec code 2FA | [`uml/sequence-2fa.png`](uml/sequence-2fa.png) |
| Classes | [`uml/classes.png`](uml/classes.png) |

Les sources PlantUML (`.puml`) sont à côté des images.

## Qualité

| Partie | Tests | Couverture (instructions) |
|---|---|---|
| API | 41 tests Jest + Supertest | 91 % |
| Front | 32 tests Karma + Jasmine | 91 % |

Le seuil minimal de 60 % est configuré dans `backend/package.json` (Jest) et `frontend/karma.conf.js` : en dessous, les tests échouent.
