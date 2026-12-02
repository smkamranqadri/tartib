/**
 * Re-runs the UI checks slices 23, 24 and 25 proved once and then threw away, and since
 * 2026-09-22 the fixes after v2.0 (F1, F2) and slices 31 to 34, 36 and 37.
 *
 *     TARTIB_PASSWORD=... node frontend/tools/ui/check.mjs [--url http://localhost:8000] [--head]
 *
 * Every slice so far built a harness like this in a scratch directory and binned it, so nothing
 * could re-run an earlier slice's checks. That is how slice 24's conflict strip reached a phone
 * 430px wide: its own checks never had a conflict on screen, and slice 25's harness was the
 * first thing able to look. This one is committed, so slice 27 can run slice 23's checks.
 *
 * It needs the app running (docker compose up -d --build) and the password in the environment.
 * It creates its own items through the API and deletes them again, so it can run against a
 * database you care about -- but it is a check, not a test fixture: point it at local.
 */
import { chromium } from "playwright-core";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
};
const URL = arg("url", process.env.TARTIB_URL || "http://localhost:8000");
const PASSWORD = process.env.TARTIB_PASSWORD;
const HEADED = process.argv.includes("--head");
const PHONE = { width: 390, height: 844 };
const DESIGN_EXPORTS = process.env.SPACE_DESCRIPTION_UI_EXPORT_DIR;

const results = [];
const record = (id, ok, note = "") => {
  results.push({ id, ok, note });
  console.log(`${ok ? "  ok" : "FAIL"}  ${id}${note ? `  -- ${note}` : ""}`);
};
/** A check that throws is a failed check, not a crashed run: the rest still tell you something. */
async function check(id, fn) {
  try {
    const note = await fn();
    record(id, true, note || "");
  } catch (e) {
    record(id, false, String(e.message || e).split("\n")[0].slice(0, 160));
  }
}

const srgb = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]) =>
  0.2126 * srgb(r / 255) + 0.7152 * srgb(g / 255) + 0.0722 * srgb(b / 255);
const contrast = (a, b) => {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};
const rgb = (s) => s.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);

/** The api, as the app itself calls it: same cookie, same origin. */
const api = (page, method, path, body) =>
  page.evaluate(
    ([m, p, b]) =>
      fetch(p, {
        method: m,
        headers: b ? { "Content-Type": "application/json" } : undefined,
        body: b ? JSON.stringify(b) : undefined,
      }).then((r) => (r.status === 204 ? null : r.json())),
    [method, path, body ?? null],
  );

async function createSpace(page, name, madeSpaces) {
  const result = await api(page, "POST", "/api/spaces", { name });
  if (result?.name !== name) throw new Error(`space creation failed: ${result?.detail ?? "unexpected response"}`);
  madeSpaces.push(name);
  return result;
}

async function main() {
  if (!PASSWORD) throw new Error("TARTIB_PASSWORD is not set");
  const browser = await chromium.launch({ channel: "chrome", headless: !HEADED });
  const context = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const made = [];
  const madeSpaces = [];

  try {
    await page.goto(URL);
    await page.fill('input[type="password"]', PASSWORD);
    await page.click('button[type="submit"]');
    // nav.pills is the desktop nav and is present but zero-height on a phone; .app is the shell.
    await page.waitForSelector(".app", { timeout: 15000 });
    if (await page.locator('input[type="password"]').count()) throw new Error("login failed");

    const spaces = (await api(page, "GET", "/api/spaces")).spaces;
    const space = spaces.find((s) => s && s !== "Unfiled") || spaces[0];
    const note = await api(page, "POST", "/api/items", {
      shape: "note",
      space,
      text: "UI check note\n\nA **bold** word and a second line.",
    });
    made.push(note.id);
    // A star only renders on a task row (ItemRow: `isTask && editable`), so the offline-edit
    // check needs one of each.
    const task = await api(page, "POST", "/api/items", {
      shape: "task",
      space,
      text: "UI check task",
      due: new Date(Date.now() + 864e5).toISOString().slice(0, 10),
    });
    made.push(task.id);

    // --- slice 23: the UI language ---
    await check("S23 body text clears 4.5:1 on its own surface", async () => {
      await page.goto(`${URL}/items/${note.id}`);
      await page.waitForSelector(".item, main");
      const pair = await page.evaluate(() => {
        const el = document.querySelector("main p, main .item, main");
        const bgOf = (n) => {
          for (let e = n; e; e = e.parentElement) {
            const c = getComputedStyle(e).backgroundColor;
            if (c && !c.startsWith("rgba(0, 0, 0, 0)")) return c;
          }
          return getComputedStyle(document.body).backgroundColor;
        };
        return [getComputedStyle(el).color, bgOf(el)];
      });
      const ratio = contrast(rgb(pair[0]), rgb(pair[1]));
      if (ratio < 4.5) throw new Error(`${ratio.toFixed(2)}:1`);
      return `${ratio.toFixed(2)}:1`;
    });

    await check("S23 muted text clears 4.5:1", async () => {
      const ratios = await page.evaluate(() => {
        const bgOf = (n) => {
          for (let e = n; e; e = e.parentElement) {
            const c = getComputedStyle(e).backgroundColor;
            if (c && !c.startsWith("rgba(0, 0, 0, 0)")) return c;
          }
          return getComputedStyle(document.body).backgroundColor;
        };
        return [...document.querySelectorAll(".muted")]
          .slice(0, 8)
          .map((el) => [getComputedStyle(el).color, bgOf(el)]);
      });
      if (!ratios.length) return "no muted text on this screen";
      const worst = Math.min(...ratios.map(([c, b]) => contrast(rgb(c), rgb(b))));
      if (worst < 4.5) throw new Error(`worst ${worst.toFixed(2)}:1`);
      return `worst ${worst.toFixed(2)}:1`;
    });

    // --- slice 22/25: the phone ---
    await check("S22 no horizontal scroll at 390px", async () => {
      for (const path of ["/", "/inbox", "/spaces", `/items/${note.id}`]) {
        await page.goto(URL + path);
        await page.waitForTimeout(250);
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        if (over > 1) throw new Error(`${path} overflows by ${over}px`);
      }
      // The page clips horizontal overflow, so a control pushed off the side scrolls nothing and
      // the check above cannot see it. A space's header held four and lost Delete that way.
      await page.goto(`${URL}/spaces/${space}`);
      await page.locator(".title-actions").waitFor({ timeout: 8000 });
      const off = await page.evaluate(() =>
        [...document.querySelectorAll(".title-actions button")]
          .filter((b) => b.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
          .map((b) => b.textContent.trim()),
      );
      if (off.length) throw new Error(`off screen on a space: ${off.join(", ")}`);
      return "4 screens, and a space's controls on screen";
    });

    await check("S22 tap targets reach 44px", async () => {
      await page.goto(`${URL}/inbox`);
      await page.waitForTimeout(400);
      const small = await page.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll("button, a, input[type=checkbox], .tap-box")) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const box = el.closest(".tap-box") || el;
          const b = box.getBoundingClientRect();
          if (Math.min(b.width, b.height) < 44)
            out.push(`${el.tagName.toLowerCase()} ${Math.round(b.width)}x${Math.round(b.height)}`);
        }
        return out.slice(0, 4);
      });
      if (small.length) throw new Error(small.join(", "));
      return "none under 44px";
    });

    // --- slice 24: presentation and the editor you tap into ---
    await check("S24 markdown renders as markup, not asterisks", async () => {
      await page.goto(`${URL}/items/${note.id}`);
      await page.waitForSelector("strong, .markdown", { timeout: 8000 });
      const bold = await page.locator("strong", { hasText: "bold" }).count();
      if (!bold) throw new Error("no <strong> for **bold**");
      return "<strong> present";
    });

    await check("S24 tapping the text opens the editor", async () => {
      await page.goto(`${URL}/items/${note.id}`);
      await page.waitForSelector("strong, .markdown", { timeout: 8000 });
      const target = page.locator(".markdown, main p").first();
      // The ask bar and the tab bar are fixed over the foot of a list, and force:true still
      // dispatches at the element's coordinates. dispatchEvent is what lands (knowledge, s25).
      await target.dispatchEvent("click");
      await page.waitForSelector(".cm-content, textarea", { timeout: 8000 });
      return "editor open";
    });

    // --- slice 25: offline ---
    await check("S25 a cold start offline still shows data", async () => {
      await page.goto(`${URL}/`);
      await page.waitForTimeout(1200); // let the worker cache the api responses
      const fresh = await context.newPage();
      await context.setOffline(true);
      try {
        await fresh.goto(`${URL}/`);
        await fresh.waitForTimeout(1500);
        const text = await fresh.evaluate(() => document.body.innerText);
        if (/Can't reach Tartib|Failed to fetch/i.test(text)) throw new Error("screen is an error");
        if (!/ago|offline/i.test(text)) throw new Error("no line saying how old this is");
        return "data and a stale line";
      } finally {
        await context.setOffline(false);
        await fresh.close();
      }
    });

    await check("S25 an edit made offline says it is waiting", async () => {
      // The star lives on a row, not on the item page. Exact labels: "Start session" also
      // contains "tar", which a looser locator happily matched.
      await page.goto(`${URL}/inbox/recent`);
      await page.waitForSelector(".item-row, main", { timeout: 8000 });
      await page.waitForTimeout(600);
      await context.setOffline(true);
      try {
        const star = page.locator('[aria-label="Star"], [aria-label="Unstar"]').first();
        // A check that cannot find its control has checked nothing. Saying "ok" here is how a
        // suite quietly stops testing what it claims to.
        if (!(await star.count())) throw new Error("no star control on the recent list");
        await star.dispatchEvent("click");
        await page.waitForTimeout(800);
        const text = await page.evaluate(() => document.body.innerText);
        if (!/waiting to send/i.test(text)) throw new Error("no 'waiting to send'");
        return "queued and said so";
      } finally {
        await context.setOffline(false);
        await page.waitForTimeout(1200); // let the queue drain before the next check
      }
    });

    await check("QA-SN-R1 NO-09 offline text edits merge; thought replays once in order", async () => {
      const created = await api(page, "POST", "/api/items", { shape: "note", space, text: `QA offline ${Date.now()}` });
      made.push(created.id);
      await page.goto(`${URL}/items/${created.id}`);
      await page.locator(".text-body .md").waitFor({ timeout: 8000 });
      await page.locator(".text-body .md").click();
      const editor = page.locator(".cm-content");
      await editor.waitFor({ timeout: 8000 });
      const queue = () => page.evaluate(() => new Promise((resolve, reject) => {
        const open = indexedDB.open("tartib", 2);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("pending-edits", "readonly");
          const req = tx.objectStore("pending-edits").getAll();
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
          tx.oncomplete = () => db.close();
        };
      }));
      await context.setOffline(true);
      try {
        await page.keyboard.press("Control+A");
        await page.keyboard.type(`QA offline edit one ${created.id}`);
        await page.getByText("waiting to send").waitFor({ timeout: 8000 });
        await page.keyboard.press("Control+A");
        await page.keyboard.type(`QA offline edit two ${created.id}`);
        await page.waitForTimeout(2200);
        const thoughtBox = page.getByRole("textbox", { name: "New thought" });
        await thoughtBox.fill(`QA offline thought ${created.id}`);
        await page.locator(".thought-add button").click();
        const pendingThought = page.locator(".thoughts li").filter({ hasText: `QA offline thought ${created.id}` });
        await pendingThought.waitFor({ timeout: 8000 });
        if (!(await pendingThought.getByText("waiting to send").count())) throw new Error("thought did not show waiting state");
        const queued = await queue();
        const edits = queued.filter((x) => x.item_id === created.id && x.kind === "edit");
        const thoughts = queued.filter((x) => x.item_id === created.id && x.kind === "thought");
        if (edits.length !== 1 || edits[0].edit.text !== `QA offline edit two ${created.id}`) throw new Error(`text edits did not merge: ${JSON.stringify(edits)}`);
        if (thoughts.length !== 1 || thoughts[0].body !== `QA offline thought ${created.id}`) throw new Error(`thought was not queued: ${JSON.stringify(thoughts)}`);
        const order = [];
        const record = (req) => {
          const u = new globalThis.URL(req.url());
          if (u.pathname === `/api/items/${created.id}` && req.method() === "PATCH") order.push("edit");
          if (u.pathname === `/api/items/${created.id}/thoughts` && req.method() === "POST") order.push("thought");
        };
        page.on("request", record);
        await context.setOffline(false);
        for (let i = 0; i < 40 && (await queue()).some((x) => x.item_id === created.id); i++) await page.waitForTimeout(250);
        page.off("request", record);
        const remaining = (await queue()).filter((x) => x.item_id === created.id);
        if (remaining.length) throw new Error(`queue did not drain: ${JSON.stringify(remaining)}`);
        const final = await api(page, "GET", `/api/items/${created.id}`);
        const log = await api(page, "GET", `/api/items/${created.id}/thoughts`);
        if (final.raw_text !== `QA offline edit two ${created.id}` || log.thoughts.filter((t) => t.body === `QA offline thought ${created.id}`).length !== 1) throw new Error("replay did not preserve merged text and exactly one thought");
        if (order.indexOf("edit") < 0 || order.indexOf("thought") < 0 || order.indexOf("edit") > order.indexOf("thought")) throw new Error(`replay order ${JSON.stringify(order)}`);
        await page.evaluate(() => { window.dispatchEvent(new Event("online")); window.dispatchEvent(new Event("pageshow")); });
        await page.waitForTimeout(500);
        const repeated = await api(page, "GET", `/api/items/${created.id}/thoughts`);
        if (repeated.thoughts.filter((t) => t.body === `QA offline thought ${created.id}`).length !== 1) throw new Error("reconnect replay duplicated the thought");
        return "two text writes merged to one queue entry; text then thought replayed once and queue drained";
      } finally {
        await context.setOffline(false);
      }
    });

    await check("QA-SN-R1 NO-10 second-device edits retain conflict; Reload theirs and Keep mine resolve", async () => {
      const reloadItem = await api(page, "POST", "/api/items", { shape: "note", space, text: `QA reload base ${Date.now()}` });
      const keepItem = await api(page, "POST", "/api/items", { shape: "note", space, text: `QA keep base ${Date.now()}` });
      made.push(reloadItem.id, keepItem.id);
      for (const item of [reloadItem, keepItem]) {
        await page.goto(`${URL}/items/${item.id}`);
        await page.locator(".text-body .md").waitFor({ timeout: 8000 });
      }
      const secondary = await browser.newContext();
      const other = await secondary.newPage();
      try {
        await other.request.post(`${URL}/api/login`, { data: { password: PASSWORD } });
        await other.goto(URL);
        await other.locator(".app").waitFor({ timeout: 10000 });
        await context.setOffline(true);
        for (const [item, text] of [[reloadItem, `QA offline mine ${reloadItem.id}`], [keepItem, `QA offline mine ${keepItem.id}`]]) {
          await page.goto(`${URL}/items/${item.id}`);
          await page.locator(".text-body .md").click();
          await page.locator(".cm-content").waitFor({ timeout: 8000 });
          await page.keyboard.press("Control+A");
          await page.keyboard.type(text);
          await page.getByText("waiting to send").waitFor({ timeout: 8000 });
        }
        const queuedOffline = await page.evaluate(() => new Promise((resolve, reject) => {
          const req = indexedDB.open("tartib", 2);
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result, tx = db.transaction("pending-edits", "readonly"), all = tx.objectStore("pending-edits").getAll();
            all.onsuccess = () => resolve(all.result);
            all.onerror = () => reject(all.error);
            tx.oncomplete = () => db.close();
          };
        }));
        if (![reloadItem.id, keepItem.id].every((id) => queuedOffline.some((x) => x.item_id === id && x.kind === "edit"))) throw new Error("offline edits were not retained");
        await api(other, "PATCH", `/api/items/${reloadItem.id}`, { text: `QA remote theirs ${reloadItem.id}` });
        await api(other, "PATCH", `/api/items/${keepItem.id}`, { text: `QA remote theirs ${keepItem.id}` });
        await context.setOffline(false);
        await page.goto(`${URL}/items/${reloadItem.id}`);
        const modal = page.getByText("Changed elsewhere since you opened it");
        await modal.waitFor({ timeout: 12000 });
        const held = await page.locator(".text-body").innerText();
        if (!held.includes(`QA offline mine ${reloadItem.id}`)) throw new Error("conflict did not retain my text");
        await page.getByRole("button", { name: "Reload theirs" }).tap();
        await page.getByText(`QA remote theirs ${reloadItem.id}`, { exact: true }).waitFor({ timeout: 8000 });
        const afterReload = await api(page, "GET", `/api/items/${reloadItem.id}`);
        if (afterReload.raw_text !== `QA remote theirs ${reloadItem.id}`) throw new Error("Reload theirs did not keep server text");

        await page.goto(`${URL}/items/${keepItem.id}`);
        await page.getByText("Changed elsewhere since you opened it").waitFor({ timeout: 12000 });
        if (!(await page.locator(".text-body").innerText()).includes(`QA offline mine ${keepItem.id}`)) throw new Error("Keep mine draft was lost");
        await page.getByRole("button", { name: "Keep mine" }).tap();
        const final = await api(page, "GET", `/api/items/${keepItem.id}`);
        if (final.raw_text !== `QA offline mine ${keepItem.id}`) throw new Error("Keep mine did not overwrite remote text");
        return "second-device version caused retained conflicts; Reload theirs and Keep mine each resolved correctly";
      } finally {
        await context.setOffline(false);
        await secondary.close();
      }
    });

    await check("QA-SN-R1 SP-08 offline space policy is explicit and does not write", async () => {
      const name = `qa-offline-${String(Date.now()).slice(-6)}`;
      await createSpace(page, name, madeSpaces);
      const secondary = await browser.newContext();
      const other = await secondary.newPage();
      try {
        await page.goto(`${URL}/spaces/${name}`);
        await page.locator(".pills.policy button").first().waitFor({ timeout: 8000 });
        await other.request.post(`${URL}/api/login`, { data: { password: PASSWORD } });
        await other.goto(URL);
        await other.locator(".app").waitFor({ timeout: 10000 });
        await context.setOffline(true);
        await page.locator(".pills.policy button", { hasText: "Ask" }).tap();
        await page.locator(".manage-error, .error").filter({ hasText: /fetch|network|offline/i }).waitFor({ timeout: 8000 });
        await context.setOffline(false);
        const after = await api(other, "GET", "/api/spaces");
        if (after.policies[name] !== "auto") throw new Error(`offline policy write landed: ${after.policies[name]}`);
        return "policy failure was shown; server kept AUTO and no offline mutation was replayed";
      } finally {
        await context.setOffline(false);
        await secondary.close();
      }
    });

    await check("QA-SN-R1 NO-11 cached read stays visible; missing editor chunk shows offline", async () => {
      const marker = `QA offline read ${Date.now()}`;
      const created = await api(page, "POST", "/api/items", { shape: "note", space, text: marker });
      made.push(created.id);
      await page.goto(`${URL}/items/${created.id}`);
      await page.locator(".text-body .md").waitFor({ timeout: 8000 });
      await page.evaluate(() => navigator.serviceWorker.ready);
      const editorChunk = await page.evaluate(async () => {
        const cache = await caches.open("tartib-shell-v1");
        const keys = await cache.keys();
        const hit = keys.find((r) => new URL(r.url).pathname.includes("MarkdownEditor"));
        return hit?.url ?? null;
      });
      if (!editorChunk) throw new Error("service worker did not cache the editor chunk after it was loaded");
      const removed = await page.evaluate(async (url) => {
        const cache = await caches.open("tartib-shell-v1");
        const deleted = await cache.delete(url);
        return { deleted, remains: !!(await cache.match(url)) };
      }, editorChunk);
      if (!removed.deleted || removed.remains) throw new Error(`could not remove cached editor chunk: ${JSON.stringify(removed)}`);
      const offlinePage = await context.newPage();
      const cdp = await context.newCDPSession(offlinePage);
      await cdp.send("Network.enable");
      await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
      await context.setOffline(true);
      try {
        await offlinePage.goto(`${URL}/items/${created.id}`);
        await offlinePage.locator(".text-body").waitFor({ timeout: 8000 }).catch(() => { throw new Error("cached item page did not render"); });
        const cachedText = await offlinePage.locator(".text-body").innerText();
        if (!cachedText.includes(marker)) throw new Error(`cached item text missing: ${cachedText}`);
        await offlinePage.locator(".text-body .md").click();
        await offlinePage.waitForTimeout(1500);
        const view = await offlinePage.evaluate(() => ({
          editor: !!document.querySelector(".cm-editor"),
          text: document.querySelector(".text-body")?.innerText ?? "",
          status: document.querySelector(".save-state")?.innerText ?? "",
        }));
        if (view.editor) throw new Error("editor loaded after its cached chunk was removed and network disabled");
        if (!view.text.includes(marker)) throw new Error("cached note text disappeared");
        if (!/offline|unavailable|not saved|failed/i.test(`${view.text}\n${view.status}`)) throw new Error("unavailable editor state did not explain the connection");
      } finally {
        await context.setOffline(false);
        await offlinePage.close();
      }
      const still = await api(page, "GET", `/api/items/${created.id}`);
      if (still.id !== created.id) throw new Error("offline delete changed the item");
      return "service worker served cached note; missing editor chunk showed offline state and note remained";
    });

    // --- slice 27: the house rules editor ---
    await check("S27 house rules save, persist and clear", async () => {
      const before = (await api(page, "GET", "/api/config")).house_rules;
      try {
        await page.goto(`${URL}/settings`);
        await page.waitForSelector(".house-rules textarea", { timeout: 10000 });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        if (overflow > 1) throw new Error(`settings overflows by ${overflow}px`);
        const small = await page.evaluate(() =>
          [...document.querySelectorAll(".house-rules-foot button")]
            .map((b) => b.getBoundingClientRect())
            .filter((r) => Math.min(r.width, r.height) < 44).length,
        );
        if (small) throw new Error(`${small} control(s) under 44px`);

        await page.fill(".house-rules textarea", "UI check rule: the car goes in home.");
        await page.locator(".house-rules-foot button.primary").dispatchEvent("click");
        await page.waitForTimeout(700);
        await page.reload();
        await page.waitForSelector(".house-rules textarea", { timeout: 10000 });
        const saved = await page.inputValue(".house-rules textarea");
        if (!saved.includes("the car goes in home")) throw new Error("did not persist a reload");

        // Clear asks first, in the modal (slice 31): nothing is cleared until it is confirmed.
        await page.locator(".house-rules-foot button.ghost").dispatchEvent("click");
        await page.locator("dialog.modal[open]").waitFor({ timeout: 5000 });
        if (!(await api(page, "GET", "/api/config")).house_rules)
          throw new Error("cleared before it was confirmed");
        await page.locator("dialog.modal[open] button.danger").click();
        await page.waitForTimeout(700);
        if ((await api(page, "GET", "/api/config")).house_rules !== "")
          throw new Error("Clear did not clear");
        return "saved, persisted, asked, cleared";
      } finally {
        // Never leave someone's real filing rules changed by a check.
        await api(page, "PUT", "/api/config/house-rules", { text: before });
      }
    });

    // --- slice 29: what the AI has done ---
    await check("S29 the usage readout renders and stays honest", async () => {
      await page.goto(`${URL}/settings`);
      await page.waitForSelector(".pref", { timeout: 10000 });
      await page.waitForTimeout(900);
      const row = await page.evaluate(() => {
        const r = [...document.querySelectorAll(".pref")].find((x) =>
          x.textContent.includes("What it has done"),
        );
        return r ? r.querySelector(".pref-ctl").innerText.replace(/\s+/g, " ").trim() : null;
      });
      if (!row) throw new Error("no usage row on Settings");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (overflow > 1) throw new Error(`settings overflows by ${overflow}px`);
      // Until the token arithmetic is reconciled against a real call, no money may appear.
      const { cost_verified } = await api(page, "GET", "/api/usage");
      if (!cost_verified && /[$£€]/.test(row)) throw new Error("showed an unverified cost");
      return row.slice(0, 60);
    });

    // --- fixes after v2.0, proved once by hand on 2026-09-22 and kept here so they stay fixed ---
    await check("F1 a save does not reload the note in a space's split view", async () => {
      // Every save bumps `version`, which refetches the open item; ItemPage showed its skeleton
      // for that, which unmounted the editor mid-sentence (c91fbf9).
      const wide = await browser.newContext({ viewport: { width: 1400, height: 900 } });
      const desk = await wide.newPage();
      try {
        await desk.request.post(`${URL}/api/login`, { data: { password: PASSWORD } });
        await desk.goto(`${URL}/spaces/${space}?item=${note.id}`);
        await desk.locator(".split-item .text-body .md").waitFor({ timeout: 10000 });
        await desk.evaluate(() => {
          window.__skeleton = 0;
          new MutationObserver(() => {
            if (document.querySelector(".split-item .skeleton")) window.__skeleton++;
          }).observe(document.body, { subtree: true, childList: true });
        });
        await desk.locator(".split-item .md p").last().click();
        await desk.locator(".split-item .cm-editor").waitFor({ timeout: 8000 });
        await desk.keyboard.press("End");
        await desk.keyboard.type(" saved");
        await desk.waitForTimeout(3500);
        const skeletons = await desk.evaluate(() => window.__skeleton);
        const open = await desk.locator(".split-item .cm-editor").count();
        if (skeletons || !open) throw new Error(`skeleton ${skeletons}x, editor open ${open}`);
        const text = (await api(desk, "GET", `/api/items/${note.id}`)).raw_text;
        if (!text.endsWith(" saved")) throw new Error("the edit did not reach the server");
        return "no skeleton, editor open, saved";
      } finally {
        await wide.close();
      }
    });

    await check("F2 a checklist box ticks where it is drawn", async () => {
      const list = await api(page, "POST", "/api/items", {
        shape: "note",
        space,
        text: "UI check list\n\n- [ ] first\n- [ ] second\n\n```\n- [ ] not a box\n```",
      });
      made.push(list.id);
      await page.goto(`${URL}/items/${list.id}`);
      const boxes = page.locator(".text-body .md li.md-task > input");
      await boxes.first().waitFor({ timeout: 8000 });
      await boxes.nth(1).tap();
      await page.waitForTimeout(1500);
      const text = (await api(page, "GET", `/api/items/${list.id}`)).raw_text;
      if (!text.includes("- [ ] first\n- [x] second")) throw new Error(JSON.stringify(text));
      if (!text.includes("- [ ] not a box")) throw new Error("ticked inside a code block");
      if (await page.locator(".cm-editor").count()) throw new Error("the tap opened the editor");
      return "second box ticked, code untouched";
    });

    await check("QA-SN-R1 NO-01 direct note keeps capture and has no task fields", async () => {
      const created = await api(page, "POST", "/api/items", {
        shape: "note",
        space,
        text: `QA direct note ${Date.now()}`,
        due: "2026-12-31",
      });
      made.push(created.id);
      await page.goto(`${URL}/items/${created.id}`);
      await page.locator(".text-body").waitFor({ timeout: 8000 });
      const stored = await api(page, "GET", `/api/items/${created.id}`);
      const capture = await api(page, "GET", `/api/captures/${created.capture_id}`);
      if (stored.stage !== "filed" || stored.shape !== "note" || stored.space !== space) throw new Error("direct note was not filed as a note");
      if (stored.due !== null || stored.status !== "open") throw new Error("note acquired task fields");
      if (capture.direct !== 1 || capture.raw_text !== stored.raw_text || capture.status !== "done") throw new Error("original capture was not retained");
      return "filed directly as a note; due ignored and original capture retained";
    });

    await check("QA-SN-R1 NO-03 title row flattens markdown without changing stored text", async () => {
      const raw = `## **QA title ${Date.now()}**\n\nbody`;
      const created = await api(page, "POST", "/api/items", { shape: "note", space, text: raw });
      made.push(created.id);
      await page.goto(`${URL}/spaces/${space}`);
      const row = page.locator(".lines li").filter({ hasText: raw.match(/QA title (\d+)/)?.[0] });
      await row.waitFor({ timeout: 8000 });
      const title = await row.locator(".line").innerText();
      if (!title.includes("QA title") || title.includes("**") || title.includes("##")) throw new Error(`row title was not flattened: ${title}`);
      const stored = await api(page, "GET", `/api/items/${created.id}`);
      if (stored.raw_text !== raw) throw new Error("stored markdown changed");
      return "row title flattened; source markdown stayed byte-for-byte unchanged";
    });

    await check("QA-SN-R1 NO-04 markdown blocks HTML, remote images, and unsafe hrefs", async () => {
      const stamp = Date.now();
      const raw = `QA safe markdown ${stamp}\n\n<img src="https://qa.invalid/track.png" onerror="alert(1)">\n\n![remote](https://qa.invalid/pixel.png)\n\n[unsafe](javascript:alert(1))`;
      const created = await api(page, "POST", "/api/items", { shape: "note", space, text: raw });
      made.push(created.id);
      let remoteRequests = 0;
      await page.route("https://qa.invalid/**", async (route) => {
        remoteRequests++;
        await route.abort();
      });
      await page.goto(`${URL}/items/${created.id}`);
      await page.locator(".text-body").getByText(`QA safe markdown ${stamp}`).waitFor({ timeout: 8000 });
      const dom = await page.locator(".text-body").evaluate((root) => ({
        images: root.querySelectorAll("img").length,
        executable: root.querySelectorAll("script, iframe, svg, [onerror], [onclick]").length,
        unsafe: [...root.querySelectorAll("a")].filter((a) => /^\s*javascript:/i.test(a.getAttribute("href") || "")).length,
        literalHtml: root.textContent.includes('<img src="https://qa.invalid/track.png"'),
      }));
      const stored = await api(page, "GET", `/api/items/${created.id}`);
      if (dom.images || dom.executable || dom.unsafe || !dom.literalHtml || remoteRequests) throw new Error(`unsafe markdown DOM/network: ${JSON.stringify({ ...dom, remoteRequests })}`);
      if (stored.raw_text !== raw) throw new Error("unsafe-looking source was altered");
      return "HTML stayed text; no image, executable node, unsafe link, or remote request";
    });

    await check("QA-SN-R1 NO-05 uppercase and nested checklist boxes tick only their markers", async () => {
      const raw = `QA checklist ${Date.now()}\n\n- [ ] lower\n- [X] uppercase\n  - [ ] nested\n\n\`\`\`md\n- [ ] code\n\`\`\``;
      const created = await api(page, "POST", "/api/items", { shape: "note", space, text: raw });
      made.push(created.id);
      await page.goto(`${URL}/items/${created.id}`);
      const boxes = page.locator(".text-body .md li.md-task > input");
      await boxes.nth(1).waitFor({ timeout: 8000 });
      await boxes.nth(1).tap();
      await boxes.nth(2).tap();
      const expected = raw.replace("- [X] uppercase", "- [ ] uppercase").replace("  - [ ] nested", "  - [x] nested");
      let stored = await api(page, "GET", `/api/items/${created.id}`);
      for (let i = 0; i < 40 && stored.raw_text !== expected; i++) {
        await page.waitForTimeout(100);
        stored = await api(page, "GET", `/api/items/${created.id}`);
      }
      if (stored.raw_text !== expected) throw new Error(`unexpected marker changes: ${JSON.stringify(stored.raw_text)}`);
      return "uppercase box cleared, nested box ticked, other text and code unchanged";
    });

    // --- QA-SN-R1: Spaces management and note filters ---
    await check("QA-SN-R1 SP-01 reserved and invalid space names", async () => {
      await page.goto(`${URL}/spaces`);
      const stamp = Date.now();
      const name = `qa-sp-${String(stamp).slice(-6)}`;
      await page.getByRole("button", { name: "+ New space" }).tap();
      const form = page.locator(".name-form");
      await form.waitFor({ timeout: 8000 });
      for (const bad of ["inbox", "has space", "-lead"]) {
        await page.getByLabel("New space name").fill(bad);
        await page.getByRole("button", { name: "Create" }).tap();
        await page.locator(".name-form .error").waitFor({ timeout: 8000 });
        if (await page.url().includes("/spaces/")) throw new Error(`created ${bad}`);
      }
      await page.getByLabel("New space name").fill(name);
      const createResponse = page.waitForResponse((response) =>
        response.url().endsWith("/api/spaces") && response.request().method() === "POST");
      await page.getByRole("button", { name: "Create" }).tap();
      const created = await createResponse;
      const createdBody = await created.json();
      if (created.status() !== 201 || createdBody.name !== name) {
        throw new Error(`space creation failed: ${createdBody.detail ?? created.status()}`);
      }
      madeSpaces.push(name);
      await page.waitForURL(`**/spaces/${name}`, { timeout: 8000 });
      const apiSpace = (await api(page, "GET", "/api/spaces")).spaces;
      if (!apiSpace.includes(name)) throw new Error("created space missing from API");
      await api(page, "DELETE", `/api/spaces/${name}`);
      return "invalid names rejected; a valid space was created and removed";
    });

    await check("QA-SN-R1 SP-02 rename and SP-03 delete", async () => {
      const stamp = Date.now();
      const name = `qa-sp-${String(stamp).slice(-6)}`;
      const renamed = `${name}-renamed`;
      await createSpace(page, name, madeSpaces);
      const note = await api(page, "POST", "/api/items", {
        shape: "note",
        space: name,
        text: `QA rename note ${stamp}\n\nlinks to [[space:${name}]]`,
      });
      made.push(note.id);
      const renamedResult = await api(page, "PATCH", `/api/spaces/${name}`, { name: renamed });
      if (renamedResult?.name !== renamed) {
        throw new Error(`space rename failed: ${renamedResult?.detail ?? "unexpected response"}`);
      }
      madeSpaces.push(renamed);
      await page.goto(`${URL}/spaces/${renamed}`);
      const got = await api(page, "GET", `/api/items/${note.id}`);
      if (got.space !== renamed) throw new Error(`item space ${got.space}`);
      if (!got.raw_text.includes(`[[space:${renamed}]]`)) throw new Error(`link not rewritten: ${got.raw_text}`);
      if (got.raw_text.includes(`[[space:${name}]]`)) throw new Error(`old link remains: ${got.raw_text}`);
      await api(page, "DELETE", `/api/items/${note.id}`);
      await api(page, "DELETE", `/api/spaces/${renamed}`);
      // Non-empty deletion is blocked before approval.
      await createSpace(page, name, madeSpaces);
      const note2 = await api(page, "POST", "/api/items", { shape: "note", space: name, text: "QA delete space note" });
      made.push(note2.id);
      try {
        await page.goto(`${URL}/spaces/${name}`);
        const del = page.getByRole("button", { name: "Delete" });
        if (!(await del.first().isDisabled())) throw new Error("delete is enabled while the space is not empty");
        await api(page, "DELETE", `/api/items/${note2.id}`);
        await page.goto(`${URL}/spaces/${name}`);
        await page.getByRole("button", { name: "Delete" }).waitFor({ timeout: 8000 });
        if (await page.getByRole("button", { name: "Delete" }).first().isDisabled()) throw new Error("delete stayed disabled after emptying");
        await page.getByRole("button", { name: "Delete" }).first().tap();
        await page.getByRole("button", { name: "Delete space" }).tap();
        await page.waitForURL(`**/spaces`, { timeout: 8000 });
        const spaces = (await api(page, "GET", "/api/spaces")).spaces;
        if (spaces.includes(name)) throw new Error("deleted space remains");
      } finally {
        await api(page, "DELETE", `/api/spaces/${name}`).catch(() => {});
      }
      return "rename carried the item and rewrote its space link; nonempty delete stayed disabled, then empty delete removed it";
    });

    await check("QA-SN-R1 SP-04 filing policy", async () => {
      const name = `qa-sp-${String(Date.now()).slice(-6)}`;
      await createSpace(page, name, madeSpaces);
      try {
        await page.goto(`${URL}/spaces/${name}`);
        for (const policy of ["Ask", "File", "Auto"]) {
          await page.locator('.pills.policy button', { hasText: policy }).tap();
          await page.waitForTimeout(300);
          const policies = (await api(page, "GET", "/api/spaces")).policies;
          const expected = policy.toLowerCase();
          if (policies[name] !== expected) throw new Error(`policy ${policies[name]}, expected ${expected}`);
        }
        return "AUTO / ASK / FILE selections persisted";
      } finally {
        await api(page, "DELETE", `/api/spaces/${name}`).catch(() => {});
      }
    });

    await check("QA-SN-R1 SP-07 note filter and navigation", async () => {
      const name = `qa-sp-${String(Date.now()).slice(-6)}`;
      await createSpace(page, name, madeSpaces);
      const note = await api(page, "POST", "/api/items", { shape: "note", space: name, text: "QA filter note" });
      made.push(note.id);
      const task = await api(page, "POST", "/api/items", { shape: "task", space: name, text: "QA filter task" });
      made.push(task.id);
      try {
        await page.goto(`${URL}/spaces/${name}`);
        await page.getByRole("button", { name: /Notes/ }).tap();
        if (!(await page.locator(".lines li", { hasText: "QA filter note" }).count())) throw new Error("note missing under Notes");
        if (await page.locator(".lines li", { hasText: "QA filter task" }).count()) throw new Error("task appeared under Notes");
        await page.getByRole("button", { name: /All/ }).tap();
        if (!(await page.locator(".lines li", { hasText: "QA filter note" }).count())) throw new Error("note missing under All");
        if (!(await page.locator(".lines li", { hasText: "QA filter task" }).count())) throw new Error("task missing under All");
        await page.locator(".lines li .line", { hasText: "QA filter note" }).first().tap();
        if (!page.url().includes(`item=${note.id}`)) throw new Error(`item not opened: ${page.url()}`);
        const desktop = await browser.newContext({ viewport: { width: 1400, height: 900 } });
        const desk = await desktop.newPage();
        try {
          await desk.request.post(`${URL}/api/login`, { data: { password: PASSWORD } });
          await desk.goto(`${URL}/spaces/${name}?item=${note.id}`);
          await desk.locator(".split-item .text-body").waitFor({ timeout: 10000 });
          return "note filter and split-pane navigation work";
        } finally {
          await desktop.close();
        }
      } finally {
        await api(page, "DELETE", `/api/spaces/${name}`).catch(() => {});
      }
    });

    // --- slice 31: the first line is the title ---
    await check("S31 the title is shown once, as a title", async () => {
      const titled = await api(page, "POST", "/api/items", {
        shape: "task",
        space,
        text: "UI check title\n\nthe words under it",
      });
      made.push(titled.id);
      await page.goto(`${URL}/items/${titled.id}`);
      await page.locator(".text-body .md").waitFor({ timeout: 8000 });
      const seen = await page.evaluate(() => {
        const card = document.querySelector(".text-body").closest(".card");
        return {
          times: card.innerText.split("UI check title").length - 1,
          styled: document.querySelector(".text-body .md-title")?.textContent ?? null,
          heading: !!document.querySelector(".item-title"),
        };
      });
      if (seen.times !== 1) throw new Error(`shown ${seen.times} times`);
      if (seen.styled !== "UI check title") throw new Error(`title line is ${seen.styled}`);
      if (seen.heading) throw new Error("the old heading is back");
      return "once, styled";
    });

    // --- slice 31: every question asks in a modal ---
    await check("QA-SN-R1 NO-12 delete modal Escape keeps note; confirm removes only item", async () => {
      const doomed = await api(page, "POST", "/api/items", { shape: "note", space, text: "UI check delete" });
      made.push(doomed.id);
      const captureId = doomed.capture_id;
      await api(page, "POST", `/api/items/${doomed.id}/thoughts`, { body: "delete with its thought" });
      await page.goto(`${URL}/items/${doomed.id}`);
      const del = page.locator(".item-aside button.danger", { hasText: "Delete" });
      await del.waitFor({ timeout: 8000 });
      await del.tap();
      const modal = page.locator("dialog.modal[open]");
      await modal.waitFor({ timeout: 5000 });
      const box = await modal.locator(".modal-panel").boundingBox();
      const vw = page.viewportSize().width;
      if (box.x < 15 || box.x + box.width > vw - 15) throw new Error(`panel at ${box.x}+${box.width} of ${vw}`);
      const small = await modal.locator("button").evaluateAll((bs) =>
        bs.filter((b) => Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height) < 44).length,
      );
      if (small) throw new Error(`${small} modal button(s) under 44px`);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      if (await page.locator("dialog.modal[open]").count()) throw new Error("Escape did not close it");
      const still = await page.evaluate((id) => fetch(`/api/items/${id}`).then((r) => r.status), doomed.id);
      if (still !== 200) throw new Error("Escape deleted it");
      await del.tap();
      await page.locator("dialog.modal[open] button.danger").click();
      await page.waitForTimeout(800);
      const gone = await page.evaluate((id) => fetch(`/api/items/${id}`).then((r) => r.status), doomed.id);
      if (gone !== 404) throw new Error(`after confirming: ${gone}`);
      const capture = await api(page, "GET", `/api/captures/${captureId}`);
      const thoughtsStatus = await page.evaluate((id) => fetch(`/api/items/${id}/thoughts`).then((r) => r.status), doomed.id);
      if (!capture || capture.raw_text !== "UI check delete" || capture.status !== "done") throw new Error("original capture was removed or changed");
      if (thoughtsStatus !== 404) throw new Error(`deleted item thought log returned ${thoughtsStatus}`);
      return "Escape kept note; confirm removed item/thoughts while capture stayed";
    });

    // --- slice 32: Pick for me ---
    // The AI is stubbed at the network: this checks the button, the modal and Today refilling,
    // not the model, and a UI run must not spend quota. The stub stars a real task the way a pick
    // would, so Today's reload has something true to show. The endpoint has its own tests.
    await check("S32 Pick for me asks in a modal and Today refills", async () => {
      const undated = await api(page, "POST", "/api/items", { shape: "task", space, text: "UI check pick" });
      made.push(undated.id);
      let sent = null;
      await page.route("**/api/pick", async (route) => {
        sent = JSON.parse(route.request().postData() || "{}");
        const item = await (await page.request.patch(`${URL}/api/items/${undated.id}`, { data: { starred: true } })).json();
        await route.fulfill({ json: { picks: [{ item, reason: "stub" }] } });
      });
      await page.goto(`${URL}/`);
      const open = page.locator(".area-today .card-aside button", { hasText: "Pick for me" });
      await open.waitFor({ timeout: 8000 });
      const head = await page.locator(".area-today .card-head").boundingBox();
      const btn = await open.boundingBox();
      if (btn.x + btn.width > head.x + head.width + 1) throw new Error("button overflows the card head");
      if (Math.min(btn.width, btn.height) < 44) throw new Error(`button ${btn.width}x${btn.height}`);
      await open.tap();
      const modal = page.locator("dialog.modal[open]");
      await modal.waitFor({ timeout: 5000 });
      await modal.locator("input.pick-steer").fill("an hour");
      await modal.locator("button.primary", { hasText: "Pick" }).click();
      await page.locator(".area-today", { hasText: "UI check pick" }).waitFor({ timeout: 8000 });
      await page.unroute("**/api/pick");
      if (await page.locator("dialog.modal[open]").count()) throw new Error("the modal stayed open");
      if (sent?.steer !== "an hour") throw new Error(`sent ${JSON.stringify(sent)}`);
      return "modal, steer sent, picked task on Today";
    });

    // --- slice 33: links between items ---
    await check("S33 a link opens its target, a missing one dims, the target lists it", async () => {
      const stamp = Date.now();
      const target = await api(page, "POST", "/api/items", { shape: "note", space, text: `UI link target ${stamp}` });
      made.push(target.id);
      const source = await api(page, "POST", "/api/items", {
        shape: "note",
        space,
        text: `UI link source ${stamp}\n\nsee [[UI link target ${stamp}]] and [[UI link nowhere ${stamp}]]`,
      });
      made.push(source.id);
      await page.goto(`${URL}/items/${source.id}`);
      const link = page.locator(`.text-body a.md-link[href="/items/${target.id}"]`);
      await link.waitFor({ timeout: 8000 });
      if ((await link.getAttribute("href")) !== `/items/${target.id}`) throw new Error(`href ${await link.getAttribute("href")}`);
      const missing = page.locator(".text-body .md-link-missing");
      if ((await missing.count()) !== 1) throw new Error("the missing link is not dimmed");
      const [fg, bg] = await link.evaluate((el) => {
        let e = el;
        let c = "rgba(0, 0, 0, 0)";
        while (e && c.startsWith("rgba(0, 0, 0, 0)")) {
          c = getComputedStyle(e).backgroundColor;
          e = e.parentElement;
        }
        return [getComputedStyle(el).color, c];
      });
      const ratio = contrast(rgb(fg), rgb(bg));
      if (ratio < 4.5) throw new Error(`link contrast ${ratio.toFixed(2)}:1`);
      await link.tap();
      await page.waitForURL(`**/items/${target.id}`, { timeout: 8000 });
      if (await page.locator(".cm-editor").count()) throw new Error("the tap opened the editor");
      const from = page.locator(".linked-from .rows li");
      await from.first().waitFor({ timeout: 8000 });
      if (!(await from.first().innerText()).includes(`UI link source ${stamp}`)) throw new Error("Linked from misses the source");
      return `opened, missing dimmed, listed back, ${ratio.toFixed(2)}:1`;
    });

    await check("S33 [[ offers items and writes the link", async () => {
      const stamp = Date.now();
      const target = await api(page, "POST", "/api/items", { shape: "task", space, text: `Picker target ${stamp}` });
      made.push(target.id);
      const note = await api(page, "POST", "/api/items", { shape: "note", space, text: `Picker note ${stamp}` });
      made.push(note.id);
      await page.goto(`${URL}/items/${note.id}`);
      await page.locator(".text-body .md").waitFor({ timeout: 8000 });
      await page.locator(".text-body .md").tap();
      const editor = page.locator(".cm-content");
      await editor.waitFor({ timeout: 8000 });
      await page.keyboard.press("End");
      await page.keyboard.type(` [[Picker target ${String(stamp).slice(0, 6)}`);
      const option = page.locator(".cm-tooltip-autocomplete li", { hasText: `Picker target ${stamp}` });
      await option.waitFor({ timeout: 8000 });
      const detail = await page.locator(".cm-tooltip-autocomplete li").first().innerText();
      if (!detail.includes(space)) throw new Error(`no space shown: ${detail}`);
      await option.click();
      // The autosave waits for a pause, then the network: poll rather than guess how long.
      let text = "";
      for (let i = 0; i < 20 && !text.endsWith(`[[Picker target ${stamp}]]`); i++) {
        await page.waitForTimeout(250);
        text = (await api(page, "GET", `/api/items/${note.id}`)).raw_text;
      }
      if (!text.endsWith(`[[Picker target ${stamp}]]`)) throw new Error(JSON.stringify(text));
      return "offered with its space, inserted, saved";
    });

    await check("S33 a space link opens the space, which lists the item apart", async () => {
      const other = spaces.find((s) => s !== space && s !== "Unfiled");
      if (!other) return "skipped: only one space";
      const stamp = Date.now();
      const item = await api(page, "POST", "/api/items", {
        shape: "task",
        space,
        text: `Space link source ${stamp}\n\nalso belongs to [[space:${other}]]`,
      });
      made.push(item.id);
      await page.goto(`${URL}/items/${item.id}`);
      const link = page.locator(".text-body a.md-space-link");
      await link.waitFor({ timeout: 8000 });
      if ((await link.innerText()) !== other) throw new Error(`drawn as ${await link.innerText()}`);
      await link.tap();
      await page.waitForURL(`**/spaces/${other}`, { timeout: 8000 });
      const here = page.locator(".linked-here .rows li", { hasText: `Space link source ${stamp}` });
      await here.waitFor({ timeout: 8000 });
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (wide > 0) throw new Error(`scrolls sideways by ${wide}px`);
      return `opened ${other}, listed under Linked here`;
    });

    // --- slice 33 phase C: links the classifier proposes ---
    // A waiting item carrying proposed links needs the classifier to exist, and a UI run must not
    // spend quota, so the queue and the approve are stubbed at the network. This checks the card:
    // the chips, dropping one, and what approve is sent. The server side has its own tests.
    await check("S33 proposed links are chips on the card; a dropped one is not sent", async () => {
      const fake = {
        id: 987654, capture_id: 987654, raw_text: "UI check CapRover setup", space, shape: "note",
        stage: "attention", created_at: new Date().toISOString(), title: null, due: null,
        remind_at: null, starred: false, status: "open", proposal_error: null, classified_at: null,
        updated_at: new Date().toISOString(), thought_count: 0, wait_reason: "linked",
        duplicate_of: null,
        proposal: { shape: "note", space, title: null, due: null, remind_at: null, confidence: 0.95,
          clarify: null, duplicate_of: null, new_space: null, related: ["11", "12"] },
        related: [
          { id: 11, title: "Docker setup", space },
          { id: 12, title: "Server setup", space },
        ],
      };
      let sent = null;
      // Its own context with the service worker blocked: the worker answers GETs itself, and
      // a request it serves never reaches page.route.
      const ctx = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true, serviceWorkers: "block" });
      const page = await ctx.newPage();
      await page.route("**/api/attention*", (route) =>
        route.fulfill({ json: { items: [fake], stale: [], stale_days: 14 } }),
      );
      await page.route("**/api/items/987654/approve", async (route) => {
        sent = JSON.parse(route.request().postData() || "{}");
        await route.fulfill({ json: { ...fake, stage: "filed" } });
      });
      try {
        await page.goto(URL);
        await page.fill('input[type="password"]', PASSWORD);
        await page.click('button[type="submit"]');
        await page.waitForSelector(".app", { timeout: 15000 });
        await page.goto(`${URL}/inbox`);
        const chips = page.locator(".asked.related .asked-opt");
        await chips.first().waitFor({ timeout: 8000 });
        if ((await chips.count()) !== 2) throw new Error(`${await chips.count()} chips`);
        const reason = await page.locator(".reason").first().innerText();
        if (!/links to check/i.test(reason)) throw new Error(`reason: ${reason}`);
        await chips.nth(1).tap();
        if ((await chips.nth(1).getAttribute("aria-pressed")) !== "false") throw new Error("the tap did not drop it");
        const small = await chips.evaluateAll((bs) => bs.filter((b) => b.getBoundingClientRect().height < 44).length);
        if (small) throw new Error(`${small} chip(s) under 44px`);
        const file = page.locator(".decisions button.primary").first();
        await file.tap();
        for (let i = 0; i < 20 && !sent; i++) await page.waitForTimeout(100);
        if (JSON.stringify(sent?.links) !== "[11]") throw new Error(`sent ${JSON.stringify(sent)}`);
        return "two chips, one dropped, approve sent [11]";
      } finally {
        await ctx.close();
      }
    });

    // --- slice 34: an item sent back for its links files back as it is ---
    await check("S34 a relink card starts from the item, not its first proposal", async () => {
      const other = spaces.find((s) => s !== space && s !== "Unfiled") || space;
      const fake = {
        id: 987655, capture_id: 987655, raw_text: "UI check old note", space, shape: "note",
        stage: "attention", created_at: new Date().toISOString(), title: null, due: null,
        remind_at: null, starred: false, status: "open", proposal_error: null, classified_at: null,
        updated_at: new Date().toISOString(), thought_count: 0, wait_reason: "relink",
        duplicate_of: null,
        // The first reading put it elsewhere; it was moved since. The card must not undo that.
        proposal: { shape: "note", space: other, title: null, due: null, remind_at: null,
          confidence: 0.95, clarify: null, duplicate_of: null, new_space: null },
        related: [{ id: 21, title: "Docker setup", space }],
      };
      let sent = null;
      const ctx = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true, serviceWorkers: "block" });
      const page = await ctx.newPage();
      await page.route("**/api/attention*", (route) =>
        route.fulfill({ json: { items: [fake], stale: [], stale_days: 14 } }),
      );
      await page.route("**/api/items/987655/approve", async (route) => {
        sent = JSON.parse(route.request().postData() || "{}");
        await route.fulfill({ json: { ...fake, stage: "filed", wait_reason: null } });
      });
      try {
        await page.goto(URL);
        await page.fill('input[type="password"]', PASSWORD);
        await page.click('button[type="submit"]');
        await page.waitForSelector(".app", { timeout: 15000 });
        await page.goto(`${URL}/inbox`);
        await page.locator(".asked.related .asked-opt").first().waitFor({ timeout: 8000 });
        const reason = await page.locator(".reason").first().innerText();
        if (!/filed already/i.test(reason)) throw new Error(`reason: ${reason}`);
        if (await page.locator(".decisions button", { hasText: "Tell it why" }).count()) throw new Error("Tell it why is offered");
        await page.locator(".decisions button.primary").first().tap();
        for (let i = 0; i < 20 && !sent; i++) await page.waitForTimeout(100);
        if (sent?.space !== space) throw new Error(`sent space ${sent?.space}, the item's is ${space}`);
        if (JSON.stringify(sent?.links) !== "[21]") throw new Error(`links ${JSON.stringify(sent?.links)}`);
        return `its own space (${space}) sent, not the proposal's; no Tell it why`;
      } finally {
        await ctx.close();
      }
    });

    // --- slice 36: link cards say what they decide, and clicks settle ---
    await check("S36 link cards: Link N / No links / Later, and a quick click after lands nowhere", async () => {
      const mk = (id, text, related) => ({
        id, capture_id: id, raw_text: text, space, shape: "note", stage: "attention",
        created_at: new Date().toISOString(), title: null, due: null, remind_at: null, starred: false,
        status: "open", proposal_error: null, classified_at: null, updated_at: new Date().toISOString(),
        thought_count: 0, wait_reason: "relink", duplicate_of: null, proposal: null, related,
      });
      // Newest first on screen: 9003, 9002, 9001.
      let queue = [
        mk(9001, "Third card", [{ id: 31, title: "Gamma", space }]),
        mk(9002, "Second card", [{ id: 21, title: "Beta", space }]),
        mk(9003, "First card", [{ id: 11, title: "Alpha", space }, { id: 12, title: "Delta", space }]),
      ];
      const sent = [];
      const ctx = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true, serviceWorkers: "block" });
      const page = await ctx.newPage();
      await page.route("**/api/attention*", (route) => route.fulfill({ json: { items: queue, stale: [], stale_days: 14 } }));
      await page.route("**/api/items/90*/approve", async (route) => {
        const id = Number(route.request().url().match(/items\/(\d+)\/approve/)[1]);
        sent.push({ id, links: JSON.parse(route.request().postData() || "{}").links });
        queue = queue.filter((i) => i.id !== id);
        await route.fulfill({ json: { ...mk(id, "x", []), stage: "filed", wait_reason: null } });
      });
      try {
        await page.goto(URL);
        await page.fill('input[type="password"]', PASSWORD);
        await page.click('button[type="submit"]');
        await page.waitForSelector(".app", { timeout: 15000 });
        await page.goto(`${URL}/inbox`);
        const first = page.locator(".cards > *").first();
        await first.locator(".asked.related").waitFor({ timeout: 8000 });
        // Buttons are drawn uppercase; the words are what is compared.
        const primary = async () => (await first.locator(".decisions button.primary").innerText()).toLowerCase().replace(/\s+/g, " ").trim();
        if (!/^link 2/.test(await primary())) throw new Error(`primary reads ${await primary()}`);
        await first.locator(".asked-opt").nth(1).tap();
        if (!/^link 1/.test(await primary())) throw new Error(`after one off: ${await primary()}`);
        await first.locator(".asked-opt").nth(0).tap();
        if ((await primary()) !== "no links") throw new Error(`all off: ${await primary()}`);
        if (!(await first.locator(".reason").innerText()).includes("Filed already")) throw new Error("reason line");
        // Later: moved, said, nothing sent.
        await first.locator(".decisions button", { hasText: "Later" }).tap();
        await page.locator(".moved").waitFor({ timeout: 3000 });
        const order = await page.locator(".cards > *").evaluateAll((cs) => cs.map((c) => c.innerText.split("\n")[0]));
        if (order[order.length - 1] !== "First card" || sent.length) throw new Error(`order ${order} sent ${sent.length}`);
        // Link on the card now first, then a quick second click where its button was.
        await page.waitForTimeout(600);
        const btn = page.locator(".cards > *").first().locator(".decisions button.primary");
        const box = await btn.boundingBox();
        const url = page.url();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForTimeout(250);
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForTimeout(700);
        if (sent.length !== 1) throw new Error(`the quick second click sent too: ${JSON.stringify(sent)}`);
        if (page.url() !== url) throw new Error(`the quick second click opened ${page.url()}`);
        if (JSON.stringify(sent[0]) !== JSON.stringify({ id: 9002, links: [21] })) throw new Error(JSON.stringify(sent));
        // No links on the card that is last now.
        await page.waitForTimeout(300);
        const last = page.locator(".cards > *").filter({ hasText: "First card" });
        await last.locator(".decisions button", { hasText: "No links" }).tap();
        for (let i = 0; i < 20 && sent.length < 2; i++) await page.waitForTimeout(100);
        if (JSON.stringify(sent[1]) !== JSON.stringify({ id: 9003, links: [] })) throw new Error(JSON.stringify(sent));
        return "Link 2 -> 1 -> No links; Later moves and says so; quick repeat ignored; No links sends []";
      } finally {
        await ctx.close();
      }
    });

    await check("QA-SN-R1 NO-08 thoughts append, search, preserve editor, edit, and delete", async () => {
      await api(page, "POST", `/api/items/${note.id}/thoughts`, { body: "UI check thought" });
      await api(page, "POST", `/api/items/${note.id}/thoughts`, { body: "UI check second" });
      await page.goto(`${URL}/items/${note.id}`);
      await page.locator(".thoughts li", { hasText: "UI check second" }).waitFor({ timeout: 5000 }).catch(() => { throw new Error("appended thought did not render"); });
      await page.locator(".text-body .md").tap();
      const editor = page.locator(".cm-content");
      await editor.waitFor({ timeout: 8000 }).catch(() => { throw new Error("note editor did not open"); });
      const draft = "An unsaved editor draft";
      await page.keyboard.press("Control+A");
      await page.keyboard.type(draft);
      await api(page, "POST", `/api/items/${note.id}/thoughts`, { body: "UI search thought marker" });
      if ((await editor.innerText()) !== draft) throw new Error("adding a thought disturbed the open editor");
      await page.goto(`${URL}/spaces`);
      await page.getByRole("searchbox", { name: "Search" }).fill("UI search thought marker");
      const searchResult = await api(page, "GET", `/api/items?q=${encodeURIComponent("UI search thought marker")}`);
      if (!searchResult.items.some((item) => item.id === note.id)) throw new Error("search did not find item by thought text");
      await page.locator(".result-group .rows li").first().waitFor({ timeout: 8000 }).catch(() => { throw new Error("search result was not rendered"); });
      await page.goto(`${URL}/items/${note.id}`);
      const first = page.locator(".thoughts li").filter({ hasText: "UI check thought" });
      await first.locator("button", { hasText: "Edit" }).tap();
      await first.locator("textarea").fill("UI check thought, revised");
      await first.locator("button", { hasText: "Save" }).tap();
      await first.filter({ hasText: "edited" }).waitFor({ timeout: 5000 });
      const second = page.locator(".thoughts li").filter({ hasText: "UI check second" });
      await second.locator("button", { hasText: "Delete" }).tap();
      await page.locator("dialog[open] button", { hasText: "Delete" }).tap();
      await second.waitFor({ state: "detached", timeout: 5000 });
      const got = await api(page, "GET", `/api/items/${note.id}/thoughts`);
      const bodies = got.thoughts.map((t) => t.body);
      if (JSON.stringify(bodies) !== JSON.stringify(["UI check thought, revised", "UI search thought marker"])) throw new Error(JSON.stringify(bodies));
      const item = await api(page, "GET", `/api/items/${note.id}`);
      if (item.thought_count !== 2) throw new Error(`thought_count ${item.thought_count}`);
      return "append and search work; open draft survives thought write; edit/delete persist and count follows";
    });

    await check("Space descriptions render and edit on desktop and 390px phone", async () => {
      const initial = await api(page, "GET", "/api/spaces");
      const before = initial.descriptions[space];
      const sample = "Family-school follow-ups, release planning, and the notes behind each next step.";
      const set = await api(page, "PUT", `/api/spaces/${encodeURIComponent(space)}/description`, {
        description: sample, updated_at: before.updated_at,
      });

      try {
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.goto(`${URL}/spaces/${space}`);
        await page.getByText(sample, { exact: true }).waitFor();
        if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error("desktop horizontal overflow");
        const row = page.locator(".title-row");
        const [head, actions] = await Promise.all([row.locator(".page-head").boundingBox(), row.locator(".title-actions").boundingBox()]);
        if (!head || !actions || Math.abs((head.y + head.height / 2) - (actions.y + actions.height / 2)) > 38) throw new Error("desktop title actions are detached from heading");
        if (DESIGN_EXPORTS) await page.screenshot({ path: `${DESIGN_EXPORTS}/space-desktop.png` });
        await page.getByRole("button", { name: "Edit description" }).click();
        const dialog = page.locator("dialog[open]");
        await dialog.waitFor();
        if ((await dialog.locator("textarea").inputValue()) !== sample) throw new Error(`editor did not load saved description: ${JSON.stringify(await dialog.locator("textarea").inputValue())}`);
        if (DESIGN_EXPORTS) await page.screenshot({ path: `${DESIGN_EXPORTS}/space-desktop-modal.png` });
        const draft = "QA description draft survives a stale save.";
        const remote = "QA description saved by the other writer.";
        await dialog.locator("textarea").fill(draft);
        await api(page, "PUT", `/api/spaces/${encodeURIComponent(space)}/description`, {
          description: remote,
          updated_at: set.updated_at,
        });
        await dialog.getByRole("button", { name: "Save" }).click();
        await dialog.getByRole("alert").filter({ hasText: /changed elsewhere/i }).waitFor({ timeout: 8000 });
        if ((await dialog.locator("textarea").inputValue()) !== draft) throw new Error("stale save discarded the local draft");
        await dialog.getByRole("button", { name: "Use latest version" }).click();
        for (let i = 0; i < 40 && (await dialog.locator("textarea").inputValue()) !== remote; i++) {
          await page.waitForTimeout(100);
        }
        if ((await dialog.locator("textarea").inputValue()) !== remote) throw new Error("Use latest did not load the concurrent description");
        const current = (await api(page, "GET", "/api/spaces")).descriptions[space];
        await api(page, "PUT", `/api/spaces/${encodeURIComponent(space)}/description`, {
          description: sample,
          updated_at: current.updated_at,
        });
        await dialog.getByRole("button", { name: "Cancel" }).click();

        await page.setViewportSize(PHONE);
        await page.goto(`${URL}/spaces/${space}`);
        await page.getByText(sample, { exact: true }).waitFor();
        if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error("phone horizontal overflow");
        if (DESIGN_EXPORTS) await page.screenshot({ path: `${DESIGN_EXPORTS}/space-phone.png` });
        await page.getByRole("button", { name: "Edit description" }).tap();
        const phoneDialog = page.locator("dialog[open]");
        await phoneDialog.waitFor();
        if ((await phoneDialog.locator("textarea").inputValue()) !== sample) throw new Error("phone editor did not load description");
        // Playwright's mobile tap flash otherwise persists into the screenshot behind the dialog.
        await page.mouse.move(4, 4);
        await page.waitForTimeout(900);
        if (DESIGN_EXPORTS) await page.screenshot({ path: `${DESIGN_EXPORTS}/space-phone-modal.png` });
        await page.goto(`${URL}/spaces`);
        const card = page.locator(".space-card").filter({ hasText: space });
        await card.locator(".space-description-preview").getByText(sample, { exact: true }).waitFor();
        await page.goto(`${URL}/spaces/${space}`);
        await page.getByText(sample, { exact: true }).waitFor();
        await page.getByRole("button", { name: "Edit description" }).tap();
        const clearDialog = page.locator("dialog[open]");
        await clearDialog.waitFor();
        await clearDialog.locator("textarea").fill("");
        await clearDialog.getByRole("button", { name: "Save" }).tap();
        await page.getByRole("button", { name: "Add a description" }).waitFor();
        const after = (await api(page, "GET", "/api/spaces")).descriptions[space];
        if (after.description !== "" || !(after.updated_at > set.updated_at)) throw new Error("clear did not advance its token");
        return "desktop and phone editors; stale save kept the draft, Use latest worked, phone clear advanced the token";
      } finally {
        const current = (await api(page, "GET", "/api/spaces")).descriptions[space];
        if (current.description !== before.description) {
          await api(page, "PUT", `/api/spaces/${encodeURIComponent(space)}/description`, {
            description: before.description,
            updated_at: current.updated_at,
          });
        }
      }
    });

    // --- the needs-attention cycle (Tartib #243 and #228) ---
    // Both need a waiting item, which only the classifier can make, and a browser run must not
    // spend quota: the queue is stubbed at the network, in its own context with the service
    // worker blocked, so a request the worker would answer itself still reaches page.route.
    const attentionItem = (id, extra = {}) => ({
      id, capture_id: id, raw_text: `UI check waiting ${id}`, space: null, shape: "note",
      stage: "attention", created_at: new Date().toISOString(), title: null, due: null,
      remind_at: null, starred: false, status: "open", proposal_error: null, classified_at: null,
      updated_at: new Date().toISOString(), thought_count: 0, wait_reason: "low_confidence",
      duplicate_of: null,
      proposal: { shape: "note", space, title: null, due: null, remind_at: null, confidence: 0.4,
        clarify: null, duplicate_of: null, new_space: null },
      related: [],
      ...extra,
    });

    await check("#228 the Inbox nav wears the waiting count, and draws nothing at zero", async () => {
      const staleTask = attentionItem(9099, { stage: "filed", shape: "task", wait_reason: null, space });
      let payload = { items: [attentionItem(9097), attentionItem(9098)], stale: [staleTask], stale_days: 14 };
      const ctx = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true, serviceWorkers: "block" });
      const p = await ctx.newPage();
      await p.route("**/api/attention*", (route) => route.fulfill({ json: payload }));
      const countOn = (sel) =>
        p.evaluate((s) => {
          const a = [...document.querySelectorAll(s)].find((x) => x.textContent.includes("Inbox"));
          return a?.querySelector(".count")?.textContent ?? null;
        }, sel);
      try {
        await p.goto(URL);
        await p.fill('input[type="password"]', PASSWORD);
        await p.click('button[type="submit"]');
        await p.waitForSelector(".app", { timeout: 15000 });
        await p.waitForFunction(() => !!document.querySelector(".tabbar a .count"), null, { timeout: 8000 });
        if ((await countOn(".tabbar a")) !== "2") throw new Error(`phone shows ${await countOn(".tabbar a")}`);
        await p.setViewportSize({ width: 1200, height: 900 });
        await p.waitForFunction(() => !!document.querySelector("nav.pills a .count"), null, { timeout: 8000 });
        if ((await countOn("nav.pills a")) !== "2") throw new Error(`desktop shows ${await countOn("nav.pills a")}`);
        // A stale task alone is not a decision waiting, so the chip goes.
        payload = { items: [], stale: [staleTask], stale_days: 14 };
        await p.goto(URL + "/");
        await p.waitForSelector("nav.pills a");
        await p.waitForTimeout(600);
        if (await p.locator("nav.pills a .count").count()) throw new Error("a desktop chip is drawn at zero");
        await p.setViewportSize(PHONE);
        await p.waitForSelector(".tabbar a");
        await p.waitForTimeout(600);
        if (await p.locator(".tabbar a .count").count()) throw new Error("a phone chip is drawn at zero");
        return "2 on both shells; stale alone draws nothing";
      } finally {
        await ctx.close();
      }
    });

    await check("#243 a waiting row on Home opens the Inbox at its card, a stale row at Stale", async () => {
      const waiting = attentionItem(9096);
      const staleTask = attentionItem(9095, { stage: "filed", shape: "task", wait_reason: null, space });
      let payload = { items: [waiting], stale: [], stale_days: 14 };
      const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block" });
      const p = await ctx.newPage();
      await p.route("**/api/attention*", (route) => route.fulfill({ json: payload }));
      try {
        await p.goto(URL);
        await p.fill('input[type="password"]', PASSWORD);
        await p.click('button[type="submit"]');
        await p.waitForSelector(".app", { timeout: 15000 });
        await p.locator(".area-attention .row a.row-text").first().waitFor({ timeout: 8000 });
        const href = await p.locator(".area-attention .row a.row-text").first().getAttribute("href");
        if (href !== `/inbox?card=${waiting.id}`) throw new Error(`waiting row opens ${href}`);
        await p.locator(".area-attention .row a.row-text").first().click();
        await p.waitForURL(new RegExp(`/inbox\\?card=${waiting.id}`), { timeout: 8000 });
        await p.waitForFunction((id) => document.getElementById(`card-${id}`)?.classList.contains("flash") === true, waiting.id, { timeout: 6000 });
        // A stale task is not a decision: its row belongs on the Inbox's Stale tab.
        payload = { items: [], stale: [staleTask], stale_days: 14 };
        await p.goto(URL + "/");
        await p.locator(".area-attention .row a.row-text").first().waitFor({ timeout: 8000 });
        const href2 = await p.locator(".area-attention .row a.row-text").first().getAttribute("href");
        if (href2 !== `/inbox/stale?card=${staleTask.id}`) throw new Error(`stale row opens ${href2}`);
        await p.locator(".area-attention .row a.row-text").first().click();
        await p.waitForURL(new RegExp(`/inbox/stale\\?card=${staleTask.id}`), { timeout: 8000 });
        await p.waitForFunction((id) => document.getElementById(`card-${id}`)?.classList.contains("flash") === true, staleTask.id, { timeout: 6000 });
        return "waiting row -> ?card=, stale row -> /inbox/stale, both land and flash";
      } finally {
        await ctx.close();
      }
    });
  // --- #281: a session that ended while the tab was not watching rings when it comes back ---
  // The 1s countdown is throttled or frozen in a background tab, so the zero tick never runs and
  // nothing rings at the moment; `reload` catches the end up on the next wake. Stubbed at the
  // network, because a real 25-minute session cannot be waited out here, and in a context with
  // the worker blocked (no push subscription) so the ring is the announcer. The rule from the
  // owner (2026-10-07): ring then, once, unless this device has push; and never for a session
  // stopped by hand. The push case fakes a subscription the way the app asks for one.
  await check("#281 an unwatched session end rings on return, once, unless push is on", async () => {
    const whole = (offsetMs) => new Date(Date.now() + offsetMs).toISOString().replace(/\.\d{3}Z$/, "Z");
    const session = (id, ranOut, late = false) => ({
      id,
      item_id: null,
      started_at: whole(-120000),
      ends_at: whole(-60000),
      // Ran out: ended exactly at ends_at (the server stamps ended_at = ends_at). Stopped by
      // hand: ended before ends_at, or strictly past it when Stop is tapped after the time was
      // up -- `late` is that second shape, the one the exact-equality test has to keep out.
      ended_at: late ? whole(-30000) : ranOut ? whole(-60000) : whole(-90000),
      outcome: null,
      created_at: whole(-120000),
    });
    const run = async (id, { ranOut, subscribed, tracked = true, late = false }) => {
      const ctx = await browser.newContext({ viewport: PHONE, serviceWorkers: "block" });
      const p = await ctx.newPage();
      await p.addInitScript(
        ([trackId, withSub, withTrack]) => {
          window.__ring = { starts: 0 };
          for (const name of ["createBufferSource", "createOscillator"]) {
            const orig = AudioContext.prototype[name];
            AudioContext.prototype[name] = function () {
              const node = orig.call(this);
              const start = node.start.bind(node);
              node.start = (...a) => {
                window.__ring.starts++;
                return start(...a);
              };
              return node;
            };
          }
          if (withTrack) {
            try {
              // What this tab was counting when it last saw the session running. A tab that
              // never saw it running carries no key: it did not watch the session, so the
              // tracking guard must keep it silent.
              sessionStorage.setItem("tartib-session-tracking", String(trackId));
            } catch {
              /* storage refused: the check cannot mean anything, and will fail below */
            }
          }
          if (withSub && "serviceWorker" in navigator) {
            const fake = { pushManager: { getSubscription: async () => ({ endpoint: "https://example.invalid/x" }) } };
            try {
              Object.defineProperty(navigator.serviceWorker, "getRegistration", { configurable: true, value: async () => fake });
            } catch {
              /* not overridable */
            }
          }
        },
        [id, subscribed, tracked],
      );
      await p.route("**/api/sessions/current*", (route) =>
        route.fulfill({ json: { state: "awaiting", session: session(id, ranOut, late), item: null } }),
      );
      try {
        await ctx.request.post(`${URL}/api/login`, { data: { password: PASSWORD } });
        await p.goto(URL);
        await p.waitForSelector(".app", { timeout: 15000 });
        await p.locator(".session-bar.done").waitFor({ timeout: 8000 });
        await p.waitForTimeout(2000); // the chime loads its file before it starts
        return await p.evaluate(() => window.__ring.starts);
      } finally {
        await ctx.close();
      }
    };

    const ranOut = await run(77001, { ranOut: true, subscribed: false });
    if (ranOut !== 1) throw new Error(`an unwatched end rang ${ranOut} times, not once, on return`);
    const stopped = await run(77002, { ranOut: false, subscribed: false });
    if (stopped !== 0) throw new Error(`a hand-stopped session rang (${stopped})`);
    const stoppedLate = await run(77005, { ranOut: true, subscribed: false, late: true });
    if (stoppedLate !== 0) throw new Error(`a session stopped by hand after its time had run out rang (${stoppedLate})`);
    const pushed = await run(77003, { ranOut: true, subscribed: true });
    if (pushed !== 0) throw new Error(`rang while push is on (${pushed})`);
    const untracked = await run(77004, { ranOut: true, subscribed: false, tracked: false });
    if (untracked !== 0) throw new Error(`rang for a session this tab never tracked (${untracked})`);
    return "rings once for an unwatched end; silent when stopped by hand (before or after expiry), push is on, or never tracked";
  });

  } finally {
    for (const id of made) await api(page, "DELETE", `/api/items/${id}`).catch(() => {});
    for (const name of madeSpaces) await api(page, "DELETE", `/api/spaces/${name}`).catch(() => {});
    await browser.close();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
