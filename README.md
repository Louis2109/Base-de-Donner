# KEDIMAX Immobilier — KPMS (Kedimax Property Management System)

Application web & PWA (Progressive Web App) centralisée de gestion immobilière conçue pour **KEDIMAX Immobilier**, intégrée nativement à **Google Sheets** (base de données), **Google Drive** (stockage photos, vidéos et documents) et **Google OAuth** (authentification et contrôle d'accès par rôle).

---

## Sommaire

- [Branches métier couvertes](#branches-métier-couvertes)
- [Fonctionnalités principales](#fonctionnalités-principales)
- [Architecture technique](#architecture-technique)
- [Structure Google Sheets & Google Drive](#structure-google-sheets--google-drive)
- [Rôles et permissions (RBAC)](#rôles-et-permissions-rbac)
- [Installation et démarrage en local](#installation-et-démarrage-en-local)
- [Configuration multi-employés & PWA mobile](#configuration-multi-employés--pwa-mobile)
- [Option Google Apps Script (`Code.gs`)](#option-google-apps-script-codegs)
- [Arborescence du projet](#arborescence-du-projet)
- [Scripts disponibles](#scripts-disponibles)

---

## Branches métier couvertes

L'application structure l'ensemble du portefeuille immobilier autour des quatre pôles opérationnels de l'entreprise :

| Branche | Code | Typologie des biens gérés |
| :--- | :--- | :--- |
| **KEDIMAX ESPACE COMMERCIAL** | `COM` | Boutiques, bureaux professionnels, immeubles commerciaux, entrepôts, restaurants et locaux d'activité |
| **KEDIMAX STAY** | `STAY` | Studios et appartements meublés, résidences avec services, hébergements courte et moyenne durée |
| **KEDIMAX PRESTIGE** | `PRE` | Villas de standing, duplex contemporains, appartements haut de gamme, résidences de luxe |
| **KEDIMAX PATRIMOINE** | `PAT` | Terrains titrés, immeubles de rapport, portefeuilles locatifs et gestion patrimoniale |

---

## Fonctionnalités principales

- **Tableau de bord analytique** : KPI en temps réel (total des biens, disponibles, réservés, loués, vendus, immeubles, en attente de validation), graphiques par branche/catégorie/statut/ville et suivi des dernières activités.
- **Gestion complète des biens** : Création multi-étapes avec validation Zod, identifiant unique généré automatiquement (`KDX-COM-0001`, `KDX-STAY-0001`, etc.), fiches détaillées, galeries photos/vidéos/documents et mise à jour rapide des statuts.
- **Gestion des immeubles** : Regroupement de lots/unités au sein d'immeubles (`KDX-IMM-0001`) avec suivi du nombre d'étages et d'unités rattachées.
- **Stockage média sécurisé sur Google Drive** : Téléversement direct depuis l'interface (ou l'appareil photo mobile) vers le dossier Drive dédié au bien, avec proxy média authentifié.
- **Journal d'audit (`HISTORIQUE`)** : Traçabilité automatique de chaque création, modification, changement de statut, suppression et téléversement.
- **Paramètres système dynamiques** : Personnalisation des listes de référence (villes, équipements, types de biens) stockées dans Google Sheets.
- **PWA installable sur mobile** : Installation sur Android et iOS sans store, bouton d'installation intégré, mise en cache de l'interface et indicateur de statut hors-ligne.

---

## Architecture technique

- **Frontend** : React 19, TypeScript, Tailwind CSS v4, Lucide React, Recharts, React Hook Form + Zod, `vite-plugin-pwa`
- **Backend / Proxy API** : Express (`server.ts`) servant l'API REST (`/api/*`) et les assets Vite en développement / `dist/` en production
- **Authentification** : Firebase Authentication (Google Sign-In avec scopes `spreadsheets` et `drive`) + vérification serveur des jetons Google OAuth
- **Base de données** : Google Sheets (aucune base de données tierce utilisée)
- **Stockage fichiers** : Google Drive
- **Devise & format** : `FCFA` · Dates au format `DD/MM/YYYY` · Interface en français

---

## Structure Google Sheets & Google Drive

Au premier démarrage administrateur, l'application initialise automatiquement :

### Tableur maître Google Sheets (`KEDIMAX PROPERTY DATABASE`)

| Onglet | Rôle |
| :--- | :--- |
| `BIENS` | Fiches complètes des propriétés (46 colonnes structurées) |
| `IMMEUBLES` | Référentiel des immeubles et résidences |
| `EMPLOYES` | Annuaire des utilisateurs autorisés, rôles et branches affectées |
| `BRANCHES` | Référentiel des 4 branches KEDIMAX |
| `HISTORIQUE` | Journal horodaté des actions utilisateurs |
| `PARAMETRES` | Listes de référence configurables |

### Arborescence Google Drive (`KEDIMAX PROPERTY DATABASE/`)

```text
KEDIMAX PROPERTY DATABASE/
├── 01_COMMERCIAL/
├── 02_STAY/
├── 03_PRESTIGE/
├── 04_PATRIMOINE/
├── 05_MASTER_DATABASE/
├── 06_EMPLOYEES/
└── 07_ARCHIVES/
```

Chaque bien ou immeuble créé reçoit automatiquement son sous-dossier dédié (`PHOTOS`, `VIDEOS`, `DOCUMENTS`).

---

## Rôles et permissions (RBAC)

L'accès est contrôlé côté serveur à partir de l'onglet `EMPLOYES` :

| Rôle | Droits principaux |
| :--- | :--- |
| `ADMINISTRATEUR` | Accès total toutes branches, gestion des employés, paramètres système et initialisation |
| `DIRECTION` | Accès lecture/écriture/validation/suppression sur toutes les branches |
| `CHEF_BRANCHE` | Gestion, validation et suppression des biens de sa branche |
| `EMPLOYE` | Création et modification des biens de sa branche (publication soumise à validation) |
| `COMMUNICATION` | Consultation des biens et médias sans droits d'écriture ni de suppression |

---

## Installation et démarrage en local

### Prérequis

- **Node.js** >= 20
- Un projet Google Cloud / Firebase avec Google Sign-In activé et les scopes Google Sheets + Google Drive autorisés

### 1. Cloner le dépôt et installer les dépendances

```bash
git clone <url-du-depot>
cd <nom-du-dossier>
npm install
```

### 2. Configurer les variables d'environnement

Copiez le fichier d'exemple et renseignez vos identifiants :

```bash
cp .env.example .env
```

Variables disponibles dans `.env` :

```env
# URL publique de l'application (ex: http://localhost:3000 ou URL Cloud Run)
APP_URL="http://localhost:3000"

# Clé API Gemini (optionnelle, si des fonctionnalités IA serveur sont activées)
GEMINI_API_KEY=""

# ID du tableur Google Sheets maître partagé entre tous les employés
KEDIMAX_SPREADSHEET_ID=""

# ID du dossier racine Google Drive "KEDIMAX PROPERTY DATABASE" partagé
KEDIMAX_ROOT_FOLDER_ID=""
```

### 3. Lancer l'application

```bash
# Mode développement (Express + Vite sur le port 3000)
npm run dev

# Vérification TypeScript et build de production
npm run lint
npm run build

# Démarrage en production
npm start
```

L'application est accessible sur `http://localhost:3000`.

---

## Configuration multi-employés & PWA mobile

Pour qu'une équipe de **11 à 20 employés** travaille sur la **même base de données** depuis leur smartphone :

1. **Initialiser la base une première fois** avec le compte Administrateur.
2. **Partager les ressources Google** (en mode *Éditeur*) avec les adresses Gmail des employés :
   - Le tableur Google Sheets `KEDIMAX PROPERTY DATABASE`
   - Le dossier Google Drive `KEDIMAX PROPERTY DATABASE`
3. **Renseigner les variables serveur** `KEDIMAX_SPREADSHEET_ID` et `KEDIMAX_ROOT_FOLDER_ID` dans l'environnement d'hébergement pour que chaque employé connecté pointe directement vers la base commune.
4. **Ajouter les employés** dans l'onglet **Employés** de l'application (e-mail Google exact, rôle et branche).
5. **Installer la PWA sur mobile** :
   - **Android (Chrome)** : Ouvrir l'URL de l'application et appuyer sur **Installer l'application** (ou menu *⋮ → Ajouter à l'écran d'accueil*).
   - **iOS (Safari)** : Ouvrir l'URL dans Safari → **Partager** → **Sur l'écran d'accueil**.

---

## Option Google Apps Script (`Code.gs`)

Le fichier [`google-apps-script/Code.gs`](google-apps-script/Code.gs) fournit également une implémentation autonome déployable en Web App Google Apps Script avec `LockService` et vérification de jeton OAuth (`tokeninfo`), testable directement depuis l'écran **Paramètres** de l'application.

---

## Arborescence du projet

```text
.
├── google-apps-script/
│   └── Code.gs                  # API autonome Google Apps Script (optionnelle)
├── public/                      # Icônes PWA (192x192, 512x512, maskable, Apple touch, SVG)
├── server/
│   └── workspaceService.ts      # Initialisation, lecture/écriture Sheets & Drive, RBAC
├── src/
│   ├── components/              # Vues métier (Dashboard, Biens, Immeubles, Branches, etc.)
│   │   └── ui/                  # Composants UI (DriveImage, PWAInstallButton, Toast, etc.)
│   ├── hooks/                   # Hook d'installation PWA
│   ├── services/                # Client API REST & authentification Firebase/Google OAuth
│   ├── types/                   # Définitions TypeScript KPMS
│   ├── utils/                   # Formatage FCFA, dates DD/MM/YYYY, utilitaires
│   ├── App.tsx                  # Routeur applicatif principal
│   ├── index.css                # Styles globaux Tailwind CSS v4
│   └── main.tsx                 # Point d'entrée React & enregistrement Service Worker PWA
├── .env.example                 # Modèle de variables d'environnement
├── index.html                   # Entrée HTML et métadonnées PWA / OpenGraph
├── metadata.json                # Métadonnées de l'application
├── package.json                 # Dépendances et scripts npm
├── server.ts                    # Serveur Express + proxy API Google + Vite/dist
└── vite.config.ts               # Configuration Vite & Workbox PWA
```

---

## Scripts disponibles

| Commande | Description |
| :--- | :--- |
| `npm run dev` | Démarre le serveur Express + Vite en développement sur le port `3000` |
| `npm run build` | Compile le frontend React et génère le Service Worker PWA dans `dist/` |
| `npm start` | Lance le serveur Express en mode production |
| `npm run lint` | Vérifie les types TypeScript (`tsc --noEmit`) |
| `npm run clean` | Supprime les dossiers/fichiers de build (`dist`, `server.js`) |
