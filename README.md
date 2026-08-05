# CFMS — Course Folder Management System

A full-stack web application for digitizing the course folder management workflow at CUST. It replaces the traditional paper-based course file process with a role-based digital workflow covering folder creation, document submission, review, approval, and audit.

Built as a Final Year Project with a **React + TypeScript** frontend and a **Django REST Framework** backend.

## Features

- **Role-Based Dashboards** — separate views and permissions for Admin, Convener, Coordinator, HOD, Faculty, and Audit Team Members
- **Course Folder Creation Wizard** — guided creation of a full course folder with all required documents
- **Standardized Folder Contents** — question papers, quizzes, result records (best/average/worst), model solutions, lecture notes, attendance, CLO assessments, course logs, outlines, and project reports
- **Review & Approval Workflow** — folders move through Coordinator/Convener review to HOD approval with decisions and feedback
- **Audit System** — convener-assigned audit teams review folders and submit audit reports
- **Course Allocation** — faculty are allocated courses each term
- **Administrative Management** — terms, departments, programs, faculty, and user role requests
- **Notifications** — in-app notifications for pending tasks and role requests
- **PDF Reports** — generate and export course folder reports as PDFs
- **JWT Authentication** — secure login/register with role-based access control

## Tech Stack

| Layer    | Technology                                    |
| -------- | --------------------------------------------- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS      |
| Backend  | Django 5, Django REST Framework, SimpleJWT    |
| Database | MySQL 8                                       |
| Tooling  | Axios, jsPDF, ESLint, Swagger/ReDoc (drf-yasg)|

## Project Structure

```
├── src/                  # React frontend
│   ├── components/       # Reusable UI components
│   ├── context/          # Auth/global state
│   ├── pages/            # Role-based pages and folder document views
│   ├── services/         # API client (axios)
│   └── utils/            # Helpers
├── public/               # Static assets
├── backend/              # Django REST API
│   ├── cfms_backend/     # Project settings, URLs, WSGI
│   ├── users/            # Custom user model + JWT auth
│   ├── terms/            # Term management
│   ├── departments/      # Department management
│   ├── programs/         # Program management
│   ├── faculty/          # Faculty & course allocation
│   └── courses/          # Course folders and documents
├── .github/              # Copilot instructions
└── package.json          # Frontend dependencies
```

## Prerequisites

- Node.js 18+
- Python 3.9+
- MySQL 8.0+

## Backend Setup

1. Create the database in MySQL:

   ```sql
   CREATE DATABASE cfms_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```

2. Set up the Python environment:

   ```bash
   cd backend
   python -m venv venv
   venv\Scripts\activate        # Windows: venv\Scripts\activate.ps1 in PowerShell
   pip install -r requirements.txt
   ```

3. Configure environment variables:

   ```bash
   copy .env.example .env       # then fill in your values
   ```

   Key variables: `SECRET_KEY`, `DEBUG`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, `CORS_ALLOWED_ORIGINS`.

4. Run migrations and create an admin user:

   ```bash
   python manage.py migrate
   python manage.py createsuperuser
   ```

5. Start the server:

   ```bash
   python manage.py runserver
   ```

   Backend runs at `http://127.0.0.1:8000` — API docs at `/swagger/` and `/redoc/`, admin panel at `/admin/`.

## Frontend Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure the API URL:

   ```bash
   copy .env.example .env       # set VITE_API_URL=http://127.0.0.1:8000
   ```

3. Run the dev server:

   ```bash
   npm run dev
   ```

   Frontend runs at `http://localhost:5173`.

## Scripts

| Command           | Description                 |
| ----------------- | --------------------------- |
| `npm run dev`     | Start Vite dev server       |
| `npm run build`   | Type-check + production build |
| `npm run lint`    | Run ESLint                  |
| `npm run preview` | Preview the production build |

## API Highlights

- `POST /api/auth/register/` — register a new user
- `POST /api/auth/login/` — login, returns JWT access/refresh tokens
- `GET /api/auth/me/` — current user info
- `/api/terms/`, `/api/departments/`, `/api/programs/`, `/api/faculty/` — CRUD resources
- All protected endpoints require `Authorization: Bearer <access_token>`

## License

This project was built for academic purposes (Final Year Project). No license is applied — all rights reserved.
