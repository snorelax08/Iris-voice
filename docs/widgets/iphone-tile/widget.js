// Iris on the Home Screen: a record coming in over the top of a plain card, the song under it, and a tap that opens Iris.
const SITE = "https://iris-voice-4oww.onrender.com/?player"; // the phone player comes up with the first song
// The user's picture, and the same card at night: only the card and its inks change, the record stays black.
const THEMES = {
  Light: { ground: "#E7E6E3", ink: "#1B1B1C", dim: "#67666A", line: "#B0AFAD", mark: "#000000", shade: "#0000005C", rim: 0 },
  Dark: { ground: "#2A2928", ink: "#F2F0EB", dim: "#A9A6A0", line: "#5B5956", mark: "#F7F5F0", shade: "#000000A6", rim: 0.16 },
};
// A widget is a still picture and can't know the song, so these are a sample, as in the user's picture.
const SONG = { artist: "The Night Windows", title: "Saffron Hour", at: "0:01", length: "3:35" };
// Iris's icon (frontend/icon.svg) as bare lines in one colour: her twelve sound bars in a ring, each one stroke.
const RAYS = [["M",0.5,0.291],["L",0.5,0.113],["M",0.605,0.319],["L",0.715,0.127],["M",0.681,0.395],["L",0.904,0.266],["M",0.709,0.5],["L",0.909,0.5],["M",0.681,0.605],["L",0.885,0.722],["M",0.605,0.681],["L",0.686,0.822],["M",0.5,0.709],["L",0.5,0.923],["M",0.395,0.681],["L",0.266,0.904],["M",0.319,0.605],["L",0.152,0.701],["M",0.291,0.5],["L",0.048,0.5],["M",0.319,0.395],["L",0.171,0.31],["M",0.395,0.319],["L",0.281,0.121]];
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));
const put = (x, y, node) => VStack({ offset: { x, y } }, node);
const stage = (w, h, ...kids) => ZStack({ align: "topLeading", width: w, height: h, frameAlign: "topLeading" }, kids);
const disc = (x, y, r, fill, more) => put(x - r, y - r, Circle({ width: 2 * r, height: 2 * r, fill, ...more }));
const hoop = (x, y, r, color, lineWidth, more) => put(x - r, y - r, Circle({ width: 2 * r, height: 2 * r, stroke: color, lineWidth, ...more }));

// The cover on the label: a low sun between dunes, drawn here. A widget can't have the song's own cover.
const label = s => ZStack({ width: s, height: s, clip: "circle", accentable: true },
  Rectangle({ width: s, height: s, fill: { linear: ["#F59A3E", "#F59A3E", "#F7B05C", "#C58F8E", "#4A639F", "#1C3C6E"], from: "leading", to: "trailing" } }),
  Rectangle({ width: s, height: s, fill: { linear: ["#D0607A99", "#D0607A00", "#FFD9A033"], from: "top", to: "bottom" } }),
  Path({ width: s, height: s, fill: "#B5423A", d: [["M", 0, 0], ["L", 0.5, 0], ["C", 0.42, 0.2, 0.46, 0.3, 0.4, 0.5], ["C", 0.34, 0.7, 0.36, 0.85, 0.28, 1], ["L", 0, 1], ["Z"]] }),
  Path({ width: s, height: s, fill: "#7A2038", d: [["M", 0, 0], ["L", 0.45, 0], ["C", 0.4, 0.16, 0.44, 0.3, 0.34, 0.5], ["C", 0.26, 0.66, 0.16, 0.7, 0.1, 0.9], ["L", 0, 1], ["Z"]] }),
  Path({ width: s, height: s, fill: "#3D1238", d: [["M", 0, 0], ["L", 0.4, 0], ["C", 0.36, 0.16, 0.22, 0.24, 0.16, 0.42], ["C", 0.12, 0.54, 0.06, 0.6, 0, 0.7], ["Z"]] }),
  Circle({ width: s * 0.22, height: s * 0.22, fill: "#FFEFD0", offset: { x: -s * 0.045, y: s * 0.15 } }));

// The record. Its black is a ring, so that the label still stands apart on a tinted Home Screen.
// It is laid out no larger than the widget, then scaled up: iOS wants no node with a frame larger than the widget.
function record(cx, cy, size, t, fits) {
  const R = Math.min(size, fits), x = R, y = R, L = R * 0.41, band = R - L, mid = L + band / 2;
  return put(cx - R, cy - R, ZStack({ align: "topLeading", width: 2 * R, height: 2 * R, frameAlign: "topLeading", scale: size / R },
    disc(x, y, R - 1, "#0E0E10", { shadow: { color: t.shade, radius: R * 0.075, x: 0, y: R * 0.06 } }),
    hoop(x, y, mid, "#111113", band),
    [0.47, 0.52, 0.57, 0.65, 0.7, 0.75, 0.84, 0.89, 0.94].map(k => hoop(x, y, R * k, "#FFFFFF", 0.6, { opacity: 0.1 })),
    [0.61, 0.795].map(k => hoop(x, y, R * k, "#000000", R * 0.012)),
    // light falls on it from two sides, wider at the lower right, as in the picture
    hoop(x, y, mid, { angular: ["#FFFFFF00", "#FFFFFF1F", "#FFFFFF5C", "#FFFFFF0A", "#FFFFFF00", "#FFFFFF00", "#FFFFFF00", "#FFFFFF00", "#FFFFFF0F", "#FFFFFF47", "#FFFFFF0A", "#FFFFFF00", "#FFFFFF00", "#FFFFFF00", "#FFFFFF00", "#FFFFFF00"] }, band),
    t.rim ? hoop(x, y, R - 0.5, "#FFFFFF", 1, { opacity: t.rim }) : null, // at night the black edge needs a hint of light
    put(x - L, y - L, label(2 * L)),
    disc(x, y, R * 0.052, "#F4F1EA"),
    disc(x, y, R * 0.04, "#101012")));
}

const mark = (s, font, t) => HStack({ spacing: 6 },
  Path({ width: s, height: s, stroke: t.mark, lineWidth: s * 0.09, lineCap: "round", d: RAYS }),
  Text("Iris", { font, weight: "bold", color: t.mark, lineLimit: 1 }));
const wave = (k, t) => HStack({ spacing: 2 * k }, [6, 11, 3, 16, 6].map(h => Capsule({ width: 2 * k, height: h * k, fill: t.dim })));
const mono = (text, font, color) => Text(text, { font, color, weight: "medium", design: "monospaced", lineLimit: 1 });
const line = (w, h, t) => ZStack({ align: "leading", width: w, height: h }, Capsule({ width: w, height: h, fill: t.line }), Capsule({ width: h, height: h, fill: t.dim }));
const clock = (font, t) => HStack({ spacing: font * 0.55 }, mono(SONG.at, font, t.ink), mono("/", font, t.dim), mono(SONG.length, font, t.dim));

widget = {
  layout: 2,
  settings: { option: { title: "Theme", type: "list", choices: ["Light", "Dark"], default: "Light" } },
  render(ctx) {
    const t = THEMES[settingsOf(ctx).option] ?? THEMES.Light, f = ctx.family, W = ctx.width, H = ctx.height, m = 8;
    // No button: the whole widget is the way into Iris. The link stays 8 pt inside, as iOS wants of a control.
    const whole = (x, y, R, words) => ZStack({ containerBackground: t.ground, color: t.ink, tint: t.ink, fullBleed: true, align: "topLeading", maxWidth: "infinity", maxHeight: "infinity" },
      stage(W, H, record(x, y, R, t, Math.min(W, H) / 2)),
      VStack({ padding: m }, Link(SITE, ZStack({ label: "Open Iris", align: "topLeading", width: W - 2 * m, height: H - 2 * m, frameAlign: "topLeading" }, words))));
    // The words stand in the middle of a column: its left edge, top, width and height.
    const column = (x, y, w, h, ...kids) => put(x - m, y - m, VStack({ spacing: 0, width: w, height: h }, kids));
    const gap = h => Spacer({ minLength: h, height: h });

    if (f === "small") return whole(W / 2, 10, 72, column(m, 90, W - 2 * m, 62,
      mono(SONG.title, 13, t.ink), gap(6), line(48, 4, t), gap(7), mark(21, 15, t)));
    const all = (k, font) => [wave(k, t), gap(3 * k), mono(SONG.artist, font, t.dim), gap(4 * k), mono(SONG.title, font, t.ink), gap(9 * k),
      line(104 * k, 5 * k, t), gap(13 * k), clock(font, t)];
    if (f === "medium") return whole(48, H / 2, 98, column(152, m, W - 152 - m, H - 2 * m, mono(SONG.artist, 15, t.dim), gap(3), mono(SONG.title, 15, t.ink), gap(9),
      line(104, 5, t), gap(9), clock(13, t), gap(11), mark(24, 17, t)));
    if (f === "extraWide") return whole(W * 0.27, H * 0.36, H * 0.56, column(W * 0.56, m, W * 0.42, H - 2 * m, all(1.3, 20), gap(38), mark(37, 28, t)));
    if (f === "extraLarge") return whole(W / 2, 140, 165, column(m, 322, W - 2 * m, 216, all(1.3, 20), gap(30), mark(37, 28, t)));
    return whole(W / 2, 30, 158, column(m, 198, W - 2 * m, 148, all(1, 15), gap(13), mark(27, 20, t)));
  },
  extraWide: ctx => widget.render(ctx),
};
