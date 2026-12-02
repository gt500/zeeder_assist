"use client";
import { switchTenant } from "@/app/(app)/switch-actions";

export default function TenantSwitcher({ tenants, current }: { tenants: { id: string; name: string }[]; current: string }) {
  return (
    <form action={switchTenant} className="switcher">
      <label htmlFor="tenant_id" className="sr">Dealership</label>
      <select id="tenant_id" name="tenant_id" defaultValue={current} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
    </form>
  );
}
