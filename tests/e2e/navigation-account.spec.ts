import { expect, test } from "@playwright/test";

test("menu navigation keeps a confirmed account and its photo during revalidation", async ({ page }) => {
  let mode: 'active' | 'slow' | 'revoked' = 'active';
  let release!: () => void;
  const slow = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/v1/auth/me/", async route => {
    const state = mode;
    if (state === 'slow') await slow;
    if (state === 'revoked') return route.fulfill({status:403, json:{detail:"Session revoked"}});
    return route.fulfill({json:{id:"member",display_name:"Amani",locale:"en",email:"reader@example.test"}});
  });
  await page.route("**/api/v1/auth/photo/", route => route.fulfill({
    contentType:"image/webp",body:Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA","base64"),
  }));
  await page.goto("/");
  const bar = page.locator(".topbar");
  const avatar = bar.locator(".account .uf-avatar img");
  await expect(avatar).toBeVisible();
  await page.evaluate(() => {
    document.body.dataset.lostIdentity = "no";
    new MutationObserver(() => {
      if (document.querySelector(".topbar [data-open-login]") || !document.querySelector(".topbar .uf-avatar img"))
        document.body.dataset.lostIdentity = "yes";
    }).observe(document.body,{subtree:true,childList:true});
  });
  mode = 'slow';
  const checking = page.waitForRequest("**/api/v1/auth/me/");
  const done = page.waitForResponse("**/api/v1/auth/me/");
  try {
    await page.locator('#eden-sidebar a[href="/about"]').click();
    await checking;
    await expect(page).toHaveURL(/\/about\/?$/);
    await expect(avatar).toBeVisible();
    await expect(bar.locator("[data-open-login]")).toHaveCount(0);
    await expect(page.locator("body")).toHaveAttribute("data-lost-identity","no");
  } finally { release(); }
  await done;
  await expect(avatar).toBeVisible();
  mode = 'revoked';
  await page.locator('#eden-sidebar a[href="/education"]').click();
  await expect(bar.locator("[data-open-login]")).toBeVisible();
  await expect(avatar).toHaveCount(0);
});

test("installation stays visible beside collection search and shows the installed state", async ({ page }) => {
  await page.goto("/");
  const install = page.locator(".topbar [data-install-app]");
  for (const width of [320,390,768,1050,1051,1250,1440]) {
    await page.setViewportSize({width,height:850});
    await expect(install.locator("span")).toBeVisible();
    await expect(install).toBeInViewport({ratio:1});
    await expect.poll(async () => page.locator(".global-search").evaluate(el => {
      const a = el.getBoundingClientRect();
      const b = el.nextElementSibling!.getBoundingClientRect();
      return b.left >= a.right - 0.5 && b.left - a.right < 30 && Math.abs(b.y+b.height/2-a.y-a.height/2) < 4;
    })).toBe(true);
  }
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(install).toHaveText("Installed");
  await install.click();
  await expect(page.getByRole("dialog")).toContainText("already using");
});
