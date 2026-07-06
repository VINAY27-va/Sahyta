-- =============================================
-- SAHYTA — Disaster Management Platform
-- Database Schema (Cloudflare D1 / SQLite)
-- =============================================

-- Users table
CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT,
  access_level INTEGER NOT NULL DEFAULT 5 CHECK (access_level BETWEEN 1 AND 5),
  organization_id TEXT,
  is_verified INTEGER DEFAULT 0,
  language TEXT DEFAULT 'hi',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (organization_id) REFERENCES organizations(org_id)
);
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_access_level ON users(access_level);
CREATE INDEX IF NOT EXISTS idx_users_org ON users(organization_id);

-- Organizations table
CREATE TABLE IF NOT EXISTS organizations (
  org_id TEXT PRIMARY KEY,
  org_name TEXT NOT NULL,
  org_type TEXT NOT NULL CHECK (org_type IN ('NDRF','SDRF','ARMY','HOSPITAL','NGO','GOVT')),
  jurisdiction_area TEXT, -- JSON polygon
  contact_phone TEXT,
  contact_email TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_orgs_type ON organizations(org_type);

-- Disasters table
CREATE TABLE IF NOT EXISTS disasters (
  disaster_id TEXT PRIMARY KEY,
  disaster_type TEXT NOT NULL CHECK (disaster_type IN ('FLOOD','EARTHQUAKE','CYCLONE','LANDSLIDE','TSUNAMI','FIRE','DROUGHT','OTHER')),
  location_name TEXT,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  severity INTEGER NOT NULL CHECK (severity BETWEEN 1 AND 5),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','RESOLVED')),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_disasters_status ON disasters(status);
CREATE INDEX IF NOT EXISTS idx_disasters_geo ON disasters(lat, lng);
CREATE INDEX IF NOT EXISTS idx_disasters_type ON disasters(disaster_type);

-- SOS Alerts table
CREATE TABLE IF NOT EXISTS sos_alerts (
  sos_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  message TEXT,
  type TEXT NOT NULL CHECK (type IN ('MEDICAL','RESCUE','FIRE','OTHER')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLAIMED','RESOLVED')),
  claimed_by TEXT,
  client_request_id TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(user_id),
  FOREIGN KEY (claimed_by) REFERENCES users(user_id)
);
CREATE INDEX IF NOT EXISTS idx_sos_status ON sos_alerts(status);
CREATE INDEX IF NOT EXISTS idx_sos_geo ON sos_alerts(lat, lng);
CREATE INDEX IF NOT EXISTS idx_sos_user ON sos_alerts(user_id);
CREATE INDEX IF NOT EXISTS idx_sos_client_req ON sos_alerts(client_request_id);
CREATE INDEX IF NOT EXISTS idx_sos_created ON sos_alerts(created_at);

-- Live Locations table
CREATE TABLE IF NOT EXISTS live_locations (
  location_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  battery_level INTEGER,
  is_sos_active INTEGER DEFAULT 0,
  expires_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(user_id)
);
CREATE INDEX IF NOT EXISTS idx_locations_geo ON live_locations(lat, lng);
CREATE INDEX IF NOT EXISTS idx_locations_user ON live_locations(user_id);
CREATE INDEX IF NOT EXISTS idx_locations_expires ON live_locations(expires_at);

-- Relief Camps table
CREATE TABLE IF NOT EXISTS relief_camps (
  camp_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  capacity INTEGER NOT NULL,
  current_occupancy INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','FULL','CLOSED')),
  contact_phone TEXT,
  has_medical INTEGER DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (created_by) REFERENCES users(user_id)
);
CREATE INDEX IF NOT EXISTS idx_camps_status ON relief_camps(status);
CREATE INDEX IF NOT EXISTS idx_camps_geo ON relief_camps(lat, lng);

-- Route Reports table
CREATE TABLE IF NOT EXISTS route_reports (
  report_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('SAFE','BLOCKED','FLOODED','DAMAGED')),
  description TEXT,
  photo_url TEXT,
  photo_thumb_url TEXT,
  verified INTEGER DEFAULT 0,
  client_request_id TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(user_id)
);
CREATE INDEX IF NOT EXISTS idx_routes_geo ON route_reports(lat, lng);
CREATE INDEX IF NOT EXISTS idx_routes_status ON route_reports(status);
CREATE INDEX IF NOT EXISTS idx_routes_client_req ON route_reports(client_request_id);

-- Resources table
CREATE TABLE IF NOT EXISTS resources (
  resource_id TEXT PRIMARY KEY,
  location_name TEXT,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  resource_type TEXT NOT NULL,
  quantity_available INTEGER DEFAULT 0,
  quantity_needed INTEGER DEFAULT 0,
  urgency INTEGER NOT NULL DEFAULT 1 CHECK (urgency BETWEEN 1 AND 3),
  reported_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (reported_by) REFERENCES users(user_id)
);
CREATE INDEX IF NOT EXISTS idx_resources_geo ON resources(lat, lng);
CREATE INDEX IF NOT EXISTS idx_resources_type ON resources(resource_type);
CREATE INDEX IF NOT EXISTS idx_resources_urgency ON resources(urgency);

-- Assistance Requests table
CREATE TABLE IF NOT EXISTS assistance_requests (
  request_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('MEDICAL','LOGISTICAL')),
  description TEXT,
  severity INTEGER NOT NULL CHECK (severity BETWEEN 1 AND 5),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ASSIGNED','RESOLVED')),
  assigned_to TEXT,
  client_request_id TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(user_id),
  FOREIGN KEY (assigned_to) REFERENCES users(user_id)
);
CREATE INDEX IF NOT EXISTS idx_assist_status ON assistance_requests(status);
CREATE INDEX IF NOT EXISTS idx_assist_geo ON assistance_requests(lat, lng);
CREATE INDEX IF NOT EXISTS idx_assist_client_req ON assistance_requests(client_request_id);

-- Alerts table
CREATE TABLE IF NOT EXISTS alerts (
  alert_id TEXT PRIMARY KEY,
  sent_by TEXT NOT NULL,
  message TEXT NOT NULL,
  target_lat REAL,
  target_lng REAL,
  radius_km REAL,
  target_level INTEGER,
  disaster_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (sent_by) REFERENCES users(user_id),
  FOREIGN KEY (disaster_id) REFERENCES disasters(disaster_id)
);
CREATE INDEX IF NOT EXISTS idx_alerts_geo ON alerts(target_lat, target_lng);
CREATE INDEX IF NOT EXISTS idx_alerts_disaster ON alerts(disaster_id);
CREATE INDEX IF NOT EXISTS idx_alerts_created ON alerts(created_at);

-- Alert Reads table
CREATE TABLE IF NOT EXISTS alert_reads (
  id TEXT PRIMARY KEY,
  alert_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  read_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (alert_id) REFERENCES alerts(alert_id),
  FOREIGN KEY (user_id) REFERENCES users(user_id),
  UNIQUE(alert_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_alert_reads_alert ON alert_reads(alert_id);
CREATE INDEX IF NOT EXISTS idx_alert_reads_user ON alert_reads(user_id);

-- Audit Logs table
CREATE TABLE IF NOT EXISTS audit_logs (
  log_id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  details TEXT, -- JSON
  ip_address TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

-- Sync Queue table
CREATE TABLE IF NOT EXISTS sync_queue (
  queue_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  payload TEXT NOT NULL, -- JSON
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SYNCED','FAILED')),
  client_request_id TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  synced_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(user_id)
);
CREATE INDEX IF NOT EXISTS idx_sync_user ON sync_queue(user_id);
CREATE INDEX IF NOT EXISTS idx_sync_status ON sync_queue(status);
CREATE INDEX IF NOT EXISTS idx_sync_client_req ON sync_queue(client_request_id);

-- =============================================
-- PHASE 2 TABLES
-- =============================================

-- SMS Log table (inbound + outbound)
CREATE TABLE IF NOT EXISTS sms_log (
  sms_id TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('IN','OUT')),
  message TEXT NOT NULL,
  parsed_action TEXT,          -- e.g. CREATE_SOS, FIND_CAMP, MARK_SAFE
  related_entity_id TEXT,      -- ID of entity created/found
  status TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED','PROCESSED','FAILED','SENT')),
  gateway_message_id TEXT,     -- External gateway reference
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sms_phone ON sms_log(phone);
CREATE INDEX IF NOT EXISTS idx_sms_direction ON sms_log(direction);
CREATE INDEX IF NOT EXISTS idx_sms_created ON sms_log(created_at);

-- USSD Sessions table (stateless per request, state in DB)
CREATE TABLE IF NOT EXISTS ussd_sessions (
  session_id TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  session_data TEXT NOT NULL DEFAULT '{}',  -- JSON state
  current_menu TEXT NOT NULL DEFAULT 'main',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ussd_phone ON ussd_sessions(phone);
CREATE INDEX IF NOT EXISTS idx_ussd_updated ON ussd_sessions(updated_at);

-- Personnel table
CREATE TABLE IF NOT EXISTS personnel (
  person_id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(user_id),
  full_name TEXT NOT NULL,
  photo_url TEXT,
  photo_thumb_url TEXT,
  role TEXT NOT NULL CHECK (role IN ('RESCUER','MEDIC','LOGISTICS','VOLUNTEER','COMMS')),
  designation TEXT,                -- e.g. "Team Leader", "Field Medic"
  organization_id TEXT REFERENCES organizations(org_id),
  site_assignment TEXT,            -- Current operational zone/site
  skills TEXT NOT NULL DEFAULT '[]',          -- JSON array of skill strings
  certifications TEXT NOT NULL DEFAULT '[]',  -- JSON array of cert strings
  id_proof_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (verification_status IN ('PENDING','VERIFIED','REJECTED')),
  verified_by TEXT REFERENCES users(user_id),
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_personnel_org ON personnel(organization_id);
CREATE INDEX IF NOT EXISTS idx_personnel_role ON personnel(role);
CREATE INDEX IF NOT EXISTS idx_personnel_site ON personnel(site_assignment);
CREATE INDEX IF NOT EXISTS idx_personnel_status ON personnel(verification_status);
CREATE INDEX IF NOT EXISTS idx_personnel_user ON personnel(user_id);

-- Site Check-ins table
CREATE TABLE IF NOT EXISTS site_checkins (
  checkin_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES personnel(person_id),
  site_name TEXT NOT NULL,
  lat REAL,
  lng REAL,
  checked_in_at TEXT NOT NULL DEFAULT (datetime('now')),
  checked_out_at TEXT,
  auto_checkout INTEGER DEFAULT 0,    -- 1 if system auto-checked-out
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_checkins_person ON site_checkins(person_id);
CREATE INDEX IF NOT EXISTS idx_checkins_site ON site_checkins(site_name);
CREATE INDEX IF NOT EXISTS idx_checkins_open ON site_checkins(checked_out_at);

-- Duty Roster table
CREATE TABLE IF NOT EXISTS duty_roster (
  roster_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES personnel(person_id),
  shift_start TEXT NOT NULL,
  shift_end TEXT NOT NULL,
  site TEXT NOT NULL,
  role_for_shift TEXT,
  created_by TEXT REFERENCES users(user_id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_roster_person ON duty_roster(person_id);
CREATE INDEX IF NOT EXISTS idx_roster_site ON duty_roster(site);
CREATE INDEX IF NOT EXISTS idx_roster_shift ON duty_roster(shift_start, shift_end);
CREATE INDEX IF NOT EXISTS idx_roster_created_by ON duty_roster(created_by);

-- =============================================
-- PHASE 3 TABLES
-- =============================================

-- Route Photos table
CREATE TABLE IF NOT EXISTS route_photos (
  photo_id TEXT PRIMARY KEY,
  route_report_id TEXT REFERENCES route_reports(report_id),
  user_id TEXT REFERENCES users(user_id),
  photo_url TEXT NOT NULL,
  thumb_url TEXT,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  caption TEXT,
  route_status TEXT CHECK (route_status IN ('SAFE','BLOCKED','FLOODED','DAMAGED')),
  verified INTEGER DEFAULT 0,
  verified_by TEXT REFERENCES users(user_id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_route_photos_report ON route_photos(route_report_id);
CREATE INDEX IF NOT EXISTS idx_route_photos_geo ON route_photos(lat, lng);
CREATE INDEX IF NOT EXISTS idx_route_photos_created ON route_photos(created_at);

-- Route Tracks (Worker GPS Journeys) table
CREATE TABLE IF NOT EXISTS route_tracks (
  track_id TEXT PRIMARY KEY,
  worker_id TEXT REFERENCES users(user_id),
  session_id TEXT NOT NULL,
  points TEXT NOT NULL,               -- JSON array of {lat, lng, timestamp}
  start_time TEXT NOT NULL,
  end_time TEXT,
  total_distance_km REAL DEFAULT 0.0,
  route_status_summary TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tracks_worker ON route_tracks(worker_id);
CREATE INDEX IF NOT EXISTS idx_tracks_session ON route_tracks(session_id);
CREATE INDEX IF NOT EXISTS idx_tracks_created ON route_tracks(created_at);

-- Photo Requests table
CREATE TABLE IF NOT EXISTS photo_requests (
  request_id TEXT PRIMARY KEY,
  requested_by TEXT REFERENCES users(user_id),
  org_id TEXT REFERENCES organizations(org_id),
  area_polygon TEXT,                  -- GeoJSON string
  center_lat REAL NOT NULL,
  center_lng REAL NOT NULL,
  radius_km REAL NOT NULL,
  description TEXT NOT NULL,
  priority INTEGER CHECK (priority BETWEEN 1 AND 3),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','FULFILLED','CLOSED')),
  photos_received INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_photo_req_status ON photo_requests(status);
CREATE INDEX IF NOT EXISTS idx_photo_req_geo ON photo_requests(center_lat, center_lng);
CREATE INDEX IF NOT EXISTS idx_photo_req_expires ON photo_requests(expires_at);

-- Photo Request Responses table
CREATE TABLE IF NOT EXISTS photo_request_responses (
  response_id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES photo_requests(request_id),
  user_id TEXT REFERENCES users(user_id),
  photo_url TEXT NOT NULL,
  thumb_url TEXT,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  caption TEXT,
  verified INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_photo_res_req ON photo_request_responses(request_id);
CREATE INDEX IF NOT EXISTS idx_photo_res_user ON photo_request_responses(user_id);

-- Terrain Cache table
CREATE TABLE IF NOT EXISTS terrain_cache (
  cache_id TEXT PRIMARY KEY,
  tile_x INTEGER,
  tile_y INTEGER,
  zoom INTEGER,
  tile_type TEXT CHECK (tile_type IN ('ELEVATION','LANDCOVER','WATER')),
  data BLOB,
  cached_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_terrain_tile ON terrain_cache(tile_x, tile_y, zoom, tile_type);

-- Terrain Analysis table
CREATE TABLE IF NOT EXISTS terrain_analysis (
  analysis_id TEXT PRIMARY KEY,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  radius_km REAL NOT NULL,
  elevation_min REAL,
  elevation_max REAL,
  elevation_avg REAL,
  slope_max REAL,
  water_bodies TEXT,                  -- JSON string
  land_cover TEXT,                    -- JSON string
  flood_risk TEXT CHECK (flood_risk IN ('LOW','MEDIUM','HIGH')),
  analyzed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_terrain_analysis_geo ON terrain_analysis(lat, lng);

-- Structures table (osm + manual discover candidates)
CREATE TABLE IF NOT EXISTS structures (
  structure_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  structure_type TEXT CHECK (structure_type IN ('SCHOOL','COLLEGE','HALL','GOVT','RELIGIOUS','SPORTS','OPEN_GROUND','OTHER')),
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  address TEXT,
  area_sqm REAL,
  floor_count INTEGER,
  source TEXT CHECK (source IN ('OSM','GOVT','MANUAL')),
  osm_id TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'CANDIDATE' CHECK (status IN ('CANDIDATE','SURVEYED','APPROVED','CONVERTED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_structures_geo ON structures(lat, lng);
CREATE INDEX IF NOT EXISTS idx_structures_status ON structures(status);
CREATE INDEX IF NOT EXISTS idx_structures_type ON structures(structure_type);
CREATE INDEX IF NOT EXISTS idx_structures_osm ON structures(osm_id);

-- Structure Surveys table
CREATE TABLE IF NOT EXISTS structure_surveys (
  survey_id TEXT PRIMARY KEY,
  structure_id TEXT NOT NULL REFERENCES structures(structure_id),
  surveyed_by TEXT NOT NULL REFERENCES users(user_id),
  structural_integrity INTEGER CHECK (structural_integrity BETWEEN 1 AND 10),
  has_toilets INTEGER CHECK (has_toilets BETWEEN 0 AND 1),
  has_water INTEGER CHECK (has_water BETWEEN 0 AND 1),
  has_power INTEGER CHECK (has_power BETWEEN 0 AND 1),
  road_access_quality TEXT CHECK (road_access_quality IN ('GOOD','MODERATE','POOR')),
  elevation_safe INTEGER CHECK (elevation_safe BETWEEN 0 AND 1),
  distance_from_hazard_km REAL,
  estimated_capacity INTEGER,
  notes TEXT,
  photos TEXT,                        -- JSON array of photo URLs
  suitability_score REAL,
  surveyed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_surveys_structure ON structure_surveys(structure_id);
CREATE INDEX IF NOT EXISTS idx_surveys_score ON structure_surveys(suitability_score);

-- =============================================
-- PHASE 4 — Hospital, Family Reconnect, Volunteers
-- =============================================

-- Hospitals
CREATE TABLE IF NOT EXISTS hospitals (
  hospital_id       TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  lat               REAL NOT NULL,
  lng               REAL NOT NULL,
  address           TEXT,
  contact_phone     TEXT,
  emergency_phone   TEXT,
  organization_id   TEXT REFERENCES organizations(org_id),
  type              TEXT NOT NULL DEFAULT 'GOVT' CHECK (type IN ('GOVT','PRIVATE','MILITARY','FIELD')),
  status            TEXT NOT NULL DEFAULT 'OPERATIONAL' CHECK (status IN ('OPERATIONAL','OVERWHELMED','CLOSED')),
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hospitals_geo    ON hospitals(lat, lng);
CREATE INDEX IF NOT EXISTS idx_hospitals_status ON hospitals(status);
CREATE INDEX IF NOT EXISTS idx_hospitals_org    ON hospitals(organization_id);

-- Hospital Beds
CREATE TABLE IF NOT EXISTS hospital_beds (
  bed_record_id TEXT PRIMARY KEY,
  hospital_id   TEXT NOT NULL REFERENCES hospitals(hospital_id),
  bed_type      TEXT NOT NULL CHECK (bed_type IN ('GENERAL','ICU','VENTILATOR','OXYGEN')),
  total         INTEGER NOT NULL DEFAULT 0,
  available     INTEGER NOT NULL DEFAULT 0,
  updated_by    TEXT REFERENCES users(user_id),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_beds_hospital ON hospital_beds(hospital_id);
CREATE INDEX IF NOT EXISTS idx_beds_type     ON hospital_beds(bed_type);

-- Blood Bank
CREATE TABLE IF NOT EXISTS blood_bank (
  blood_id         TEXT PRIMARY KEY,
  hospital_id      TEXT NOT NULL REFERENCES hospitals(hospital_id),
  blood_group      TEXT NOT NULL CHECK (blood_group IN ('A+','A-','B+','B-','O+','O-','AB+','AB-')),
  units_available  INTEGER NOT NULL DEFAULT 0,
  units_needed     INTEGER NOT NULL DEFAULT 0,
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_blood_hospital ON blood_bank(hospital_id);
CREATE INDEX IF NOT EXISTS idx_blood_group    ON blood_bank(blood_group);

-- Ambulances
CREATE TABLE IF NOT EXISTS ambulances (
  ambulance_id   TEXT PRIMARY KEY,
  hospital_id    TEXT NOT NULL REFERENCES hospitals(hospital_id),
  vehicle_number TEXT NOT NULL,
  driver_name    TEXT,
  driver_phone   TEXT,
  status         TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE','EN_ROUTE','BUSY')),
  current_lat    REAL,
  current_lng    REAL,
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ambulances_hospital ON ambulances(hospital_id);
CREATE INDEX IF NOT EXISTS idx_ambulances_status   ON ambulances(status);

-- Doctors
CREATE TABLE IF NOT EXISTS doctors (
  doctor_id              TEXT PRIMARY KEY,
  hospital_id            TEXT NOT NULL REFERENCES hospitals(hospital_id),
  name                   TEXT NOT NULL,
  specialization         TEXT,
  is_on_duty             INTEGER NOT NULL DEFAULT 0,
  teleconsult_available  INTEGER NOT NULL DEFAULT 0,
  phone                  TEXT,
  updated_at             TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_doctors_hospital ON doctors(hospital_id);
CREATE INDEX IF NOT EXISTS idx_doctors_duty     ON doctors(is_on_duty);

-- Medicine Stock
CREATE TABLE IF NOT EXISTS medicine_stock (
  stock_id       TEXT PRIMARY KEY,
  hospital_id    TEXT NOT NULL REFERENCES hospitals(hospital_id),
  medicine_name  TEXT NOT NULL,
  category       TEXT,
  quantity       INTEGER NOT NULL DEFAULT 0,
  unit           TEXT,
  is_critical    INTEGER NOT NULL DEFAULT 0,
  shortage_flag  INTEGER NOT NULL DEFAULT 0,
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_medicine_hospital ON medicine_stock(hospital_id);
CREATE INDEX IF NOT EXISTS idx_medicine_shortage ON medicine_stock(shortage_flag);
CREATE INDEX IF NOT EXISTS idx_medicine_critical ON medicine_stock(is_critical);

-- Patients
-- NOTE: status=DECEASED rows are restricted to Level 1-2 only in all API responses.
CREATE TABLE IF NOT EXISTS patients (
  patient_id             TEXT PRIMARY KEY,
  anonymous_id           TEXT UNIQUE NOT NULL,
  name                   TEXT,
  age_approx             INTEGER,
  gender                 TEXT CHECK (gender IN ('MALE','FEMALE','OTHER','UNKNOWN')),
  photo_url              TEXT,
  current_location_type  TEXT CHECK (current_location_type IN ('SITE','AMBULANCE','HOSPITAL','CAMP','DISCHARGED')),
  current_location_id    TEXT,
  hospital_id            TEXT REFERENCES hospitals(hospital_id),
  status                 TEXT NOT NULL DEFAULT 'STABLE' CHECK (status IN ('STABLE','CRITICAL','DISCHARGED','DECEASED')),
  found_by               TEXT REFERENCES users(user_id),
  found_at_lat           REAL,
  found_at_lng           REAL,
  registered_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at             TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_patients_hospital ON patients(hospital_id);
CREATE INDEX IF NOT EXISTS idx_patients_status   ON patients(status);
CREATE INDEX IF NOT EXISTS idx_patients_anon     ON patients(anonymous_id);
CREATE INDEX IF NOT EXISTS idx_patients_found_by ON patients(found_by);

-- Injury Assessments (human-scored triage)
-- CRITICAL: severity_score is ALWAYS set by a qualified human medical professional.
-- ai_hint is NON-BINDING and must never be used to auto-fill severity_score.
CREATE TABLE IF NOT EXISTS injury_assessments (
  assessment_id       TEXT PRIMARY KEY,
  patient_id          TEXT NOT NULL REFERENCES patients(patient_id),
  worker_id           TEXT NOT NULL REFERENCES users(user_id),
  photo_url           TEXT,
  observations        TEXT,
  ai_hint             TEXT,
  severity_score      INTEGER CHECK (severity_score BETWEEN 1 AND 10),
  scored_by_user_id   TEXT REFERENCES users(user_id),
  scored_by_name      TEXT,
  scored_at           TEXT,
  hospital_alarm_sent INTEGER NOT NULL DEFAULT 0,
  alarm_sent_at       TEXT,
  target_hospital_id  TEXT REFERENCES hospitals(hospital_id),
  eta_minutes         INTEGER,
  bed_confirmed       INTEGER NOT NULL DEFAULT 0,
  created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_assessments_patient  ON injury_assessments(patient_id);
CREATE INDEX IF NOT EXISTS idx_assessments_worker   ON injury_assessments(worker_id);
CREATE INDEX IF NOT EXISTS idx_assessments_pending  ON injury_assessments(severity_score);
CREATE INDEX IF NOT EXISTS idx_assessments_hospital ON injury_assessments(target_hospital_id);

-- Patient Alarms (pre-arrival hospital alerts)
CREATE TABLE IF NOT EXISTS patient_alarms (
  alarm_id         TEXT PRIMARY KEY,
  assessment_id    TEXT NOT NULL REFERENCES injury_assessments(assessment_id),
  hospital_id      TEXT NOT NULL REFERENCES hospitals(hospital_id),
  patient_count    INTEGER NOT NULL DEFAULT 1,
  severity_score   INTEGER NOT NULL,
  eta_minutes      INTEGER,
  bed_type_needed  TEXT,
  acknowledged     INTEGER NOT NULL DEFAULT 0,
  acknowledged_by  TEXT REFERENCES users(user_id),
  acknowledged_at  TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_alarms_hospital     ON patient_alarms(hospital_id);
CREATE INDEX IF NOT EXISTS idx_alarms_acknowledged ON patient_alarms(acknowledged);
CREATE INDEX IF NOT EXISTS idx_alarms_assessment   ON patient_alarms(assessment_id);

-- Missing Persons
CREATE TABLE IF NOT EXISTS missing_persons (
  missing_id         TEXT PRIMARY KEY,
  reported_by        TEXT,
  name               TEXT NOT NULL,
  age_approx         INTEGER,
  gender             TEXT CHECK (gender IN ('MALE','FEMALE','OTHER','UNKNOWN')),
  photo_url          TEXT,
  last_seen_location TEXT,
  last_seen_lat      REAL,
  last_seen_lng      REAL,
  last_seen_at       TEXT,
  description        TEXT,
  contact_phone      TEXT,
  status             TEXT NOT NULL DEFAULT 'MISSING' CHECK (status IN ('MISSING','FOUND','CLOSED')),
  found_person_id    TEXT,
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_missing_status ON missing_persons(status);
CREATE INDEX IF NOT EXISTS idx_missing_geo    ON missing_persons(last_seen_lat, last_seen_lng);
CREATE INDEX IF NOT EXISTS idx_missing_name   ON missing_persons(name);

-- Found Persons Board
CREATE TABLE IF NOT EXISTS found_persons (
  found_id           TEXT PRIMARY KEY,
  tracking_id        TEXT UNIQUE NOT NULL,
  reported_by        TEXT REFERENCES users(user_id),
  name               TEXT,
  age_approx         INTEGER,
  gender             TEXT CHECK (gender IN ('MALE','FEMALE','OTHER','UNKNOWN')),
  photo_url          TEXT,
  description        TEXT,
  condition          TEXT NOT NULL DEFAULT 'HEALTHY' CHECK (condition IN ('HEALTHY','INJURED','CRITICAL')),
  found_at_lat       REAL NOT NULL,
  found_at_lng       REAL NOT NULL,
  found_at           TEXT NOT NULL DEFAULT (datetime('now')),
  destination_type   TEXT CHECK (destination_type IN ('HOSPITAL','CAMP','SITE','AMBULANCE')),
  destination_id     TEXT,
  destination_name   TEXT,
  worker_id          TEXT REFERENCES users(user_id),
  patient_id         TEXT REFERENCES patients(patient_id),
  matched_missing_id TEXT REFERENCES missing_persons(missing_id),
  status             TEXT NOT NULL DEFAULT 'FOUND' CHECK (status IN ('FOUND','REUNITED')),
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_found_tracking ON found_persons(tracking_id);
CREATE INDEX IF NOT EXISTS idx_found_status   ON found_persons(status);
CREATE INDEX IF NOT EXISTS idx_found_geo      ON found_persons(found_at_lat, found_at_lng);

-- Safe Status Broadcasts
CREATE TABLE IF NOT EXISTS safe_status (
  status_id         TEXT PRIMARY KEY,
  user_id           TEXT REFERENCES users(user_id),
  phone             TEXT,
  name              TEXT,
  message           TEXT,
  lat               REAL,
  lng               REAL,
  notified_contacts TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_safe_user  ON safe_status(user_id);
CREATE INDEX IF NOT EXISTS idx_safe_phone ON safe_status(phone);

-- Volunteers
CREATE TABLE IF NOT EXISTS volunteers (
  volunteer_id        TEXT PRIMARY KEY,
  user_id             TEXT UNIQUE REFERENCES users(user_id),
  full_name           TEXT NOT NULL,
  phone               TEXT,
  photo_url           TEXT,
  skills              TEXT NOT NULL DEFAULT '[]',
  availability        TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (availability IN ('AVAILABLE','ON_TASK','OFF')),
  verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING','VERIFIED','REJECTED')),
  verified_by         TEXT REFERENCES users(user_id),
  org_assigned        TEXT REFERENCES organizations(org_id),
  disaster_assigned   TEXT REFERENCES disasters(disaster_id),
  contribution_hours  REAL NOT NULL DEFAULT 0,
  tasks_completed     INTEGER NOT NULL DEFAULT 0,
  badges              TEXT NOT NULL DEFAULT '[]',
  created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_volunteers_user         ON volunteers(user_id);
CREATE INDEX IF NOT EXISTS idx_volunteers_availability ON volunteers(availability);
CREATE INDEX IF NOT EXISTS idx_volunteers_verification ON volunteers(verification_status);

-- Tasks
CREATE TABLE IF NOT EXISTS tasks (
  task_id         TEXT PRIMARY KEY,
  title           TEXT NOT NULL,
  description     TEXT,
  task_type       TEXT NOT NULL CHECK (task_type IN ('RESCUE','MEDICAL','LOGISTICS','COMMS','SURVEY')),
  lat             REAL,
  lng             REAL,
  location_name   TEXT,
  priority        INTEGER NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
  required_skills TEXT NOT NULL DEFAULT '[]',
  status          TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ASSIGNED','IN_PROGRESS','DONE')),
  created_by      TEXT REFERENCES users(user_id),
  disaster_id     TEXT REFERENCES disasters(disaster_id),
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  due_at          TEXT
);
CREATE INDEX IF NOT EXISTS idx_tasks_status   ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_type     ON tasks(task_type);
CREATE INDEX IF NOT EXISTS idx_tasks_geo      ON tasks(lat, lng);
CREATE INDEX IF NOT EXISTS idx_tasks_priority ON tasks(priority);

-- Task Assignments
CREATE TABLE IF NOT EXISTS task_assignments (
  assignment_id TEXT PRIMARY KEY,
  task_id       TEXT NOT NULL REFERENCES tasks(task_id),
  volunteer_id  TEXT NOT NULL REFERENCES volunteers(volunteer_id),
  assigned_by   TEXT REFERENCES users(user_id),
  accepted      INTEGER NOT NULL DEFAULT 0,
  accepted_at   TEXT,
  completed_at  TEXT,
  notes         TEXT,
  hours_logged  REAL
);
CREATE INDEX IF NOT EXISTS idx_assignments_task      ON task_assignments(task_id);
CREATE INDEX IF NOT EXISTS idx_assignments_volunteer ON task_assignments(volunteer_id);

-- =============================================
-- PHASE 5 — Inter-Org, NGO, Analytics, Alerts
-- =============================================

-- Org Conversations
CREATE TABLE IF NOT EXISTS org_conversations (
  conv_id         TEXT PRIMARY KEY,
  org_a_id        TEXT NOT NULL REFERENCES organizations(org_id),
  org_b_id        TEXT NOT NULL REFERENCES organizations(org_id),
  disaster_id     TEXT REFERENCES disasters(disaster_id),
  last_message_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_org_convs_org_a ON org_conversations(org_a_id);
CREATE INDEX IF NOT EXISTS idx_org_convs_org_b ON org_conversations(org_b_id);

-- Org Messages
CREATE TABLE IF NOT EXISTS org_messages (
  message_id     TEXT PRIMARY KEY,
  conv_id        TEXT NOT NULL REFERENCES org_conversations(conv_id),
  sender_user_id TEXT NOT NULL REFERENCES users(user_id),
  sender_org_id  TEXT NOT NULL REFERENCES organizations(org_id),
  message        TEXT NOT NULL,
  attachments    TEXT NOT NULL DEFAULT '[]', -- JSON array of URLs
  read_by        TEXT NOT NULL DEFAULT '[]', -- JSON array of user_ids
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_org_messages_conv ON org_messages(conv_id);
CREATE INDEX IF NOT EXISTS idx_org_messages_created ON org_messages(created_at);

-- Resource Transfer Requests
CREATE TABLE IF NOT EXISTS resource_transfer_requests (
  transfer_id       TEXT PRIMARY KEY,
  requesting_org_id TEXT NOT NULL REFERENCES organizations(org_id),
  providing_org_id  TEXT NOT NULL REFERENCES organizations(org_id),
  resource_type     TEXT NOT NULL,
  quantity          INTEGER NOT NULL DEFAULT 1,
  reason            TEXT,
  status            TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','DONE')),
  approved_by       TEXT REFERENCES users(user_id),
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at       TEXT
);
CREATE INDEX IF NOT EXISTS idx_transfers_req ON resource_transfer_requests(requesting_org_id);
CREATE INDEX IF NOT EXISTS idx_transfers_prov ON resource_transfer_requests(providing_org_id);

-- NGOs
CREATE TABLE IF NOT EXISTS ngos (
  ngo_id              TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  registration_number TEXT,
  capabilities        TEXT NOT NULL DEFAULT '[]', -- JSON array of strings
  coverage_area       TEXT, -- JSON polygon
  contact_name        TEXT,
  contact_phone       TEXT,
  contact_email       TEXT,
  verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING','VERIFIED','REJECTED')),
  verified_by         TEXT REFERENCES users(user_id),
  created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ngos_verification ON ngos(verification_status);

-- NGO Resources
CREATE TABLE IF NOT EXISTS ngo_resources (
  ngo_resource_id TEXT PRIMARY KEY,
  ngo_id          TEXT NOT NULL REFERENCES ngos(ngo_id),
  resource_type   TEXT NOT NULL,
  quantity        INTEGER NOT NULL DEFAULT 0,
  location        TEXT,
  lat             REAL NOT NULL,
  lng             REAL NOT NULL,
  available_from  TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ngo_resources_ngo ON ngo_resources(ngo_id);
CREATE INDEX IF NOT EXISTS idx_ngo_resources_geo ON ngo_resources(lat, lng);

-- Push Subscriptions
CREATE TABLE IF NOT EXISTS push_subscriptions (
  sub_id     TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(user_id),
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id);

-- Notification Log
CREATE TABLE IF NOT EXISTS notification_log (
  notif_id   TEXT PRIMARY KEY,
  user_id    TEXT REFERENCES users(user_id),
  channel    TEXT NOT NULL CHECK (channel IN ('PUSH','SMS','EMAIL','SIREN')),
  title      TEXT NOT NULL,
  message    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT','FAILED','DELIVERED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notification_log(user_id);
CREATE INDEX IF NOT EXISTS idx_notif_channel ON notification_log(channel);

-- =============================================
-- PHASE 6 — Disaster Prediction & AI
-- =============================================

-- Prediction Events (from IMD/CWC/USGS/GDACS)
CREATE TABLE IF NOT EXISTS prediction_events (
  event_id       TEXT PRIMARY KEY,
  source         TEXT NOT NULL CHECK (source IN ('IMD','CWC','USGS','INCOIS','GDACS','MANUAL')),
  event_type     TEXT NOT NULL CHECK (event_type IN ('FLOOD','EARTHQUAKE','CYCLONE','HEATWAVE','LANDSLIDE','TSUNAMI','FIRE','OTHER')),
  severity       TEXT NOT NULL DEFAULT 'WATCH' CHECK (severity IN ('WATCH','ADVISORY','WARNING','EXTREME')),
  affected_area  TEXT, -- GeoJSON polygon JSON
  center_lat     REAL NOT NULL,
  center_lng     REAL NOT NULL,
  radius_km      REAL NOT NULL DEFAULT 50,
  description    TEXT,
  source_url     TEXT,
  valid_from     TEXT NOT NULL DEFAULT (datetime('now')),
  valid_until    TEXT,
  prep_checklist TEXT NOT NULL DEFAULT '[]', -- JSON array of action strings
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_predictions_type     ON prediction_events(event_type);
CREATE INDEX IF NOT EXISTS idx_predictions_severity ON prediction_events(severity);
CREATE INDEX IF NOT EXISTS idx_predictions_source   ON prediction_events(source);
CREATE INDEX IF NOT EXISTS idx_predictions_geo      ON prediction_events(center_lat, center_lng);
CREATE INDEX IF NOT EXISTS idx_predictions_valid    ON prediction_events(valid_from, valid_until);


