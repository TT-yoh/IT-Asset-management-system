/**
 * Extended asset fields API round trip (migration 008).
 * Creates, reads and updates an asset through the HTTP API in an isolated
 * throwaway tenant that is removed afterwards.
 */
if (process.env.NODE_ENV !== 'test') {
  throw new Error('Test execution aborted: NODE_ENV must be set to "test" via cross-env');
}

import crypto from 'crypto';
import app from '../server/index';
import { query, closePool } from '../server/db';
import { seedTestTenant, SeedTestTenantResult } from './helpers';

let passed = 0;
let failed = 0;
let BASE_URL = '';
let tenant: SeedTestTenantResult | null = null;

async function step(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✅ PASS: ${name}`);
  } catch (err: any) {
    failed++;
    console.log(`  ❌ FAIL: ${name}`);
    console.log(`     ${err?.message || err}`);
  }
}

/** JSON text with object keys sorted: a JSON column does not preserve key order. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => x.localeCompare(y)))
      : v
  );
}

function assertEqual(actual: unknown, expected: unknown, label: string) {
  const a = canonical(actual);
  const e = canonical(expected);
  if (a !== e) throw new Error(`${label}: expected ${e}, got ${a}`);
}

function headers(extra: Record<string, string> = {}) {
  return {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    Cookie: `session_token=${tenant!.sessionToken}`,
    ...extra
  };
}

async function api(method: string, path: string, body?: any, extra: Record<string, string> = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: headers(extra),
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function fetchAsset(assetId: string) {
  const { status, data } = await api('GET', '/api/assets');
  if (status !== 200) throw new Error(`GET /api/assets returned ${status}: ${JSON.stringify(data)}`);
  const row = (data.assets as any[]).find((a) => a.id === assetId);
  if (!row) throw new Error('asset not returned by GET /api/assets');
  return row;
}

const parseSpecs = (raw: any) => (typeof raw === 'string' ? JSON.parse(raw) : raw);

async function main() {
  console.log('🧾 Running Extended Asset Fields Tests...\n');
  const server = app.listen(0);
  BASE_URL = `http://127.0.0.1:${(server.address() as any).port}`;

  const assetId = `ast-ext-${crypto.randomBytes(4).toString('hex')}`;
  const otherTenantDept = { id: '' };
  let otherTenant: SeedTestTenantResult | null = null;

  try {
    tenant = await seedTestTenant({ prefix: 'ext' });
    otherTenant = await seedTestTenant({ prefix: 'ext2' });
    otherTenantDept.id = otherTenant.departmentId;
    tenant.registerId('asset', assetId);
    const suffix = assetId.slice(-8).toUpperCase();

    await step('1. Create stores sourcing, ownership and category-specific details', async () => {
      const { status, data } = await api(
        'POST',
        '/api/assets',
        {
          id: assetId,
          name: 'Extended Fields Laptop',
          assetCode: `EXT-LPT-${suffix}`,
          serialNumber: `SN-EXT-${suffix}`,
          categoryId: 'cat-lap',
          categoryName: 'Laptops & Ultrabooks',
          branchId: tenant!.branchId,
          manufacturer: '  Dell  ',
          supplier: 'Acme IT Supplies',
          invoiceNumber: 'INV-2026-00412',
          locationDetail: '2nd floor, desk 14',
          departmentId: tenant!.departmentId,
          ownershipType: 'leased',
          leaseEndDate: '2028-06-30',
          specs: { cpu: 'Intel Core i7', ramGb: '32', diskEncrypted: true, rackPosition: 'not for laptops', junk: 'x' }
        },
        { 'Idempotency-Key': `ext-create-${suffix}` }
      );
      if (status !== 201 && status !== 200) throw new Error(`create returned ${status}: ${JSON.stringify(data)}`);

      const row = await fetchAsset(assetId);
      assertEqual(row.manufacturer, 'Dell', 'manufacturer is trimmed');
      assertEqual(row.supplier, 'Acme IT Supplies', 'supplier');
      assertEqual(row.invoice_number, 'INV-2026-00412', 'invoice number');
      assertEqual(row.location_detail, '2nd floor, desk 14', 'location detail');
      assertEqual(row.department_id, tenant!.departmentId, 'department id');
      if (!row.department_name) throw new Error('department name should be filled in from the database');
      assertEqual(row.ownership_type, 'LEASED', 'ownership type is normalised');
      assertEqual(String(row.lease_end_date).slice(0, 10), '2028-06-30', 'lease end date');
      assertEqual(parseSpecs(row.specs), { cpu: 'Intel Core i7', ramGb: 32, diskEncrypted: true }, 'specs are filtered and coerced');
    });

    await step('2. Update keeps fields that are not sent and changes the ones that are', async () => {
      const before = await fetchAsset(assetId);
      const { status, data } = await api('PUT', `/api/assets/${assetId}`, {
        baseVersion: before.version,
        supplier: 'New Supplier Ltd',
        specs: { cpu: 'Intel Core i9', ramGb: 64 }
      });
      if (status !== 200) throw new Error(`update returned ${status}: ${JSON.stringify(data)}`);

      const row = await fetchAsset(assetId);
      assertEqual(row.supplier, 'New Supplier Ltd', 'supplier changed');
      assertEqual(row.manufacturer, 'Dell', 'manufacturer kept');
      assertEqual(row.department_id, tenant!.departmentId, 'department kept');
      assertEqual(row.ownership_type, 'LEASED', 'ownership kept');
      assertEqual(parseSpecs(row.specs), { cpu: 'Intel Core i9', ramGb: 64 }, 'specs replaced');
    });

    await step('2b. Editing the purchase date saves it; an invalid date keeps the old one', async () => {
      let before = await fetchAsset(assetId);
      let res = await api('PUT', `/api/assets/${assetId}`, { baseVersion: before.version, purchaseDate: '2026-05-15' });
      if (res.status !== 200) throw new Error(`update returned ${res.status}: ${JSON.stringify(res.data)}`);
      assertEqual(String((await fetchAsset(assetId)).purchase_date).slice(0, 10), '2026-05-15', 'purchase date changed');

      before = await fetchAsset(assetId);
      res = await api('PUT', `/api/assets/${assetId}`, { baseVersion: before.version, purchaseDate: 'not-a-date' });
      if (res.status !== 200) throw new Error(`update returned ${res.status}: ${JSON.stringify(res.data)}`);
      assertEqual(String((await fetchAsset(assetId)).purchase_date).slice(0, 10), '2026-05-15', 'invalid date ignored');
    });

    await step('3. Switching to owned clears the lease date; empty values clear fields', async () => {
      const before = await fetchAsset(assetId);
      const { status, data } = await api('PUT', `/api/assets/${assetId}`, {
        baseVersion: before.version,
        ownershipType: 'OWNED',
        departmentId: '',
        invoiceNumber: ''
      });
      if (status !== 200) throw new Error(`update returned ${status}: ${JSON.stringify(data)}`);

      const row = await fetchAsset(assetId);
      assertEqual(row.ownership_type, 'OWNED', 'ownership');
      assertEqual(row.lease_end_date, null, 'lease end cleared');
      assertEqual(row.department_id, null, 'department cleared');
      assertEqual(row.department_name, null, 'department name cleared');
      assertEqual(row.invoice_number, null, 'invoice cleared');
    });

    await step('4. Changing category drops details that no longer apply', async () => {
      const before = await fetchAsset(assetId);
      const { status, data } = await api('PUT', `/api/assets/${assetId}`, {
        baseVersion: before.version,
        categoryId: 'cat-mon',
        categoryName: 'Monitors & AV Conferencing'
      });
      if (status !== 200) throw new Error(`update returned ${status}: ${JSON.stringify(data)}`);
      const row = await fetchAsset(assetId);
      assertEqual(row.specs, null, 'laptop specs removed for a monitor');
    });

    await step('5. A department from another organization is rejected', async () => {
      const before = await fetchAsset(assetId);
      const { status, data } = await api('PUT', `/api/assets/${assetId}`, {
        baseVersion: before.version,
        departmentId: otherTenantDept.id
      });
      assertEqual(status, 400, 'status');
      assertEqual(data?.code, 'INVALID_DEPARTMENT', 'error code');
      const row = await fetchAsset(assetId);
      assertEqual(row.department_id, null, 'department unchanged');
    });

    await step('6. An asset created without the new fields gets safe defaults', async () => {
      const plainId = `${assetId}-plain`;
      tenant!.registerId('asset', plainId);
      const { status, data } = await api(
        'POST',
        '/api/assets',
        {
          id: plainId,
          name: 'Plain Asset',
          assetCode: `EXT-GEN-${suffix}`,
          serialNumber: `SN-PLAIN-${suffix}`,
          categoryId: 'cat-periph',
          categoryName: 'Docks, Keyboards & Accessories',
          branchId: tenant!.branchId
        },
        { 'Idempotency-Key': `ext-plain-${suffix}` }
      );
      if (status !== 201 && status !== 200) throw new Error(`create returned ${status}: ${JSON.stringify(data)}`);
      const row = await fetchAsset(plainId);
      assertEqual(row.ownership_type, 'OWNED', 'default ownership');
      assertEqual(row.manufacturer, null, 'manufacturer empty');
      assertEqual(row.specs, null, 'specs empty');
    });

    await step('7. Bulk import without tags issues company-sequence tags and the 36-month book value', async () => {
      const { status, data } = await api(
        'POST',
        '/api/assets/bulk',
        {
          assets: [
            { name: 'Bulk Laptop One', categoryId: 'cat-lap', categoryName: 'Laptops & Ultrabooks', branchId: tenant!.branchId, serialNumber: `SN-BLK1-${suffix}`, purchaseCost: 900, purchaseDate: '2020-01-01' },
            { name: 'Bulk Laptop Two', categoryId: 'cat-lap', categoryName: 'Laptops & Ultrabooks', branchId: tenant!.branchId, serialNumber: `SN-BLK2-${suffix}`, purchaseCost: 600, purchaseDate: '2020-01-01' }
          ]
        },
        { 'Idempotency-Key': `ext-bulk-${suffix}` }
      );
      if (status !== 201 && status !== 200) throw new Error(`bulk returned ${status}: ${JSON.stringify(data)}`);
      const list = await api('GET', '/api/assets');
      const rows = (list.data.assets as any[]).filter((a) => a.name.startsWith('Bulk Laptop'));
      rows.forEach((r) => tenant!.registerId('asset', r.id));
      assertEqual(rows.length, 2, 'both rows imported');
      const tags = rows.map((r) => r.asset_code);
      if (!tags.every((t) => /^[A-Z0-9]{2,5}-LPT-\d{5}$/.test(t))) throw new Error(`tags not in company sequence: ${tags.join(', ')}`);
      if (new Set(tags).size !== 2) throw new Error(`tags not unique: ${tags.join(', ')}`);
      // Bought over 36 months ago: fully depreciated to the 10% residual value.
      assertEqual(rows.map((r) => Number(r.current_value)).sort((a, b) => a - b), [60, 90], 'book values');
    });

    await step('8. A checkout can move the asset to the recipient\'s branch; a foreign branch is refused', async () => {
      const plainId = `${assetId}-plain`;
      const branch = await api('POST', '/api/branches', { name: `Ext Second Branch ${suffix}`, code: `X2-${suffix.slice(0, 4)}`, city: 'Gweru', country: 'Zimbabwe' });
      if (branch.status !== 201 && branch.status !== 200) throw new Error(`branch create returned ${branch.status}: ${JSON.stringify(branch.data)}`);
      const secondBranchId = branch.data?.id || branch.data?.branch?.id;
      if (!secondBranchId) throw new Error(`no branch id returned: ${JSON.stringify(branch.data)}`);
      tenant!.registerId('branch', secondBranchId);

      const refused = await api('POST', '/api/checkouts', { assetId: plainId, checkedOutToUserId: tenant!.adminUser.id, targetBranchId: otherTenant!.branchId }, { 'Idempotency-Key': `ext-chk-bad-${suffix}` });
      assertEqual(refused.status, 400, 'foreign branch status');
      assertEqual(refused.data?.code, 'INVALID_BRANCH', 'foreign branch code');
      assertEqual((await fetchAsset(plainId)).assigned_to_user_id, null, 'nothing assigned after refusal');

      const moved = await api('POST', '/api/checkouts', { assetId: plainId, checkedOutToUserId: tenant!.adminUser.id, targetBranchId: secondBranchId }, { 'Idempotency-Key': `ext-chk-ok-${suffix}` });
      if (moved.status !== 201) throw new Error(`checkout returned ${moved.status}: ${JSON.stringify(moved.data)}`);
      tenant!.registerId('checkout', moved.data.id);
      const row = await fetchAsset(plainId);
      assertEqual(row.branch_id, secondBranchId, 'asset moved to the recipient branch');
      assertEqual(row.assigned_to_user_id, tenant!.adminUser.id, 'asset assigned');
      assertEqual(row.usage_type, null, 'a device with a person has no shared/storage usage');

      const returned = await api('POST', `/api/checkouts/${moved.data.id}/return`, { returnCondition: 'GOOD' }, { 'Idempotency-Key': `ext-ret-${suffix}` });
      if (returned.status !== 200) throw new Error(`return returned ${returned.status}: ${JSON.stringify(returned.data)}`);
      const back = await fetchAsset(plainId);
      assertEqual([back.usage_type, back.department_id], ['STORAGE', null], 'a returned device goes back into storage with no department');
    });

    await step('9. Shared with no department means the whole branch; storage clears the department', async () => {
      const sharedId = `${assetId}-shared`;
      tenant!.registerId('asset', sharedId);
      const created = await api(
        'POST',
        '/api/assets',
        {
          id: sharedId,
          name: 'Reception PC',
          assetCode: `EXT-DSK-${suffix}`,
          serialNumber: `SN-SHR-${suffix}`,
          categoryId: 'cat-desk',
          categoryName: 'Desktops & Workstations',
          branchId: tenant!.branchId,
          usageType: 'SHARED',
          locationDetail: 'Front counter'
        },
        { 'Idempotency-Key': `ext-shared-${suffix}` }
      );
      if (created.status !== 201 && created.status !== 200) throw new Error(`create returned ${created.status}: ${JSON.stringify(created.data)}`);
      let row = await fetchAsset(sharedId);
      assertEqual([row.usage_type, row.department_id], ['SHARED', null], 'shared by the whole branch');

      let res = await api('PUT', `/api/assets/${sharedId}`, { baseVersion: row.version, departmentId: tenant!.departmentId });
      if (res.status !== 200) throw new Error(`update returned ${res.status}: ${JSON.stringify(res.data)}`);
      row = await fetchAsset(sharedId);
      assertEqual([row.usage_type, row.department_id], ['SHARED', tenant!.departmentId], 'shared by one department');

      res = await api('PUT', `/api/assets/${sharedId}`, { baseVersion: row.version, usageType: 'STORAGE', departmentId: tenant!.departmentId });
      if (res.status !== 200) throw new Error(`update returned ${res.status}: ${JSON.stringify(res.data)}`);
      row = await fetchAsset(sharedId);
      assertEqual([row.usage_type, row.department_id, row.location_detail], ['STORAGE', null, 'Front counter'], 'a spare serves no department');
    });
  } finally {
    if (tenant) await query('DELETE FROM `asset_tag_counters` WHERE `org_id` = ?;', [tenant.orgId]).catch(() => undefined);
    if (tenant) await tenant.teardown().catch((err: any) => console.warn('Teardown notice:', err?.message));
    if (otherTenant) await otherTenant.teardown().catch((err: any) => console.warn('Teardown notice:', err?.message));
    await new Promise((resolve) => server.close(resolve));
  }

  console.log('\n==========================================');
  console.log(`Extended Asset Fields Summary: ${passed} Passed, ${failed} Failed`);
  console.log('==========================================\n');

  await closePool().catch(() => undefined);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Extended asset fields test crashed:', err);
  process.exit(1);
});
