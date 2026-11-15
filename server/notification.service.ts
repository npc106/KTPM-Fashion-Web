import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isPostgresConnected, pool } from "./store.js";

export type NotificationEventType =
  | "USER_REGISTERED"
  | "ORDER_CREATED"
  | "ORDER_SHIPPING"
  | "ORDER_COMPLETED"
  | "ORDER_CANCELLED"
  | "REVIEW_SUBMITTED";

export interface EventEnvelope<TPayload = Record<string, unknown>> {
  eventId: string;
  eventType: NotificationEventType;
  eventVersion: 1;
  occurredAt: string;
  correlationId: string;
  payload: TPayload;
}

export interface StoredNotification {
  id: string;
  recipientId: string;
  eventType: NotificationEventType;
  title: { vi: string; en: string };
  message: { vi: string; en: string };
  readAt?: string;
  deliveryStatus: "PENDING" | "SENT" | "FAILED";
  createdAt: string;
}

interface NotificationRow {
  id: string;
  recipient_id: string;
  event_type: NotificationEventType;
  title_vi: string;
  title_en: string;
  message_vi: string;
  message_en: string;
  read_at: Date | null;
  delivery_status: "PENDING" | "SENT" | "FAILED";
  created_at: Date;
}

const DATA_DIR = path.resolve(process.cwd(), "server", "data");
const NOTIFICATIONS_JSON_PATH = path.join(DATA_DIR, "notifications.json");

function readLocalNotifications(): StoredNotification[] {
  try {
    if (existsSync(NOTIFICATIONS_JSON_PATH)) {
      return JSON.parse(
        readFileSync(NOTIFICATIONS_JSON_PATH, "utf8"),
      ) as StoredNotification[];
    }
  } catch {
    // ignore
  }
  return [];
}

function writeLocalNotifications(list: StoredNotification[]): void {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(NOTIFICATIONS_JSON_PATH, JSON.stringify(list, null, 2), "utf8");
}

function toNotification(row: NotificationRow): StoredNotification {
  return {
    id: row.id,
    recipientId: row.recipient_id,
    eventType: row.event_type,
    title: { vi: row.title_vi, en: row.title_en },
    message: { vi: row.message_vi, en: row.message_en },
    readAt: row.read_at ? row.read_at.toISOString() : undefined,
    deliveryStatus: row.delivery_status,
    createdAt: row.created_at.toISOString(),
  };
}

export async function ensureNotificationSchema(): Promise<void> {
  if (!isPostgresConnected) return;
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS notification_service;
    CREATE TABLE IF NOT EXISTS notification_service.notifications (
      id UUID PRIMARY KEY,
      recipient_id UUID NOT NULL,
      event_type VARCHAR(80) NOT NULL,
      title_vi VARCHAR(200) NOT NULL,
      title_en VARCHAR(200) NOT NULL,
      message_vi TEXT NOT NULL,
      message_en TEXT NOT NULL,
      read_at TIMESTAMPTZ,
      delivery_status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (delivery_status IN ('PENDING', 'SENT', 'FAILED')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}

export async function publishNotificationEvent(params: {
  recipientId: string;
  eventType: NotificationEventType;
  titleVi: string;
  titleEn: string;
  messageVi: string;
  messageEn: string;
  correlationId?: string;
}): Promise<void> {
  const envelope: EventEnvelope = {
    eventId: randomUUID(),
    eventType: params.eventType,
    eventVersion: 1,
    occurredAt: new Date().toISOString(),
    correlationId: params.correlationId ?? randomUUID(),
    payload: {
      recipientId: params.recipientId,
      titleVi: params.titleVi,
      titleEn: params.titleEn,
      messageVi: params.messageVi,
      messageEn: params.messageEn,
    },
  };

  try {
    if (!isPostgresConnected) {
      const list = readLocalNotifications();
      list.unshift({
        id: envelope.eventId,
        recipientId: params.recipientId,
        eventType: params.eventType,
        title: { vi: params.titleVi, en: params.titleEn },
        message: { vi: params.messageVi, en: params.messageEn },
        deliveryStatus: "SENT",
        createdAt: envelope.occurredAt,
      });
      writeLocalNotifications(list);
      return;
    }

    await pool.query(
      `INSERT INTO notification_service.notifications
        (id, recipient_id, event_type, title_vi, title_en, message_vi, message_en, delivery_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'SENT')`,
      [
        envelope.eventId,
        params.recipientId,
        params.eventType,
        params.titleVi,
        params.titleEn,
        params.messageVi,
        params.messageEn,
      ],
    );
  } catch (error) {
    console.error(
      "[NotificationService] Event handling failed (isolated):",
      error,
    );
  }
}

export async function listNotificationsByRecipient(
  recipientId: string,
): Promise<StoredNotification[]> {
  if (!isPostgresConnected) {
    return readLocalNotifications()
      .filter((n) => n.recipientId === recipientId)
      .slice(0, 30);
  }

  const result = await pool.query<NotificationRow>(
    `SELECT id, recipient_id, event_type, title_vi, title_en, message_vi, message_en, read_at, delivery_status, created_at
     FROM notification_service.notifications
     WHERE recipient_id = $1
     ORDER BY created_at DESC
     LIMIT 30`,
    [recipientId],
  );
  return result.rows.map(toNotification);
}

export async function markNotificationRead(
  notificationId: string,
  recipientId: string,
): Promise<boolean> {
  if (!isPostgresConnected) {
    const list = readLocalNotifications();
    const target = list.find(
      (n) => n.id === notificationId && n.recipientId === recipientId,
    );
    if (!target) return false;
    target.readAt = target.readAt ?? new Date().toISOString();
    writeLocalNotifications(list);
    return true;
  }

  const result = await pool.query(
    `UPDATE notification_service.notifications
     SET read_at = COALESCE(read_at, now())
     WHERE id = $1 AND recipient_id = $2`,
    [notificationId, recipientId],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function markAllNotificationsRead(
  recipientId: string,
): Promise<void> {
  if (!isPostgresConnected) {
    const list = readLocalNotifications();
    const now = new Date().toISOString();
    for (const n of list) {
      if (n.recipientId === recipientId && !n.readAt) {
        n.readAt = now;
      }
    }
    writeLocalNotifications(list);
    return;
  }

  await pool.query(
    `UPDATE notification_service.notifications
     SET read_at = COALESCE(read_at, now())
     WHERE recipient_id = $1 AND read_at IS NULL`,
    [recipientId],
  );
}
