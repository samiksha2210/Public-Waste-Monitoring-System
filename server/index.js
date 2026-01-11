const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 5000;
const DB_PATH = path.join(__dirname, 'waste-monitoring.db');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
const JWT_SECRET = process.env.JWT_SECRET || 'municipal-secret';
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:8000';

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOAD_DIR),
  filename: (_, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = path.extname(file.originalname);
    cb(null, `${uniqueSuffix}${ext}`);
  }
});

const upload = multer({ storage });

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(UPLOAD_DIR));

// Initialize DB
const db = new sqlite3.Database(DB_PATH);

db.serialize(() => {
  // Create users table FIRST (other tables reference it)
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('citizen', 'volunteer', 'worker', 'supervisor', 'admin')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `, (err) => {
    if (err) {
      console.error('Error creating users table:', err);
    } else {
      console.log('Users table ready');
    }
  });

  db.run(`
    CREATE TABLE IF NOT EXISTS bins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ward TEXT NOT NULL,
      location_name TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      qr_code TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bin_id INTEGER NOT NULL,
      user_id INTEGER,
      status TEXT NOT NULL CHECK(status IN ('clean', 'partially_full', 'overflowing', 'damaged')),
      photo_url TEXT,
      notes TEXT,
      latitude REAL,
      longitude REAL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (bin_id) REFERENCES bins(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  
  // Add user_id column if it doesn't exist (migration for existing databases)
  // SQLite will ignore this if column already exists
  db.run(`ALTER TABLE reports ADD COLUMN user_id INTEGER`, (err) => {
    if (!err) console.log('Reports table ready (user_id column added if needed)');
  });
  
  // Add ML prediction columns if they don't exist
  db.run(`ALTER TABLE reports ADD COLUMN ml_predicted_status TEXT`, (err) => {
    if (!err) console.log('ML prediction columns added (if needed)');
  });
  db.run(`ALTER TABLE reports ADD COLUMN ml_confidence REAL`, (err) => {
    if (!err) console.log('ML confidence column added (if needed)');
  });

  db.run(`
    CREATE TABLE IF NOT EXISTS report_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL,
      verified_by INTEGER NOT NULL,
      verified_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      status TEXT NOT NULL CHECK(status IN ('verified', 'rejected')),
      notes TEXT,
      FOREIGN KEY (report_id) REFERENCES reports(id),
      FOREIGN KEY (verified_by) REFERENCES users(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS cleaning_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bin_id INTEGER NOT NULL,
      report_id INTEGER,
      assigned_to INTEGER,
      assigned_by INTEGER,
      status TEXT NOT NULL CHECK(status IN ('pending', 'in_progress', 'completed')),
      priority TEXT NOT NULL CHECK(priority IN ('high', 'medium', 'low')) DEFAULT 'medium',
      assigned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      started_at DATETIME,
      completed_at DATETIME,
      after_photo_url TEXT,
      notes TEXT,
      sla_hours INTEGER DEFAULT 24,
      FOREIGN KEY (bin_id) REFERENCES bins(id),
      FOREIGN KEY (report_id) REFERENCES reports(id),
      FOREIGN KEY (assigned_to) REFERENCES users(id),
      FOREIGN KEY (assigned_by) REFERENCES users(id)
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('bin_reported', 'task_assigned', 'sla_breached', 'priority_alert', 'task_completed')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      priority TEXT NOT NULL CHECK(priority IN ('high', 'medium', 'low')) DEFAULT 'medium',
      read BOOLEAN DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      related_bin_id INTEGER,
      related_task_id INTEGER,
      related_report_id INTEGER,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (related_bin_id) REFERENCES bins(id),
      FOREIGN KEY (related_task_id) REFERENCES cleaning_tasks(id),
      FOREIGN KEY (related_report_id) REFERENCES reports(id)
    )
  `);
  
  // Add priority and after_photo_url columns if they don't exist
  db.run(`ALTER TABLE cleaning_tasks ADD COLUMN priority TEXT DEFAULT 'medium'`, () => {});
  db.run(`ALTER TABLE cleaning_tasks ADD COLUMN after_photo_url TEXT`, () => {});
  db.run(`ALTER TABLE cleaning_tasks ADD COLUMN started_at DATETIME`, () => {});
  db.run(`ALTER TABLE cleaning_tasks ADD COLUMN sla_hours INTEGER DEFAULT 24`, () => {});
  db.run(`ALTER TABLE reports ADD COLUMN latitude REAL`, () => {});
  db.run(`ALTER TABLE reports ADD COLUMN longitude REAL`, () => {});

  // Seed with a few bins if empty
  db.get('SELECT COUNT(*) as count FROM bins', (err, row) => {
    if (err) return console.error(err);
    if (row.count === 0) {
      const stmt = db.prepare(`
        INSERT INTO bins (ward, location_name, latitude, longitude, qr_code)
        VALUES (?, ?, ?, ?, ?)
      `);
      const seedBins = [
        // Ward 1 - Central Business District
        ['Ward 1', 'Main Market Bin', 12.9716, 77.5946, 'BIN-001'],
        ['Ward 1', 'Bus Stand Bin', 12.9721, 77.6000, 'BIN-002'],
        ['Ward 1', 'City Mall Entrance', 12.9680, 77.6020, 'BIN-003'],
        ['Ward 1', 'Railway Station Platform 1', 12.9740, 77.6080, 'BIN-004'],
        ['Ward 1', 'Hospital Parking Area', 12.9700, 77.5960, 'BIN-005'],
        ['Ward 1', 'City Hall Plaza', 12.9690, 77.6040, 'BIN-020'],
        ['Ward 1', 'Bank Street Corner', 12.9725, 77.5980, 'BIN-021'],
        // Ward 2 - Residential North
        ['Ward 2', 'Park Entrance Bin', 12.9750, 77.5900, 'BIN-006'],
        ['Ward 2', 'Sports Complex', 12.9780, 77.5920, 'BIN-007'],
        ['Ward 2', 'School Gate', 12.9760, 77.5880, 'BIN-008'],
        ['Ward 2', 'Community Center', 12.9730, 77.5850, 'BIN-009'],
        ['Ward 2', 'Residential Block A', 12.9790, 77.5940, 'BIN-022'],
        ['Ward 2', 'Playground Area', 12.9770, 77.5860, 'BIN-023'],
        ['Ward 2', 'Gymnasium Entrance', 12.9745, 77.5910, 'BIN-024'],
        // Ward 3 - Commercial Zone
        ['Ward 3', 'Shopping District Main St', 12.9650, 77.5800, 'BIN-010'],
        ['Ward 3', 'Metro Station Exit', 12.9630, 77.5820, 'BIN-011'],
        ['Ward 3', 'Library Front', 12.9670, 77.5780, 'BIN-012'],
        ['Ward 3', 'Food Court Area', 12.9610, 77.5840, 'BIN-013'],
        ['Ward 3', 'Cinema Complex', 12.9640, 77.5790, 'BIN-025'],
        ['Ward 3', 'Restaurant Row', 12.9620, 77.5810, 'BIN-026'],
        ['Ward 3', 'Shopping Mall Level 2', 12.9660, 77.5770, 'BIN-027'],
        // Ward 4 - Coastal Area
        ['Ward 4', 'Beach Promenade', 12.9550, 77.5750, 'BIN-014'],
        ['Ward 4', 'Marina Walkway', 12.9520, 77.5770, 'BIN-015'],
        ['Ward 4', 'Temple Complex', 12.9580, 77.5730, 'BIN-016'],
        ['Ward 4', 'Beach Volleyball Court', 12.9540, 77.5760, 'BIN-028'],
        ['Ward 4', 'Lighthouse Viewpoint', 12.9510, 77.5740, 'BIN-029'],
        ['Ward 4', 'Seaside Cafe', 12.9560, 77.5720, 'BIN-030'],
        // Ward 5 - Tech Corridor
        ['Ward 5', 'Airport Terminal 1', 12.9450, 77.6650, 'BIN-017'],
        ['Ward 5', 'IT Park Entrance', 12.9400, 77.6700, 'BIN-018'],
        ['Ward 5', 'Tech Hub Cafeteria', 12.9420, 77.6680, 'BIN-019'],
        ['Ward 5', 'Corporate Tower Lobby', 12.9430, 77.6670, 'BIN-031'],
        ['Ward 5', 'Startup Incubator', 12.9410, 77.6690, 'BIN-032'],
        ['Ward 5', 'Conference Center', 12.9440, 77.6660, 'BIN-033'],
        // Ward 6 - University District
        ['Ward 6', 'University Main Gate', 12.9350, 77.5500, 'BIN-034'],
        ['Ward 6', 'Student Union Building', 12.9370, 77.5520, 'BIN-035'],
        ['Ward 6', 'Library Courtyard', 12.9340, 77.5510, 'BIN-036'],
        ['Ward 6', 'Cafeteria Entrance', 12.9360, 77.5490, 'BIN-037'],
        ['Ward 6', 'Sports Field', 12.9380, 77.5530, 'BIN-038'],
        ['Ward 6', 'Dormitory Block B', 12.9330, 77.5480, 'BIN-039'],
        ['Ward 6', 'Research Center', 12.9390, 77.5540, 'BIN-040'],
        // Ward 7 - Industrial Zone
        ['Ward 7', 'Factory Gate 1', 12.9250, 77.5200, 'BIN-041'],
        ['Ward 7', 'Warehouse District', 12.9270, 77.5220, 'BIN-042'],
        ['Ward 7', 'Loading Dock Area', 12.9240, 77.5210, 'BIN-043'],
        ['Ward 7', 'Worker Canteen', 12.9260, 77.5190, 'BIN-044'],
        ['Ward 7', 'Parking Lot Entrance', 12.9280, 77.5230, 'BIN-045'],
        ['Ward 7', 'Maintenance Shed', 12.9230, 77.5180, 'BIN-046'],
        // Ward 8 - Green Belt
        ['Ward 8', 'Nature Reserve Entrance', 12.9150, 77.4900, 'BIN-047'],
        ['Ward 8', 'Hiking Trail Start', 12.9170, 77.4920, 'BIN-048'],
        ['Ward 8', 'Picnic Area', 12.9140, 77.4910, 'BIN-049'],
        ['Ward 8', 'Bird Watching Point', 12.9160, 77.4890, 'BIN-050'],
        ['Ward 8', 'Camping Ground', 12.9180, 77.4930, 'BIN-051'],
        ['Ward 8', 'Visitor Center', 12.9130, 77.4880, 'BIN-052'],
        // Ward 9 - Heritage Quarter
        ['Ward 9', 'Old Town Square', 12.9050, 77.4600, 'BIN-053'],
        ['Ward 9', 'Museum Front', 12.9070, 77.4620, 'BIN-054'],
        ['Ward 9', 'Historic Market', 12.9040, 77.4610, 'BIN-055'],
        ['Ward 9', 'Art Gallery', 12.9060, 77.4590, 'BIN-056'],
        ['Ward 9', 'Heritage Walk Start', 12.9080, 77.4630, 'BIN-057'],
        ['Ward 9', 'Antique Shop Street', 12.9030, 77.4580, 'BIN-058'],
        // Ward 10 - Suburban South
        ['Ward 10', 'Suburban Mall', 12.8950, 77.4300, 'BIN-059'],
        ['Ward 10', 'Residential Complex Gate', 12.8970, 77.4320, 'BIN-060'],
        ['Ward 10', 'Local Park', 12.8940, 77.4310, 'BIN-061'],
        ['Ward 10', 'Community Garden', 12.8960, 77.4290, 'BIN-062'],
        ['Ward 10', 'Neighborhood Center', 12.8980, 77.4330, 'BIN-063'],
        ['Ward 10', 'School Bus Stop', 12.8930, 77.4280, 'BIN-064']
      ];
      seedBins.forEach((b) => stmt.run(b));
      stmt.finalize();
      console.log('Seeded initial bins');
    }
  });

  // Seed default users for each role if missing
  const defaultUsers = [
    ['Admin User', 'admin@city.gov', 'admin123', 'admin'],
    ['Supervisor User', 'supervisor@city.gov', 'supervisor123', 'supervisor'],
    ['Worker User', 'worker@city.gov', 'worker123', 'worker'],
    ['Volunteer User', 'volunteer@city.gov', 'volunteer123', 'volunteer'],
    ['Citizen User', 'citizen@city.gov', 'citizen123', 'citizen']
  ];

  defaultUsers.forEach(([name, email, password, role]) => {
    db.get('SELECT * FROM users WHERE email = ?', [email], (err, row) => {
      if (err) return console.error(err);
      if (!row) {
        const passwordHash = bcrypt.hashSync(password, 10);
        db.run(
          'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
          [name, email, passwordHash, role],
          (error) => {
            if (error) console.error(error);
            else console.log(`Seeded ${role} user: ${email} / ${password}`);
          }
        );
      }
    });
  });
});

// Auth middleware
const authenticate = (req, res, next) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authorization token missing' });
  }
  const token = header.split(' ')[1];
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

// Role-based middleware
const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
};

// ML Service helper function
const predictBinStatus = async (imagePath) => {
  try {
    // Convert relative path to absolute path
    const absolutePath = path.isAbsolute(imagePath) 
      ? imagePath 
      : path.join(__dirname, imagePath);
    
    // Check if file exists
    if (!fs.existsSync(absolutePath)) {
      console.error(`Image not found: ${absolutePath}`);
      return null;
    }
    
    const response = await axios.post(`${ML_SERVICE_URL}/predict-bin-status`, {
      image_path: absolutePath
    }, {
      timeout: 10000 // 10 second timeout
    });
    
    return {
      predicted_status: response.data.predicted_status,
      confidence: response.data.confidence
    };
  } catch (error) {
    // Log error but don't fail the request if ML service is unavailable
    console.error('ML Service error:', error.message);
    if (error.code === 'ECONNREFUSED') {
      console.log('ML Service is not running. Skipping ML prediction.');
    }
    return null;
  }
};

// Notification helper functions
const createNotification = (userId, type, title, message, priority = 'medium', relatedData = {}) => {
  const { bin_id, task_id, report_id } = relatedData;
  db.run(
    `INSERT INTO notifications (user_id, type, title, message, priority, related_bin_id, related_task_id, related_report_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, type, title, message, priority, bin_id || null, task_id || null, report_id || null],
    (err) => {
      if (err) {
        console.error('Error creating notification:', err);
      } else {
        console.log(`Notification created: ${type} for user ${userId}`);
        // In production, here you would send SMS/Email/Push notification
        sendNotification(userId, type, title, message, priority);
      }
    }
  );
};

// Simulate sending notifications (SMS/Email/Push)
const sendNotification = (userId, type, title, message, priority) => {
  // Get user details
  db.get('SELECT name, email, role FROM users WHERE id = ?', [userId], (err, user) => {
    if (err || !user) return;
    
    // Simulate notification sending
    console.log(`📧 [${priority.toUpperCase()}] ${type} notification to ${user.email}:`);
    console.log(`   Title: ${title}`);
    console.log(`   Message: ${message}`);
    
    // In production, integrate with:
    // - SMS: Twilio, AWS SNS, etc.
    // - Email: SendGrid, AWS SES, Nodemailer, etc.
    // - Push: Firebase Cloud Messaging, OneSignal, etc.
  });
};

// Check for SLA breaches and create notifications
const checkSLABreaches = () => {
  const sql = `
    SELECT t.*, u.email, u.name, b.location_name, b.ward
    FROM cleaning_tasks t
    JOIN users u ON t.assigned_to = u.id
    JOIN bins b ON t.bin_id = b.id
    WHERE t.status IN ('pending', 'in_progress')
    AND t.assigned_at IS NOT NULL
    AND (julianday('now') - julianday(t.assigned_at)) * 24 > COALESCE(t.sla_hours, 24)
    AND NOT EXISTS (
      SELECT 1 FROM notifications n 
      WHERE n.related_task_id = t.id 
      AND n.type = 'sla_breached' 
      AND n.read = 0
    )
  `;
  
  db.all(sql, [], (err, delayedTasks) => {
    if (err) {
      console.error('Error checking SLA breaches:', err);
      return;
    }
    
    delayedTasks.forEach((task) => {
      const hoursDelayed = Math.round((new Date() - new Date(task.assigned_at)) / (1000 * 60 * 60));
      createNotification(
        task.assigned_to,
        'sla_breached',
        '⚠️ SLA Breached - Task Delayed',
        `Task at ${task.location_name} (${task.ward}) is ${hoursDelayed} hours overdue. Please complete immediately.`,
        'high',
        { task_id: task.id, bin_id: task.bin_id }
      );
      
      // Also notify supervisor
      if (task.assigned_by) {
        createNotification(
          task.assigned_by,
          'sla_breached',
          '⚠️ SLA Breached - Task Delayed',
          `Task at ${task.location_name} assigned to ${task.name} is ${hoursDelayed} hours overdue.`,
          'high',
          { task_id: task.id, bin_id: task.bin_id }
        );
      }
    });
  });
};

// Run SLA check every 30 minutes
setInterval(checkSLABreaches, 30 * 60 * 1000);

// API routes

// Registration
app.post('/api/auth/register', (req, res) => {
  const { name, email, password, role } = req.body;
  
  // Validation
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }
  
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }
  
  const userRole = role || 'citizen'; // Default to citizen if not specified
  if (!['citizen', 'volunteer', 'worker', 'supervisor', 'admin'].includes(userRole)) {
    return res.status(400).json({ error: 'Invalid role' });
  }
  
  // Check if email already exists
  db.get('SELECT * FROM users WHERE email = ?', [email], (err, existing) => {
    if (err) {
      console.error('Database error checking email:', err);
      return res.status(500).json({ error: 'Database error: ' + err.message });
    }
    
    if (existing) {
      return res.status(400).json({ error: 'Email already registered' });
    }
    
    // Hash password and create user
    try {
      const passwordHash = bcrypt.hashSync(password, 10);
      db.run(
        'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
        [name, email, passwordHash, userRole],
        function (err) {
          if (err) {
            console.error('Database error inserting user:', err);
            return res.status(500).json({ error: 'Failed to create user: ' + err.message });
          }
          
          const token = jwt.sign(
            { id: this.lastID, name, email, role: userRole },
            JWT_SECRET,
            { expiresIn: '8h' }
          );
          
          res.status(201).json({
            token,
            user: { id: this.lastID, name, email, role: userRole }
          });
        }
      );
    } catch (hashError) {
      console.error('Password hashing error:', hashError);
      return res.status(500).json({ error: 'Failed to process password' });
    }
  });
});

// Login
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  db.get('SELECT * FROM users WHERE email = ?', [email], (err, user) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    const match = bcrypt.compareSync(password, user.password_hash);
    if (!match) return res.status(401).json({ error: 'Invalid credentials' });
    const token = jwt.sign(
      { id: user.id, name: user.name, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: '8h' }
    );
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role }
    });
  });
});

// Get current user
app.get('/api/auth/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

app.post('/api/upload', upload.single('photo'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  const fileUrl = `/uploads/${req.file.filename}`;
  res.status(201).json({ url: fileUrl });
});

// Get all bins with latest VERIFIED status only
app.get('/api/bins', (req, res) => {
  const sql = `
    SELECT 
      b.*,
      r.status as latest_status,
      r.photo_url as latest_photo_url,
      r.created_at as latest_reported_at
    FROM bins b
    LEFT JOIN (
      SELECT r1.*
      FROM reports r1
      JOIN report_verifications v ON r1.id = v.report_id AND v.status = 'verified'
      JOIN (
        SELECT bin_id, MAX(r1.created_at) as max_created
        FROM reports r1
        JOIN report_verifications v ON r1.id = v.report_id AND v.status = 'verified'
        GROUP BY bin_id
      ) r2
      ON r1.bin_id = r2.bin_id AND r1.created_at = r2.max_created
    ) r
    ON b.id = r.bin_id
  `;
  db.all(sql, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Get single bin
app.get('/api/bins/:id', (req, res) => {
  const id = req.params.id;
  db.get('SELECT * FROM bins WHERE id = ?', [id], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Bin not found' });
    res.json(row);
  });
});

// Create report (citizen post) - requires authentication, only citizens can report
app.post('/api/reports', authenticate, requireRole('citizen'), async (req, res) => {
  const { bin_id, status, photo_url, notes, latitude, longitude } = req.body;
  if (!bin_id || !status) {
    return res.status(400).json({ error: 'bin_id and status are required' });
  }
  if (!['clean', 'partially_full', 'overflowing', 'damaged'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status. Must be: clean, partially_full, overflowing, or damaged' });
  }
  
  // Get ML prediction if photo is provided
  let mlPrediction = null;
  if (photo_url) {
    // Extract file path from photo_url (remove leading /uploads/)
    const photoPath = photo_url.startsWith('/uploads/') 
      ? photo_url.substring(1) // Remove leading /
      : photo_url;
    const fullPhotoPath = path.join(__dirname, photoPath);
    
    mlPrediction = await predictBinStatus(fullPhotoPath);
    if (mlPrediction) {
      console.log(`ML Prediction: ${mlPrediction.predicted_status} (confidence: ${mlPrediction.confidence.toFixed(2)})`);
    }
  }
  
  const stmt = `
    INSERT INTO reports (bin_id, status, photo_url, notes, user_id, latitude, longitude, ml_predicted_status, ml_confidence)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  db.run(stmt, [
    bin_id, 
    status, 
    photo_url || null, 
    notes || null, 
    req.user.id, 
    latitude || null, 
    longitude || null,
    mlPrediction?.predicted_status || null,
    mlPrediction?.confidence || null
  ], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    
    // Get bin details for notification
    db.get('SELECT location_name, ward FROM bins WHERE id = ?', [bin_id], (err, bin) => {
      if (!err && bin) {
        // Notify volunteers and supervisors about urgent reports (overflowing/damaged)
        if (status === 'overflowing' || status === 'damaged') {
          const priority = status === 'overflowing' ? 'high' : 'high';
          const title = status === 'overflowing' 
            ? '🚨 Urgent: Bin Overflowing Reported'
            : '⚠️ Urgent: Bin Damaged Reported';
          const message = `A ${status.replace('_', ' ')} bin has been reported at ${bin.location_name} (${bin.ward}). Please verify immediately.`;
          
          // Notify all volunteers and supervisors
          db.all('SELECT id FROM users WHERE role IN (?, ?)', ['volunteer', 'supervisor'], (err, users) => {
            if (!err && users) {
              users.forEach((user) => {
                createNotification(
                  user.id,
                  status === 'overflowing' ? 'priority_alert' : 'bin_reported',
                  title,
                  message,
                  priority,
                  { bin_id, report_id: this.lastID }
                );
              });
            }
          });
        } else if (status === 'partially_full') {
          // Notify volunteers about partially full bins (medium priority)
          db.all('SELECT id FROM users WHERE role = ?', ['volunteer'], (err, volunteers) => {
            if (!err && volunteers) {
              volunteers.forEach((volunteer) => {
                createNotification(
                  volunteer.id,
                  'bin_reported',
                  '📦 Bin Partially Full Reported',
                  `A partially full bin has been reported at ${bin.location_name} (${bin.ward}). Please verify.`,
                  'medium',
                  { bin_id, report_id: this.lastID }
                );
              });
            }
          });
        }
      }
    });
    
    const response = {
      id: this.lastID, 
      message: 'Report submitted. Awaiting volunteer verification.'
    };
    
    // Include ML prediction in response if available
    if (mlPrediction) {
      response.ml_prediction = {
        predicted_status: mlPrediction.predicted_status,
        confidence: mlPrediction.confidence
      };
    }
    
    res.status(201).json(response);
  });
});

// Get citizen's own reports
app.get('/api/reports/my-reports', authenticate, requireRole('citizen'), (req, res) => {
  const sql = `
    SELECT 
      r.*,
      b.location_name,
      b.ward,
      v.status as verification_status,
      v.notes as verification_notes,
      v.verified_at,
      r.ml_predicted_status,
      r.ml_confidence,
      CASE 
        WHEN t.id IS NOT NULL AND t.status = 'completed' THEN 'resolved'
        WHEN v.status = 'verified' THEN 'verified'
        WHEN v.status = 'rejected' THEN 'rejected'
        ELSE 'pending'
      END as report_status
    FROM reports r
    JOIN bins b ON r.bin_id = b.id
    LEFT JOIN report_verifications v ON r.id = v.report_id
    LEFT JOIN cleaning_tasks t ON r.id = t.report_id
    WHERE r.user_id = ?
    ORDER BY r.created_at DESC
  `;
  db.all(sql, [req.user.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Get all reports (for volunteers, supervisors, admins)
app.get('/api/reports', authenticate, requireRole('volunteer', 'supervisor', 'admin'), (req, res) => {
  const sql = `
    SELECT 
      r.*,
      b.location_name,
      b.ward,
      u.name as reporter_name,
      u.email as reporter_email,
      r.ml_predicted_status,
      r.ml_confidence
    FROM reports r
    JOIN bins b ON r.bin_id = b.id
    LEFT JOIN users u ON r.user_id = u.id
    ORDER BY r.created_at DESC
  `;
  db.all(sql, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Verify report (volunteer)
app.post('/api/reports/:id/verify', authenticate, requireRole('volunteer', 'admin'), (req, res) => {
  const { status, notes } = req.body;
  if (!status || !['verified', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Valid status (verified/rejected) is required' });
  }
  const stmt = `
    INSERT INTO report_verifications (report_id, verified_by, status, notes)
    VALUES (?, ?, ?, ?)
  `;
  db.run(stmt, [req.params.id, req.user.id, status, notes || null], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(201).json({ id: this.lastID });
  });
});

// Get pending reports for verification
app.get('/api/reports/pending', authenticate, requireRole('volunteer', 'admin'), (req, res) => {
  const sql = `
    SELECT 
      r.*,
      b.location_name,
      b.ward,
      u.name as reporter_name,
      r.ml_predicted_status,
      r.ml_confidence
    FROM reports r
    JOIN bins b ON r.bin_id = b.id
    LEFT JOIN users u ON r.user_id = u.id
    LEFT JOIN report_verifications v ON r.id = v.report_id
    WHERE v.id IS NULL
    ORDER BY r.created_at DESC
  `;
  db.all(sql, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Create cleaning task (supervisor) - only from verified reports
app.post('/api/tasks', authenticate, requireRole('supervisor', 'admin'), (req, res) => {
  const { bin_id, report_id, assigned_to, priority, notes } = req.body;
  if (!bin_id || !assigned_to) {
    return res.status(400).json({ error: 'bin_id and assigned_to are required' });
  }
  if (report_id) {
    // Verify that the report is verified
    db.get('SELECT * FROM report_verifications WHERE report_id = ? AND status = ?', [report_id, 'verified'], (err, verification) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!verification) {
        return res.status(400).json({ error: 'Can only create tasks from verified reports' });
      }
      createTask();
    });
  } else {
    createTask();
  }
  
  function createTask() {
    const taskPriority = priority || 'medium';
    if (!['high', 'medium', 'low'].includes(taskPriority)) {
      return res.status(400).json({ error: 'Priority must be: high, medium, or low' });
    }
    const stmt = `
      INSERT INTO cleaning_tasks (bin_id, report_id, assigned_to, assigned_by, status, priority, notes, sla_hours)
      VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)
    `;
    // Set SLA based on priority: high=12h, medium=24h, low=48h
    const slaHours = taskPriority === 'high' ? 12 : taskPriority === 'medium' ? 24 : 48;
    db.run(stmt, [bin_id, report_id || null, assigned_to, req.user.id, taskPriority, notes || null, slaHours], function (err) {
      if (err) return res.status(500).json({ error: err.message });
      
      // Get bin and worker details for notification
      db.get('SELECT location_name, ward FROM bins WHERE id = ?', [bin_id], (err, bin) => {
        if (!err && bin) {
          // Notify assigned worker
          createNotification(
            assigned_to,
            'task_assigned',
            '📋 New Task Assigned',
            `You have been assigned a ${taskPriority} priority task at ${bin.location_name} (${bin.ward}). SLA: ${slaHours} hours.`,
            taskPriority,
            { bin_id, task_id: this.lastID }
          );
        }
      });
      
      res.status(201).json({ id: this.lastID });
    });
  }
});

// Get tasks (worker, supervisor, admin)
app.get('/api/tasks', authenticate, requireRole('worker', 'supervisor', 'admin'), (req, res) => {
  let sql = `
    SELECT 
      t.*,
      b.location_name,
      b.ward,
      u1.name as assigned_to_name,
      u2.name as assigned_by_name
    FROM cleaning_tasks t
    JOIN bins b ON t.bin_id = b.id
    LEFT JOIN users u1 ON t.assigned_to = u1.id
    LEFT JOIN users u2 ON t.assigned_by = u2.id
  `;
  const params = [];
  
  // Workers only see their own tasks
  if (req.user.role === 'worker') {
    sql += ' WHERE t.assigned_to = ?';
    params.push(req.user.id);
  }
  
  sql += ' ORDER BY t.assigned_at DESC';
  
  db.all(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Update task status (worker)
app.patch('/api/tasks/:id', authenticate, requireRole('worker', 'supervisor', 'admin'), (req, res) => {
  const { status, notes, after_photo_url } = req.body;
  if (!status || !['pending', 'in_progress', 'completed'].includes(status)) {
    return res.status(400).json({ error: 'Valid status is required' });
  }
  
  // First, get the task details to know which bin it's for
  db.get('SELECT * FROM cleaning_tasks WHERE id = ?', [req.params.id], (err, task) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!task) return res.status(404).json({ error: 'Task not found' });
    
    // Workers can only update their own tasks
    if (req.user.role === 'worker' && task.assigned_to !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    
    let sql = 'UPDATE cleaning_tasks SET status = ?, notes = ?';
    const params = [status, notes || null];
    
    if (status === 'in_progress') {
      sql += ', started_at = COALESCE(started_at, CURRENT_TIMESTAMP)';
    }
    
    if (status === 'completed') {
      sql += ', completed_at = CURRENT_TIMESTAMP';
    }
    
    if (after_photo_url) {
      sql += ', after_photo_url = ?';
      params.push(after_photo_url);
    }
    
    sql += ' WHERE id = ?';
    params.push(req.params.id);
    
    db.run(sql, params, function (err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Task not found or unauthorized' });
      }
      
      // When task is completed, create a "clean" report and auto-verify it
      if (status === 'completed') {
        // Get bin location for the report
        db.get('SELECT latitude, longitude FROM bins WHERE id = ?', [task.bin_id], (err, bin) => {
          if (err) {
            console.error('Error getting bin location:', err);
            return res.json({ success: true, message: 'Task completed, but failed to update bin status' });
          }
          
          // Create a "clean" report for this bin (system-generated, no user_id)
          const reportNotes = `Bin cleaned/replaced by worker. ${notes || ''}`.trim();
          db.run(
            `INSERT INTO reports (bin_id, status, photo_url, notes, latitude, longitude, user_id)
             VALUES (?, 'clean', ?, ?, ?, ?, NULL)`,
            [task.bin_id, after_photo_url || null, reportNotes, bin?.latitude || null, bin?.longitude || null],
            function (reportErr) {
              if (reportErr) {
                console.error('Error creating clean report:', reportErr);
                return res.json({ success: true, message: 'Task completed, but failed to create clean report' });
              }
              
              // Auto-verify this clean report (since it's from a worker completing their task)
              // Use the worker's ID as the verifier, or system (admin) if worker doesn't have verify permission
              const verifierId = req.user.role === 'admin' ? req.user.id : req.user.id;
              
              db.run(
                `INSERT INTO report_verifications (report_id, verified_by, status, notes)
                 VALUES (?, ?, 'verified', 'Auto-verified: Task completed by worker')`,
                [this.lastID, verifierId],
                (verifyErr) => {
                  if (verifyErr) {
                    console.error('Error auto-verifying clean report:', verifyErr);
                  }
                  // Notify supervisor that task is completed
                  if (task.assigned_by) {
                    db.get('SELECT location_name, ward FROM bins WHERE id = ?', [task.bin_id], (err, bin) => {
                      if (!err && bin) {
                        createNotification(
                          task.assigned_by,
                          'task_completed',
                          '✅ Task Completed',
                          `Task at ${bin.location_name} (${bin.ward}) has been completed by worker.`,
                          'medium',
                          { task_id: task.id, bin_id: task.bin_id }
                        );
                      }
                    });
                  }
                  
                  res.json({ 
                    success: true, 
                    message: 'Task completed. Bin status updated to clean on map.' 
                  });
                }
              );
            }
          );
        });
      } else {
        res.json({ success: true });
      }
    });
  });
});

// Reassign task (supervisor/admin)
app.patch('/api/tasks/:id/reassign', authenticate, requireRole('supervisor', 'admin'), (req, res) => {
  const { assigned_to, priority } = req.body;
  if (!assigned_to) {
    return res.status(400).json({ error: 'assigned_to is required' });
  }
  
  let sql = 'UPDATE cleaning_tasks SET assigned_to = ?';
  const params = [assigned_to];
  
  if (priority && ['high', 'medium', 'low'].includes(priority)) {
    sql += ', priority = ?';
    params.push(priority);
  }
  
  sql += ' WHERE id = ?';
  params.push(req.params.id);
  
  db.run(sql, params, function (err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }
    res.json({ success: true });
  });
});

// Get all workers (for supervisor to assign tasks)
app.get('/api/users/workers', authenticate, requireRole('supervisor', 'admin'), (req, res) => {
  db.all('SELECT id, name, email FROM users WHERE role = ?', ['worker'], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Comprehensive analytics: ward-wise counts by status (admin, supervisor)
app.get('/api/analytics/wards', authenticate, requireRole('admin', 'supervisor'), (req, res) => {
  const sql = `
    SELECT 
      b.ward,
      SUM(CASE WHEN r.status = 'partially_full' THEN 1 ELSE 0 END) as partially_full_count,
      SUM(CASE WHEN r.status = 'overflowing' THEN 1 ELSE 0 END) as overflowing_count,
      SUM(CASE WHEN r.status = 'damaged' THEN 1 ELSE 0 END) as damaged_count,
      SUM(CASE WHEN r.status = 'clean' THEN 1 ELSE 0 END) as clean_count,
      COUNT(DISTINCT b.id) as total_bins
    FROM bins b
    LEFT JOIN (
      SELECT r1.*
      FROM reports r1
      JOIN report_verifications v ON r1.id = v.report_id AND v.status = 'verified'
      JOIN (
        SELECT bin_id, MAX(r1.created_at) as max_created
        FROM reports r1
        JOIN report_verifications v ON r1.id = v.report_id AND v.status = 'verified'
        GROUP BY bin_id
      ) r2
      ON r1.bin_id = r2.bin_id AND r1.created_at = r2.max_created
    ) r
    ON b.id = r.bin_id
    GROUP BY b.ward
  `;
  db.all(sql, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Comprehensive analytics dashboard (admin only)
app.get('/api/analytics/dashboard', authenticate, requireRole('admin'), (req, res) => {
  const analytics = {};
  
  // Total reports by status
  db.get(`
    SELECT 
      COUNT(*) as total,
      SUM(CASE WHEN v.id IS NULL THEN 1 ELSE 0 END) as pending,
      SUM(CASE WHEN v.status = 'verified' THEN 1 ELSE 0 END) as verified,
      SUM(CASE WHEN v.status = 'rejected' THEN 1 ELSE 0 END) as rejected
    FROM reports r
    LEFT JOIN report_verifications v ON r.id = v.report_id
  `, [], (err, reportStats) => {
    if (err) return res.status(500).json({ error: err.message });
    analytics.reports = reportStats;
    
    // Task statistics with avg cleaning time
    db.get(`
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
        SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) as in_progress,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
        AVG(CASE WHEN completed_at IS NOT NULL AND assigned_at IS NOT NULL 
          THEN (julianday(completed_at) - julianday(assigned_at)) * 24 ELSE NULL END) as avg_hours_to_complete,
        AVG(CASE WHEN completed_at IS NOT NULL AND started_at IS NOT NULL 
          THEN (julianday(completed_at) - julianday(started_at)) * 24 ELSE NULL END) as avg_cleaning_time_hours
      FROM cleaning_tasks
    `, [], (err, taskStats) => {
      if (err) return res.status(500).json({ error: err.message });
      analytics.tasks = taskStats;
      
      // Delayed zones (wards with tasks exceeding SLA)
      db.all(`
        SELECT 
          b.ward,
          COUNT(t.id) as delayed_tasks,
          AVG((julianday('now') - julianday(t.assigned_at)) * 24) as avg_delay_hours,
          GROUP_CONCAT(DISTINCT b.location_name) as locations
        FROM cleaning_tasks t
        JOIN bins b ON t.bin_id = b.id
        WHERE t.status IN ('pending', 'in_progress')
        AND t.assigned_at IS NOT NULL
        AND (julianday('now') - julianday(t.assigned_at)) * 24 > COALESCE(t.sla_hours, 24)
        GROUP BY b.ward
        ORDER BY delayed_tasks DESC
      `, [], (err, delayedZones) => {
        if (err) return res.status(500).json({ error: err.message });
        analytics.delayed_zones = delayedZones;
        
        // Worker performance
        db.all(`
          SELECT 
            u.id,
            u.name,
            u.email,
            COUNT(t.id) as total_tasks,
            SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END) as completed_tasks,
            AVG(CASE WHEN t.completed_at IS NOT NULL AND t.assigned_at IS NOT NULL 
              THEN (julianday(t.completed_at) - julianday(t.assigned_at)) * 24 ELSE NULL END) as avg_hours,
            AVG(CASE WHEN t.completed_at IS NOT NULL AND t.started_at IS NOT NULL 
              THEN (julianday(t.completed_at) - julianday(t.started_at)) * 24 ELSE NULL END) as avg_cleaning_time
          FROM users u
          LEFT JOIN cleaning_tasks t ON u.id = t.assigned_to
          WHERE u.role = 'worker'
          GROUP BY u.id, u.name, u.email
        `, [], (err, workerStats) => {
          if (err) return res.status(500).json({ error: err.message });
          analytics.workers = workerStats;
          
          // Resolved vs pending complaints
          db.get(`
            SELECT 
              COUNT(DISTINCT r.id) as total_complaints,
              SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END) as resolved,
              SUM(CASE WHEN t.status IN ('pending', 'in_progress') THEN 1 ELSE 0 END) as pending_resolution
            FROM reports r
            JOIN report_verifications v ON r.id = v.report_id AND v.status = 'verified'
            LEFT JOIN cleaning_tasks t ON r.id = t.report_id
            WHERE r.status != 'clean'
          `, [], (err, complaintStats) => {
            if (err) return res.status(500).json({ error: err.message });
            analytics.complaints = complaintStats;
            
            res.json(analytics);
          });
        });
      });
    });
  });
});

// Lookup by QR code (optional)
app.get('/api/qr/:code', (req, res) => {
  const code = req.params.code;
  db.get('SELECT * FROM bins WHERE qr_code = ?', [code], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'QR not linked to any bin' });
    res.json(row);
  });
});

// Admin management endpoints
app.get('/api/admin/users', authenticate, requireRole('admin'), (req, res) => {
  db.all('SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.patch('/api/admin/users/:id/role', authenticate, requireRole('admin'), (req, res) => {
  const { role } = req.body;
  if (!['citizen', 'volunteer', 'worker', 'supervisor', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }
  db.run('UPDATE users SET role = ? WHERE id = ?', [role, req.params.id], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'User not found' });
    res.json({ success: true });
  });
});

app.post('/api/admin/bins', authenticate, requireRole('admin'), (req, res) => {
  const { ward, location_name, latitude, longitude, qr_code } = req.body;
  if (!ward || !location_name || !latitude || !longitude) {
    return res.status(400).json({ error: 'ward, location_name, latitude, and longitude are required' });
  }
  db.run(
    'INSERT INTO bins (ward, location_name, latitude, longitude, qr_code) VALUES (?, ?, ?, ?, ?)',
    [ward, location_name, latitude, longitude, qr_code || null],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID });
    }
  );
});

app.get('/api/admin/wards', authenticate, requireRole('admin'), (req, res) => {
  db.all('SELECT DISTINCT ward FROM bins ORDER BY ward', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows.map(r => r.ward));
  });
});

// Notification endpoints
app.get('/api/notifications', authenticate, (req, res) => {
  const { unread_only } = req.query;
  let sql = `
    SELECT 
      n.*,
      b.location_name,
      b.ward,
      t.status as task_status
    FROM notifications n
    LEFT JOIN bins b ON n.related_bin_id = b.id
    LEFT JOIN cleaning_tasks t ON n.related_task_id = t.id
    WHERE n.user_id = ?
  `;
  const params = [req.user.id];
  
  if (unread_only === 'true') {
    sql += ' AND n.read = 0';
  }
  
  sql += ' ORDER BY n.created_at DESC LIMIT 50';
  
  db.all(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.get('/api/notifications/unread-count', authenticate, (req, res) => {
  db.get('SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND read = 0', [req.user.id], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ count: row.count });
  });
});

app.patch('/api/notifications/:id/read', authenticate, (req, res) => {
  db.run('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?', [req.params.id, req.user.id], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Notification not found' });
    }
    res.json({ success: true });
  });
});

app.patch('/api/notifications/read-all', authenticate, (req, res) => {
  db.run('UPDATE notifications SET read = 1 WHERE user_id = ? AND read = 0', [req.user.id], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, updated: this.changes });
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});


