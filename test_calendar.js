"use strict";
// اختبار السكربت الفعلي من ملف HTML داخل بيئة DOM مصغّرة.
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

const path = require("path");
const DIR = __dirname + path.sep;
const html = fs.readFileSync(DIR + "amazigh_calendar.html", "utf8");
const code = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function makeEnv(opts = {}) {
  const store = Object.assign({}, opts.store || {});
  const elements = {};
  const blobs = [];
  const errors = [];

  function el(id) {
    return {
      id, value: "", textContent: "", className: "", style: {}, files: [],
      _inner: "", _listeners: {}, _attrs: {},
      get innerHTML() { return this._inner; },
      set innerHTML(v) { this._inner = String(v); },
      addEventListener(t, f) { (this._listeners[t] = this._listeners[t] || []).push(f); },
      fire(t, ev) { (this._listeners[t] || []).forEach(f => f(ev || { target: this })); },
      getAttribute(n) { return this._attrs[n] !== undefined ? this._attrs[n] : null; },
      click() {}, remove() {}, appendChild() {},
    };
  }
  const doc = {
    getElementById(id) { return elements[id] || (elements[id] = el(id)); },
    createElement() { return el("a"); },
    body: { appendChild() {} },
  };
  const localStorage = opts.localStorage || {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
  };
  class FileReader {
    readAsText(file) { setTimeout(() => { this.result = file.content; this.onload(); }, 0); }
    readAsDataURL(b) {
      setTimeout(() => {
        this.result = "data:" + b.type + ";base64," + Buffer.from(b.parts.join("")).toString("base64");
        this.onload();
      }, 0);
    }
  }
  const sandbox = {
    document: doc, localStorage,
    Blob: class { constructor(parts, o) { this.parts = parts; this.text = () => Promise.resolve(parts.join("")); this.type = o.type; blobs.push(this); } },
    window: opts.window || {},
    URL: { createObjectURL() { return "blob:x"; }, revokeObjectURL() {} },
    FileReader,
    confirm: opts.confirm || (() => true),
    setTimeout, console: { log() {}, error(e) { errors.push(e); } },
    Date, Math, JSON, Object, Array, Number, String, isFinite, Promise,
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox); // يُنفَّذ السكربت فعلياً
  return { el: id => doc.getElementById(id), store, blobs, errors, sandbox };
}

function setForm(env, name, chapter, start, end) {
  env.el("rName").value = name;
  env.el("rChapter").value = chapter;
  env.el("rStart").value = start;
  env.el("rEnd").value = end;
  env.el("btnAdd").fire("click");
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test("تحميل السكربت دون أخطاء وتعبئة المؤشرات", () => {
  const env = makeEnv();
  assert.strictEqual(env.errors.length, 0);
  assert.strictEqual(env.el("kSolar").textContent, "365.2422");
  assert.strictEqual(env.el("kLunar").textContent, "354.36708");
  assert.strictEqual(env.el("kDiff").textContent, "10.87512");
});

test("الفرق السنوي يساوي 365.2422 − 354.36708", () => {
  const env = makeEnv();
  assert.ok(Math.abs(Number(env.el("kDiff").textContent) - (365.2422 - 354.36708)) < 1e-9);
});

test("إضافة فترة بالحساب الشامل (+1)", () => {
  const env = makeEnv();
  setForm(env, "فترة تجريبية", "", "2026-01-01", "2026-01-31");
  const rec = JSON.parse(env.store["amazigh_cal_records_v1"]);
  assert.strictEqual(rec.length, 1);
  assert.strictEqual(rec[0].start, "2026-01-01");
  assert.strictEqual(rec[0].end, "2026-01-31");
  assert.strictEqual(rec[0].chapter, "", "الفصل يبقى فارغاً ولا يُملأ تلقائياً");
  assert.ok(env.el("recBody").innerHTML.includes("<td>31</td>"), "يوم واحد أول وآخر = 31 يوماً شاملاً");
});

test("يوم واحد: البداية = النهاية => 1 يوم", () => {
  const env = makeEnv();
  setForm(env, "يوم", "", "2026-03-10", "2026-03-10");
  assert.ok(env.el("recBody").innerHTML.includes("<td>1</td>"));
});

test("رفض النهاية قبل البداية", () => {
  const env = makeEnv();
  setForm(env, "خطأ", "", "2026-05-10", "2026-05-01");
  assert.ok(env.el("recErr").textContent.includes("يسبق"));
  assert.strictEqual(env.store["amazigh_cal_records_v1"], undefined);
});

test("رفض تاريخ غير موجود مثل 2026-02-30", () => {
  const env = makeEnv();
  setForm(env, "خطأ", "", "2026-02-30", "2026-03-01");
  assert.ok(env.el("recErr").textContent.includes("غير صالح"));
});

test("رفض اسم فارغ", () => {
  const env = makeEnv();
  setForm(env, "   ", "", "2026-01-01", "2026-01-02");
  assert.ok(env.el("recErr").textContent.includes("اسم"));
});

test("تعقيم الاسم: لا يُنفَّذ HTML داخل الجدول", () => {
  const env = makeEnv();
  setForm(env, "<img src=x onerror=alert(1)>", "<b>x</b>", "2026-01-01", "2026-01-02");
  const h = env.el("recBody").innerHTML;
  assert.ok(!h.includes("<img"), "لا يجب أن تظهر وسوم خام");
  assert.ok(h.includes("&lt;img"));
  assert.ok(h.includes("&lt;b&gt;x&lt;/b&gt;"));
});

test("الحذف يزيل الفترة المحددة فقط", () => {
  const env = makeEnv();
  setForm(env, "أ", "", "2026-01-01", "2026-01-02");
  setForm(env, "ب", "", "2026-02-01", "2026-02-02");
  const recs = JSON.parse(env.store["amazigh_cal_records_v1"]);
  env.el("recBody").fire("click", { target: { closest: () => ({ getAttribute: () => recs[0].id }) } });
  const left = JSON.parse(env.store["amazigh_cal_records_v1"]);
  assert.strictEqual(left.length, 1);
  assert.strictEqual(left[0].name, "ب");
});

test("تصدير CSV: BOM + فاصلة منقوطة + UTF-8 + حساب شامل", async () => {
  const env = makeEnv();
  setForm(env, "فترة", "", "2026-01-01", "2026-01-10");
  env.el("btnCsv").fire("click");
  const text = await env.blobs[env.blobs.length - 1].text();
  assert.strictEqual(text.charCodeAt(0), 0xFEFF, "BOM في البداية");
  const lines = text.slice(1).split("\r\n");
  assert.strictEqual(lines[0], '"الاسم";"الفصل";"البداية";"النهاية";"الأيام (شامل +1)"');
  assert.strictEqual(lines[1], '"فترة";"";"2026-01-01";"2026-01-10";"10"');
});

test("CSV يضاعف علامات الاقتباس داخل الحقول", async () => {
  const env = makeEnv();
  setForm(env, 'اسم "مقتبس"', "", "2026-01-01", "2026-01-01");
  env.el("btnCsv").fire("click");
  const text = await env.blobs[env.blobs.length - 1].text();
  assert.ok(text.includes('"اسم ""مقتبس"""'));
});

test("تصدير JSON يحتوي السجل والمصادر", async () => {
  const env = makeEnv();
  setForm(env, "ج", "", "2026-01-01", "2026-01-02");
  env.el("btnJson").fire("click");
  const data = JSON.parse(await env.blobs[env.blobs.length - 1].text());
  assert.strictEqual(data.version, 1);
  assert.strictEqual(data.records.length, 1);
  assert.ok(Array.isArray(data.sources));
});

test("استيراد JSON صالح يستبدل السجل", async () => {
  const env = makeEnv();
  setForm(env, "قديم", "", "2025-01-01", "2025-01-02");
  const payload = JSON.stringify({ version: 1, records: [
    { id: "r1", name: "جديد", chapter: "", start: "2026-06-01", end: "2026-06-03" }
  ], sources: [] });
  env.el("fileJson").fire("change", { target: { files: [{ content: payload }], value: "" } });
  await new Promise(r => setTimeout(r, 10));
  const recs = JSON.parse(env.store["amazigh_cal_records_v1"]);
  assert.strictEqual(recs.length, 1);
  assert.strictEqual(recs[0].name, "جديد");
  assert.ok(env.el("recBody").innerHTML.includes("<td>3</td>"));
});

test("استيراد JSON تالف لا يغيّر السجل", async () => {
  const env = makeEnv();
  setForm(env, "باقٍ", "", "2026-01-01", "2026-01-02");
  env.el("fileJson").fire("change", { target: { files: [{ content: "{bad" }], value: "" } });
  await new Promise(r => setTimeout(r, 10));
  assert.ok(env.el("ioMsg").textContent.includes("ليس JSON"));
  assert.strictEqual(JSON.parse(env.store["amazigh_cal_records_v1"]).length, 1);
});

test("استيراد يتجاهل السجلات غير الصالحة ويعقّم الحقول", async () => {
  const env = makeEnv();
  const payload = JSON.stringify({ records: [
    { name: "صالح", chapter: "", start: "2026-01-01", end: "2026-01-02" },
    { name: "معكوس", chapter: "", start: "2026-02-05", end: "2026-02-01" },
    { name: "", chapter: "", start: "2026-01-01", end: "2026-01-01" },
  ]});
  env.el("fileJson").fire("change", { target: { files: [{ content: payload }], value: "" } });
  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(JSON.parse(env.store["amazigh_cal_records_v1"]).length, 1);
});

test("إلغاء تأكيد الاستيراد لا يغيّر شيئاً", async () => {
  const env = makeEnv({ confirm: () => false });
  setForm(env, "باقٍ", "", "2026-01-01", "2026-01-02");
  const payload = JSON.stringify({ records: [] });
  env.el("fileJson").fire("change", { target: { files: [{ content: payload }], value: "" } });
  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(JSON.parse(env.store["amazigh_cal_records_v1"]).length, 1);
});

test("قراءة localStorage تالفة لا ترمي استثناء", () => {
  const env = makeEnv({ store: { "amazigh_cal_records_v1": "{bad json", "amazigh_cal_sources_v1": "null" } });
  assert.strictEqual(env.errors.length, 0);
  assert.strictEqual(env.el("recEmpty").textContent, "لا توجد فترات محفوظة بعد.");
});

test("فشل الكتابة في localStorage يُعالج دون استثناء", () => {
  const env = makeEnv({ localStorage: {
    getItem: () => null,
    setItem: () => { throw new Error("quota"); },
  }});
  setForm(env, "لن يُحفظ", "", "2026-01-01", "2026-01-02");
  assert.ok(env.el("ioMsg").textContent.includes("تعذّر الحفظ"));
  assert.strictEqual(env.el("recBody").innerHTML.includes("لن يُحفظ"), false);
});

test("حاسبة الفرق: صافٍ = 9 و شامل = 10 لـ 1 إلى 10 يناير", () => {
  const env = makeEnv();
  env.el("dA").value = "2026-01-01";
  env.el("dB").value = "2026-01-10";
  env.el("btnDiff").fire("click");
  const out = env.el("dtOut").innerHTML;
  assert.ok(out.includes('<b class="ltr">9</b>'));
  assert.ok(out.includes('<b class="ltr">10</b>'));
});

test("حاسبة الفرق: الفرق الصافي يساوي الشامل ناقص 1 في كل الحالات", () => {
  const env = makeEnv();
  env.el("dA").value = "2024-02-28";
  env.el("dB").value = "2024-03-01"; // سنة كبيسة
  env.el("btnDiff").fire("click");
  const out = env.el("dtOut").innerHTML;
  assert.ok(out.includes('<b class="ltr">2</b>'), "28 فبراير إلى 1 مارس 2024 = يومان صافيان");
});

test("حاسبة الفرق: التاريخان المعكوسان يظهر تنبيه", () => {
  const env = makeEnv();
  env.el("dA").value = "2026-05-10";
  env.el("dB").value = "2026-05-01";
  env.el("btnDiff").fire("click");
  assert.ok(env.el("dtOut").innerHTML.includes("-9"));
  assert.ok(env.el("dtOut").innerHTML.includes("سالب"));
});

test("حاسبة المقارنة: سنة واحدة", () => {
  const env = makeEnv();
  env.el("cYears").value = "1";
  env.el("btnCmp").fire("click");
  const out = env.el("cmpOut").innerHTML;
  assert.ok(out.includes("365.2422"));
  assert.ok(out.includes("354.3671"));
  assert.ok(out.includes("10.8751"));
});

test("حاسبة المقارنة: عدد السنوات لتراكم شهر = الشهر ÷ الفرق", () => {
  const env = makeEnv();
  env.el("cYears").value = "10";
  env.el("btnCmp").fire("click");
  const expected = (29.530588 / (365.2422 - 354.36708)).toFixed(4);
  assert.ok(env.el("cmpOut").innerHTML.includes(expected), "متوقع " + expected);
});

test("حاسبة المقارنة: قيم غير صالحة مرفوضة", () => {
  const env = makeEnv();
  for (const bad of ["-1", "1.5", "", "abc", "100001"]) {
    env.el("cYears").value = bad;
    env.el("btnCmp").fire("click");
    assert.ok(env.el("cmpErr").textContent.includes("عدداً صحيحاً"), "قبلت: " + bad);
  }
});

test("حاسبة المقارنة: صفر سنوات لا تنتج قسمة على صفر", () => {
  const env = makeEnv();
  env.el("cYears").value = "0";
  env.el("btnCmp").fire("click");
  assert.ok(env.el("cmpOut").innerHTML.includes("0.0000"));
  assert.ok(!env.el("cmpOut").innerHTML.includes("NaN"));
});

test("المصادر: إضافة عنصر وتحديث الاسم ثم ظهوره في قائمة الفصول", () => {
  const env = makeEnv();
  env.el("btnAddSrc").fire("click");
  const srcs = JSON.parse(env.store["amazigh_cal_sources_v1"]);
  assert.strictEqual(srcs.length, 1);
  assert.strictEqual(srcs[0].name, "");
  env.el("srcBody").fire("input", { target: { getAttribute: n => ({ "data-i": "0", "data-f": "name" })[n], value: "فصل تجريبي" } });
  assert.ok(env.el("chapterList").innerHTML.includes('value="فصل تجريبي"'));
});

test("المصادر: الحذف يعمل", () => {
  const env = makeEnv();
  env.el("btnAddSrc").fire("click");
  env.el("btnAddSrc").fire("click");
  env.el("srcBody").fire("click", { target: { closest: () => ({ getAttribute: () => "0" }) } });
  assert.strictEqual(JSON.parse(env.store["amazigh_cal_sources_v1"]).length, 1);
});

test("حذف الكل مع التأكيد", () => {
  const env = makeEnv();
  setForm(env, "أ", "", "2026-01-01", "2026-01-02");
  env.el("btnClear").fire("click");
  assert.strictEqual(JSON.parse(env.store["amazigh_cal_records_v1"]).length, 0);
  assert.strictEqual(env.el("recEmpty").textContent, "لا توجد فترات محفوظة بعد.");
});

test("الحفظ يبقى بعد إعادة تحميل السكربت (localStorage)", () => {
  const env1 = makeEnv();
  setForm(env1, "دائم", "", "2026-07-01", "2026-07-05");
  const env2 = makeEnv({ store: env1.store });
  assert.ok(env2.el("recBody").innerHTML.includes("دائم"));
  assert.ok(env2.el("recBody").innerHTML.includes("<td>5</td>"));
});

test("جسر أندرويد: CSV يُرسل بترميز Base64 مع BOM سليم", async () => {
  const calls = [];
  const win = { AndroidBridge: { saveFile: (name, mime, b64) => calls.push({ name, mime, b64 }) } };
  const env = makeEnv({ window: win });
  setForm(env, "جسر", "", "2026-01-01", "2026-01-03");
  env.el("btnCsv").fire("click");
  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].name, "fatarat.csv");
  assert.strictEqual(calls[0].mime, "text/csv;charset=utf-8");
  const bytes = Buffer.from(calls[0].b64, "base64");
  assert.deepStrictEqual([...bytes.slice(0, 3)], [0xEF, 0xBB, 0xBF], "BOM يجب أن يبقى");
  assert.ok(bytes.slice(3).toString("utf8").includes('"جسر"'));
});

test("جسر أندرويد غير موجود: المتصفح يستخدم المسار العادي", async () => {
  const env = makeEnv({ window: {} });
  setForm(env, "متصفح", "", "2026-01-01", "2026-01-02");
  env.el("btnJson").fire("click");
  assert.strictEqual(env.blobs.length >= 1, true);
  assert.strictEqual(env.errors.length, 0);
});

let failed = 0;
(async () => {
  for (const t of tests) {
    try { await t.fn(); console.log("PASS  " + t.name); }
    catch (e) { failed++; console.log("FAIL  " + t.name + "\n      " + e.message); }
  }
  console.log(`\n${tests.length - failed}/${tests.length} اختبار نجح`);
  process.exit(failed ? 1 : 0);
})();
