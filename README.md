## Smart Public Waste Monitoring Dashboard

A comprehensive **role-based waste management system** for municipalities to monitor public bin cleanliness with multi-level user access control.

###  Key Features

- **5 User Roles** with distinct permissions and dashboards
- **Free Authentication** (email/password registration)
- **Role-Based Access Control** - each role sees only what they need
- **Interactive Map** with Leaflet showing all bins and their status
- **Photo Upload** for evidence-based reporting
- **Task Management** for supervisors and workers
- **Analytics Dashboard** for administrators
- **🤖 ML-Powered Classification** - Automatic bin status prediction from images using deep learning

---

### 👥 User Roles & Capabilities

| Role | Description | Capabilities |
|------|-------------|--------------|
| **Citizen** | Reports bin status | Submit reports with photos, view map |
| **Volunteer** | Verifies reports | Review and verify/reject citizen reports |
| **Worker** | Updates cleaning status | View assigned tasks, update completion status |
| **Supervisor** | Assigns tasks | Assign cleaning tasks to workers, view all reports |
| **Admin** | Analytics & control | Full analytics dashboard, system overview |

---

###  Quick Start

#### 1. Prerequisites

- **Node.js** 18+ installed
- **Python** 3.8+ (for ML service)
- **PyTorch** (will be installed via requirements.txt)

#### 2. Install Dependencies

From the project root:

```bash
npm install
cd client
npm install
cd ..
```

#### 3. Setup ML Service (Optional but Recommended)

```bash
cd ml_service
pip install -r requirements.txt
```

**Note:** The ML service requires a trained model. See [ML Service Setup](#-ml-service-setup) below for training instructions.

#### 4. Run the Application

**Start ML Service** (in a separate terminal):
```bash
cd ml_service
python inference_service.py
```

**Start Main Application** (in project root):
```bash
npm run dev
```

This starts:
- **ML Service** on `http://localhost:8000` (if started)
- **Backend API** on `http://localhost:5000`
- **React Frontend** on `http://localhost:5173`

Open `http://localhost:5173` in your browser.

**Note:** The application works without the ML service, but ML predictions will be skipped if the service is unavailable.

---

### 🔐 Default Test Accounts

The system automatically creates these test accounts on first run:

| Role | Email | Password |
|------|-------|----------|
| Admin | `admin@city.gov` | `admin123` |
| Supervisor | `supervisor@city.gov` | `supervisor123` |
| Worker | `worker@city.gov` | `worker123` |
| Volunteer | `volunteer@city.gov` | `volunteer123` |
| Citizen | `citizen@city.gov` | `citizen123` |

**Or register a new account** with any role from the registration page!

---

### 📋 Role-Specific Features

#### 👤 Citizen Dashboard
- Report bin status with photo upload
- View city map with all bins
- QR code lookup for quick reporting

#### 🎖️ Volunteer Dashboard
- View pending reports awaiting verification
- Verify or reject citizen reports
- See report details including photos and notes

#### 🔧 Worker Dashboard
- View assigned cleaning tasks
- Update task status (pending → in progress → completed)
- See task details and location information

#### 👔 Supervisor Dashboard
- View all verified reports
- Assign cleaning tasks to workers
- Manage task assignments with notes

#### 👑 Admin Dashboard
- Complete analytics dashboard with ward-wise statistics
- Detailed bin report with all locations and statuses
- System-wide overview and cleanliness scores

---

### 🗺️ Map Features

- **Interactive Leaflet map** showing all 64 bins across 10 wards
- **Color-coded markers**: Green (clean), Yellow (full), Red (damaged)
- **Click markers** to see bin details and uploaded photos
- **Real-time status** based on latest reports

---

### 📡 Backend API Endpoints

#### Authentication
- `POST /api/auth/register` - Register new user `{ name, email, password, role }`
- `POST /api/auth/login` - Login `{ email, password }` → returns `{ token, user }`
- `GET /api/auth/me` - Get current user (requires auth)

#### Bins & Reports
- `GET /api/bins` - List all bins with latest status
- `GET /api/bins/:id` - Get specific bin details
- `GET /api/qr/:code` - Lookup bin by QR code
- `POST /api/reports` - Submit report (requires auth) `{ bin_id, status, photo_url?, notes? }`
- `GET /api/reports` - Get all reports (volunteer/supervisor/admin only)
- `GET /api/reports/pending` - Get pending reports (volunteer/admin only)
- `POST /api/reports/:id/verify` - Verify report (volunteer/admin only) `{ status: 'verified'|'rejected', notes? }`

#### Tasks
- `POST /api/tasks` - Create task (supervisor/admin only) `{ bin_id, report_id?, assigned_to, notes? }`
- `GET /api/tasks` - Get tasks (workers see only their tasks)
- `PATCH /api/tasks/:id` - Update task status `{ status: 'pending'|'in_progress'|'completed', notes? }`
- `GET /api/users/workers` - Get all workers (supervisor/admin only)

#### Analytics
- `GET /api/analytics/wards` - Ward-wise statistics (admin/supervisor only)

#### File Upload
- `POST /api/upload` - Upload photo (multipart/form-data) → returns `{ url }`

---

### 🤖 ML Service Setup

The ML service provides automatic bin status classification from uploaded images.

#### Training the Model

1. **Prepare training data:**
   - Add images to `dataset/` directory:
     - `dataset/clean/` - Clean bin images
     - `dataset/partially_full/` - Partially full bin images
     - `dataset/overflowing/` - Overflowing bin images
     - `dataset/damaged/` - Damaged bin images
   - Minimum: ~50-100 images per class
   - Recommended: 200+ images per class

2. **Train the model:**
   ```bash
   cd ml_service
   python train_model.py
   ```
   This creates `bin_classifier.pth` in the `ml_service/` directory.

3. **Start inference service:**
   ```bash
   python inference_service.py
   ```

#### ML Integration

- ML predictions are **advisory only** - volunteers make final verification decisions
- Predictions are stored in the database alongside reports
- Verified reports can be used as ground-truth labels for retraining
- The Node.js backend automatically calls the ML service when reports include photos

#### ML Service API

- `POST /predict-bin-status` - Predict bin status from image path
  - Request: `{ "image_path": "/path/to/image.jpg" }`
  - Response: `{ "predicted_status": "overflowing", "confidence": 0.95 }`

See `ml_service/README.md` for detailed documentation.

---

### 🗄️ Database Schema

The SQLite database (`server/waste-monitoring.db`) includes:

- **users** - User accounts with roles (citizen, volunteer, worker, supervisor, admin)
- **bins** - Public bin locations with coordinates and QR codes
- **reports** - Citizen reports with photos, status, and ML predictions (`ml_predicted_status`, `ml_confidence`)
- **report_verifications** - Volunteer verifications of reports
- **cleaning_tasks** - Tasks assigned by supervisors to workers

All tables are created automatically on first run, along with seed data (64 bins across 10 wards).

---

### 🛠️ Technology Stack

**Backend:**
- Node.js + Express
- SQLite3
- JWT authentication
- bcryptjs for password hashing
- Multer for file uploads
- Axios for ML service integration

**ML Service:**
- Python + FastAPI
- PyTorch
- MobileNetV2 (transfer learning)
- Image classification (4 classes)

**Frontend:**
- React 18
- React Router
- Axios
- Leaflet + React-Leaflet for maps
- Context API for auth state

---

### 📝 Notes

- JWT tokens expire after 8 hours
- Uploaded photos are stored in `server/uploads/`
- Database is automatically created and seeded on first run
- All routes are protected based on user role
- Citizens can report without verification, but volunteers must verify before tasks are assigned

---

### 🎓 Project Structure

```
├── server/
│   ├── index.js          # Express server with all API routes
│   ├── uploads/          # Uploaded photos (created automatically)
│   └── waste-monitoring.db # SQLite database (created automatically)
├── client/
│   ├── src/
│   │   ├── context/
│   │   │   └── AuthContext.jsx    # Authentication context
│   │   ├── pages/
│   │   │   ├── Login.jsx           # Login page
│   │   │   ├── Register.jsx        # Registration page
│   │   │   ├── Dashboard.jsx       # Role router
│   │   │   ├── ReportBin.jsx       # Report submission
│   │   │   ├── MapView.jsx         # Interactive map
│   │   │   └── dashboards/         # Role-specific dashboards
│   │   └── main.jsx                # App entry point
│   └── package.json
├── ml_service/
│   ├── inference_service.py  # FastAPI ML inference service
│   ├── train_model.py        # Model training script
│   ├── requirements.txt      # Python dependencies
│   └── bin_classifier.pth    # Trained model (created after training)
├── dataset/
│   ├── clean/              # Training images: clean bins
│   ├── partially_full/    # Training images: partially full bins
│   ├── overflowing/       # Training images: overflowing bins
│   └── damaged/            # Training images: damaged bins
└── package.json
```

---

**Built for Smart Public Waste Monitoring** 🗑️🌍
