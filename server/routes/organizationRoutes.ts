import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db';
import { authenticate, requireRoles, asyncHandler } from '../middleware';
import { validateRequest } from '../middleware/validate';
import { recordAuditEvent } from '../audit';

/**
 * The signed-in user's own organization. Its name is the company name printed on asset
 * labels ("Property of …"), report headers and the dashboard.
 */
export const organizationRouter = Router();
organizationRouter.use(authenticate);

const UpdateOrganizationSchema = z.object({
  name: z.string().trim().min(2, 'Company name must be at least 2 characters').max(120, 'Company name is too long')
}).strict();

/**
 * PATCH /api/organization
 * Renames the caller's organization. Admins only; always scoped to the caller's own org.
 */
organizationRouter.patch(
  '/',
  requireRoles(['ADMIN']),
  validateRequest({ body: UpdateOrganizationSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const { orgId, userId: actorId, fullName: actorName, role } = req.auth!;
    const ipAddress = req.ip || req.socket.remoteAddress || '127.0.0.1';
    const name: string = req.body.name.replace(/\s+/g, ' ');

    const rows = await query<any>('SELECT `id`, `name` FROM `organizations` WHERE `id` = ? LIMIT 1;', [orgId]);
    const org = rows[0];
    if (!org) {
      res.status(404).json({ error: 'Organization not found.', code: 'ORG_NOT_FOUND' });
      return;
    }
    if (org.name === name) {
      res.json({ success: true, organization: { id: org.id, name } });
      return;
    }

    // Registration refuses duplicate company names, so a rename must too.
    const clash = await query<any>(
      'SELECT `id` FROM `organizations` WHERE LOWER(`name`) = ? AND `id` <> ? LIMIT 1;',
      [name.toLowerCase(), orgId]
    );
    if (clash.length > 0) {
      res.status(409).json({ error: 'Another organization already uses this name.', code: 'ORG_NAME_TAKEN' });
      return;
    }

    await withTransaction(async (tx) => {
      await tx('UPDATE `organizations` SET `name` = ? WHERE `id` = ?;', [name, orgId]);
      await recordAuditEvent(tx, {
        orgId,
        actorId,
        userName: actorName,
        role,
        action: 'UPDATE_ORGANIZATION',
        entityType: 'Organization',
        entityId: orgId,
        entityName: name,
        changes: { name: { from: org.name, to: name } },
        ipAddress
      });
    });

    res.json({ success: true, organization: { id: orgId, name } });
  })
);
