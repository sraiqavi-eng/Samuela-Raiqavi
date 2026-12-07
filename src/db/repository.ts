import crypto from 'crypto';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  bookings,
  dispatchedEmails,
  ownerBankAccounts,
  ownerSessions,
  ownerSettings,
} from './schema.ts';

const VAULT_PREFIX = 'enc:v1:';
const PASSCODE_PREFIX = 'scrypt:v1:';
const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function getVaultKey(): Buffer {
  const secret =
    process.env.OWNER_VAULT_SECRET ||
    process.env.SQL_PASSWORD ||
    process.env.SQL_DB_NAME ||
    'fiji-haps-owner-vault-v1';
  return crypto.createHash('sha256').update(secret).digest();
}

function encryptVaultValue(plain: string): string {
  const trimmed = plain.trim();
  if (!trimmed || trimmed.startsWith(VAULT_PREFIX)) return trimmed;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getVaultKey(), iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${VAULT_PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptVaultValue(stored: string): string {
  if (!stored || !stored.startsWith(VAULT_PREFIX)) return stored;
  try {
    const payload = stored.slice(VAULT_PREFIX.length);
    const [ivHex, tagHex, dataHex] = payload.split(':');
    if (!ivHex || !tagHex || !dataHex) return stored;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getVaultKey(),
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return stored;
  }
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode.trim(), salt, 64).toString('hex');
  return `${PASSCODE_PREFIX}${salt}:${derived}`;
}

export function verifyPasscode(candidate: string, stored: string): boolean {
  const cleanCandidate = candidate.trim();
  if (!cleanCandidate || !stored) return false;

  if (stored.startsWith(PASSCODE_PREFIX)) {
    const [, , salt, expectedHex] = stored.split(':');
    if (!salt || !expectedHex) return false;
    const actual = crypto.scryptSync(cleanCandidate, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  }

  const a = Buffer.from(cleanCandidate, 'utf8');
  const b = Buffer.from(stored, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

let seedPromise: Promise<void> | null = null;

async function ensureSeededInternal() {
  const existingSettings = await db.select().from(ownerSettings).limit(1);
  if (existingSettings.length === 0) {
    await db.insert(ownerSettings).values({
      backendEmail: 'sraiqavi@gmail.com',
      senderEmail: 'notifications@fijihaps.com',
      adminNotificationEnabled: true,
      providerNotificationEnabled: true,
      masterPasscode: process.env.OWNER_PASSCODE || 'fiji2026',
      authorizedEmails: JSON.stringify(['sraiqavi@gmail.com']),
    });
  }

  const existingBank = await db.select().from(ownerBankAccounts).limit(1);
  if (existingBank.length === 0) {
    await db.insert(ownerBankAccounts).values({
      bankName: 'Bank South Pacific (BSP) Fiji',
      accountHolderName: 'FIJI HAPS VENTURES LTD',
      accountNumber: '9283746102',
      bsbOrBranchCode: '067-001',
      swiftCode: 'BOSPFJFX',
      settlementCurrency: 'FJD',
      payoutFrequency: 'Instant Automated Direct Deposit',
      status: 'active',
      takeRatePercentage: 10,
      totalPayoutsReceivedFjd: 756,
      lastTransferDate: new Date(),
    });
  } else if (existingBank[0].takeRatePercentage === 15) {
    await db
      .update(ownerBankAccounts)
      .set({ takeRatePercentage: 10 })
      .where(eq(ownerBankAccounts.id, existingBank[0].id));
  }

  const existingBookings = await db.select().from(bookings).limit(1);
  if (existingBookings.length === 0) {
    await db
      .insert(bookings)
      .values({
        externalId: 'BK-SAMPLE-01',
        bookingRef: 'FJ-HAPS-92841',
        customerName: 'Alexander Wright',
        customerEmail: 'alex.wright@traveler.com',
        listingName: 'Likuliku Lagoon Resort',
        locationName: 'Malolo Island, Mamanucas',
        optionSelected: 'Deluxe Beachfront Bure',
        startDate: '2026-10-14',
        endDate: '2026-10-18',
        grossBookingFjd: 7560,
        owner15PercentCutFjd: 756,
        operatorShareFjd: 6804,
        status: 'deposited_to_owner_bank',
        bankAccountTarget: 'BSP Fiji (•••• 6102)',
        transferDate: new Date(),
      })
      .onConflictDoNothing();
  }

  const existingEmails = await db.select().from(dispatchedEmails).limit(1);
  if (existingEmails.length === 0) {
    await db
      .insert(dispatchedEmails)
      .values([
        {
          externalId: 'EM-SAMPLE-01-ADMIN',
          bookingRef: 'FJ-HAPS-92841',
          recipientType: 'backend_admin',
          toEmail: 'sraiqavi@gmail.com',
          recipientName: 'FIJI HAPS Website Backend Admin',
          subject:
            '🔔 [FIJI HAPS BACKEND ALERT] New Booking: Likuliku Lagoon Resort (Ref: FJ-HAPS-92841) - 10% Cut: FJD $756',
          htmlBody: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0f172a; color: #f8fafc; border-radius: 16px; overflow: hidden; border: 1px solid #334155;">
        <div style="background: linear-gradient(135deg, #059669, #0d9488); padding: 24px; text-align: center;">
          <h1 style="margin: 0; color: #ffffff; font-size: 20px; font-weight: 800; letter-spacing: 0.5px;">FIJI HAPS · WEBSITE BACKEND NOTIFICATION</h1>
          <p style="margin: 4px 0 0 0; color: #ccfbf1; font-size: 13px;">New Confirmed Tourist Booking & 10% Bank Payout</p>
        </div>
        <div style="padding: 24px;">
          <div style="background: #1e293b; border-radius: 12px; padding: 16px; margin-bottom: 20px; border-left: 4px solid #10b981;">
            <h3 style="margin: 0 0 8px 0; color: #10b981; font-size: 14px; text-transform: uppercase;">Bank Deposit Routing (10% Cut)</h3>
            <p style="margin: 0; font-size: 18px; font-weight: bold; color: #34d399;">FJD $756.00</p>
            <p style="margin: 4px 0 0 0; font-size: 12px; color: #94a3b8;">Destination: Bank South Pacific (BSP) Fiji (•••• 6102)</p>
          </div>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #cbd5e1;">
            <tr><td style="padding: 6px 0; color: #94a3b8;">Booking Reference:</td><td style="padding: 6px 0; font-weight: bold; color: #f8fafc;">FJ-HAPS-92841</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Experience:</td><td style="padding: 6px 0; font-weight: bold; color: #f8fafc;">Likuliku Lagoon Resort</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Lead Guest:</td><td style="padding: 6px 0; font-weight: bold; color: #f8fafc;">Alexander Wright</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Total Customer Gross:</td><td style="padding: 6px 0; font-weight: bold; color: #f8fafc;">FJD $7,560.00</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Operator Net Payout (90%):</td><td style="padding: 6px 0;">FJD $6,804.00</td></tr>
          </table>
        </div>
      </div>
    `,
          plainText:
            'FIJI HAPS BACKEND ALERT: New booking FJ-HAPS-92841 for Likuliku Lagoon Resort. Gross: FJD $7,560. 10% Platform Cut: FJD $756. Provider notified.',
          sentAt: new Date(),
          status: 'delivered',
          listingName: 'Likuliku Lagoon Resort',
          grossAmountFjd: 7560,
          owner15PercentCutFjd: 756,
          operatorShareFjd: 6804,
        },
        {
          externalId: 'EM-SAMPLE-01-PROVIDER',
          bookingRef: 'FJ-HAPS-92841',
          recipientType: 'provider',
          toEmail: 'reservations@likulikulagoonresort.com.fj',
          recipientName: 'Likuliku Lagoon Resort Reservations',
          subject:
            '🌴 [NEW GUEST RESERVATION] Alexander Wright confirmed at Likuliku Lagoon Resort (Ref: FJ-HAPS-92841)',
          htmlBody: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; color: #1e293b; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0;">
        <div style="background: linear-gradient(135deg, #0d9488, #0f766e); padding: 24px; text-align: center; color: white;">
          <h1 style="margin: 0; font-size: 20px; font-weight: 800;">FIJI HAPS · GUEST RESERVATION DISPATCH</h1>
          <p style="margin: 4px 0 0 0; font-size: 13px; color: #ccfbf1;">Official Booking Voucher & Arrival Sheet</p>
        </div>
        <div style="padding: 24px;">
          <p style="font-size: 15px; margin-top: 0; color: #0f172a; font-weight: bold;">Bula Vinaka Team Likuliku Lagoon Resort,</p>
          <p style="font-size: 13px; color: #475569; line-height: 1.5;">
            A new guest reservation has been confirmed through the <strong>FIJI HAPS</strong> travel platform.
          </p>
        </div>
      </div>
    `,
          plainText:
            'NEW RESERVATION for Likuliku Lagoon Resort: Guest Alexander Wright, Voucher FJ-HAPS-92841, Dates: 2026-10-14 to 2026-10-18. Deluxe Beachfront Bure. Operator Share: FJD $6,804.',
          sentAt: new Date(),
          status: 'delivered',
          listingName: 'Likuliku Lagoon Resort',
          grossAmountFjd: 7560,
          operatorShareFjd: 6804,
        },
      ])
      .onConflictDoNothing();
  }
}

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = ensureSeededInternal().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;
}

export async function getOwnerSettingsRecord() {
  try {
    await ensureSeeded();
    const rows = await db.select().from(ownerSettings).limit(1);
    const row = rows[0];
    let authorizedEmails: string[] = ['sraiqavi@gmail.com'];
    try {
      authorizedEmails = JSON.parse(row.authorizedEmails);
    } catch {
      authorizedEmails = [row.backendEmail.toLowerCase()];
    }
    return {
      id: row.id,
      backendEmail: row.backendEmail,
      senderEmail: row.senderEmail,
      adminNotificationEnabled: row.adminNotificationEnabled,
      providerNotificationEnabled: row.providerNotificationEnabled,
      masterPasscode: row.masterPasscode,
      authorizedEmails,
    };
  } catch (error) {
    console.error('Database query failed (getOwnerSettingsRecord):', error);
    throw new Error('Failed to load owner configuration.', { cause: error });
  }
}

export async function updateOwnerBackendEmailRecord(newEmail: string) {
  try {
    const current = await getOwnerSettingsRecord();
    const trimmed = newEmail.trim();
    const emails = new Set(current.authorizedEmails.map((e) => e.toLowerCase()));
    emails.add(trimmed.toLowerCase());

    const updated = await db
      .update(ownerSettings)
      .set({
        backendEmail: trimmed,
        authorizedEmails: JSON.stringify(Array.from(emails)),
        updatedAt: new Date(),
      })
      .where(eq(ownerSettings.id, current.id))
      .returning();

    return updated[0];
  } catch (error) {
    console.error('Database update failed (updateOwnerBackendEmailRecord):', error);
    throw new Error('Failed to update backend email settings.', { cause: error });
  }
}

export async function updateOwnerPasscodeRecord(newPasscode: string) {
  try {
    const current = await getOwnerSettingsRecord();
    await db
      .update(ownerSettings)
      .set({
        masterPasscode: hashPasscode(newPasscode),
        updatedAt: new Date(),
      })
      .where(eq(ownerSettings.id, current.id));
  } catch (error) {
    console.error('Database update failed (updateOwnerPasscodeRecord):', error);
    throw new Error('Failed to update owner passcode.', { cause: error });
  }
}

export async function getOwnerBankAccountRecord() {
  try {
    await ensureSeeded();
    const rows = await db.select().from(ownerBankAccounts).limit(1);
    const row = rows[0];
    return {
      id: row.id,
      bankName: row.bankName,
      accountHolderName: row.accountHolderName,
      accountNumber: decryptVaultValue(row.accountNumber),
      bsbOrBranchCode: row.bsbOrBranchCode,
      swiftCode: row.swiftCode,
      settlementCurrency: row.settlementCurrency,
      payoutFrequency: row.payoutFrequency,
      status: row.status,
      takeRatePercentage: row.takeRatePercentage,
      totalPayoutsReceivedFjd: row.totalPayoutsReceivedFjd,
      lastTransferDate: row.lastTransferDate.toISOString(),
    };
  } catch (error) {
    console.error('Database query failed (getOwnerBankAccountRecord):', error);
    throw new Error('Failed to load owner bank account details.', { cause: error });
  }
}

export async function updateOwnerBankAccountRecord(input: {
  bankName?: string;
  accountHolderName?: string;
  accountNumber?: string;
  bsbOrBranchCode?: string;
  swiftCode?: string;
  payoutFrequency?: string;
  settlementCurrency?: string;
}) {
  try {
    const current = await getOwnerBankAccountRecord();
    const cleanAccountNumber = (input.accountNumber || current.accountNumber).trim();
    const updated = await db
      .update(ownerBankAccounts)
      .set({
        bankName: (input.bankName || current.bankName).trim(),
        accountHolderName: (input.accountHolderName || current.accountHolderName).trim(),
        accountNumber: encryptVaultValue(cleanAccountNumber),
        bsbOrBranchCode: (input.bsbOrBranchCode || current.bsbOrBranchCode).trim(),
        swiftCode: (input.swiftCode || current.swiftCode).trim().toUpperCase(),
        payoutFrequency: (input.payoutFrequency || current.payoutFrequency).trim(),
        settlementCurrency: (input.settlementCurrency || current.settlementCurrency).trim().toUpperCase(),
        status: 'active',
        lastTransferDate: new Date(),
      })
      .where(eq(ownerBankAccounts.id, current.id))
      .returning();

    const row = updated[0];
    return {
      bankName: row.bankName,
      accountHolderName: row.accountHolderName,
      accountNumber: decryptVaultValue(row.accountNumber),
      bsbOrBranchCode: row.bsbOrBranchCode,
      swiftCode: row.swiftCode,
      settlementCurrency: row.settlementCurrency,
      payoutFrequency: row.payoutFrequency,
      status: row.status,
      takeRatePercentage: row.takeRatePercentage,
      totalPayoutsReceivedFjd: row.totalPayoutsReceivedFjd,
      lastTransferDate: row.lastTransferDate.toISOString(),
    };
  } catch (error) {
    console.error('Database update failed (updateOwnerBankAccountRecord):', error);
    throw new Error('Failed to update owner bank account.', { cause: error });
  }
}

export async function createOwnerSessionRecord(token: string, ownerEmail: string) {
  try {
    await db.insert(ownerSessions).values({ token, ownerEmail });
  } catch (error) {
    console.error('Database insert failed (createOwnerSessionRecord):', error);
    throw new Error('Failed to create owner session.', { cause: error });
  }
}

export async function findOwnerSessionRecord(token: string) {
  try {
    const rows = await db
      .select()
      .from(ownerSessions)
      .where(eq(ownerSessions.token, token))
      .limit(1);
    const session = rows[0] || null;
    if (!session) return null;
    if (Date.now() - session.createdAt.getTime() > SESSION_MAX_AGE_MS) {
      await db.delete(ownerSessions).where(eq(ownerSessions.token, token));
      return null;
    }
    return session;
  } catch (error) {
    console.error('Database query failed (findOwnerSessionRecord):', error);
    throw new Error('Failed to verify owner session.', { cause: error });
  }
}

export async function deleteOwnerSessionRecord(token: string) {
  try {
    await db.delete(ownerSessions).where(eq(ownerSessions.token, token));
  } catch (error) {
    console.error('Database delete failed (deleteOwnerSessionRecord):', error);
    throw new Error('Failed to clear owner session.', { cause: error });
  }
}

export async function getBookingsLedgerRecords() {
  try {
    await ensureSeeded();
    const rows = await db
      .select()
      .from(bookings)
      .orderBy(desc(bookings.createdAt), desc(bookings.id));

    return rows.map((row) => ({
      id: row.externalId,
      bookingRef: row.bookingRef,
      customerName: row.customerName,
      listingName: row.listingName,
      grossBookingFjd: row.grossBookingFjd,
      owner10PercentCutFjd: row.owner15PercentCutFjd,
      owner15PercentCutFjd: row.owner15PercentCutFjd,
      operatorShareFjd: row.operatorShareFjd,
      status: row.status,
      bankAccountTarget: row.bankAccountTarget,
      transferDate: row.transferDate.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (getBookingsLedgerRecords):', error);
    throw new Error('Failed to load bookings ledger.', { cause: error });
  }
}

export async function recordNewBookingAndPayout(input: {
  externalId: string;
  bookingRef: string;
  userId?: number | null;
  customerName: string;
  customerEmail: string;
  listingName: string;
  locationName: string;
  optionSelected: string;
  startDate: string;
  endDate: string;
  grossBookingFjd: number;
  owner15PercentCutFjd: number;
  operatorShareFjd: number;
  bankAccountId: number;
  bankAccountTarget: string;
}) {
  try {
    const now = new Date();
    const inserted = await db.transaction(async (tx) => {
      const created = await tx
        .insert(bookings)
        .values({
          externalId: input.externalId,
          bookingRef: input.bookingRef,
          userId: input.userId ?? null,
          customerName: input.customerName,
          customerEmail: input.customerEmail,
          listingName: input.listingName,
          locationName: input.locationName,
          optionSelected: input.optionSelected,
          startDate: input.startDate,
          endDate: input.endDate,
          grossBookingFjd: input.grossBookingFjd,
          owner15PercentCutFjd: input.owner15PercentCutFjd,
          operatorShareFjd: input.operatorShareFjd,
          status: 'deposited_to_owner_bank',
          bankAccountTarget: input.bankAccountTarget,
          transferDate: now,
        })
        .returning();

      await tx
        .update(ownerBankAccounts)
        .set({
          totalPayoutsReceivedFjd: sql`${ownerBankAccounts.totalPayoutsReceivedFjd} + ${input.owner15PercentCutFjd}`,
          lastTransferDate: now,
        })
        .where(eq(ownerBankAccounts.id, input.bankAccountId));

      return created;
    });

    return inserted[0];
  } catch (error) {
    console.error('Database insert failed (recordNewBookingAndPayout):', error);
    throw new Error('Failed to record booking.', { cause: error });
  }
}

export async function getDispatchedEmailsRecords() {
  try {
    await ensureSeeded();
    const rows = await db
      .select()
      .from(dispatchedEmails)
      .orderBy(desc(dispatchedEmails.sentAt), desc(dispatchedEmails.id));

    return rows.map((row) => ({
      id: row.externalId,
      bookingRef: row.bookingRef,
      recipientType: row.recipientType as 'backend_admin' | 'provider',
      to: row.toEmail,
      recipientName: row.recipientName,
      subject: row.subject,
      htmlBody: row.htmlBody,
      plainText: row.plainText,
      sentAt: row.sentAt.toISOString(),
      status: row.status as 'delivered' | 'sent',
      listingName: row.listingName,
      grossAmountFjd: row.grossAmountFjd,
      owner10PercentCutFjd: row.owner15PercentCutFjd ?? undefined,
      owner15PercentCutFjd: row.owner15PercentCutFjd ?? undefined,
      operatorShareFjd: row.operatorShareFjd ?? undefined,
    }));
  } catch (error) {
    console.error('Database query failed (getDispatchedEmailsRecords):', error);
    throw new Error('Failed to load dispatched emails.', { cause: error });
  }
}

export async function getDispatchedEmailByExternalId(externalId: string) {
  try {
    const rows = await db
      .select()
      .from(dispatchedEmails)
      .where(eq(dispatchedEmails.externalId, externalId))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Database query failed (getDispatchedEmailByExternalId):', error);
    throw new Error('Failed to find email record.', { cause: error });
  }
}

export async function insertDispatchedEmailRecord(input: {
  externalId: string;
  bookingRef: string;
  recipientType: 'backend_admin' | 'provider';
  to: string;
  recipientName: string;
  subject: string;
  htmlBody: string;
  plainText: string;
  status: 'delivered' | 'sent';
  listingName: string;
  grossAmountFjd: number;
  owner15PercentCutFjd?: number;
  operatorShareFjd?: number;
}) {
  try {
    await db.insert(dispatchedEmails).values({
      externalId: input.externalId,
      bookingRef: input.bookingRef,
      recipientType: input.recipientType,
      toEmail: input.to,
      recipientName: input.recipientName,
      subject: input.subject,
      htmlBody: input.htmlBody,
      plainText: input.plainText,
      sentAt: new Date(),
      status: input.status,
      listingName: input.listingName,
      grossAmountFjd: input.grossAmountFjd,
      owner15PercentCutFjd: input.owner15PercentCutFjd ?? null,
      operatorShareFjd: input.operatorShareFjd ?? null,
    });
  } catch (error) {
    console.error('Database insert failed (insertDispatchedEmailRecord):', error);
    throw new Error('Failed to archive dispatched email.', { cause: error });
  }
}
