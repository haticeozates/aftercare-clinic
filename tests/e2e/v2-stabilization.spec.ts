import { expect, test, type Page } from "@playwright/test";

const password = process.env.E2E_LOCAL_TEST_PASSWORD ?? "local-test-password";

function activePlanStartDate() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
  return parts;
}

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("E-posta").fill(email);
  await page.getByLabel("Parola").fill(password);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/clinic$/);
}

test("secure link status follows create and rotate without a manual reload, and can be copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
  await login(page, "alpha-owner@example.test");
  await page.goto("/clinic/plans/new");
  await page.getByLabel("Danışan").selectOption({ label: "Synthetic Alpha Client One" });
  await page.getByLabel("İşlem").selectOption({ label: "Alpha Procedure One" });
  await page.getByLabel("Şablon").selectOption({ label: "Alpha Template One v1" });
  await page.getByLabel("Başlangıç tarihi").fill(activePlanStartDate());
  await page.getByRole("button", { name: "Plan oluştur" }).click();
  await expect(page).toHaveURL(/\/clinic\/plans\/[0-9a-f-]+$/);

  await expect(page.getByText("Aktif bağlantı yok")).toBeVisible();
  await page.getByRole("button", { name: "Güvenli bağlantı oluştur" }).click();
  const link = page.getByTestId("plain-secure-link");
  await expect(link).toHaveText(/\/care\/t\/[A-Za-z0-9_-]{43}$/);
  await expect(page.getByText("Aktif bağlantı yok")).toHaveCount(0);
  await expect(page.getByText(/Aktif bağlantı ·/)).toBeVisible();
  await expect(page.getByText(/yalnızca şimdi gösterilir/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Bağlantıyı kopyala" })).toBeVisible();
  const first = (await link.innerText()).trim();

  await page.getByRole("button", { name: "Bağlantıyı yenile" }).click();
  await page.getByRole("button", { name: "Evet, bağlantıyı yenile" }).click();
  await expect(link).not.toHaveText(first);
  await expect(page.getByText(/Aktif bağlantı ·/)).toBeVisible();
  const rotated = (await link.innerText()).trim();

  // Copy puts the currently displayed link on the clipboard.
  await page.getByRole("button", { name: "Bağlantıyı kopyala" }).click();
  await expect(page.getByText("Kopyalandı")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(rotated);

  // Revoke, then create again: the old rotated link must not reappear.
  await page.getByRole("button", { name: "Bağlantıyı iptal et" }).click();
  await page.getByRole("button", { name: "Evet, bağlantıyı iptal et" }).click();
  await expect(page.getByText("Aktif bağlantı yok")).toBeVisible();
  await expect(link).toHaveCount(0);
  await page.getByRole("button", { name: "Güvenli bağlantı oluştur" }).click();
  await expect(link).toHaveText(/\/care\/t\/[A-Za-z0-9_-]{43}$/);
  const recreated = (await link.innerText()).trim();
  expect(recreated).not.toBe(rotated);
  expect(recreated).not.toBe(first);
  await page.getByRole("button", { name: "Bağlantıyı kopyala" }).click();
  await expect(page.getByText("Kopyalandı")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(recreated);
});

test("staff cannot reach or submit template creation; owner can", async ({ page }) => {
  await login(page, "alpha-staff@example.test");
  await page.goto("/clinic/templates");
  await expect(page.getByRole("link", { name: "Yeni şablon" })).toHaveCount(0);
  await page.goto("/clinic/templates/new");
  await expect(page).toHaveURL(/\/unauthorized$/);
});

test("owner can open the new template form", async ({ page }) => {
  await login(page, "alpha-owner@example.test");
  await page.goto("/clinic/templates/new");
  await expect(page.getByRole("button", { name: "Taslak oluştur" })).toBeVisible();
});

test("calendar day headings never clip the today badge", async ({ page }) => {
  await login(page, "alpha-owner@example.test");
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/clinic/appointments?view=week");
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll(".booking-day-heading")].filter((heading) => {
        const day = heading.closest(".booking-day")?.getBoundingClientRect();
        const badge = heading.querySelector(".booking-today")?.getBoundingClientRect();
        return day && badge && badge.right > day.right + 1;
      }).length
    );
    expect(clipped).toBe(0);
  }
});
