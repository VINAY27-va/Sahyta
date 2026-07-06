-- =============================================
-- SAHYTA — TEST SEED DATA
-- Scenario: "Kochi Flood 2026" (Kerala, India)
-- Run AFTER schema.sql:
--   cd worker
--   npx wrangler d1 execute sahyta-db --local --file=src/db/seed-test.sql
-- Safe to re-run: uses INSERT OR REPLACE.
-- =============================================

-- --- Organizations ---
INSERT OR REPLACE INTO organizations (org_id, org_name, org_type, contact_phone, contact_email) VALUES
  ('org_test_ndrf',  'NDRF 4th Battalion (Test)',        'NDRF',     '9400000001', 'ndrf-test@sahyta.test'),
  ('org_test_hosp',  'Ernakulam Medical Network (Test)', 'HOSPITAL', '9400000002', 'hosp-test@sahyta.test'),
  ('org_test_ngo',   'Kerala Relief Collective (Test)',  'NGO',      '9400000003', 'ngo-test@sahyta.test');

-- --- Seed users (FK anchors for test data; log in with the UI-registered accounts instead) ---
INSERT OR REPLACE INTO users (user_id, name, phone, email, password_hash, access_level, organization_id, is_verified, language) VALUES
  ('usr_test_citizen1', 'Meera Nair (Test Citizen)',   '9800000001', NULL, NULL, 5, NULL,            0, 'ml'),
  ('usr_test_citizen2', 'Abdul Rahman (Test Citizen)', '9800000002', NULL, NULL, 5, NULL,            0, 'ml'),
  ('usr_test_worker1',  'Rajesh Kumar (Test Rescuer)', '9800000003', NULL, NULL, 3, 'org_test_ndrf', 1, 'hi'),
  ('usr_test_worker2',  'Anita Thomas (Test Medic)',   '9800000004', NULL, NULL, 3, 'org_test_hosp', 1, 'en'),
  ('usr_test_orghead',  'Cmdt. Vikram Singh (Test)',   '9800000005', NULL, NULL, 2, 'org_test_ndrf', 1, 'en');

-- --- Active disaster: monsoon flood over Kochi ---
INSERT OR REPLACE INTO disasters (disaster_id, disaster_type, location_name, lat, lng, severity, status) VALUES
  ('dis_test_flood1', 'FLOOD', 'Kochi / Ernakulam, Kerala', 9.9312, 76.2673, 4, 'ACTIVE');

-- --- Open SOS alerts (red pulsing markers) ---
INSERT OR REPLACE INTO sos_alerts (sos_id, user_id, lat, lng, message, type, status, client_request_id) VALUES
  ('sos_test_1', 'usr_test_citizen1', 9.9448, 76.2793, 'Family of 4 trapped on rooftop, water rising — Kaloor area',        'RESCUE',  'OPEN',    'test_sos_1'),
  ('sos_test_2', 'usr_test_citizen2', 9.9155, 76.2568, 'Elderly diabetic patient, insulin needed urgently — Thevara',      'MEDICAL', 'OPEN',    'test_sos_2'),
  ('sos_test_3', 'usr_test_citizen1', 9.9639, 76.2911, 'Short circuit fire in flooded ground floor — Kacheripady',         'FIRE',    'OPEN',    'test_sos_3'),
  ('sos_test_4', 'usr_test_citizen2', 9.9822, 76.2999, 'Boat capsized near Container Terminal Rd, 2 people in water',      'RESCUE',  'CLAIMED', 'test_sos_4');
UPDATE sos_alerts SET claimed_by = 'usr_test_worker1' WHERE sos_id = 'sos_test_4';

-- --- Relief camps (green tent markers; one near-full for the red occupancy bar) ---
INSERT OR REPLACE INTO relief_camps (camp_id, name, lat, lng, capacity, current_occupancy, status, contact_phone, has_medical, created_by) VALUES
  ('camp_test_1', 'St. Teresa''s College Relief Camp', 9.9662, 76.2814, 500, 210, 'OPEN', '9500000001', 1, 'usr_test_orghead'),
  ('camp_test_2', 'Kadavanthra Indoor Stadium Camp',   9.9528, 76.2999, 800, 760, 'OPEN', '9500000002', 1, 'usr_test_orghead'),
  ('camp_test_3', 'Fort Kochi Govt School Camp',       9.9658, 76.2421, 300,  95, 'OPEN', '9500000003', 0, 'usr_test_orghead');

-- --- Route reports (road conditions; one unverified for the Verify button) ---
INSERT OR REPLACE INTO route_reports (report_id, user_id, lat, lng, status, description, verified, client_request_id) VALUES
  ('route_test_1', 'usr_test_worker1',  9.9400, 76.2650, 'FLOODED', 'MG Road waterlogged 3ft — no light vehicles',            1, 'test_route_1'),
  ('route_test_2', 'usr_test_citizen1', 9.9721, 76.2854, 'BLOCKED', 'Fallen tree blocking Banerji Road near North Overbridge', 0, 'test_route_2'),
  ('route_test_3', 'usr_test_worker2',  9.9257, 76.2911, 'SAFE',    'NH-66 bypass clear — usable for relief convoys',          1, 'test_route_3'),
  ('route_test_4', 'usr_test_citizen2', 9.9080, 76.2740, 'DAMAGED', 'Kundannoor bridge approach cracked, single lane only',    0, 'test_route_4');

-- --- Resource points (purple markers) ---
INSERT OR REPLACE INTO resources (resource_id, location_name, lat, lng, resource_type, quantity_available, quantity_needed, urgency, reported_by) VALUES
  ('res_test_1', 'Kaloor Depot',      9.9460, 76.2900, 'Drinking Water (L)', 1200, 5000, 3, 'usr_test_worker1'),
  ('res_test_2', 'Marine Drive Jetty', 9.9760, 76.2750, 'Rescue Boats',          4,   10, 3, 'usr_test_worker1'),
  ('res_test_3', 'Kadavanthra Camp',   9.9530, 76.3000, 'Food Packets',       3000, 2000, 2, 'usr_test_worker2'),
  ('res_test_4', 'Fort Kochi Camp',    9.9660, 76.2420, 'Blankets',            150,  400, 1, 'usr_test_worker2');

-- --- Hospitals + beds + blood + ambulances ---
INSERT OR REPLACE INTO hospitals (hospital_id, name, lat, lng, address, contact_phone, emergency_phone, organization_id, type, status) VALUES
  ('hosp_test_1', 'General Hospital Ernakulam',  9.9741, 76.2828, 'Hospital Rd, Ernakulam', '0484-2361251', '108', 'org_test_hosp', 'GOVT',    'OPERATIONAL'),
  ('hosp_test_2', 'Lakeshore Hospital (Test)',   9.9006, 76.3161, 'NH-66 Bypass, Maradu',   '0484-2701032', '108', 'org_test_hosp', 'PRIVATE', 'OVERWHELMED'),
  ('hosp_test_3', 'NDRF Field Medical Unit',     9.9662, 76.2814, 'St. Teresa''s Camp',     '9400000001',   '112', 'org_test_ndrf', 'FIELD',   'OPERATIONAL');

INSERT OR REPLACE INTO hospital_beds (bed_record_id, hospital_id, bed_type, total, available) VALUES
  ('bed_test_1', 'hosp_test_1', 'GENERAL',    200, 42),
  ('bed_test_2', 'hosp_test_1', 'ICU',         30,  3),
  ('bed_test_3', 'hosp_test_1', 'VENTILATOR',  12,  1),
  ('bed_test_4', 'hosp_test_2', 'GENERAL',    150,  0),
  ('bed_test_5', 'hosp_test_2', 'ICU',         25,  0),
  ('bed_test_6', 'hosp_test_3', 'GENERAL',     40, 28),
  ('bed_test_7', 'hosp_test_3', 'OXYGEN',      10,  6);

INSERT OR REPLACE INTO blood_bank (blood_id, hospital_id, blood_group, units_available, units_needed) VALUES
  ('bld_test_1', 'hosp_test_1', 'O+',  25, 10),
  ('bld_test_2', 'hosp_test_1', 'O-',   2, 15),
  ('bld_test_3', 'hosp_test_1', 'B+',  18,  5),
  ('bld_test_4', 'hosp_test_2', 'A+',   6, 20),
  ('bld_test_5', 'hosp_test_2', 'AB-',  0,  4);

INSERT OR REPLACE INTO ambulances (ambulance_id, hospital_id, vehicle_number, driver_name, driver_phone, status, current_lat, current_lng) VALUES
  ('amb_test_1', 'hosp_test_1', 'KL-07-AX-1023', 'Suresh P',  '9600000001', 'AVAILABLE', 9.9741, 76.2828),
  ('amb_test_2', 'hosp_test_1', 'KL-07-BQ-5544', 'Faisal K',  '9600000002', 'EN_ROUTE',  9.9450, 76.2790),
  ('amb_test_3', 'hosp_test_2', 'KL-43-CD-8811', 'Georgy M',  '9600000003', 'BUSY',      9.9010, 76.3160);

-- --- Broadcast alert (appears in the Alerts panel) ---
INSERT OR REPLACE INTO alerts (alert_id, sent_by, message, target_lat, target_lng, radius_km, target_level) VALUES
  ('alert_test_1', 'usr_test_orghead', 'FLOOD WARNING: Periyar water level rising. Residents of Kaloor, Kacheripady and Thevara move to nearest relief camp. Dial 112 for rescue.', 9.9312, 76.2673, 15, 5);

-- --- Live worker locations (blue/green dots on the Response Teams layer) ---
INSERT OR REPLACE INTO live_locations (location_id, user_id, lat, lng, battery_level, is_sos_active, expires_at) VALUES
  ('loc_test_1', 'usr_test_worker1', 9.9822, 76.2999, 74, 0, datetime('now', '+2 hours')),
  ('loc_test_2', 'usr_test_worker2', 9.9662, 76.2814, 51, 0, datetime('now', '+2 hours'));
