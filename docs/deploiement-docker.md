# Guide de déploiement Docker — MediTrack

Ce guide lance l'application complète (base, API et site) sur un poste avec Docker.

## Prérequis

- Docker Desktop (Windows / macOS) ou Docker Engine + Docker Compose v2 (Linux)
- Git
- Ports libres : **8080** (site). MongoDB et l'API ne sont pas exposés à l'extérieur.

## 1. Récupérer le projet

```bash
git clone https://github.com/youssrahaddouch0103-coder/Meditrack-cabinet-dentaire.git
cd Meditrack-cabinet-dentaire
```

## 2. Configurer l'environnement

```bash
cp .env.example .env          # Windows PowerShell : copy .env.example .env
```

Dans `.env`, remplir au minimum :

| Variable | Valeur |
|---|---|
| `JWT_SECRET` | 32 caractères minimum. Générer : `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `ADMIN_PASSWORD` | mot de passe du compte admin créé par le seed |
| `SMTP_*` | facultatif. Vide = les emails (codes 2FA, réinitialisation) s'affichent dans les logs de l'API |

Variables optionnelles : `WEB_PORT` (port du site, 8080 par défaut), `PUBLIC_URL` (adresse publique, utilisée pour CORS et les liens des emails).

## 3. Construire et lancer

```bash
docker compose up -d --build
docker compose ps
```

Résultat attendu : `mongo` (healthy), `api` (healthy) et `web` en état **Up**.

| Conteneur | Image | Rôle |
|---|---|---|
| mongo | mongo:7 | base de données, volume `mongo-data` |
| api | node:20-alpine | API Express, utilisateur non root, healthcheck sur `/api/health` |
| web | nginx:1.27-alpine | site Angular compilé, relaie `/api` vers `api:3000` |

L'API attend que MongoDB soit prêt (healthcheck) avant de démarrer.

## 4. Initialiser les données (une seule fois)

```bash
docker compose exec api npm run seed
```

Crée le compte admin (`ADMIN_EMAIL` / `ADMIN_PASSWORD`), les spécialités et les dentistes de démo. Relancer le seed ne crée pas de doublons.

## 5. Vérifier

| Adresse | Attendu |
|---|---|
| http://localhost:8080 | page d'accueil du cabinet |
| http://localhost:8080/admin/connexion | page de connexion (code 2FA envoyé par email) |
| http://localhost:8080/api/health | `{"status":"ok","db":"up",...}` |

Sans SMTP, le code 2FA se lit avec : `docker compose logs -f api`.

### Notifications de rendez-vous

- Renseigner `PUBLIC_URL` avec l’adresse du site ouverte par les patients. Le lien d’annulation renvoie vers cette adresse et demande une connexion au compte ayant réservé.
- Renseigner `SMTP_HOST`, `SMTP_PORT` et, si nécessaire, `SMTP_USER` et `SMTP_PASS` pour activer les e-mails de confirmation. En recette, utiliser un serveur de capture SMTP tel que Mailpit.
- Renseigner `TWILIO_TEST_ACCOUNT_SID` et `TWILIO_TEST_AUTH_TOKEN` avec des [identifiants de test Twilio](https://www.twilio.com/docs/iam/test-credentials). Le numéro de test de Twilio est utilisé comme expéditeur et le destinataire ne reçoit aucun SMS réel.
- Les nouvelles réservations génèrent un rappel 24 heures avant le rendez-vous, ou dès la réservation si elle intervient dans ces 24 heures. Le numéro vient du compte patient. Le fuseau du cabinet est `Africa/Casablanca` par défaut et peut être défini avec `CABINET_TZ`.

## Commandes utiles

| Action | Commande |
|---|---|
| Voir les logs | `docker compose logs -f api` |
| Mettre à jour après un `git pull` | `docker compose up -d --build` |
| Arrêter | `docker compose down` |
| Tout supprimer, données comprises | `docker compose down -v` (efface les volumes) |

## Dépannage

| Problème | Solution |
|---|---|
| `port is already allocated` | changer `WEB_PORT` dans `.env`, puis `docker compose up -d` |
| `api` redémarre en boucle | `docker compose logs api` : souvent `JWT_SECRET` manquant ou trop court |
| Page blanche après une mise à jour | Ctrl+F5 pour recharger sans le cache |
| Pas de code 2FA reçu | vérifier `SMTP_*`, ou lire le code dans les logs de l'API |
