import { Image, View, colorScheme } from "nsh";
import { OriginSpringSurface, SPRING_SMOOTH } from "./Motion";

// Each plate uses the same projection. Animate the plates independently on
// mount, then keep them still while the user edits their request.
function svg(content: string) {
  return (
    "data:image/svg+xml;base64," +
    btoa(
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="144" viewBox="0 0 300 144">' +
        content +
        "</svg>",
    )
  );
}

function routes(dark: boolean) {
  const line = dark ? "#425889" : "#bccdf9";
  const dots = Array.from(
    { length: 15 * 7 },
    (_, i) =>
      '<circle cx="' +
      (10 + (i % 15) * 20) +
      '" cy="' +
      (12 + Math.floor(i / 15) * 20) +
      '" r="1" />',
  ).join("");
  return svg(`
    <defs>
      <radialGradient id="halo">
        <stop stop-color="#637dff" stop-opacity=".24"/>
        <stop offset="1" stop-color="#637dff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <ellipse cx="150" cy="88" rx="118" ry="56" fill="url(#halo)"/>
    <g fill="${line}" opacity=".55">${dots}</g>
    <g fill="none" stroke="${line}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M13 83h32l31-18h34M275 43h-33l-32 19h-20M20 41h24l25 14h21M196 80h30l36 21h25"/>
      <path d="M59 112l42-24h18m87-48 35-20h19" stroke-dasharray="3 5"/>
    </g>
    <g fill="#6b88ff"><circle cx="13" cy="83" r="3"/><circle cx="275" cy="43" r="3"/><circle cx="59" cy="112" r="3"/></g>
    <g fill="#2bcaaa"><circle cx="46" cy="82" r="4"/><circle cx="242" cy="43" r="4"/><circle cx="285" cy="101" r="3"/></g>
    <path d="M74 21v12m-6-6h12M232 110v10m-5-5h10" stroke="#7a98fb" stroke-width="2.5" stroke-linecap="round"/>
  `);
}

function plate(y: number, top: string, edge: string, detail: string) {
  return `<g transform="translate(150,${y})" stroke-linejoin="round">
    <path d="M-59 0v9q0 4 6 7l45 23q8 4 16 0l45-23q6-3 6-7V0" fill="${edge}"/>
    <path d="M-53 -6l45-23q8-4 16 0L53-6q12 6 0 12L8 29q-8 4-16 0L-53 6q-12-6 0-12Z" fill="${top}" stroke="#ffffff" stroke-opacity=".65" stroke-width="1.5"/>
    ${detail}
  </g>`;
}

const base = [routes(false), routes(true)];
const socket = svg(
  plate(
    88,
    "#b3caff",
    "#728ce6",
    '<path d="M25 25l18-9" stroke="#c2fff1" stroke-width="3" stroke-linecap="round"/>',
  ) +
    plate(
      70,
      "#ecf5ff",
      "#96adf6",
      '<path d="M-59 6l53 27q6 3 12 0l53-27" fill="none" stroke="#84ffe1" stroke-width="3"/>',
    ),
);
const packet = svg(`
  <defs><linearGradient id="lid" x1="0%" y1="30%" x2="90%" y2="80%">
    <stop stop-color="#80b5ff"/><stop offset=".55" stop-color="#5175ff"/><stop offset="1" stop-color="#3945da"/>
  </linearGradient></defs>
  ${plate(
    45,
    "url(#lid)",
    "#2e47be",
    `
    <g stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="M-14-6l-12 6 12 6M14-6l12 6-12 6M7-11l-14 22"/>
    </g>
    <path d="M31 20l14-7" stroke="#74ffe1" stroke-width="4" stroke-linecap="round"/>
  `,
  )}
`);

export function PacketArt(p: { width: number }) {
  const size = () => ({ width: p.width, height: p.width * 0.48 });
  const layer = { position: "absolute", left: 0, top: 0 } as const;
  return (
    <View
      accessibilityElementsHidden
      style={{ ...size(), flexShrink: 0, pointerEvents: "none" }}
    >
      <Image src={base[colorScheme() === "dark" ? 1 : 0]} style={size()} />
      <OriginSpringSurface offsetY={6} fromScale={0.86} style={layer}>
        <Image src={socket} style={size()} />
      </OriginSpringSurface>
      <OriginSpringSurface
        offsetY={-16}
        fromScale={0.94}
        spring={SPRING_SMOOTH}
        style={layer}
      >
        <Image src={packet} style={size()} />
      </OriginSpringSurface>
    </View>
  );
}
