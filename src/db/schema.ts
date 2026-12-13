import { boolean, integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  firebaseUid: text('firebase_uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  role: text('role').notNull().default('guardian'),
  preferredLanguage: text('preferred_language').notNull().default('om'),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  firestoreId: text('firestore_id').notNull().unique(),
  code: text('code').notNull().unique(),
  fullName: text('full_name').notNull(),
  gender: text('gender').notNull(),
  track: text('track').notNull(),
  status: text('status').notNull().default('active'),
  halaqahId: text('halaqah_id').default(''),
  currentSurah: text('current_surah').default(''),
  juzLevel: integer('juz_level').default(1).notNull(),
  guardianName: text('guardian_name').notNull(),
  guardianPhone: text('guardian_phone').notNull(),
  sponsorshipEligible: boolean('sponsorship_eligible').default(false).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const attendanceAlerts = pgTable('attendance_alerts', {
  id: serial('id').primaryKey(),
  alertKey: text('alert_key').notNull().unique(),
  studentFirestoreId: text('student_firestore_id').notNull(),
  studentName: text('student_name').notNull(),
  halaqahId: text('halaqah_id').default(''),
  streakDates: text('streak_dates').notNull(),
  alertDate: text('alert_date').notNull(),
  acknowledged: boolean('acknowledged').default(false).notNull(),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const hifzGoals = pgTable('hifz_goals', {
  id: serial('id').primaryKey(),
  firestoreId: text('firestore_id').notNull().unique(),
  studentFirestoreId: text('student_firestore_id').notNull(),
  goalDate: text('goal_date').notNull(),
  targetSurah: text('target_surah').notNull(),
  targetAyahFrom: integer('target_ayah_from').notNull(),
  targetAyahTo: integer('target_ayah_to').notNull(),
  status: text('status').notNull().default('active'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
