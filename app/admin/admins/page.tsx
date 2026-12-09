import { requireAdmin } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { listAdmins } from "@/lib/admin/data";
import { AdminManager } from "./admin-manager";

const PROTECTED_EMAIL = "new-programs@interviewkickstart.com";

export default async function AdminAdmins() {
  const ctx = await requireAdmin();
  await logAdmin(ctx.learnerId, "view_admins");

  const admins = await listAdmins();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">Admins</h1>
        <p className="mt-1 text-sm text-muted">
          Grant or revoke admin access. The primary admin is protected, and the last admin can never
          be removed.
        </p>
      </div>

      <AdminManager
        admins={admins}
        protectedEmail={PROTECTED_EMAIL}
        selfLearnerId={ctx.learnerId}
      />
    </div>
  );
}
