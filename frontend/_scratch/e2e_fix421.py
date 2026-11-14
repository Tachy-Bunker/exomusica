# fix421: several events at once (idea 11). A list pasted into the add form opens as rows to check; the rows left are added in one request.
# On the fix414 mocks, plus the batch route.
import json, re, sys, os, datetime as dt
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
D = os.path.dirname(os.path.abspath(__file__))
__file__ = D + "/e2e_fix414.py"; exec(open(D + "/e2e_fix414.py").read().split("\ndef run(pw):")[0])

LIST = "Ambient set at Le Trianon, 2 Nov 20:00\nLive samedi de 20h à 23h au Glazart\n\nGlazart\n"
PARIS = ZoneInfo("Europe/Paris")

def run(pw):
    out = []
    def check(ok, name): out.append(bool(ok)); print(("ok   " if ok else "FAIL ") + name, flush=True)
    b = pw.chromium.launch(executable_path="/opt/pw-browsers/chromium")
    ctx = context(b); store = fresh_store(); mocks(ctx, store)
    st = {"posts": [], "status": 201}
    def batch(route):
        st["posts"].append(json.loads(route.request.post_data or "{}"))
        if st["status"] != 201:
            return route.fulfill(status=st["status"], content_type="application/json", body=json.dumps({"error": "Event 2: An event needs a title."}))
        route.fulfill(status=201, content_type="application/json", body=json.dumps({"events": []}))
    ctx.route(re.compile(r".*/api/calendars/club/events/batch.*"), batch)
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    def paste(text):
        pg.evaluate("""(text) => { const el = document.querySelector("input[placeholder='Type a line, then Enter']");
            const dtx = new DataTransfer(); dtx.setData('text', text);
            el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dtx, bubbles: true, cancelable: true })); }""", text)
        pg.wait_for_timeout(150)
    def open_form():
        pg.goto(f"{BASE}/calendar/club"); pg.wait_for_selector(".cal-head", timeout=8000)
        pg.click(".cal-plus"); pg.wait_for_selector("input[placeholder='Type a line, then Enter']", timeout=4000)

    # 1. one line is not a list; a list opens as rows, blank lines skipped
    open_form()
    paste("Glazart")
    check(pg.locator(".cal-paste").count() == 0, "a single line pasted is not a list")
    paste(LIST)
    pg.wait_for_selector(".cal-paste", timeout=3000)
    rows = pg.locator(".cal-paste-row")
    check(rows.count() == 3, "a list of three lines (the blank one skipped) opens as three rows")
    check(rows.nth(0).locator("input[aria-label='Title']").input_value() == "Ambient set", "the first row has its title")
    check(rows.nth(0).locator("input[aria-label='Place']").input_value() == "Le Trianon", "and its place")
    check(rows.nth(0).locator("input[aria-label='Start']").input_value() == "20:00", "and its start")
    check(rows.nth(0).locator("input[aria-label='Day']").input_value().endswith("-11-02"), "and its day, 2 November")
    sat = rows.nth(1).locator("input[aria-label='Day']").input_value()
    check(dt.date.fromisoformat(sat).weekday() == 5, f"'samedi' is a Saturday ({sat})")
    check(rows.nth(1).locator("input[aria-label='End']").input_value() == "23:00", "and its end is read")
    today_paris = dt.datetime.now(PARIS).date().isoformat()
    check(rows.nth(2).locator("input[aria-label='Day']").input_value() == today_paris, "a line with no day takes the day of the form")

    # 2. a line with no title is shown, and cannot be added until it has one
    open_form()
    paste("Ambient set at Le Trianon, 2 Nov 20:00\n20:00 at the Hall")
    pg.wait_for_timeout(120)
    check(pg.locator(".cal-paste-row").nth(1).locator("input[type='checkbox']").is_disabled(), "a line with no title cannot be added")
    check(pg.locator(".cal-paste-row").nth(1).locator(".cal-note").count() == 1, "and says so")
    check(pg.locator(".cal-paste-actions .cal-primary").inner_text() == "Add 1 event", "the button counts only what can be added")
    pg.locator(".cal-paste-row").nth(1).locator("input[aria-label='Title']").fill("Hall set"); pg.wait_for_timeout(100)
    check(pg.locator(".cal-paste-actions .cal-primary").inner_text() == "Add 2 events", "a title makes it count again")

    # 3. back to the form, then the list again: the rows left are added in one request
    pg.click(".cal-paste-actions .cal-quiet"); pg.wait_for_timeout(120)
    check(pg.locator(".cal-paste").count() == 0 and pg.locator("input[placeholder='Type a line, then Enter']").count() == 1, "Back returns to the form")
    open_form(); paste(LIST); pg.wait_for_selector(".cal-paste", timeout=3000)
    pg.locator(".cal-paste-row").nth(2).locator("button.cal-paste-x").click(); pg.wait_for_timeout(100)
    check(pg.locator(".cal-paste-row").count() == 2, "a line can be taken off the list")
    pg.locator(".cal-paste-actions .cal-primary").click()
    pg.wait_for_function("document.querySelector('.cal-paste') === null", timeout=4000)
    check(len(st["posts"]) == 1 and len(st["posts"][0]["events"]) == 2, "the two lines go in one request")
    ev = st["posts"][0]["events"]
    first = dt.datetime.fromisoformat(ev[0]["startsAt"].replace("Z", "+00:00")).astimezone(PARIS)
    check(first.strftime("%m-%d %H:%M") == "11-02 20:00", "the first starts at 20:00 in Paris on 2 November")
    check(ev[0]["title"] == "Ambient set" and ev[0]["location"] == "Le Trianon" and ev[0]["lat"] == 48.8836 and ev[0]["allDay"] is False, "it keeps its place, and the coordinates the calendar knows")
    check(ev[1]["endsAt"] is not None and dt.datetime.fromisoformat(ev[1]["endsAt"].replace("Z", "+00:00")).astimezone(PARIS).strftime("%H:%M") == "23:00", "the second ends at 23:00")
    check(ev[1]["title"] == "Live" and ev[1]["addedBy"] is not None, "and is named as it was read")

    # 4. a refused list stays open, with the reason, and nothing is lost from it
    open_form(); paste(LIST); pg.wait_for_selector(".cal-paste", timeout=3000)
    st["status"] = 400
    pg.locator(".cal-paste-actions .cal-primary").click()
    pg.wait_for_selector(".cal-paste p.cal-note", timeout=3000)
    check(pg.locator(".cal-paste").count() == 1 and pg.locator(".cal-paste-row").count() == 3, "a refused list stays open, with its rows")
    check("Event 2: An event needs a title." in pg.locator(".cal-paste p.cal-note").first.inner_text(), "and says which event was refused")
    check(not errs, f"no page errors {errs[:2]}")
    ctx.close(); b.close()
    print(f"{sum(out)}/{len(out)} checks passed")
    sys.exit(0 if all(out) else 1)

with sync_playwright() as pw:
    run(pw)
