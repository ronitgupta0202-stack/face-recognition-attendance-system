# CampusAttend — Face Recognition Attendance Management System

Role-based Attendance Management System built with **Next.js (TypeScript)**, **Python Flask**, **MongoDB**, and **MTCNN + DeepFace (Facenet512)** face recognition.

## Features
- **Administrator Portal (`/admin`)**: Manage classes, subjects, faculty, students (including webcam face registration), weekly timetable, attendance threshold settings, shortage reports, and audit logs.
- **Teacher Portal (`/teacher`)**: Start lecture sessions, capture live webcam frames for automatic multi-face attendance marking, manually adjust records, and complete sessions.
- **Student Portal (`/student`)**: View overall and subject-wise attendance percentages, shortage recovery counts, personal timetable, and profile.

---

## Prerequisites (Windows)
1. **Python 3.11 – 3.13** (`python --version`)
2. **Node.js 18+** & npm (`node -v`, `npm -v`)
3. **MongoDB Community Server** (running locally on `127.0.0.1:27017`)
4. **Webcam** (for live face registration & attendance capture)

---

## Setup & Installation (Windows PowerShell)

### 1. Clone or Extract the Repository
```powershell
git clone https://github.com/ronitgupta0202-stack/face-recognition-attendance-system.git
cd face-recognition-attendance-system
```
*(If downloaded as a ZIP, extract it and open PowerShell inside the extracted folder.)*

### 2. Start MongoDB
If MongoDB is installed as a Windows service, ensure it is running, or start it manually with a local data folder:
```powershell
mkdir C:\mongo_data -Force
& "C:\Program Files\MongoDB\Server\8.3\bin\mongod.exe" --dbpath "C:\mongo_data" --bind_ip 127.0.0.1 --port 27017
```
*(Adjust the MongoDB version folder if you have a different version installed.)*

### 3. Backend Setup & Database Seeding
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

Initialize database indexes, download face model weights (`facenet512_weights.h5` ~95 MB, cached automatically to `%USERPROFILE%\.deepface\weights\` on first run), and seed demo data:
```powershell
python manage.py init-db
python manage.py seed-demo --no-faces
python manage.py warmup-face
```
> **Note on AI Models:** DeepFace automatically downloads `facenet512_weights.h5` (Facenet512) and initializes MTCNN on `warmup-face` or first backend startup (requires internet once). After that, recognition works offline.

### 4. Frontend Setup
Open a second PowerShell terminal in the project root:
```powershell
cd frontend
npm install
copy .env.example .env.local
```

---

## Running the Project

### Terminal 1 — Start Backend (Flask API on port 5000)
```powershell
cd backend
.\venv\Scripts\Activate.ps1
python app.py
```

### Terminal 2 — Start Frontend (Next.js on port 3000)
```powershell
cd frontend
npm run dev
```

Open **http://localhost:3000** in Chrome.

---

## Demo Accounts
The `/login` page includes one-click **Use** buttons for each demo role:

| Role | Email | Password |
| :--- | :--- | :--- |
| **Administrator** | `admin@campus.edu` | `Admin@12345` |
| **Teacher** | `anita@campus.edu` | `Teacher@12345` |
| **Student** | `student@campus.edu` | `Student@12345` |

### Testing Live Face Recognition
1. Sign in as **Admin** (`admin@campus.edu`), go to **Students**, select a student (e.g. `1231-RN`), and click **Register face** to capture 3–4 webcam samples.
2. Sign in as **Teacher** (`anita@campus.edu`), open or create an active session for that class under **Sessions**, click **Start camera**, and click **Capture & recognise**.
