// Iris on the Home Screen, dark: a record and its cover in one of three looks, and a tap that opens her.
const SITE = "https://iris-voice-4oww.onrender.com/?player"; // the phone player comes up with the first song
const LOOKS = ["Turntable", "Sleeve", "Folder"];
const INK = "#F6F5F3", DIM = "#A5A4A8", AMBER = "#F8BC45";
const GROUND = { linear: ["#1D1D21", "#0B0B0D"], from: "topLeading", to: "bottomTrailing" };
const SKY = { linear: ["#123B52", "#D9704A", "#F6B94A", "#0C2733"], from: "top", to: "bottom" };
// Iris's own icon (frontend/icon.svg): twelve sound bars in a ring, blue outside and yellow inside.
const BLUE_BARS = [["M",0.5,0.188],["L",0.5,0.124],["M",0.656,0.229],["L",0.709,0.138],["M",0.771,0.344],["L",0.892,0.273],["M",0.812,0.5],["L",0.897,0.5],["M",0.771,0.656],["L",0.874,0.716],["M",0.656,0.771],["L",0.681,0.813],["M",0.5,0.812],["L",0.5,0.911],["M",0.344,0.771],["L",0.273,0.892],["M",0.229,0.656],["L",0.162,0.695],["M",0.188,0.5],["L",0.061,0.5],["M",0.229,0.344],["L",0.181,0.316],["M",0.344,0.229],["L",0.287,0.132]];
const YELLOW_BARS = [["M",0.5,0.297],["L",0.5,0.188],["M",0.602,0.324],["L",0.656,0.229],["M",0.676,0.398],["L",0.771,0.344],["M",0.703,0.5],["L",0.812,0.5],["M",0.676,0.602],["L",0.771,0.656],["M",0.602,0.676],["L",0.656,0.771],["M",0.5,0.703],["L",0.5,0.812],["M",0.398,0.676],["L",0.344,0.771],["M",0.324,0.602],["L",0.229,0.656],["M",0.297,0.5],["L",0.188,0.5],["M",0.324,0.398],["L",0.229,0.344],["M",0.398,0.324],["L",0.344,0.229]];
const icon = s => ZStack({ width: s, height: s }, RoundedRectangle({ width: s, height: s, radius: s * 0.22, fill: "#05080D" }),
  [["#4A9BEA", BLUE_BARS], ["#F6BD3A", YELLOW_BARS]].map(([color, d]) => Path({ width: s, height: s, stroke: color, lineWidth: s * 0.08, lineCap: "round", d })));
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));
const put = (x, y, node) => VStack({ offset: { x, y } }, node);
const stage = (w, h, ...kids) => ZStack({ align: "topLeading", width: w, height: h, frameAlign: "topLeading" }, kids);
const disc = (x, y, r, fill, more) => put(x - r, y - r, Circle({ width: 2 * r, height: 2 * r, fill, ...more }));
const hoop = (x, y, r, color, lineWidth, more) => put(x - r, y - r, Circle({ width: 2 * r, height: 2 * r, stroke: color, lineWidth, ...more }));
const box = (x, y, w, h, fill, radius, more) => put(x, y, RoundedRectangle({ width: w, height: h, radius, fill, ...more }));

// The picture on the cover and on the label: a sun over hills, drawn here. A widget can't have the song's own cover.
const cover = (x, y, s) => [
  box(x, y, s, s, SKY, 6, { accentable: true, shadow: { color: "#000000AA", radius: 8, x: 2, y: 5 } }),
  disc(x + s * 0.5, y + s * 0.52, s * 0.2, "#FFE9B8"),
  put(x, y + s * 0.5, Path({ width: s, height: s * 0.5, fill: "#1B4A5C", d: [["M", 0, 0.42], ["C", 0.25, 0.05, 0.42, 0.5, 0.62, 0.42], ["C", 0.8, 0.34, 0.9, 0.12, 1, 0.2], ["L", 1, 0.9], ["Q", 1, 1, 0.95, 1], ["L", 0.05, 1], ["Q", 0, 1, 0, 0.9], ["Z"]] })),
  put(x, y + s * 0.68, Path({ width: s, height: s * 0.32, fill: "#0C2733", d: [["M", 0, 0.5], ["C", 0.3, 0.75, 0.5, 0.1, 1, 0.42], ["L", 1, 0.85], ["Q", 1, 1, 0.95, 1], ["L", 0.05, 1], ["Q", 0, 1, 0, 0.85], ["Z"]] })),
];

// The record. Its black is a ring, so that the label still stands apart on a tinted Home Screen.
function record(x, y, R) {
  const L = R * 0.42, band = R - L, mid = L + band / 2;
  return [
    hoop(x, y, mid, "#050506", band),
    ...[0.55, 0.68, 0.81, 0.93].map((k, i) => hoop(x, y, R * k, "#FFFFFF", 0.7, { opacity: i % 2 ? 0.24 : 0.14 })),
    hoop(x, y, mid, { angular: ["#FFFFFF00", "#FFFFFF59", "#FFFFFF00", "#FFFFFF00", "#FFFFFF47", "#FFFFFF00", "#FFFFFF00"] }, band),
    hoop(x, y, R - 0.5, "#FFFFFF", 0.8, { opacity: 0.3 }),
    disc(x, y, L, SKY, { accentable: true }),
    disc(x, y, L * 0.4, "#FFE9B8"),
    put(x - L, y, Path({ width: 2 * L, height: L, fill: "#0C2733", d: [["M", 0.06, 0.42], ["C", 0.3, 0.1, 0.55, 0.62, 0.955, 0.38], ["Q", 0.84, 0.98, 0.5, 0.99], ["Q", 0.16, 0.98, 0.06, 0.42], ["Z"]] })),
    disc(x, y, Math.max(2, R * 0.03), "#101012"),
  ];
}

// The arm from its pivot (top right of the platter) down to the outer grooves.
function arm(x, y, R, W, H) {
  const px = x + R * 1.02, py = y - R * 0.74, hx = x + R * 0.6, hy = y + R * 0.56;
  const at = (a, b) => [a / W, b / H];
  const line = (lineWidth, color) => Path({ width: W, height: H, stroke: color, lineWidth, lineCap: "round",
    d: [["M", ...at(px, py)], ["Q", ...at(x + R * 1.04, y + R * 0.02), ...at(hx, hy)]] });
  return [disc(px, py, R * 0.14, "#2B2F33"), line(Math.max(3, R * 0.055), "#5F676E"), line(Math.max(1.5, R * 0.025), "#EEF1F3"),
    disc(px, py, R * 0.07, "#D7DCE0"), disc(hx, hy, Math.max(3, R * 0.07), "#23262A")];
}

// Draws one look into a w by h space, the same way in every size.
function art(look, w, h) {
  if (look === "Sleeve") { // the record half out of its cover: c is the cover's side, the whole is 1.52 c wide
    const c = Math.floor(Math.min(h * 0.8, (w - 12) / 1.52)), x = (w - 1.52 * c) / 2, y = (h - c) / 2;
    return stage(w, h, ...record(x + 1.04 * c, h / 2, c * 0.48), ...cover(x, y, c));
  }
  if (look === "Folder") { // up out of a folder: its back, with a tab, stands behind the record
    const c = Math.floor(Math.min((h - 8) / 1.42, w * 0.72)), x = (w - c) / 2, y = (h - 1.42 * c) / 2 + 0.42 * c, m = c * 0.07;
    return stage(w, h, box(x - m, y - c * 0.2, c * 0.44, c * 0.4, AMBER, 8), box(x - m, y - c * 0.1, c + 2 * m, c * 1.1, { linear: [AMBER, "#8A6015"], from: "top", to: "bottom" }, 8),
      ...record(w / 2, y + c * 0.06, c * 0.46), ...cover(x, y, c));
  }
  const R = Math.min(h * 0.42, w * 0.38), x = w / 2 - R * 0.1, y = h / 2;
  return stage(w, h, disc(x, y, R * 1.09, "#4A4D54"), disc(x, y, R * 1.05, "#17181B"), ...record(x, y, R), ...arm(x, y, R, w, h));
}

widget = {
  layout: 2,
  settings: { option: { title: "Look", type: "list", choices: ["Turntable", "Sleeve", "Folder"], default: "Turntable" } },
  render(ctx) {
    const chosen = settingsOf(ctx).option, look = LOOKS.includes(chosen) ? chosen : LOOKS[0];
    const f = ctx.family, W = ctx.width - 16, H = ctx.height - 16; // the link stays 8 pt inside, as iOS wants of a control
    const root = { containerBackground: GROUND, color: INK, tint: AMBER, fullBleed: true, padding: 8, maxWidth: "infinity", maxHeight: "infinity" };
    const words = (size, ...more) => VStack({ align: "leading", spacing: 6 }, HStack({ spacing: 8 }, icon(size), Text("Iris", { font: size, weight: "bold", color: INK, lineLimit: 1 })), more.map(s => Text(s, { font: 15, color: DIM, lineLimit: 1 })));
    // No button: the whole widget is the way into Iris.
    const whole = node => VStack(root, Link(SITE, ZStack({ label: "Open Iris", width: W, height: H }, node)));

    if (f === "small") return whole(art(look, W, H));
    if (f === "medium") return whole(HStack({ spacing: 0, width: W, height: H }, art(look, W - 126, H),
      VStack({ width: 126, height: H }, words(34, "Your player"))));
    if (f === "extraWide") return whole(HStack({ spacing: 0, width: W, height: H }, art(look, W * 0.62, H),
      VStack({ width: W * 0.38, height: H }, words(34, "Your player", "Lyrics and queue inside"))));
    const bar = 92;
    return whole(VStack({ spacing: 0, width: W, height: H }, art(look, W, H - bar),
      HStack({ padding: { horizontal: 12 }, width: W, height: bar },
        words(34, f === "extraLarge" ? "Your player, lyrics and queue" : "Your player"), Spacer())));
  },
  extraWide: ctx => widget.render(ctx),
};
