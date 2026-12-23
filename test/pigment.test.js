// Run with: npm test — the colours of someone's own iris, from made-up pictures.
'use strict';
const { fromPicks, GREY } = require('../frontend/pigment');

let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const flat = (...c) => Array(16).fill(c);
const picks = (p) => ({ artists: [], happy: [], sad: [], chill: [], energy: [], ...p });
const blue = flat(0.1, 0.3, 0.8), red = flat(0.8, 0.1, 0.1), black = flat(0, 0, 0), green = flat(0.1, 0.6, 0.2);

report(fromPicks(picks()) === GREY && fromPicks(picks({ artists: [null] })) === GREY, 'no pictures: a grey eye');
const b = fromPicks(picks({ artists: [blue] })).base;
report(b[2] > b[0] + 0.1, `blue photos give a blue eye (${b.map((v) => v.toFixed(2))})`);
const r = fromPicks(picks({ artists: [red] })).base;
report(r[0] > r[2] + 0.1 && r[0] < 0.75, `red photos give a deep warm eye, not a pink one (${r.map((v) => v.toFixed(2))})`);
const g = fromPicks(picks({ artists: [black] })).base;
report(Math.max(...g) - Math.min(...g) < 0.25 && g.every(Number.isFinite), `a black photo stays muted (${g.map((v) => v.toFixed(2))})`);
const plain = fromPicks(picks({ artists: [blue] })), happy = fromPicks(picks({ artists: [blue], happy: [green] })), sad = fromPicks(picks({ artists: [blue], sad: [red] }));
report(String(plain.in) !== String(happy.in) && String(plain.base) === String(happy.base), 'happy songs tint only the ring around the pupil');
report(String(plain.rim) !== String(sad.rim) && String(plain.in) === String(sad.in), 'sad songs tint only the outer edge');
report(Object.values(fromPicks(picks({ artists: [red, blue, green], happy: [red], sad: [blue], chill: [green], energy: [black] }))).flat().every((v) => v >= 0 && v <= 1), 'every colour can be shown');
console.log(fails ? `\n${fails} PIGMENT TEST(S) FAILED` : '\nALL PIGMENT TESTS PASSED');
process.exit(fails ? 1 : 0);
