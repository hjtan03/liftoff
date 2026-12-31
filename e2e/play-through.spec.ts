import { expect, type Page, test } from "@playwright/test";
import { FIRST_LAUNCH_DATE } from "../src/questions/schedule.ts";

// The five answers follow from the questions' own constants; see public/questions/001.json.
const EXACT_ANSWERS = ["184", "405", "2400", "1500", "7"];
// A stage's result comes up once its burn has played, up to a few seconds for liftoff.
const AFTER_THE_BURN = { timeout: 10_000 };

/** Plays all five stages with the same guess and opens the flight report; quick with motion reduced. */
async function flyWholeLaunch(page: Page, guess: string) {
  for (let stage = 1; stage <= 5; stage += 1) {
    await page.getByLabel("Your answer").fill(guess);
    await page.getByRole("button", { name: `Fire stage ${stage}` }).click();
    await page
      .getByRole("button", { name: /^(Next stage|Flight report)$/ })
      .click();
  }
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${FIRST_LAUNCH_DATE}T12:00:00`));
});

test("five exact answers reach Neptune with a full share string", async ({
  page,
}) => {
  // Each stage burns for a few seconds before its result, and the camera pulls back at the end: about 25 s in all.
  test.setTimeout(60_000);
  await page.goto("./");
  for (const [stage, answer] of EXACT_ANSWERS.entries()) {
    await expect(
      page.getByText(`Stage ${stage + 1}`, { exact: true }),
    ).toBeVisible();
    await page.getByLabel("Your answer").fill(answer);
    await page.getByRole("button", { name: `Fire stage ${stage + 1}` }).click();
    await expect(page.getByRole("heading", { name: "Docked." })).toBeVisible(
      AFTER_THE_BURN,
    );
    await page
      .getByRole("button", {
        name: stage === 4 ? "Flight report" : "Next stage",
      })
      .click();
  }
  await expect(page.locator(".dest")).toHaveText("Reached Neptune");
  await expect(page.locator(".share")).toHaveText(
    "🚀 Liftoff #001 🎯🎯🎯🎯🎯\nReached Neptune · 6,250 / 6,250 fuel\nhttps://dailyliftoff.app",
  );
});

test("a guess hundreds of times off is scrubbed", async ({ page }) => {
  await page.goto("./");
  await page.getByLabel("Your answer").fill("100000");
  await page.getByRole("button", { name: "Fire stage 1" }).click();
  await expect(page.getByRole("heading", { name: "Scrubbed." })).toBeVisible(
    AFTER_THE_BURN,
  );
  await expect(page.locator(".stats")).toContainText("+0");
});

test("the fire button waits for a positive number", async ({ page }) => {
  await page.goto("./");
  const fire = page.getByRole("button", { name: "Fire stage 1" });
  await expect(fire).toBeDisabled();
  await page.getByLabel("Your answer").fill("abc");
  await expect(
    page.getByText("Enter a positive number, like 4200 or 4.2k."),
  ).toBeVisible();
  await expect(fire).toBeDisabled();
  await page.getByLabel("Your answer").fill("4.2k");
  await expect(fire).toBeEnabled();
});

test("a guess that misses by a lot still earns some fuel", async ({ page }) => {
  await page.goto("./");
  // 368 days for a wait of 184: twice the answer.
  await page.getByLabel("Your answer").fill("368");
  await page.getByRole("button", { name: "Fire stage 1" }).click();
  await expect(page.getByRole("heading", { name: "Suborbital." })).toBeVisible(
    AFTER_THE_BURN,
  );
  await expect(page.locator(".crowd")).toContainText("2.0× too high");
  await expect(page.locator(".stats")).toContainText("+315");
});

test("the calculator's result can be used as the answer, and the answer field takes typing while it is open", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Calculator" }).click();
  for (const key of ["4", "2", "×", "1", "2"])
    await page
      .locator(".keys")
      .getByRole("button", { name: key, exact: true })
      .click();
  await page.getByRole("button", { name: "Use as answer" }).click();
  await expect(page.getByLabel("Your answer")).toHaveValue("504");
  await expect(page.getByLabel("Your answer")).toBeFocused();

  // With the calculator open again, typing in the answer field goes to the answer, not the calculator.
  await page.getByRole("button", { name: "Calculator" }).click();
  await page.getByLabel("Your answer").fill("");
  await page.getByLabel("Your answer").pressSequentially(EXACT_ANSWERS[0]);
  await expect(page.getByLabel("Your answer")).toHaveValue(EXACT_ANSWERS[0]);
  await expect(page.locator(".calc-main")).toHaveText("42×12");
});

test("the scratch pad's notes come back beside the real numbers", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Scratch pad" }).click();
  await page
    .getByRole("textbox", { name: "Scratch pad" })
    .fill("6 months of 30 days");
  await page.getByLabel("Your answer").fill(EXACT_ANSWERS[0]);
  await page.getByRole("button", { name: "Fire stage 1" }).click();
  await expect(page.locator(".notes")).toContainText(
    "6 months of 30 days",
    AFTER_THE_BURN,
  );
});

test("a question set the server cannot return offers another try, which loads the game", async ({
  page,
}) => {
  let isServerUp = false;
  await page.route("**/questions/001.json", (route) =>
    isServerUp ? route.continue() : route.fulfill({ status: 503 }),
  );
  await page.goto("./");
  await expect(page.getByText("Lost the signal.")).toBeVisible({
    timeout: 10_000,
  });
  // The technical reason is for the error reports, not the player.
  await expect(page.locator(".card")).not.toContainText("503");
  await expect(page.getByLabel("Your answer")).toHaveCount(0);

  isServerUp = true;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByLabel("Your answer")).toBeVisible();
});

test("a first request that fails is tried again, and the game loads with no refresh", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/questions/001.json", (route) => {
    requests += 1;
    return requests === 1 ? route.abort() : route.continue();
  });
  await page.goto("./");
  await expect(page.getByLabel("Your answer")).toBeVisible();
  await expect(page.getByText("Lost the signal.")).toHaveCount(0);
  expect(requests).toBe(2);
});

test("a day with no question set says so and points to the archive", async ({
  page,
}) => {
  // Noon Eastern on launch 3's day, so the archive has something in it.
  const launch3 = new Date(`${FIRST_LAUNCH_DATE}T12:00:00`);
  launch3.setDate(launch3.getDate() + 2);
  await page.clock.setFixedTime(launch3);
  await page.route("**/questions/003.json", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.goto("./");
  await expect(page.getByText("No launch today.")).toBeVisible();
  await expect(page.locator(".card")).toContainText("Check back tomorrow");
  await expect(page.locator(".card")).not.toContainText("404");
  await page.getByRole("link", { name: "fly a past launch" }).click();
  await expect(page.locator(".archive-id")).toHaveText(["#002", "#001"]);
});

test("a revealed stage is recorded and shows the crowd the server returns", async ({
  page,
}) => {
  const recorded: unknown[] = [];
  await page.route("**/api/guess", async (route) => {
    recorded.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        hit: true,
        exact: true,
        points: 1250,
        crowd: {
          players: 40,
          unhintedPlayers: 30,
          closeShare: 0.25,
          percentile: 0.9,
        },
      },
    });
  });
  await page.goto("./");
  await page.getByLabel("Your answer").fill(EXACT_ANSWERS[0]);
  await page.getByRole("button", { name: "Fire stage 1" }).click();
  await expect(page.locator(".crowd")).toContainText(
    "25% of 30 players without hints got within 10%, and you were closer than 90% of them.",
    AFTER_THE_BURN,
  );
  expect(recorded).toEqual([
    { launch: 1, stage: 1, guess: Number(EXACT_ANSWERS[0]), hints: [] },
  ]);
});

test("hints cost fuel, survive a refresh, and are marked in the shared result", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 568 });
  const sent: { hints: string[] }[] = [];
  await page.route("**/api/guess", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 500 });
  });
  await page.goto("./");
  await page.getByRole("button", { name: "Hint" }).click();
  const panel = page.getByRole("region", { name: "Hints" });
  await expect(panel).toContainText("Most you can earn: 1,250");

  // On the narrowest phone the panel sits between the question and the answer, covering neither.
  // Tried until it holds: a font arriving between two measurements moves everything.
  const expectNothingCovered = () =>
    expect(async () => {
      const question = (await page.locator(".prompt").boundingBox())!;
      const box = (await panel.boundingBox())!;
      const controls = (await page.locator(".dock").boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(question.y + question.height);
      expect(box.y + box.height).toBeLessThanOrEqual(controls.y);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }).toPass({ timeout: 5_000 });
  await expectNothingCovered();
  await expect(page.locator(".prompt")).toBeInViewport({ ratio: 1 });

  await panel.getByRole("button", { name: /^Numbers/ }).click();
  await expect(panel).toContainText("Days from January through June: 181 days");
  await expect(panel).toContainText("Most you can earn: 600");
  await page.reload();
  await expect(panel).toContainText("181 days");
  await expect(panel).toContainText("600");

  await page.getByLabel("Your answer").fill(EXACT_ANSWERS[0]);
  await page.getByRole("button", { name: "Fire stage 1" }).click();
  await expect(page.locator(".stats")).toContainText("+600");
  await expect(page.locator(".hints-used")).toContainText(
    "Hint used: Numbers. Cost: 650 fuel.",
  );
  await page.getByRole("button", { name: "Next stage" }).click();
  await expect(panel).toHaveCount(0);
  for (let stage = 2; stage <= 5; stage += 1) {
    await page.getByRole("button", { name: "Hint" }).click();
    await expect(panel).toBeFocused();
    await expectNothingCovered();
    await page.getByLabel("Your answer").fill(EXACT_ANSWERS[stage - 1]);
    await page.getByRole("button", { name: `Fire stage ${stage}` }).click();
    await page
      .getByRole("button", { name: /^(Next stage|Flight report)$/ })
      .click();
  }
  await expect(page.locator(".share")).toContainText("🎯💡🎯🎯🎯🎯");
  await expect(page.locator(".share")).toContainText("5,600 / 6,250 fuel");
  expect(sent.map(({ hints }) => hints)).toEqual([["numbers"], [], [], [], []]);
});

test("without the server the reveal still plays, with no crowd line", async ({
  page,
}) => {
  await page.route("**/api/guess", (route) => route.fulfill({ status: 500 }));
  await page.goto("./");
  await page.getByLabel("Your answer").fill(EXACT_ANSWERS[0]);
  await page.getByRole("button", { name: "Fire stage 1" }).click();
  await expect(page.getByRole("heading", { name: "Docked." })).toBeVisible(
    AFTER_THE_BURN,
  );
  await expect(page.locator(".crowd")).not.toContainText("players");
  await expect(page.locator(".crowd")).not.toContainText("Checking");
});

test("a refresh resumes the run where it left off", async ({ page }) => {
  await page.goto("./");
  await page.getByLabel("Your answer").fill(EXACT_ANSWERS[0]);
  await page.getByRole("button", { name: "Fire stage 1" }).click();
  await page.getByRole("button", { name: "Next stage" }).click();
  await page.getByLabel("Your answer").fill("42");

  await page.reload();
  await expect(page.getByText("Stage 2", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Your answer")).toHaveValue("42");
});

test("before the first launch the site counts down", async ({ page }) => {
  const dayBefore = new Date(`${FIRST_LAUNCH_DATE}T12:00:00`);
  dayBefore.setDate(dayBefore.getDate() - 1);
  await page.clock.setFixedTime(dayBefore);
  await page.goto("./");
  await expect(page.getByText("T−1 day")).toBeVisible();
  await expect(page.locator(".card")).toContainText(
    "midnight Eastern on Friday, January 1.",
  );
  await expect(page.getByLabel("Your answer")).toHaveCount(0);
});

test.describe("the archive", () => {
  // Noon Eastern on launch 3's day: launches 1 and 2 are in the archive.
  test.beforeEach(async ({ page }) => {
    const launch3 = new Date(`${FIRST_LAUNCH_DATE}T12:00:00`);
    launch3.setDate(launch3.getDate() + 2);
    await page.clock.setFixedTime(launch3);
  });

  test("lists past launches and replays one apart from today's run", async ({
    page,
  }) => {
    const recorded: unknown[] = [];
    await page.route("**/api/guess", async (route) => {
      recorded.push(route.request().postDataJSON());
      await route.fulfill({ status: 500 });
    });
    await page.goto("./");
    await page.getByLabel("Your answer").fill("42");

    await page.getByRole("link", { name: "Archive" }).click();
    await expect(page.locator(".archive-id")).toHaveText(["#002", "#001"]);
    await page.getByRole("link", { name: /#001/ }).click();
    await expect(page.locator(".meta")).toContainText("Replay #001");
    await page.getByLabel("Your answer").fill(EXACT_ANSWERS[0]);
    await page.getByRole("button", { name: "Fire stage 1" }).click();
    await expect(page.getByRole("heading", { name: "Docked." })).toBeVisible(
      AFTER_THE_BURN,
    );
    // A replay never records its guesses with the server.
    expect(recorded).toEqual([]);

    // Today's run is still where it was left.
    await page.getByRole("link", { name: "Today" }).click();
    await expect(page.getByLabel("Your answer")).toHaveValue("42");
    await page.getByRole("link", { name: "Archive" }).click();
    await expect(page.locator(".archive-row").last()).toContainText(
      "In progress",
    );
  });

  test("keeps future launches shut", async ({ page }) => {
    await page.goto("./?launch=9");
    await expect(page.getByText("Still on the pad.")).toBeVisible();
    await expect(page.getByLabel("Your answer")).toHaveCount(0);
  });
});

test("the game reports opening the launch, the tools and the share, once each", async ({
  page,
}) => {
  // What is reported doesn't depend on the burns, so they are skipped.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const events: unknown[] = [];
  await page.route("**/api/event", async (route) => {
    events.push(route.request().postDataJSON());
    await route.fulfill({ json: { recorded: true } });
  });
  await page.goto("./");
  await page.getByRole("button", { name: "Calculator", exact: true }).click();
  // On a phone the open calculator covers its own button, so it closes by its cross.
  await page.getByRole("button", { name: "Close calculator" }).click();
  await page.getByRole("button", { name: "Calculator", exact: true }).click();
  await page.getByRole("button", { name: "Close calculator" }).click();
  await page.getByRole("button", { name: "Scratch pad" }).click();
  await page.getByRole("textbox", { name: "Scratch pad" }).fill("42 km");
  for (const [stage, answer] of EXACT_ANSWERS.entries()) {
    await page.getByLabel("Your answer").fill(answer);
    await page.getByRole("button", { name: `Fire stage ${stage + 1}` }).click();
    await page
      .getByRole("button", {
        name: stage === 4 ? "Flight report" : "Next stage",
      })
      .click(AFTER_THE_BURN);
  }
  await page.getByRole("button", { name: "Copy result" }).click(AFTER_THE_BURN);
  await expect.poll(() => events.length).toBe(5);
  expect(events).toEqual(
    expect.arrayContaining([
      { launch: 1, name: "launch_opened" },
      { launch: 1, name: "calculator_used" },
      { launch: 1, name: "notes_used" },
      { launch: 1, name: "launch_finished" },
      { launch: 1, name: "result_shared" },
    ]),
  );
});

test("Enter moves on to the next stage once the result is up", async ({
  page,
  isMobile,
}) => {
  await page.goto("./");
  await page.getByLabel("Your answer").fill(EXACT_ANSWERS[0]);
  await page.getByLabel("Your answer").press("Enter");
  await expect(page.getByRole("heading", { name: "Docked." })).toBeVisible(
    AFTER_THE_BURN,
  );
  await page.keyboard.press("Enter");
  await expect(page.getByText("Stage 2", { exact: true })).toBeVisible();
  // With a mouse the answer field is ready for the next guess without a click; on a touch screen that would throw the keyboard up over the question.
  if (isMobile) {
    await expect(page.getByLabel("Your answer")).not.toBeFocused();
    await page.getByLabel("Your answer").tap();
  }
  await expect(page.getByLabel("Your answer")).toBeFocused();
  await page.keyboard.type(EXACT_ANSWERS[1]);
  await expect(page.getByLabel("Your answer")).toHaveValue(EXACT_ANSWERS[1]);
});

test("a slow font server does not stop the scene from being drawn", async ({
  page,
}) => {
  // Never answered: Safari's engine applies no styles while a stylesheet is pending.
  await page.route("**/fonts.googleapis.com/**", () => {});
  await page.goto("./", { waitUntil: "commit" });
  await expect(page.locator("#answer")).toBeVisible();
  await expect(page.locator(".mission-sky")).toBeVisible();
  await expect(page.locator(".crash")).toHaveCount(0);
});

test("the game's script failing to load once is recovered from", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/assets/*.js", (route) => {
    requests += 1;
    return requests === 1 ? route.abort() : route.continue();
  });
  await page.goto("./").catch(() => {
    // The page reloads itself while it is still loading.
  });
  await expect(page.getByLabel("Your answer")).toBeVisible();
});

test("the game's script never loading says so instead of leaving a blank page", async ({
  page,
}) => {
  await page.route("**/assets/*.js", (route) => route.abort());
  await page.goto("./").catch(() => {
    // The page reloads itself while it is still loading.
  });
  await expect(page.getByText("Liftoff couldn’t load.")).toBeVisible();
});

test("a crash shows the way out and is reported", async ({ page }) => {
  const reports: Record<string, string>[] = [];
  await page.route("**/api/error", async (route) => {
    reports.push(route.request().postDataJSON());
    await route.fulfill({ json: { recorded: true } });
  });
  // A set with no questions in it is one the game cannot draw.
  await page.route("**/questions/001.json", (route) =>
    route.fulfill({ json: { id: "001", questions: [] } }),
  );
  await page.goto("./");
  await expect(page.getByText("Houston, we have a problem.")).toBeVisible();
  await expect.poll(() => reports.length).toBe(1);
  expect(reports[0].message).toContain("Error");
  expect(reports[0].route).toBe("/");
});

test("flying today's launch again keeps the first result, and what another tab finished meanwhile", async ({
  page,
}) => {
  // Nothing burns with motion reduced, so two whole launches take a moment.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  const history = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem("liftoff.2027.history") ?? "{}"),
    );
  await flyWholeLaunch(page, "400");
  await expect(page.locator(".report")).toBeVisible();
  const first = (await history())["001"];

  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("liftoff.2027.history")!);
    saved["002"] = { points: 10, grid: "🔴" };
    localStorage.setItem("liftoff.2027.history", JSON.stringify(saved));
  });
  await page.getByRole("button", { name: "Fly it again" }).click();
  await flyWholeLaunch(page, "1000");
  await expect(page.locator(".report")).toBeVisible();
  expect(await history()).toEqual({
    "001": first,
    "002": { points: 10, grid: "🔴" },
  });
});

test("saves from before the launch numbers started over are cleared and change nothing", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  await flyWholeLaunch(page, "400");
  await expect(page.locator(".report")).toBeVisible();
  // The same finished launch, as the old version of the game kept it.
  const kept = await page.evaluate(() => {
    const run = localStorage.getItem("liftoff.2027.run")!;
    const history = localStorage.getItem("liftoff.2027.history")!;
    const playerId = localStorage.getItem("liftoff.playerId");
    localStorage.clear();
    localStorage.setItem("liftoff.run", run);
    localStorage.setItem("liftoff.history", history);
    localStorage.setItem("liftoff.archive.001", run);
    localStorage.setItem("liftoff.archive.002", run);
    localStorage.setItem("liftoff.sound", "off");
    localStorage.setItem("liftoff.playerId", playerId!);
    return { "liftoff.playerId": playerId, "liftoff.sound": "off" };
  });
  expect(kept["liftoff.playerId"]).toBeTruthy();

  await page.reload();
  await expect(page.getByText("Stage 1", { exact: true })).toBeVisible();
  await expect(page.locator(".hud-number")).toHaveText("0");
  expect(
    await page.evaluate(() =>
      Object.fromEntries(
        Object.entries(localStorage).filter(
          ([key]) => !key.startsWith("liftoff.2027."),
        ),
      ),
    ),
  ).toEqual(kept);
  await flyWholeLaunch(page, "1000");
  await expect(page.locator(".streak")).toContainText("Launches flown 1");
});

test("coming back to a page left open overnight brings up the new day's launch", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.locator(".meta")).toContainText("Launch #001");
  const nextDay = new Date(`${FIRST_LAUNCH_DATE}T12:00:00`);
  nextDay.setDate(nextDay.getDate() + 1);
  await page.clock.setFixedTime(nextDay);
  await page.evaluate('document.dispatchEvent(new Event("visibilitychange"))');
  await expect(page.locator(".meta")).toContainText("Launch #002");
});

test("the result can be copied in a browser with no clipboard", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(
    'Object.defineProperty(navigator, "clipboard", { value: undefined })',
  );
  await page.goto("./");
  await flyWholeLaunch(page, "400");
  await page.getByRole("button", { name: "Copy result" }).click();
  await expect(page.getByRole("status")).toHaveText(/^(Copied|Selected)/);
});

test("Enter presses the calculator's Use as answer and Close, and is equals on the keypad", async ({
  page,
}) => {
  await page.goto("./");
  const openCalculator = () =>
    page.getByRole("button", { name: "Calculator", exact: true }).click();
  await openCalculator();
  await page.keyboard.type("42*12");
  await page.keyboard.press("Enter");
  await expect(page.locator(".calc-main")).toHaveText("504");
  await page.getByRole("button", { name: "Use as answer" }).press("Enter");
  await expect(page.getByLabel("Your answer")).toHaveValue("504");
  await expect(page.locator(".calc")).toBeHidden();
  await openCalculator();
  await page.getByRole("button", { name: "Close calculator" }).press("Enter");
  await expect(page.locator(".calc")).toBeHidden();
});

test.describe("a reload", () => {
  test("in the middle of a burn brings the result up settled", async ({
    page,
  }) => {
    await page.goto("./");
    await page.getByLabel("Your answer").fill(EXACT_ANSWERS[0]);
    await page.getByRole("button", { name: "Fire stage 1" }).click();
    await expect(page.locator(".mission-smoke")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Docked." })).toHaveCount(0);
    await page.reload();
    // Sooner than the burn could have played.
    await expect(page.getByRole("heading", { name: "Docked." })).toBeVisible({
      timeout: 2500,
    });
    await expect(page.locator(".hud-number")).toHaveText("1,250");
  });

  test("on a result keeps it, and after the last one keeps the report", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const guesses: unknown[] = [];
    await page.route("**/api/guess", async (route) => {
      guesses.push(route.request().postDataJSON());
      await route.fulfill({ status: 500 });
    });
    await page.goto("./");
    await page.getByLabel("Your answer").fill("140");
    await page.getByRole("button", { name: "Fire stage 1" }).click();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "In orbit." }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Next stage" }).click();
    for (const stage of [2, 3, 4, 5]) {
      await page.getByLabel("Your answer").fill(EXACT_ANSWERS[stage - 1]);
      await page.getByRole("button", { name: `Fire stage ${stage}` }).click();
      await page
        .getByRole("button", { name: /^(Next stage|Flight report)$/ })
        .click();
    }
    const share = await page.locator(".share").textContent();
    expect(share).toContain("🟡🎯🎯🎯🎯");
    await page.reload();
    await expect(page.locator(".share")).toHaveText(share ?? "");
    await expect(page.locator(".streak")).toContainText("Streak 1");
    // Neither reload sent a guess again.
    expect(guesses).toHaveLength(5);
  });
});

test("a launch plays to the end with the connection gone", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  await expect(page.getByLabel("Your answer")).toBeVisible();
  await context.setOffline(true);
  await flyWholeLaunch(page, "400");
  await expect(page.locator(".dest")).toHaveText(/^Reached /);
  await expect(page.locator(".streak")).toContainText("Launches flown 1");
});

test("a launch plays from the keyboard alone, through to the copied result", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone has no keyboard until the field is tapped");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(recordCopiedText);
  await page.goto("./");
  for (const [stage, answer] of EXACT_ANSWERS.entries()) {
    await expect(page.getByLabel("Your answer")).toBeFocused();
    await expect(
      page.getByText(`Stage ${stage + 1}`, { exact: true }),
    ).toBeVisible();
    await page.keyboard.type(answer);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Docked." })).toBeFocused();
    await page.keyboard.press("Enter");
  }
  await expect(page.locator(".dest")).toBeFocused();
  await expect(page.getByRole("button", { name: "Copy result" })).toBeVisible();
  for (let presses = 0; presses < 10; presses += 1) {
    await page.keyboard.press("Tab");
    if (await page.locator("button:focus", { hasText: "Copy result" }).count())
      break;
  }
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Copied.");
});

test("with motion reduced, a result comes up at once and nothing burns", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  await page.getByLabel("Your answer").fill(EXACT_ANSWERS[0]);
  await page.getByRole("button", { name: "Fire stage 1" }).click();
  await expect(page.getByRole("heading", { name: "Docked." })).toBeVisible({
    timeout: 1500,
  });
  await expect(page.locator(".mission-smoke")).toHaveCount(0);
});

/** Stands in for the clipboard, which each browser guards in its own way, and keeps what was copied. */
const recordCopiedText = `
  globalThis.copiedText = [];
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: async (text) => void globalThis.copiedText.push(text) },
  });
`;

test("the share button copies exactly the text on the card", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(recordCopiedText);
  await page.goto("./");
  await flyWholeLaunch(page, "400");
  await page.getByRole("button", { name: "Copy result" }).click();
  await expect(page.getByRole("status")).toHaveText("Copied.");
  const shown = await page.locator(".share").textContent();
  expect(await page.evaluate("globalThis.copiedText")).toEqual([shown]);
  expect(shown).toMatch(
    /^🚀 Liftoff #001 .+\nReached .+\nhttps:\/\/dailyliftoff\.app$/u,
  );
});

test("a past launch replays to its own report, outside the streak", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const launch3 = new Date(`${FIRST_LAUNCH_DATE}T12:00:00`);
  launch3.setDate(launch3.getDate() + 2);
  await page.clock.setFixedTime(launch3);
  await page.goto("./?launch=1");
  await flyWholeLaunch(page, "400");
  await expect(page.locator(".streak")).toContainText("A replay");
  await page.getByRole("link", { name: "Back to the archive" }).click();
  await expect(page.getByRole("link", { name: /^#001/ })).toContainText(
    "Replayed",
  );
  await expect(page.getByRole("link", { name: /^#002/ })).toContainText(
    "Not flown yet",
  );
  expect(
    await page.evaluate(() => localStorage.getItem("liftoff.2027.history")),
  ).toBeNull();
});
