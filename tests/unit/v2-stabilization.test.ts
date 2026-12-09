import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hasPermission } from "@/lib/authorization";
import { buildCareLinkUrl, resolveTrustedLinkOrigin } from "@/lib/secure-links";

const TOKEN = "Abc_123-xyz";

describe("secure link URL", () => {
  it("builds a full URL only from trusted server configuration", () => {
    const origin = resolveTrustedLinkOrigin({ AFTERCARE_PUBLIC_SITE_URL: "https://clinic.example" });
    expect(buildCareLinkUrl(TOKEN, origin)).toBe(`https://clinic.example/care/t/${TOKEN}`);
  });

  it("prefers the public site URL, then the loopback app origin", () => {
    expect(resolveTrustedLinkOrigin({ PHASE11_APP_ORIGIN: "http://127.0.0.1:3118" })).toBe("http://127.0.0.1:3118");
    expect(
      resolveTrustedLinkOrigin({ AFTERCARE_PUBLIC_SITE_URL: "https://a.example", PHASE11_APP_ORIGIN: "http://127.0.0.1:3118" })
    ).toBe("https://a.example");
  });

  it("rejects insecure, credentialed or path-bearing origins and falls back to a path", () => {
    for (const bad of ["http://evil.example", "https://u:p@a.example", "https://a.example/x", "javascript:alert(1)", ""]) {
      expect(resolveTrustedLinkOrigin({ AFTERCARE_PUBLIC_SITE_URL: bad })).toBeNull();
    }
    expect(buildCareLinkUrl(TOKEN, null)).toBe(`/care/t/${TOKEN}`);
  });

  it("never trusts request headers and never logs tokens", () => {
    const service = readFileSync("lib/secure-links/service.ts", "utf8");
    const actions = readFileSync("lib/secure-links/actions.ts", "utf8");
    expect(service).not.toMatch(/headers\(\)|x-forwarded|console\./i);
    expect(actions).not.toMatch(/console\./);
  });

  it("refreshes the plan page after create, rotate and revoke", () => {
    const actions = readFileSync("lib/secure-links/actions.ts", "utf8");
    expect(actions.match(/revalidatePath\(/g)?.length).toBeGreaterThanOrEqual(2);
    expect(actions).toMatch(/createOrRotateSecureLink[\s\S]*revalidatePath/);
  });
});

describe("template creation authority", () => {
  it("staff cannot create or update templates; owners and admins can", () => {
    expect(hasPermission({ organizationId: "o", roleKey: "staff", status: "active" } as never, "template.create")).toBe(false);
    expect(hasPermission({ organizationId: "o", roleKey: "staff", status: "active" } as never, "template.update")).toBe(false);
    expect(hasPermission({ organizationId: "o", roleKey: "organization_admin", status: "active" } as never, "template.create")).toBe(true);
    expect(hasPermission({ organizationId: "o", roleKey: "organization_owner", status: "active" } as never, "template.create")).toBe(true);
  });

  it("guards the new-template page and the create path on the server", () => {
    expect(readFileSync("app/clinic/templates/new/page.tsx", "utf8")).toMatch(/requireOrganizationPermission\("template\.create"\)/);
    expect(readFileSync("lib/templates/service.ts", "utf8")).toMatch(/insertTemplateFromForm[\s\S]*?requireOrganizationPermission\("template\.create"\)/);
  });

  it("does not turn permission redirects into form errors", () => {
    expect(readFileSync("lib/templates/actions.ts", "utf8")).toMatch(/unstable_rethrow\(error\)/);
  });
});

describe("demo copy", () => {
  it("avoids placeholder wording in portal-facing demo data", () => {
    const sql = readFileSync("supabase/demo/phase9b-demo.sql", "utf8");
    expect(sql).not.toMatch(/Merkez tarafından belirlenecek|yapılandırılmış temsili|Temsili demo fotoğraf/);
  });
});
