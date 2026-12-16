import crypto from 'crypto';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  bookings,
  dispatchedEmails,
  ownerBankAccounts,
  ownerSessions,
  ownerSettings,
  paymentCheckouts,
} from './schema.ts';

const VAULT_PREFIX = 'enc:v1:';
const PASSCODE_PREFIX = 'scrypt:v1:';
const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const EPHEMERAL_VAULT_FALLBACK = crypto.randomBytes(32).toString('hex');

function getVaultKey(): Buffer {
  const secret =
    process.env.OWNER_VAULT_SECRET ||
    process.env.SQL_PASSWORD ||
    process.env.SQL_DB_NAME ||
    EPHEMERAL_VAULT_FALLBACK;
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
    const envPasscode = (process.env.OWNER_PASSCODE || '').trim();
    await db.insert(ownerSettings).values({
      backendEmail: 'sraiqavi@gmail.com',
      senderEmail: 'notifications@fijihaps.com',
      adminNotificationEnabled: true,
      providerNotificationEnabled: true,
      masterPasscode: envPasscode ? hashPasscode(envPasscode) : '',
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
      settlementCurrency: 'USD',
      payoutFrequency: 'Instant Automated Direct Deposit',
      status: 'active',
      takeRatePercentage: 10,
      totalPayoutsReceivedFjd: 340,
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
        grossBookingFjd: 3404,
        owner15PercentCutFjd: 340,
        operatorShareFjd: 3064,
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
            '🔔 [FIJI HAPS BACKEND ALERT] New Booking: Likuliku Lagoon Resort (Ref: FJ-HAPS-92841) - 10% Cut: USD $340',
          htmlBody: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0f172a; color: #f8fafc; border-radius: 16px; overflow: hidden; border: 1px solid #334155;">
        <div style="background: linear-gradient(135deg, #059669, #0d9488); padding: 24px; text-align: center;">
          <h1 style="margin: 0; color: #ffffff; font-size: 20px; font-weight: 800; letter-spacing: 0.5px;">FIJI HAPS · WEBSITE BACKEND NOTIFICATION</h1>
          <p style="margin: 4px 0 0 0; color: #ccfbf1; font-size: 13px;">New Confirmed Tourist Booking & 10% Bank Payout</p>
        </div>
        <div style="padding: 24px;">
          <div style="background: #1e293b; border-radius: 12px; padding: 16px; margin-bottom: 20px; border-left: 4px solid #10b981;">
            <h3 style="margin: 0 0 8px 0; color: #10b981; font-size: 14px; text-transform: uppercase;">Bank Deposit Routing (10% Cut)</h3>
            <p style="margin: 0; font-size: 18px; font-weight: bold; color: #34d399;">USD $340.00</p>
            <p style="margin: 4px 0 0 0; font-size: 12px; color: #94a3b8;">Destination: Bank South Pacific (BSP) Fiji (•••• 6102)</p>
          </div>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #cbd5e1;">
            <tr><td style="padding: 6px 0; color: #94a3b8;">Booking Reference:</td><td style="padding: 6px 0; font-weight: bold; color: #f8fafc;">FJ-HAPS-92841</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Experience:</td><td style="padding: 6px 0; font-weight: bold; color: #f8fafc;">Likuliku Lagoon Resort</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Lead Guest:</td><td style="padding: 6px 0; font-weight: bold; color: #f8fafc;">Alexander Wright</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Total Customer Gross:</td><td style="padding: 6px 0; font-weight: bold; color: #f8fafc;">USD $3,404.00</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Operator Net Payout (90%):</td><td style="padding: 6px 0;">USD $3,064.00</td></tr>
          </table>
        </div>
      </div>
    `,
          plainText:
            'FIJI HAPS BACKEND ALERT: New booking FJ-HAPS-92841 for Likuliku Lagoon Resort. Gross: USD $3,404. 10% Platform Cut: USD $340. Provider notified.',
          sentAt: new Date(),
          status: 'delivered',
          listingName: 'Likuliku Lagoon Resort',
          grossAmountFjd: 3404,
          owner15PercentCutFjd: 340,
          operatorShareFjd: 3064,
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
            'NEW RESERVATION for Likuliku Lagoon Resort: Guest Alexander Wright, Voucher FJ-HAPS-92841, Dates: 2026-10-14 to 2026-10-18. Deluxe Beachfront Bure. Operator Share: USD $3,064.',
          sentAt: new Date(),
          status: 'delivered',
          listingName: 'Likuliku Lagoon Resort',
          grossAmountFjd: 3404,
          operatorShareFjd: 3064,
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
      mpaisaNumber: row.mpaisaNumber || '',
      mpaisaBusinessName: row.mpaisaBusinessName || 'FIJI HAPS',
      paypalAccount: row.paypalAccount || '',
      paypalMeHandle: row.paypalMeHandle || '',
      payoneerEmail: row.payoneerEmail || '',
      payoneerPayDetails: row.payoneerPayDetails || '',
      remittanceRecipientName: row.remittanceRecipientName || '',
      remittancePhone: row.remittancePhone || '',
      remittanceInstructions: row.remittanceInstructions || '',
    };
  } catch (error) {
    console.error('Database query failed (getOwnerSettingsRecord):', error);
    throw new Error('Failed to load owner configuration.', { cause: error });
  }
}

export async function updateOwnerMpaisaSettingsRecord(input: {
  mpaisaNumber: string;
  mpaisaBusinessName?: string;
}) {
  try {
    const current = await getOwnerSettingsRecord();
    const cleanNum = input.mpaisaNumber.trim();
    const cleanName = (input.mpaisaBusinessName || current.mpaisaBusinessName || 'FIJI HAPS').trim();

    const updated = await db
      .update(ownerSettings)
      .set({
        mpaisaNumber: cleanNum,
        mpaisaBusinessName: cleanName,
        updatedAt: new Date(),
      })
      .where(eq(ownerSettings.id, current.id))
      .returning();

    return {
      mpaisaNumber: updated[0].mpaisaNumber,
      mpaisaBusinessName: updated[0].mpaisaBusinessName,
    };
  } catch (error) {
    console.error('Database update failed (updateOwnerMpaisaSettingsRecord):', error);
    throw new Error('Failed to update M-PAiSA settings.', { cause: error });
  }
}

export async function updateOwnerPaypalSettingsRecord(input: {
  paypalAccount: string;
  paypalMeHandle?: string;
}) {
  try {
    const current = await getOwnerSettingsRecord();
    const cleanAccount = input.paypalAccount.trim();
    const rawHandle = (input.paypalMeHandle || '').trim();
    // Normalize PayPal.Me handle from either full URL or username
    const cleanHandle = rawHandle
      .replace(/^https?:\/\/(www\.)?paypal\.me\//i, '')
      .replace(/^@+/, '')
      .replace(/\/.*$/, '')
      .trim();

    const updated = await db
      .update(ownerSettings)
      .set({
        paypalAccount: cleanAccount,
        paypalMeHandle: cleanHandle,
        updatedAt: new Date(),
      })
      .where(eq(ownerSettings.id, current.id))
      .returning();

    return {
      paypalAccount: updated[0].paypalAccount,
      paypalMeHandle: updated[0].paypalMeHandle,
    };
  } catch (error) {
    console.error('Database update failed (updateOwnerPaypalSettingsRecord):', error);
    throw new Error('Failed to update PayPal settings.', { cause: error });
  }
}

export async function updateOwnerPayoneerSettingsRecord(input: {
  payoneerEmail: string;
  payoneerPayDetails?: string;
}) {
  try {
    const current = await getOwnerSettingsRecord();
    const cleanEmail = input.payoneerEmail.trim();
    const cleanDetails = (input.payoneerPayDetails || '').trim();

    const updated = await db
      .update(ownerSettings)
      .set({
        payoneerEmail: cleanEmail,
        payoneerPayDetails: cleanDetails,
        updatedAt: new Date(),
      })
      .where(eq(ownerSettings.id, current.id))
      .returning();

    return {
      payoneerEmail: updated[0].payoneerEmail,
      payoneerPayDetails: updated[0].payoneerPayDetails,
    };
  } catch (error) {
    console.error('Database update failed (updateOwnerPayoneerSettingsRecord):', error);
    throw new Error('Failed to update Payoneer settings.', { cause: error });
  }
}

export async function updateOwnerRemittanceSettingsRecord(input: {
  remittanceRecipientName: string;
  remittancePhone: string;
  remittanceInstructions?: string;
}) {
  try {
    const current = await getOwnerSettingsRecord();
    const cleanName = input.remittanceRecipientName.trim();
    const cleanPhone = input.remittancePhone.trim();
    const cleanInstructions = (input.remittanceInstructions || '').trim();

    const updated = await db
      .update(ownerSettings)
      .set({
        remittanceRecipientName: cleanName,
        remittancePhone: cleanPhone,
        remittanceInstructions: cleanInstructions,
        updatedAt: new Date(),
      })
      .where(eq(ownerSettings.id, current.id))
      .returning();

    return {
      remittanceRecipientName: updated[0].remittanceRecipientName,
      remittancePhone: updated[0].remittancePhone,
      remittanceInstructions: updated[0].remittanceInstructions,
    };
  } catch (error) {
    console.error('Database update failed (updateOwnerRemittanceSettingsRecord):', error);
    throw new Error('Failed to update remittance settings.', { cause: error });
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

export async function upgradeOwnerPasscodeHashIfLegacy(
  settingsId: number,
  currentStored: string,
  plainPasscode: string
) {
  if (!currentStored || currentStored.startsWith(PASSCODE_PREFIX)) return;
  try {
    await db
      .update(ownerSettings)
      .set({
        masterPasscode: hashPasscode(plainPasscode),
        updatedAt: new Date(),
      })
      .where(eq(ownerSettings.id, settingsId));
  } catch (error) {
    console.warn('Could not upgrade legacy owner passcode hash:', error);
  }
}

export async function setupInitialOwnerPasscodeRecord(
  newPasscode: string
): Promise<boolean> {
  try {
    const current = await getOwnerSettingsRecord();
    if (current.masterPasscode.trim() || (process.env.OWNER_PASSCODE || '').trim()) {
      return false;
    }
    const updated = await db
      .update(ownerSettings)
      .set({
        masterPasscode: hashPasscode(newPasscode),
        updatedAt: new Date(),
      })
      .where(and(eq(ownerSettings.id, current.id), eq(ownerSettings.masterPasscode, '')))
      .returning({ id: ownerSettings.id });
    return updated.length > 0;
  } catch (error) {
    console.error('Database update failed (setupInitialOwnerPasscodeRecord):', error);
    throw new Error('Failed to initialize owner passcode.', { cause: error });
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

export interface CheckoutGuestInfo {
  fullName: string;
  email: string;
  phone: string;
  country: string;
  flightNumber?: string;
  specialRequests?: string;
}

export async function createPendingCheckoutRecord(input: {
  sessionId: string;
  bookingExternalId: string;
  bookingRef: string;
  userId?: number | null;
  listingId: string;
  listingName: string;
  category: string;
  subType: string;
  locationName: string;
  optionSelected: string;
  startDate: string;
  endDate?: string;
  timeSlot?: string;
  adults: number;
  children: number;
  paymentMethod: 'credit_card' | 'deposit_online_balance_arrival';
  totalPriceFjd: number;
  amountDueTodayFjd: number;
  balanceDueFjd: number;
  providerEmail: string;
  providerPhone: string;
  guestInfo: CheckoutGuestInfo;
  paymentChannel?: 'stripe' | 'mpaisa' | 'paypal' | 'payoneer' | 'remittance' | 'free';
  remittanceProvider?: string;
  status?: string;
}) {
  try {
    const inserted = await db
      .insert(paymentCheckouts)
      .values({
        sessionId: input.sessionId,
        bookingExternalId: input.bookingExternalId,
        bookingRef: input.bookingRef,
        userId: input.userId ?? null,
        listingId: input.listingId,
        listingName: input.listingName,
        category: input.category,
        subType: input.subType,
        locationName: input.locationName,
        optionSelected: input.optionSelected,
        startDate: input.startDate,
        endDate: input.endDate ?? null,
        timeSlot: input.timeSlot ?? null,
        adults: input.adults,
        children: input.children,
        paymentMethod: input.paymentMethod,
        totalPriceFjd: input.totalPriceFjd,
        amountDueTodayFjd: input.amountDueTodayFjd,
        balanceDueFjd: input.balanceDueFjd,
        providerEmail: input.providerEmail,
        providerPhone: input.providerPhone,
        guestInfoJson: JSON.stringify(input.guestInfo),
        paymentChannel: input.paymentChannel || 'stripe',
        remittanceProvider: input.remittanceProvider ?? null,
        status: input.status || 'pending',
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database insert failed (createPendingCheckoutRecord):', error);
    throw new Error('Failed to save pending checkout session.', { cause: error });
  }
}

export async function getCheckoutBySessionId(sessionId: string) {
  try {
    const rows = await db
      .select()
      .from(paymentCheckouts)
      .where(eq(paymentCheckouts.sessionId, sessionId))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Database query failed (getCheckoutBySessionId):', error);
    throw new Error('Failed to load checkout session.', { cause: error });
  }
}

export async function getCheckoutByBookingRef(bookingRef: string) {
  try {
    const rows = await db
      .select()
      .from(paymentCheckouts)
      .where(eq(paymentCheckouts.bookingRef, bookingRef))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Database query failed (getCheckoutByBookingRef):', error);
    throw new Error('Failed to load booking checkout status.', { cause: error });
  }
}

export async function submitMpaisaReceiptRecord(input: {
  bookingRef: string;
  mpaisaSenderPhone: string;
  mpaisaReceiptId: string;
}) {
  try {
    const updated = await db
      .update(paymentCheckouts)
      .set({
        mpaisaSenderPhone: input.mpaisaSenderPhone.trim(),
        mpaisaReceiptId: input.mpaisaReceiptId.trim().toUpperCase(),
        status: 'mpaisa_submitted',
      })
      .where(
        and(
          eq(paymentCheckouts.bookingRef, input.bookingRef),
          eq(paymentCheckouts.paymentChannel, 'mpaisa'),
          ne(paymentCheckouts.status, 'paid')
        )
      )
      .returning();

    return updated[0] || null;
  } catch (error) {
    console.error('Database update failed (submitMpaisaReceiptRecord):', error);
    throw new Error('Failed to submit M-PAiSA transaction reference.', { cause: error });
  }
}

export async function getMpaisaPendingQueueRecords() {
  try {
    const rows = await db
      .select()
      .from(paymentCheckouts)
      .where(eq(paymentCheckouts.paymentChannel, 'mpaisa'))
      .orderBy(desc(paymentCheckouts.createdAt), desc(paymentCheckouts.id));

    return rows.map((row) => {
      let guestInfo: CheckoutGuestInfo = {
        fullName: 'Tourist Guest',
        email: '',
        phone: '',
        country: 'Fiji',
      };
      try {
        guestInfo = JSON.parse(row.guestInfoJson);
      } catch {
        // fallback
      }
      return {
        sessionId: row.sessionId,
        bookingExternalId: row.bookingExternalId,
        bookingRef: row.bookingRef,
        listingId: row.listingId,
        listingName: row.listingName,
        locationName: row.locationName,
        optionSelected: row.optionSelected,
        startDate: row.startDate,
        endDate: row.endDate,
        timeSlot: row.timeSlot,
        adults: row.adults,
        children: row.children,
        paymentMethod: row.paymentMethod,
        totalPriceFjd: row.totalPriceFjd,
        amountDueTodayFjd: row.amountDueTodayFjd,
        balanceDueFjd: row.balanceDueFjd,
        paymentChannel: row.paymentChannel,
        mpaisaSenderPhone: row.mpaisaSenderPhone || '',
        mpaisaReceiptId: row.mpaisaReceiptId || '',
        paypalPayerEmail: row.paypalPayerEmail || '',
        paypalTransactionId: row.paypalTransactionId || '',
        status: row.status,
        guestName: guestInfo.fullName,
        guestEmail: guestInfo.email,
        guestPhone: guestInfo.phone,
        createdAt: row.createdAt.toISOString(),
        paidAt: row.paidAt ? row.paidAt.toISOString() : null,
      };
    });
  } catch (error) {
    console.error('Database query failed (getMpaisaPendingQueueRecords):', error);
    throw new Error('Failed to load M-PAiSA verification queue.', { cause: error });
  }
}

export async function submitPaypalReceiptRecord(input: {
  bookingRef: string;
  paypalPayerEmail: string;
  paypalTransactionId: string;
}) {
  try {
    const updated = await db
      .update(paymentCheckouts)
      .set({
        paypalPayerEmail: input.paypalPayerEmail.trim(),
        paypalTransactionId: input.paypalTransactionId.trim().toUpperCase(),
        status: 'paypal_submitted',
      })
      .where(
        and(
          eq(paymentCheckouts.bookingRef, input.bookingRef),
          eq(paymentCheckouts.paymentChannel, 'paypal'),
          ne(paymentCheckouts.status, 'paid')
        )
      )
      .returning();

    return updated[0] || null;
  } catch (error) {
    console.error('Database update failed (submitPaypalReceiptRecord):', error);
    throw new Error('Failed to submit PayPal transaction reference.', { cause: error });
  }
}

export async function submitPayoneerReceiptRecord(input: {
  bookingRef: string;
  payoneerPayerEmail: string;
  payoneerTransactionId: string;
}) {
  try {
    const updated = await db
      .update(paymentCheckouts)
      .set({
        payoneerPayerEmail: input.payoneerPayerEmail.trim(),
        payoneerTransactionId: input.payoneerTransactionId.trim().toUpperCase(),
        status: 'payoneer_submitted',
      })
      .where(
        and(
          eq(paymentCheckouts.bookingRef, input.bookingRef),
          eq(paymentCheckouts.paymentChannel, 'payoneer'),
          ne(paymentCheckouts.status, 'paid')
        )
      )
      .returning();

    return updated[0] || null;
  } catch (error) {
    console.error('Database update failed (submitPayoneerReceiptRecord):', error);
    throw new Error('Failed to submit Payoneer transaction reference.', { cause: error });
  }
}

export async function submitRemittanceReceiptRecord(input: {
  bookingRef: string;
  remittanceProvider: string;
  remittanceSenderName: string;
  remittanceReference: string;
}) {
  try {
    const updated = await db
      .update(paymentCheckouts)
      .set({
        remittanceProvider: input.remittanceProvider.trim(),
        remittanceSenderName: input.remittanceSenderName.trim(),
        remittanceReference: input.remittanceReference.trim().toUpperCase(),
        status: 'remittance_submitted',
      })
      .where(
        and(
          eq(paymentCheckouts.bookingRef, input.bookingRef),
          eq(paymentCheckouts.paymentChannel, 'remittance'),
          ne(paymentCheckouts.status, 'paid')
        )
      )
      .returning();

    return updated[0] || null;
  } catch (error) {
    console.error('Database update failed (submitRemittanceReceiptRecord):', error);
    throw new Error('Failed to submit remittance transfer reference.', { cause: error });
  }
}

export async function getManualApprovalQueueRecords() {
  try {
    const rows = await db
      .select()
      .from(paymentCheckouts)
      .where(
        inArray(paymentCheckouts.paymentChannel, ['mpaisa', 'paypal', 'payoneer', 'remittance'])
      )
      .orderBy(desc(paymentCheckouts.createdAt), desc(paymentCheckouts.id));

    return rows.map((row) => {
      let guestInfo: CheckoutGuestInfo = {
        fullName: 'Tourist Guest',
        email: '',
        phone: '',
        country: 'Fiji',
      };
      try {
        guestInfo = JSON.parse(row.guestInfoJson);
      } catch {
        // fallback
      }
      return {
        sessionId: row.sessionId,
        bookingExternalId: row.bookingExternalId,
        bookingRef: row.bookingRef,
        listingId: row.listingId,
        listingName: row.listingName,
        locationName: row.locationName,
        optionSelected: row.optionSelected,
        startDate: row.startDate,
        endDate: row.endDate,
        timeSlot: row.timeSlot,
        adults: row.adults,
        children: row.children,
        paymentMethod: row.paymentMethod,
        paymentChannel: row.paymentChannel,
        totalPriceFjd: row.totalPriceFjd,
        amountDueTodayFjd: row.amountDueTodayFjd,
        balanceDueFjd: row.balanceDueFjd,
        mpaisaSenderPhone: row.mpaisaSenderPhone || '',
        mpaisaReceiptId: row.mpaisaReceiptId || '',
        paypalPayerEmail: row.paypalPayerEmail || '',
        paypalTransactionId: row.paypalTransactionId || '',
        payoneerPayerEmail: row.payoneerPayerEmail || '',
        payoneerTransactionId: row.payoneerTransactionId || '',
        remittanceProvider: row.remittanceProvider || '',
        remittanceSenderName: row.remittanceSenderName || '',
        remittanceReference: row.remittanceReference || '',
        status: row.status,
        guestName: guestInfo.fullName,
        guestEmail: guestInfo.email,
        guestPhone: guestInfo.phone,
        createdAt: row.createdAt.toISOString(),
        paidAt: row.paidAt ? row.paidAt.toISOString() : null,
      };
    });
  } catch (error) {
    console.error('Database query failed (getManualApprovalQueueRecords):', error);
    throw new Error('Failed to load payment verification queue.', { cause: error });
  }
}

export async function rejectMpaisaCheckoutRecord(bookingRef: string) {
  try {
    const updated = await db
      .update(paymentCheckouts)
      .set({ status: 'rejected' })
      .where(
        and(
          eq(paymentCheckouts.bookingRef, bookingRef),
          inArray(paymentCheckouts.paymentChannel, ['mpaisa', 'paypal', 'payoneer', 'remittance']),
          ne(paymentCheckouts.status, 'paid')
        )
      )
      .returning();
    return updated[0] || null;
  } catch (error) {
    console.error('Database update failed (rejectMpaisaCheckoutRecord):', error);
    throw new Error('Failed to reject payment.', { cause: error });
  }
}

export async function completePaidCheckoutAtomic(params: {
  sessionId: string;
  stripePaymentIntentId?: string | null;
}) {
  try {
    await ensureSeeded();
    const bankAccount = await getOwnerBankAccountRecord();
    const now = new Date();

    return await db.transaction(async (tx) => {
      // Atomic claim: transition pending -> paid so concurrent webhook & return verification never double-credit
      const claimed = await tx
        .update(paymentCheckouts)
        .set({
          status: 'paid',
          stripePaymentIntentId: params.stripePaymentIntentId ?? null,
          paidAt: now,
        })
        .where(
          and(
            eq(paymentCheckouts.sessionId, params.sessionId),
            ne(paymentCheckouts.status, 'paid'),
            ne(paymentCheckouts.status, 'rejected')
          )
        )
        .returning();

      let checkout = claimed[0];
      let newlyFulfilled = false;

      if (checkout) {
        newlyFulfilled = true;
      } else {
        const existingRows = await tx
          .select()
          .from(paymentCheckouts)
          .where(eq(paymentCheckouts.sessionId, params.sessionId))
          .limit(1);
        checkout = existingRows[0];
      }

      if (!checkout) {
        return null;
      }

      let guestInfo: CheckoutGuestInfo = {
        fullName: 'Tourist Guest',
        email: 'guest@fijihaps.com',
        phone: '+679 000 0000',
        country: 'International',
      };
      try {
        guestInfo = JSON.parse(checkout.guestInfoJson);
      } catch {
        // Fallback to defaults
      }

      const gross = checkout.totalPriceFjd;
      const isDonation =
        checkout.category === 'donation' || checkout.listingId === 'fijihaps-donation';
      const owner10Percent = isDonation ? gross : Math.round(gross * 0.10);
      const operatorShare = isDonation ? 0 : gross - owner10Percent;

      if (newlyFulfilled) {
        const insertedBooking = await tx
          .insert(bookings)
          .values({
            externalId: checkout.bookingExternalId,
            bookingRef: checkout.bookingRef,
            userId: checkout.userId ?? null,
            customerName: guestInfo.fullName || 'Tourist Guest',
            customerEmail: guestInfo.email || 'guest@fijihaps.com',
            listingName: checkout.listingName,
            locationName: checkout.locationName,
            optionSelected: checkout.optionSelected,
            startDate: checkout.startDate,
            endDate: checkout.endDate || checkout.timeSlot || 'Day',
            grossBookingFjd: gross,
            owner15PercentCutFjd: owner10Percent,
            operatorShareFjd: operatorShare,
            status: 'deposited_to_owner_bank',
            bankAccountTarget: `${bankAccount.bankName} (•••• ${bankAccount.accountNumber.slice(-4)})`,
            transferDate: now,
          })
          .onConflictDoNothing()
          .returning();

        if (insertedBooking.length > 0) {
          await tx
            .update(ownerBankAccounts)
            .set({
              totalPayoutsReceivedFjd: sql`${ownerBankAccounts.totalPayoutsReceivedFjd} + ${owner10Percent}`,
              lastTransferDate: now,
            })
            .where(eq(ownerBankAccounts.id, bankAccount.id));
        }
      }

      return {
        checkout,
        guestInfo,
        newlyFulfilled,
        owner10Percent,
        operatorShare,
      };
    });
  } catch (error) {
    console.error('Database transaction failed (completePaidCheckoutAtomic):', error);
    throw new Error('Failed to finalize paid booking.', { cause: error });
  }
}
