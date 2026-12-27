import assert from "node:assert/strict";
import test from "node:test";
import { releaseTop, settle, type Travel } from "./sheetMotion";

const drag: Travel = {
  id: 1, top: 182, y: 230, min: 62, half: 182, max: 418, moved: true,
  lastTime: 1000, lastY: 230, speed: 0,
};

test("compact screens use measured stops and a hidden header never adds a stop", () => {
  assert.equal(settle(drag, 152, 0, 1010), "half");
  assert.equal(settle(drag, 270, 146, 1010), "header");
  assert.equal(settle(drag, 270, 0, 1010), "half");
  assert.equal(settle(drag, 404, 0, 1010), "peek");
  assert.equal(settle(drag, 100, 0, 1010), "full");
});

test("a slow pull can land on half or the header even after long travel", () => {
  const phone = { ...drag, top: 44, min: 44, half: 420, max: 710 };
  assert.equal(settle(phone, 409, 150, 1000), "half");
  assert.equal(settle(phone, 553, 150, 1000), "header");
  assert.equal(settle({ ...phone, top: 710, speed: -1 }, 420, 150, 1190), "half");
  const invite = { ...phone, half: 170, top: 170 };
  assert.equal(settle(invite, 186, 0, 1000), "half");
});

test("a deliberate flick follows the release direction without reversing at the ends", () => {
  assert.equal(settle({ ...drag, speed: 1 }, 217, 130, 1010), "peek");
  assert.equal(settle({ ...drag, speed: -1 }, 147, 130, 1010), "full");
  assert.equal(settle({ ...drag, top: 418, speed: .9 }, 418, 130, 1010), "peek");
  assert.equal(settle({ ...drag, top: 62, speed: -.9 }, 62, 130, 1010), "full");
});

const phone: Travel = {
  id: 1, top: 44, y: 99, min: 44, half: 390, max: 680, moved: true,
  lastTime: 1000, lastY: 445, speed: 0,
};

test("a pull onto half holds from above and below, without requiring a pause", () => {
  for (const { min, half, max } of [phone, { min: 62, half: 182, max: 418 }, { min: 44, half: 420, max: 710 }]) {
    for (const start of ["full", "peek"] as const) {
      const top = start === "full" ? min : max;
      for (const offset of [-40, -24, 0, 24, 40]) {
        const target = half + offset;
        for (const duration of [175, 300, 600, 950]) {
          const drag = { ...phone, min, half, max, top, speed: (target - top) / duration };
          for (const time of [1010, 1150]) {
            assert.equal(settle(drag, target, 140, time), "half");
            assert.equal(settle(drag, target, 0, time, start), "half");
          }
        }
      }
    }
  }
});

test("small slow corrections from half stay there, including on Home and Hub", () => {
  for (const delta of [-44, -39, 39, 44]) {
    const drag = { ...phone, top: phone.half, speed: delta / 280 };
    assert.equal(settle(drag, phone.half + delta, 149, 1010), "half");
    assert.equal(settle(drag, phone.half + delta, 0, 1010, "half"), "half");
  }
});

test("a deliberate flick away from half and a fling below it still work", () => {
  const up = { ...phone, top: phone.half, speed: -1 };
  const down = { ...up, speed: 1 };
  assert.equal(settle(up, 350, 149, 1010), "full");
  assert.equal(settle(down, 430, 149, 1010), "peek");
  assert.equal(settle(up, 350, 0, 1010, "half"), "full");
  assert.equal(settle(down, 430, 0, 1010, "half"), "peek");
  assert.equal(settle({ ...up, top: 680 }, 590, 149, 1010), "full");
  assert.equal(settle({ ...down, top: 680 }, 680, 149, 1010), "peek");
  assert.equal(settle({ ...up, top: 44 }, 44, 149, 1010), "full");
});

test("pointer up supplies the final position even if the last move was coalesced", () => {
  const drag = { ...phone, lastY: 370, speed: 1.2 };
  const top = releaseTop(drag, 445);
  assert.equal(top, phone.half);
  assert.equal(settle(drag, top, 149, 1010), "half");
  assert.equal(releaseTop(drag, -50), phone.min);
  assert.equal(releaseTop(drag, 915), phone.max);
});

test("the artwork stop wins when closer, and hidden artwork cannot add a stop", () => {
  assert.equal(settle(phone, 531, 149, 1150), "header");
  assert.equal(settle(phone, 531, 0, 1150), "half");
  assert.equal(settle(phone, 434, 246, 1150), "header");
  assert.equal(settle(phone, 390, 246, 1150), "half");
  assert.equal(settle(phone, 405, 280, 1150), "half");
});
